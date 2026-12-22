// Supabase Edge Function "manage-students" (runs on Deno on the server, not in the browser).
// Account changes that need admin rights the browser must not have. Called from student-accounts.js, users.js, teacher-accounts.js and profile-settings.js.
// Every request is checked: the caller must be signed in, and each action has its own permission:
//   generate, reset, remove  administrators, and teachers with the students.manage permission (teachers: students only)
//   create_teacher           administrators only
//   rename                   any signed-in user, for their own username
// Passwords are generated with crypto.getRandomValues, returned once in the response and never stored or logged here.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Lets the web app (another origin) call this function from the browser.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Accounts made by "generate" sign in with their username; the auth system still needs an email, so they get
// username@this domain (.invalid is reserved and never delivers mail). Keep in step with LOGIN_DOMAIN in logic.js.
const LOGIN_DOMAIN = "students.educentral.invalid";
const USERNAME_RE = /^[a-z0-9][a-z0-9._]{2,29}$/;

// Sends a JSON response with the given HTTP status.
function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Random password from an alphabet without look-alike characters, with a digit, an upper and a lower letter.
function makePassword(length = 12) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  for (;;) {
    // 56 letters: bytes 224-255 would favour the first characters, so they are dropped.
    const out = Array.from(crypto.getRandomValues(new Uint8Array(length * 2)))
      .filter((b) => b < 224).slice(0, length).map((b) => chars[b % chars.length]).join("");
    if (out.length === length && /\d/.test(out) && /[A-Z]/.test(out) && /[a-z]/.test(out)) return out;
  }
}

