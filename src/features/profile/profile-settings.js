// profile-settings.js: changing the profile picture, name, username and password (Settings page).

const ID_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ID_PHOTO_PLACEHOLDER = `<svg class="ico" aria-hidden="true"><use href="#i-student"/></svg><span>No picture yet</span>`;

// Shows the user's profile picture in Settings; the main button reads Upload or Replace.
async function drawIdPhoto() {
    const urls = await idPhotoUrls([currentUserId]);
    const box = document.getElementById("id-photo-preview");
    if (!box) {
        return;
    }
    const url = urls[currentUserId];
    box.innerHTML = url ? `<img src="${safe(url)}" alt="Your profile picture">` : ID_PHOTO_PLACEHOLDER;
    document.getElementById("id-photo-choose").textContent = url ? "Replace" : "Upload";
    document.getElementById("id-photo-remove").hidden = !url;
}

// Disables the profile picture buttons while a change is saving.
function busyIdPhoto(busy) {
    ["id-photo-choose", "id-photo-remove"].forEach(function (id) {
        const button = document.getElementById(id);
        if (button) {
            button.disabled = busy;
        }
    });
}

// Uploads (or replaces) the user's profile picture, shrunk first so phone photos fit the bucket's 2 MB limit.
async function uploadIdPhoto() {
    const input = this;
    const file = input.files[0];
    input.value = "";
    if (!file) {
        return;
    }
    if (!ID_PHOTO_TYPES.includes(file.type)) {
        showStatus("id-photo-status", "Please choose a JPG, PNG or WebP image.", true);
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        showStatus("id-photo-status", "That picture is over 10 MB. Please choose a smaller one.", true);
        return;
    }

    busyIdPhoto(true);
    showStatus("id-photo-status", "Uploading...", false);
    let blob;
    try {
        blob = await shrinkImage(file);
    } catch (problem) {
        busyIdPhoto(false);
        showStatus("id-photo-status", problem.message, true);
        return;
    }
    const { error } = await supabaseClient.storage.from(ID_PHOTO_BUCKET)
        .upload(idPhotoPath(currentUserId), blob, { upsert: true, contentType: blob.type, cacheControl: "60" });
    busyIdPhoto(false);
    if (error) {
        showStatus("id-photo-status", "Could not upload the picture. Please try again.", true);
        return;
    }
    showStatus("id-photo-status", "Profile picture saved.", false);
    drawIdPhoto();
    showAvatarPhoto();
}

// Deletes the user's profile picture after confirming.
async function removeIdPhoto() {
    if (!await askConfirm("Remove your profile picture?")) {
        return;
    }
    busyIdPhoto(true);
    const { data, error } = await supabaseClient.storage.from(ID_PHOTO_BUCKET).remove([idPhotoPath(currentUserId)]);
    busyIdPhoto(false);
    if (error || !data || !data.length) {
        showStatus("id-photo-status", "Could not remove the picture. Please try again.", true);
        return;
    }
    showStatus("id-photo-status", "Profile picture removed.", false);
    fillUserChip(currentProfile);
    drawIdPhoto();
}

// Saves a new display name to the user's profile.
async function saveName(event) {
    event.preventDefault();

    const name = field("set-name");

    const { error } = await supabaseClient
        .from("profiles")
        .update({ full_name: name })
        .eq("id", currentUserId);

    if (error) {
        showStatus("name-status", "Could not save your name. Please try again.", true);
        return;
    }

    currentProfile.full_name = name;
    fillUserChip(currentProfile);
    showStatus("name-status", "Name updated.", false);
}

// Changes the username on the server (manage-students "rename"), which checks the format and that nobody has it,
// and moves the sign-in for username accounts. Classes, posts and records use the account id, so nothing else changes.
async function saveUsername(event) {
    event.preventDefault();
    const value = field("set-username").toLowerCase();
    if (!isValidUsername(value)) {
        showStatus("username-status", "Use 3 to 30 lowercase letters, numbers, dots or underscores, starting with a letter or number.", true);
        return;
    }
    if (value === String(currentProfile.Username || "").toLowerCase()) {
        showStatus("username-status", "That is already your username.", false);
        return;
    }
    const button = event.target.querySelector("button");
    button.disabled = true;
    let result;
    try {
        result = await callStudentService({ action: "rename", username: value });
    } catch (error) {
        showStatus("username-status", error.message, true);
        return;
    } finally {
        button.disabled = false;
    }
    currentProfile.Username = result.username;
    document.getElementById("set-username").value = result.username;
    showStatus("username-status", result.login_by_username
        ? "Username saved. Sign in with " + result.username + " from now on."
        : "Username saved.", false);
}

// Whether a password is the signed-in user's own. Signs in on a separate connection that is never saved, so the
// session in use stays as it is. Returns "" when it is right, otherwise what to tell the user.
async function currentPasswordProblem(password) {
    const { data } = await supabaseClient.auth.getUser();
    if (!data || !data.user) {
        return "Could not check your current password. Check your connection and try again.";
    }
    const checker = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "password-check" }
    });
    const { error } = await checker.auth.signInWithPassword({ email: data.user.email, password: password });
    if (!error) {
        checker.auth.signOut({ scope: "local" });
        return "";
    }
    return error.status === 400 ? "Your current password is not correct."
        : error.status === 429 ? "Too many tries. Wait a few minutes, then try again."
        : "Could not check your current password. Check your connection and try again.";
}

// Changes the password once the current one is right and the new one is entered the same way twice.
async function savePassword(event) {
    event.preventDefault();

    const current = document.getElementById("set-current").value;
    const first = document.getElementById("set-pass").value;
    const second = document.getElementById("set-pass2").value;
    const problem = !current ? ["set-current", "Enter your current password."]
        : first.length < 8 || !/[A-Za-z]/.test(first) || !/\d/.test(first) ? ["set-pass", "Use at least 8 characters, with a letter and a number, for the new password."]
        : first === current ? ["set-pass", "Choose a new password that is different from the current one."]
        : first !== second ? ["set-pass2", "The new password and its confirmation do not match."] : null;
    if (problem) {
        showStatus("pass-status", problem[1], true);
        document.getElementById(problem[0]).focus();
        return;
    }

    const button = event.target.querySelector("button");
    button.disabled = true;
    showStatus("pass-status", "Checking...", false);
    const wrong = await currentPasswordProblem(current);
    const { error } = wrong ? { error: { message: wrong } } : await supabaseClient.auth.updateUser({ password: first });
    button.disabled = false;
    if (!document.getElementById("pass-status")) {
        return;  // left the page meanwhile
    }

    if (error) {
        showStatus("pass-status", error.message, true);
        return;
    }

    document.getElementById("password-form").reset();
    showStatus("pass-status", "Password changed.", false);
}
