// sign-in.js: the welcome screen and the sign-in form.

// Welcome screen: remembers the chosen portal and shows the sign-in form.
function selectRole(role) {
    selectedRole = role;

    document.getElementById("role-screen").hidden = true;
    document.getElementById("login-screen").hidden = false;

    document.getElementById("login-title").textContent =
        role === "teacher" ? "Teacher sign-in" : "Student sign-in";

    document.getElementById("login-message").textContent = "";
    document.getElementById("email").focus();
}

// Sign-in form: goes back to choosing student or teacher.
function backToRoles() {
    document.getElementById("login-screen").hidden = true;
    document.getElementById("role-screen").hidden = false;

    document.getElementById("login-message").textContent = "";
    resetLoginForm();

    selectedRole = "";
}

// Sign-in: checks the email and password with Supabase, then checks the account's role matches the chosen portal.
document.getElementById("login-form").addEventListener("submit", async function (event) {
    event.preventDefault();

    // Generated student accounts sign in with a username; loginEmail turns it into their sign-in email.
    const email = loginEmail(document.getElementById("email").value);
    const password = document.getElementById("password").value;
    const message = document.getElementById("login-message");
    const submit = event.target.querySelector("button[type='submit']");

    message.textContent = "";

    if (!validateLoginFields()) {
        return;
    }
    submit.disabled = true;
    submit.textContent = "Checking your account...";

    function finish(text) {
        submit.disabled = false;
        submit.textContent = "Sign in";
        if (text) {
            toast(text);
        }
    }

    const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: email,
        password: password
    });

    if (error) {
        finish("Login failed. Please check your email or username and your password.");
        return;
    }

    const { data: profile, error: profileError } = await supabaseClient
        .from("profiles")
        .select("*") // * rather than a column list: can_moderate exists only after the 20261211 migration
        .eq("id", data.user.id)
        .single();

    if (profileError || !profile) {
        await supabaseClient.auth.signOut({ scope: "local" });
        finish("Your school profile could not be found. Please contact your administrator.");
        return;
    }

    if (profile.role !== selectedRole) {
        await supabaseClient.auth.signOut({ scope: "local" });
        const actual = profile.role === "teacher" ? "Teacher" : "Student";
        finish("This is a " + actual.toLowerCase() + " account. Go back and choose " + actual + ".");
        return;
    }

    if (!await openPortal(data.user.id, profile)) {
        await supabaseClient.auth.signOut({ scope: "local" });
        finish("Could not check your user agreement. Check your connection and sign in again.");
        return;
    }
    finish("");
});

// Shows (or clears, with an empty message) the error under a sign-in field and marks the field invalid for screen readers.
function setFieldError(input, text) {
    document.getElementById(input.id + "-error").textContent = text;
    if (text) {
        input.setAttribute("aria-invalid", "true");
    } else {
        input.removeAttribute("aria-invalid");
    }
}

// Checks the sign-in fields before contacting Supabase. Returns true when both are filled in correctly.
function validateLoginFields() {
    const email = document.getElementById("email");
    const password = document.getElementById("password");
    const value = email.value.trim();
    const emailText = !value
        ? "Enter your school email or username."
        : value.indexOf("@") !== -1
            ? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? "" : "Enter a valid email, like name@school.edu.")
            : (isValidUsername(value.toLowerCase()) ? "" : "Usernames use letters, numbers, dots and underscores (3 to 30).");
    const passwordText = password.value ? "" : "Enter your password.";

    setFieldError(email, emailText);
    setFieldError(password, passwordText);

    if (emailText || passwordText) {
        (emailText ? email : password).focus();
        return false;
    }
    return true;
}

// Clears a field's error as soon as the user edits it.
["email", "password"].forEach(function (id) {
    document.getElementById(id).addEventListener("input", function (event) {
        setFieldError(event.target, "");
    });
});

// Show/hide password button inside the password field.
document.getElementById("password-toggle").addEventListener("click", function () {
    const input = document.getElementById("password");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    this.setAttribute("aria-pressed", String(show));
    this.setAttribute("aria-label", show ? "Hide password" : "Show password");
});

// Returns the sign-in form to its first state: empty, no errors, password hidden.
function resetLoginForm() {
    document.getElementById("login-form").reset();
    ["email", "password"].forEach(function (id) {
        setFieldError(document.getElementById(id), "");
    });
    const toggle = document.getElementById("password-toggle");
    document.getElementById("password").type = "password";
    toggle.setAttribute("aria-pressed", "false");
    toggle.setAttribute("aria-label", "Show password");
}
