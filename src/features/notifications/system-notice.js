// system-notice.js: sending a system notice to everyone, teachers, students or people picked by name (administrators).
// The accounts are adminUsers, loaded by the User Management page (users.js), where the dialog opens.

// What tells people with the same name apart, e.g. "Student · Grade 7 - Rizal · ID 2026-0001".
function noticePersonDetail(u) {
    return [
        u.is_admin ? "Administrator" : u.role === "teacher" ? "Teacher" : "Student",
        u.role === "student" ? u.section : u.title,
        u.role === "student" && u.student_id ? "ID " + u.student_id : userLogin(u)
    ].filter(Boolean).join(" · ");
}

// Name tags in box, one for each chosen account; pressing a tag calls drop(account). The focus then goes to the next tag,
// or to rest when none is left. Returns the function that draws them.
function noticeTags(box, rest, drop) {
    let people = [];
    box.addEventListener("click", function (event) {
        const at = Array.from(box.children).indexOf(event.target.closest("button"));
        if (at !== -1) {
            drop(people[at]);
            (box.children[at] || box.lastElementChild || rest).focus();
        }
    });
    return function (accounts) {
        people = accounts;
        box.innerHTML = people.map(function (u) {
            const group = u.role === "student" ? u.section : u.title;
            return `<button type="button" class="ghost" title="${safeAttr(u.full_name + " · " + noticePersonDetail(u))}"><span>${safe(u.full_name)}${group ? ` <small>${safe(group)}</small>` : ""}</span><span class="sr-only">, remove</span>${classIcon("x")}</button>`;
        }).join("");
    };
}

// Search the accounts by name and tick any number of them. Resolves to the chosen accounts, or to null when cancelled.
// Each account is drawn once and searching only hides rows, so nobody is listed twice and ticks stay in place.
function pickNoticePeople(accounts, chosen) {
    return new Promise(function (resolve) {
        const picked = new Set(chosen);
        let result = null;
        const dialog = openAppDialog("Choose recipients", `
            <form class="app-dialog-form people-picker" novalidate>
                <label class="search-field">${classIcon("search")}<input type="search" name="find" placeholder="Search by name" aria-label="Search recipients by name" autocomplete="off"></label>
                <fieldset class="check-list">
                    <legend><span role="status"></span></legend>
                    <div class="pick-list">${accounts.map(function (u) {
                        return `<label><input type="checkbox"${picked.has(u) ? " checked" : ""}> <span>${safe(u.full_name)}<small class="hint">${safe(noticePersonDetail(u))}</small></span></label>`;
                    }).join("")}<p class="empty" hidden></p></div>
                </fieldset>
                <div>
                    <div class="panel-head"><strong id="picked-count" role="status"></strong><button type="button" class="ghost" data-clear>Clear selection</button></div>
                    <div class="people-tags" role="group" aria-labelledby="picked-count"></div>
                </div>
                <div class="app-dialog-actions">
                    <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                    <button type="button" data-confirm>Confirm selection</button>
                </div>
            </form>`);
        const form = dialog.querySelector("form");
        const find = form.elements.find;
        const list = form.querySelector(".pick-list");
        const boxes = Array.from(list.querySelectorAll("input"));
        const tagBox = form.querySelector(".people-tags");
        const drawTags = noticeTags(tagBox, find, function (u) {
            picked.delete(u);
            boxes[accounts.indexOf(u)].checked = false;
            drawPicked();
        });

        function drawPicked() {
            drawTags(Array.from(picked));
            form.querySelector("#picked-count").textContent = "Selected recipients (" + picked.size + ")";
            form.querySelector("[data-clear]").disabled = !picked.size;
        }

        function search() {
            let found = 0;
            accounts.forEach(function (u, i) {
                const match = matchesWords(u.full_name, find.value);
                boxes[i].closest("label").hidden = !match;
                found += match;
            });
            const none = list.querySelector(".empty");
            none.hidden = found > 0;
            none.textContent = "No one named \"" + find.value.trim() + "\" was found. Check the spelling, or type only part of the name.";
            form.querySelector("legend span").textContent = found === accounts.length ? found + " people" : found + " of " + accounts.length + " people match";
            list.scrollTop = 0;
        }

        find.addEventListener("input", search);
        list.addEventListener("change", function (event) {
            const u = accounts[boxes.indexOf(event.target)];
            picked[event.target.checked ? "add" : "delete"](u);
            drawPicked();
            if (event.target.checked) {
                tagBox.scrollTop = tagBox.scrollHeight;  // show the name just added
            }
        });
        form.querySelector("[data-clear]").addEventListener("click", function () {
            picked.clear();
            boxes.forEach(function (box) { box.checked = false; });
            drawPicked();
            find.focus();
        });
        form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
        form.querySelector("[data-confirm]").addEventListener("click", function () {
            result = Array.from(picked);
            dialog.close();
        });
        form.addEventListener("submit", function (event) { event.preventDefault(); });  // Enter in the search confirms nothing
        dialog.addEventListener("close", function () { resolve(result); });
        drawPicked();
        search();
    });
}