// Random username of lowercase letters and digits (at least one of each), not in taken. Usernames are also
// unique in the database, and creating the sign-in fails for a taken email, so a race is caught there too.
function makeUsername(taken: Set<string>) {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  for (let tries = 0; tries < 500; tries++) {
    // 31 characters: bytes 248-255 would favour the first ones, so they are dropped.
    const body = Array.from(crypto.getRandomValues(new Uint8Array(16))).filter((b) => b < 248)
      .slice(0, 7).map((b) => chars[b % chars.length]).join("");
    const candidate = "s" + body;
    if (candidate.length === 8 && /\d/.test(candidate) && !taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
  throw new Error("Could not find a free username.");
}

// Handles each request.
Deno.serve(async (request) => {
  // Browser preflight check before the real request.
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? request.headers.get("apikey") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // A client acting as the caller (their sign-in token): who they are and what they may do.
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: request.headers.get("Authorization") ?? "" } },
  });

  const { data: userData } = await caller.auth.getUser();

  if (!userData.user) {
    return reply({ error: "You are not signed in." }, 401);
  }

  // Admin client with full rights. Used only after the caller's permission for the action is confirmed.
  const admin = createClient(url, serviceKey);
  const callerId = userData.user.id;

  const { data: me } = await admin.from("profiles").select("role, is_admin").eq("id", callerId).single();
  if (!me) {
    return reply({ error: "Your school profile could not be found." }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return reply({ error: "The request was not valid JSON." }, 400);
  }
  const action = String(body.action ?? "");

  // ---------------------------------------------------------------- rename: the caller's own username
  if (action === "rename") {
    const username = String(body.username ?? "").trim().toLowerCase();
    if (!USERNAME_RE.test(username)) {
      return reply({ error: "Usernames are 3 to 30 characters: lowercase letters, numbers, dots and underscores, starting with a letter or number." }, 400);
    }

    const { data: clash } = await admin.from("profiles").select("id").ilike("Username", username.replace(/_/g, "\\_")).neq("id", callerId).limit(1);
    if (clash && clash.length) {
      return reply({ error: "That username is already taken." }, 409);
    }

    const oldEmail = userData.user.email ?? "";
    const loginByUsername = oldEmail.endsWith("@" + LOGIN_DOMAIN);

    // Accounts that sign in with their username move their login email with it, so the new name works at sign-in.
    if (loginByUsername) {
      const { error } = await admin.auth.admin.updateUserById(callerId, { email: username + "@" + LOGIN_DOMAIN, email_confirm: true });
      if (error) return reply({ error: "Could not change the username. Please try again." }, 400);
    }

    const { error } = await admin.from("profiles").update({ Username: username }).eq("id", callerId);
    if (error) {
      if (loginByUsername) await admin.auth.admin.updateUserById(callerId, { email: oldEmail, email_confirm: true });
      return reply({ error: error.code === "23505" ? "That username is already taken." : "Could not change the username." }, 400);
    }
    return reply({ ok: true, username, login_by_username: loginByUsername });
  }

  // Everything below is for staff.
  const { data: canManage } = await caller.rpc("has_perm", { p_key: "students.manage" });
  const isAdmin = Boolean(me.is_admin);
  const isTeacherManager = me.role === "teacher" && canManage === true;

  // ---------------------------------------------------------------- generate: a number of accounts for one section
  if (action === "generate") {
    if (!isAdmin && !isTeacherManager) return reply({ error: "You do not have permission to create student accounts." }, 403);

    const count = Number(body.count);
    const level = String(body.school_level ?? "");
    if (!Number.isInteger(count) || count < 1 || count > 100) {
      return reply({ error: "Generate between 1 and 100 accounts at a time." }, 400);
    }
    const { data: cls } = await admin.from("classes").select("id, name, school_level, grade_level, strand")
      .eq("id", String(body.class_id ?? "")).maybeSingle();
    if (!cls || !cls.school_level || cls.school_level !== level) {
      return reply({ error: "Choose a section of the selected school level." }, 400);
    }

    const { data: existing, error: listError } = await admin.from("profiles").select('"Username"');
    if (listError) return reply({ error: "Could not check existing usernames. Please try again." }, 500);
    const takenNames = new Set((existing ?? []).map((r) => String(r.Username ?? "").toLowerCase()).filter(Boolean));

    const results = [];
    for (let n = 0; n < count; n++) {
      let made = null;
      // A clash (someone else took the name a moment ago) gets a new name; other failures stop this account.
      for (let attempt = 0; attempt < 5 && !made; attempt++) {
        const username = makeUsername(takenNames);
        const email = username + "@" + LOGIN_DOMAIN;
        const password = makePassword();
        const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
        if (error || !created.user) {
          if (/already|registered|exists/i.test(error?.message ?? "")) continue;
          break;
        }
        const { error: profileError } = await admin.from("profiles").insert({
          id: created.user.id,
          full_name: username,
          role: "student",
          section: cls.name,
          Username: username,
          must_change_password: true,
        });
        if (profileError) {
          await admin.auth.admin.deleteUser(created.user.id);
          if (profileError.code === "23505") continue;
          break;
        }
        // Enrol them in the section's class; their level comes from it. The section on the profile covers a failure.
        await admin.from("class_members").insert({ class_id: cls.id, student_id: created.user.id });
        made = { ok: true, username, email, password };
      }
      results.push(made ?? { ok: false, error: "Could not create this account." });
    }

    const okCount = results.filter((r) => r.ok).length;
    if (okCount) {
      const { data: who } = await admin.from("profiles").select("full_name, role, is_admin").eq("id", callerId).single();
      await admin.from("activity_log").insert({
        actor_id: callerId, actor_name: who?.full_name ?? null, actor_role: who?.is_admin ? "admin" : who?.role ?? null,
        action: "Student accounts generated",
        description: okCount + " account" + (okCount === 1 ? "" : "s") + " for " + cls.name + " (Grade " + cls.grade_level + (cls.strand ? " " + cls.strand : "") + ")",
        status: okCount === count ? "Completed" : "Partly completed", class_id: cls.id, ref_table: "classes", ref_id: cls.id,
      });
    }
    return reply({ section: cls.name, school_level: cls.school_level, grade_level: cls.grade_level, strand: cls.strand, results });
  }

  // ---------------------------------------------------------------- create_teacher (admin)
  if (action === "create_teacher") {
    if (!isAdmin) return reply({ error: "Only administrators can create teacher accounts." }, 403);

    const fullName = String(body.full_name ?? "").trim().replace(/\s+/g, " ");
    const email = String(body.email ?? "").trim().toLowerCase();
    const title = String(body.title ?? "").trim();
    if (!fullName || fullName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || title.length > 80) {
      return reply({ error: "Enter the teacher's name and a valid email (titles up to 80 characters)." }, 400);
    }

    const password = makePassword();
    const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !created.user) {
      return reply({ error: /already|registered|exists/i.test(error?.message ?? "") ? "An account with that email already exists." : "Could not create the account." }, 400);
    }

    const { error: profileError } = await admin.from("profiles").insert({
      id: created.user.id,
      full_name: fullName,
      role: "teacher",
      title: title || null,
      must_change_password: true,
    });
    if (profileError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return reply({ error: "Could not save the profile." }, 400);
    }
    return reply({ ok: true, id: created.user.id, email, password });
  }

  // ---------------------------------------------------------------- reset / remove one account
  if (action === "reset" || action === "remove") {
    const userId = String(body.user_id ?? "");
    const { data: target } = await admin.from("profiles").select("role, is_admin").eq("id", userId).single();
    if (!target) return reply({ error: "Account not found." }, 404);

    const allowed = userId !== callerId && (isAdmin || (isTeacherManager && target.role === "student"));
    if (!allowed) {
      return reply({ error: userId === callerId ? "Use Settings to change your own account." : "You can only manage student accounts." }, 403);
    }

    if (action === "remove") {
      if (target.is_admin) return reply({ error: "Remove administrator access before deleting this account." }, 400);
      // Classes are deleted with their owner (and their assignments and attendance with them), so refuse while any exist.
      const owned = await Promise.all([
        admin.from("classes").select("id").eq("owner_id", userId).limit(1),
        admin.from("subjects").select("id").eq("teacher_id", userId).limit(1),
      ]);
      if (owned.some((r) => r.error)) return reply({ error: "Could not check this account's classes. Please try again." }, 400);
      if (owned.some((r) => r.data?.length)) {
        return reply({ error: "This teacher still has classes or subjects. Delete those first, or reset the password to lock the account." }, 409);
      }

      // Deleting the sign-in deletes the profile with it.
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (!error) return reply({ ok: true });

      // The database refuses that while their posts, reports or records exist, and those are kept. Block the
      // sign-in first, then remove the profile, so a failure part-way can simply be tried again.
      const { error: banError } = await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
      if (banError) return reply({ error: "Could not remove the account. Please try again." }, 400);
      const { error: profileError } = await admin.from("profiles").delete().eq("id", userId);
      if (profileError) return reply({ error: "The sign-in is blocked, but the profile could not be removed. Please try again." }, 400);
      return reply({ ok: true });
    }

    // A caller-supplied password (student-accounts.js) or a new one made here (users.js).
    const supplied = typeof body.password === "string" && body.password !== "";
    const password = supplied ? String(body.password) : makePassword();
    if (password.length < 8) return reply({ error: "Passwords need at least 8 characters." }, 400);

    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) return reply({ error: "Could not reset the password." }, 400);
    await admin.from("profiles").update({ must_change_password: true }).eq("id", userId);
    return reply(supplied ? { ok: true } : { ok: true, password });
  }

  return reply({ error: "Unknown action." }, 400);
});
