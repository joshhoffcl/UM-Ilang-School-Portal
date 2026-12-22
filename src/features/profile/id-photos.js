// id-photos.js: profile picture links and the signed-in user's name and picture in the top bar.

// Profile pictures live at id-photos/<user id>/id (private bucket; any signed-in user may view).
const ID_PHOTO_BUCKET = "id-photos";
function idPhotoPath(userId) {
    return userId + "/id";
}

// One-hour links to the profile pictures of these users, keyed by user id. Users without a picture are left out.
async function idPhotoUrls(userIds) {
    if (!userIds.length) {
        return {};
    }
    const { data } = await supabaseClient.storage.from(ID_PHOTO_BUCKET).createSignedUrls(userIds.map(idPhotoPath), 3600);
    const urls = {};
    (data || []).forEach(function (item) {
        if (item.signedUrl && !item.error && item.path) {
            urls[item.path.split("/")[0]] = item.signedUrl;
        }
    });
    return dropExpiredLinks(urls);
}

// Puts the user's profile picture in the header avatar, or keeps the initials when there is none.
async function showAvatarPhoto() {
    const userId = currentUserId;
    const urls = await idPhotoUrls([userId]);
    const avatar = document.getElementById("user-avatar");
    if (urls[userId] && userId === currentUserId) {
        avatar.innerHTML = `<img src="${safe(urls[userId])}" alt="">`;
    }
}

// Shows the signed-in user's name, initials and role in the header.
function fillUserChip(profile) {
    const name = profile.full_name || "Member";
    const initials = name.trim().split(/\s+/).slice(0, 2).map(function (part) {
        return part.charAt(0).toUpperCase();
    }).join("") || "?";

    document.getElementById("user-avatar").textContent = initials;
    showAvatarPhoto();
    document.getElementById("user-name").textContent = name;
    // Account role first, then the school title or position the administrator gave (never instead of the role).
    const role = profile.is_admin ? "Administrator" : profile.role === "teacher" ? "Teacher" : "Student";
    const extra = profile.title || (profile.role === "student" ? profile.section : "");
    document.getElementById("user-role").textContent = role + (extra ? " · " + extra : "");
}
