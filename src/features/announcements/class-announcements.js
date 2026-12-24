// class-announcements.js: the announcements panel of a class or subject.

// ======================================================================
// 6. Announcements
// ======================================================================
// Loads the open class's announcements, pinned first, newest next.
async function loadClassAnnouncements() {
    const cls = openClass;
    const box = document.getElementById("cw-ann-list");

    if (!box) {
        return;
    }

    const { data, error } = await supabaseClient
        .from("announcements")
        .select("*")
        .eq("class_id", cls.id)
        .order("pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(20);

    const list = document.getElementById("cw-ann-list");
    if (openClass !== cls || !list) {
        return;
    }

    list.setAttribute("aria-busy", "false");

    if (error) {
        list.innerHTML = classState("error", "news", "Could not load announcements", "Check your connection and try again.",
            `<button type="button" class="ghost" data-cw-ann-retry>Try again</button>`);
        return;
    }

    if (!data.length) {
        list.innerHTML = classState("empty", "news", "No announcements yet",
            classAccess.post ? "Use Add to post an update for this class." : "Updates for this class will appear here.", "");
        return;
    }

    classAnnRows = data;
    list.innerHTML = data.map(function (row) {
        const canRemove = row.created_by === currentUserId || currentRole === "teacher";
        return `
            <article class="cw-ann${row.pinned ? " pinned" : ""}" data-ann="${safeAttr(row.id)}">
                <div class="cw-ann-top">
                    <span class="cw-ann-icon">${classIcon(row.pinned ? "pin" : "news")}</span>
                    <div>
                        <h4>${safe(row.title)}</h4>
                        <span class="hint">${postedAt(row.created_at)}${row.author_name ? " · " + safe(row.author_name) : ""}${row.subject_id && subjectName(row.subject_id) ? " · " + safe(subjectName(row.subject_id)) : ""}</span>
                    </div>
                    ${annEditButton(row)}
                    ${canRemove ? `<button type="button" class="icon-btn remove" data-cw-ann-del="${safeAttr(row.id)}" data-group="${safeAttr(row.post_group)}" aria-label="Remove announcement ${safeAttr(row.title)}" title="Remove">${classIcon("trash")}</button>` : ""}
                </div>
                ${row.pinned || isNewPost(row.created_at) ? `<p class="feed-top">${pinTag(row)}${newTag(row)}</p>` : ""}
                ${captionHtml(row.body)}
                ${postFilesHtml(row.attachments)}
            </article>
        `;
    }).join("");
    loadPostFiles(list);
}

// Teachers may edit any post here, students their own (the announcements UPDATE policies).
function annEditButton(row) {
    return canPost("class") && (currentRole === "teacher" || row.created_by === currentUserId)
        ? `<button type="button" class="ghost" data-cw-ann-edit="${safeAttr(row.id)}" aria-label="Edit announcement ${safeAttr(row.title)}">Edit</button>`
        : "";
}

// Reloads whichever announcements panel is on screen: the subject's or the class's.
function reloadAnnouncements() {
    if (openSubject) {
        loadSubjectAnnouncements();
    } else {
        loadClassAnnouncements();
    }
}
