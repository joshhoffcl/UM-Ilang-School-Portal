// photos.js: shared photo helpers (used by Lost and Found, Reports and profile pictures). Photos are shrunk in the browser,
// uploaded to Supabase Storage, and shown through short-lived signed links.

// Resizes an image so its longest side is at most 1280px (or longest) and returns it as a JPEG blob (smaller uploads).
function shrinkImage(file, longest) {
    return new Promise(function (resolve, reject) {
        const image = new Image();
        const url = URL.createObjectURL(file);

        image.onload = function () {
            const scale = Math.min(1, (longest || 1280) / Math.max(image.width, image.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(image.width * scale);
            canvas.height = Math.round(image.height * scale);
            const context = canvas.getContext("2d");
            context.fillStyle = "#fff";  // JPEG has no transparency; without this, see-through areas turn black
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);

            canvas.toBlob(function (blob) {
                if (blob) {
                    resolve(blob);
                } else {
                    reject(new Error("Could not process the photo."));
                }
            }, "image/jpeg", 0.82);
        };

        image.onerror = function () {
            URL.revokeObjectURL(url);
            reject(new Error("That file is not a photo this browser can read. Try a JPG or PNG."));
        };

        image.src = url;
    });
}

// Shrinks a photo and uploads it to a storage bucket under a random name. Returns the stored path.
async function uploadPhoto(bucket, file) {
    const blob = await shrinkImage(file);
    const path = crypto.randomUUID() + ".jpg";

    const { error } = await supabaseClient.storage.from(bucket).upload(path, blob, {
        contentType: "image/jpeg"
    });

    if (error) {
        throw new Error("Could not upload the photo. Please try again.");
    }

    return path;
}

// Turns stored photo paths into temporary signed links (buckets are private). Returns { path: url }.
async function signedPhotoUrls(bucket, paths) {
    const clean = paths.filter(Boolean);
    const urls = {};

    if (clean.length === 0) {
        return urls;
    }

    const { data } = await supabaseClient.storage.from(bucket).createSignedUrls(clean, 3600);

    (data || []).forEach(function (item) {
        if (item.signedUrl) {
            urls[item.path] = item.signedUrl;
        }
    });

    return dropExpiredLinks(urls);
}

// Thumbnail that opens the full photo in a new tab. big makes it larger.
function photoThumb(url, big) {
    if (!url) {
        return "";
    }

    return `<a href="${url}" target="_blank" rel="noopener"><img class="thumb${big ? " big" : ""}" src="${url}" alt="Photo"></a>`;
}

// Shows a photo at full size over the page. Any button with data-photo-full opens the image inside it.
document.addEventListener("click", function (event) {
    const button = event.target.closest("[data-photo-full]");
    const image = button && button.querySelector("img");
    if (image && image.src) {
        openAppDialog(image.alt || "Photo", `<img class="photo-full" src="${safeAttr(image.src)}" alt="${safeAttr(image.alt)}">`, "lg").classList.add("is-photo");
    }
});

// Photo links stop working after an hour. Shortly before that each one reads as empty, so a page redrawn later
// never requests a dead link. Checked on use, not with a timer, because timers can pause while a laptop sleeps.
function dropExpiredLinks(urls) {
    const until = Date.now() + 55 * 60 * 1000;
    Object.keys(urls).forEach(function (key) {
        const url = urls[key];
        Object.defineProperty(urls, key, { get: function () { return Date.now() < until ? url : ""; } });
    });
    return urls;
}