async function openBroadcastDialog() {
    if (!adminUsers) {  // still loading, or it failed
        const button = document.querySelector('[data-admin-act="broadcast"]');
        setBusy(button, true, "Loading...");
        await loadUsers();
        setBusy(button, false);
        if (currentPage !== "users") {
            return;
        }
        button.focus();
        if (!adminUsers) {
            toast("Could not load the accounts. Check your connection and try again.");
            return;
        }
    }
    const accounts = adminUsers.slice().sort(function (a, b) { return a.full_name.localeCompare(b.full_name); });
    let chosen = [];                   // the accounts picked for "Specific people"
    let attempt = { key: "", id: "" };  // the last notice sent and its id
    const dialog = openAppDialog("Send a system notice", `
        <form class="app-dialog-form" novalidate>
            <label>Send to
                <select name="audience">
                    <option value="all">Everyone</option>
                    <option value="teacher">Teachers only</option>
                    <option value="student">Students only</option>
                    <option value="person">Specific people</option>
                </select>
            </label>
            <div class="notice-people" hidden>
                <div class="people-tags" role="group" aria-label="Selected recipients"></div>
                <button type="button" class="ghost" data-pick>${classIcon("users")}<span></span></button>
            </div>
            <p class="hint" role="status" data-total></p>
            <label>Title <input type="text" name="title" maxlength="120" required></label>
            <label>Message <textarea name="message" rows="4" maxlength="1000" required></textarea></label>
            <p class="hint">Appears in each person's notifications. Never include passwords or other private details.</p>
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">Send notice</button>
            </div>
        </form>`);
    const form = dialog.querySelector("form");
    const error = form.querySelector(".field-error");
    const pick = form.querySelector("[data-pick]");
    const drawTags = noticeTags(form.querySelector(".people-tags"), pick, function (u) {
        chosen = chosen.filter(function (c) { return c !== u; });
        show();
    });

    function recipientCount() {
        const to = form.audience.value;
        return to === "person" ? chosen.length : accounts.filter(function (u) { return to === "all" || u.role === to; }).length;
    }

    function show() {
        const n = recipientCount();
        form.querySelector(".notice-people").hidden = form.audience.value !== "person";
        drawTags(chosen);
        pick.querySelector("span").textContent = chosen.length ? "Change people" : "Choose people";
        form.querySelector("[data-total]").textContent = "Goes to " + (n === 0 ? "no one yet." : n === 1 ? "1 person." : n + " people.");
        error.textContent = "";
    }

    show();
    form.audience.addEventListener("change", show);
    pick.addEventListener("click", async function () {
        const people = await pickNoticePeople(accounts, chosen);
        if (people) {
            chosen = people;
            show();
        }
    });
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const to = form.audience.value;
        const n = recipientCount();
        const missing = [form.title, form.message].find(function (field) { return !field.value.trim(); });
        if (to === "person" && !n) {
            error.textContent = "Choose at least one person to send this to.";
            pick.focus();
            return;
        }
        if (missing) {
            error.textContent = "Enter a title and a message.";
            missing.focus();
            return;
        }
        error.textContent = "";
        const who = { all: "everyone (" + n + " people)", teacher: "all " + n + " teachers", student: "all " + n + " students", person: n + " selected recipients" }[to];
        if (n > 1 && !await askConfirm("You are about to send this notice to " + who + ". Continue?")) {
            return;
        }
        const notice = {
            p_title: form.title.value, p_message: form.message.value, p_audience: to,
            p_users: to === "person" ? chosen.map(function (u) { return u.id; }) : null
        };
        // Trying the same notice again keeps its id: if the first try did arrive, the database does not deliver it twice.
        const key = JSON.stringify(notice);
        if (key !== attempt.key) {
            attempt = { key: key, id: crypto.randomUUID() };
        }
        const submit = form.querySelector('button[type="submit"]');
        setBusy(submit, true, "Sending...");
        const { data, error: sendError } = await supabaseClient.rpc("admin_broadcast", Object.assign({ p_id: attempt.id }, notice));
        setBusy(submit, false);
        if (sendError) {
            error.textContent = /^(22023|P0002|42501)$/.test(sendError.code) ? sendError.message : "Could not send the notice. Check your connection and try again.";
            if (!dialog.open) {
                toast(error.textContent);  // closed while it was sending
            }
            return;
        }
        dialog.close();
        const gone = notice.p_users ? notice.p_users.length - data : 0;
        toast("Notice sent to " + data + (data === 1 ? " person." : " people.") + (gone ? " Chosen accounts that no longer exist: " + gone + "." : ""), gone ? "warning" : "success");
    });
}
