// post-files.js: images and files on posts (announcements, assignments and schedule changes). They sit in the private
// post-files bucket under the uploader's id; a link works only for someone who can read a post that lists the file.

// Keep the types and the size in step with the post-files bucket (20261225 migration), which refuses anything else.
// By file extension: browsers name the type of a CSV or Office file differently from one computer to the next.
const POST_FILE_TYPES = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
    pdf: "application/pdf", txt: "text/plain", csv: "text/csv",
    doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
};
const POST_FILE_MAX = 10 * 1024 * 1024;
const POST_FILE_LIMIT = 10;

function postFileType(name) {
    return POST_FILE_TYPES[(name.split(".").pop() || "").toLowerCase()];
}

function fileSizeLabel(bytes) {
    return bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1024 / 1024).toFixed(1) + " MB";
}

// The images and files part of a post form, drawn into box. existing: what an edited post already has.
// upload() sends the new ones and resolves to the whole list for the post's attachments column.
// shortcut: files of a deleted post stay in the bucket, where only their uploader can open them; clean up with a job if storage fills.
function postFilePicker(box, existing) {
    const files = (existing || []).slice();  // stored files, and { file } for the ones not uploaded yet
    box.innerHTML = `
        <label>Images and files <input type="file" multiple accept="${Object.keys(POST_FILE_TYPES).map(function (ext) { return "." + ext; }).join(",")}"></label>
        <p class="hint">Up to ${POST_FILE_LIMIT} files of 10 MB each: photos, PDF, Word, Excel, PowerPoint, CSV or text.</p>
        <p class="field-error" role="alert"></p>
        <ul class="file-list"></ul>`;
    const list = box.querySelector(".file-list");
    const error = box.querySelector(".field-error");

    const draw = function () {
        list.innerHTML = files.map(function (item, i) {
            const name = item.name || item.file.name;
            return `<li>${classIcon(/^image\//.test(postFileType(name)) ? "image" : "clip")}<span>${safe(name)}</span>
                <small>${fileSizeLabel(item.size || item.file.size)}</small>
                <button type="button" class="icon-btn remove" data-file-drop="${i}" aria-label="Remove ${safeAttr(name)}">${classIcon("x")}</button></li>`;
        }).join("");
    };
    box.addEventListener("change", function (event) {
        const problems = [];
        Array.from(event.target.files).forEach(function (file) {
            if (!postFileType(file.name)) {
                problems.push(file.name + " is not a supported type.");
            } else if (file.size > POST_FILE_MAX) {
                problems.push(file.name + " is larger than 10 MB.");
            } else if (!file.size) {
                problems.push(file.name + " is empty.");
            } else if (files.length >= POST_FILE_LIMIT) {
                problems.push(file.name + " was left out: a post can have up to " + POST_FILE_LIMIT + " files.");
            } else {
                files.push({ file: file });
            }
        });
        event.target.value = "";
        error.textContent = problems.join(" ");
        draw();
    });
    box.addEventListener("click", function (event) {
        const drop = event.target.closest("[data-file-drop]");
        if (drop) {
            files.splice(Number(drop.dataset.fileDrop), 1);
            draw();
            box.querySelector("input").focus();
        }
    });
    draw();

    return {
        upload: async function () {
            for (let i = 0; i < files.length; i++) {
                if (files[i].file) {
                    files[i] = await uploadPostFile(files[i].file);  // kept, so trying again does not send it twice
                }
            }
            return files;
        }
    };
}

// Photos are shrunk first (which also drops their location data); a GIF would lose its animation, so it goes as it is.
async function uploadPostFile(file) {
    const type = postFileType(file.name);
    const photo = /^image\/(jpeg|png|webp)$/.test(type);
    // The upload is checked against the type of the blob itself, not the one the browser guessed for the file.
    const body = photo ? await shrinkImage(file, 2000) : new Blob([file], { type: type });
    const sentType = photo ? "image/jpeg" : type;
    const path = currentUserId + "/" + crypto.randomUUID() + "." + (photo ? "jpg" : file.name.split(".").pop().toLowerCase());
    const { error } = await supabaseClient.storage.from("post-files").upload(path, body, { contentType: sentType });
    if (error) {
        throw new Error("Could not upload " + file.name + ". The post was not saved. Please try again.");
    }
    return { path: path, name: file.name.slice(-200), type: sentType, size: body.size };
}

// A post's images, then its other files. loadPostFiles(box) fills in the links once this is on the page.
function postFilesHtml(files) {
    const isImage = function (f) { return /^image\//.test(f.type); };
    const images = (files || []).filter(isImage);
    const others = (files || []).filter(function (f) { return !isImage(f); });
    return (images.length ? `<div class="post-images${images.length > 1 ? " is-grid" : ""}">${images.map(function (f) {
        return `<button type="button" class="post-image" data-photo-full aria-label="Open image ${safeAttr(f.name)}"><img data-post-file="${safeAttr(f.path)}" alt="${safeAttr(f.name)}"></button>`;
    }).join("")}</div>` : "") + (others.length ? `<ul class="file-list">${others.map(function (f) {
        return `<li><a data-post-file="${safeAttr(f.path)}" data-name="${safeAttr(f.name)}">${classIcon("clip")}<span>${safe(f.name)}</span><small>${fileSizeLabel(f.size)}</small></a></li>`;
    }).join("")}</ul>` : "");
}

async function loadPostFiles(box) {
    const waiting = Array.from(box.querySelectorAll("[data-post-file]"));
    if (!waiting.length) {
        return;
    }
    const urls = await signedPhotoUrls("post-files", waiting.map(function (el) { return el.dataset.postFile; }));
    waiting.forEach(function (el) {
        const url = urls[el.dataset.postFile];
        if (!url) {
            el.closest("button, a").classList.add("is-missing");
        } else if (el.tagName === "IMG") {
            el.src = url;
        } else {
            el.href = url + "&download=" + encodeURIComponent(el.dataset.name);
        }
    });
}

// A caption: its first lines, with See more when there is more.
function captionHtml(text) {
    const long = String(text || "").length > 240 || String(text || "").split("\n").length > 4;
    return `<p class="caption${long ? " is-clamped" : ""}">${safe(text)}</p>` +
        (long ? `<button type="button" class="btn-link caption-more" data-caption-more aria-expanded="false">See more</button>` : "");
}

document.addEventListener("click", function (event) {
    const more = event.target.closest("[data-caption-more]");
    if (more) {
        const open = more.previousElementSibling.classList.toggle("is-clamped") === false;
        more.textContent = open ? "See less" : "See more";
        more.setAttribute("aria-expanded", String(open));
    }
});
