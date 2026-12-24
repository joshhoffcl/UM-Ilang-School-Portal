// schedule-categories.js: the kinds of class schedule (Regular, Shortened, ...), which one is in use, and downloads.
// Exactly one category is in use at a time (the active_schedules database view): it decides the Campus Map, room
// availability, My Schedule and the dashboard. Only administrators manage categories; the database checks it.

let schedCategories = [];

// Loads the categories and refills the pickers on the Class Schedules page, keeping what was chosen.
async function loadScheduleCategories() {
    const { data, error } = await supabaseClient.from("schedule_categories").select("*").order("created_at").order("id");
    if (error) {
        toast("Could not load the schedule categories. Check your connection and refresh the page.");
        return;
    }
    schedCategories = data;
    ["sch-category", "sched-category"].forEach(function (id) {
        const pick = document.getElementById(id);
        if (pick) {
            pick.innerHTML = categoryOptions(pick.value);
        }
    });
}

function activeCategory() {
    return schedCategories.find(function (c) { return c.is_active; }) || { id: "", name: "" };
}

// Options for a category picker: the chosen one, or the one in use when nothing was chosen yet.
function categoryOptions(chosen) {
    const keep = schedCategories.some(function (c) { return c.id === chosen; }) ? chosen : activeCategory().id;
    return schedCategories.map(function (c) {
        return `<option value="${c.id}"${c.id === keep ? " selected" : ""}>${safe(c.name)}${c.is_active ? " (in use)" : ""}</option>`;
    }).join("");
}

// Administrators: add, rename, remove, and choose the category in use.
function openCategoryManager() {
    const dialog = openAppDialog("Manage Schedule Categories", `
        <p class="hint">One category is in use at a time. It sets the Campus Map, room availability, My Schedule and the dashboard.</p>
        <ul class="category-list"></ul>
        <form class="category-add">
            <label>New category <input type="text" name="name" maxlength="60" required></label>
            <button type="submit">Add category</button>
        </form>
        <p class="status" role="status"></p>`, "lg");
    const list = dialog.querySelector(".category-list");
    const status = dialog.querySelector(".status");
    const say = function (text, bad) {
        status.textContent = text;
        status.className = "status " + (bad ? "bad" : "good");
    };
    const draw = function () {
        list.innerHTML = schedCategories.map(function (c) {
            return `<li data-category="${c.id}">
                <input type="text" value="${safeAttr(c.name)}" maxlength="60" aria-label="Name of ${safeAttr(c.name)}">
                <button type="button" class="ghost" data-do="rename">Save name</button>
                ${c.is_active ? `<span class="badge approved">In use</span>` : `
                <button type="button" class="ghost" data-do="use">Use this schedule</button>
                <button type="button" class="icon-btn remove" data-do="remove" aria-label="Remove ${safeAttr(c.name)}" title="Remove">${classIcon("trash")}</button>`}
            </li>`;
        }).join("");
    };
    // Runs one change, says how it went, then redraws everything that shows categories.
    const change = async function (request, done) {
        const { error } = await request;
        if (error) {
            say(error.code === "23505" ? "There is already a category with that name."
                : error.code === "23503" ? "That category still has schedules. Remove them first."
                : error.code === "42501" ? "Only administrators can manage schedule categories."
                : "Could not save the change. Please try again.", true);
            return false;
        }
        await loadScheduleCategories();
        draw();
        loadSchedules();
        say(done);
        return true;
    };
    draw();

    dialog.querySelector(".category-add").addEventListener("submit", async function (event) {
        event.preventDefault();
        const box = event.target.elements.name;
        const name = box.value.trim();
        if (name && await change(supabaseClient.from("schedule_categories").insert({ name: name }), name + " added.")) {
            box.value = "";
        }
    });
    list.addEventListener("click", async function (event) {
        const button = event.target.closest("[data-do]");
        if (!button) {
            return;
        }
        const row = button.closest("[data-category]");
        const item = schedCategories.find(function (c) { return c.id === row.dataset.category; });
        const table = supabaseClient.from("schedule_categories");
        if (button.dataset.do === "rename") {
            const name = row.querySelector("input").value.trim();
            if (!name) {
                say("Type a name first.", true);
            } else if (name !== item.name) {
                await change(table.update({ name: name }).eq("id", item.id), "Name saved.");
            }
        } else if (button.dataset.do === "use") {
            if (await askConfirm(`Use "${item.name}" now? It replaces "${activeCategory().name}" everywhere, and everyone gets a notification.`)) {
                await change(supabaseClient.rpc("activate_schedule_category", { p_id: item.id }), item.name + " is now in use.");
            }
        } else if (await askConfirm(`Remove "${item.name}"?`)) {
            await change(table.delete().eq("id", item.id), item.name + " removed.");
        }
    });
}

// Downloads one category, or one section's or teacher's schedule in it. Teachers get their own classes, as on the page.
function openScheduleDownload() {
    const admin = Boolean(currentProfile && currentProfile.is_admin);
    const group = function (label, key, rows) {
        const names = Array.from(new Set(rows.map(function (r) { return r[key]; }).filter(Boolean))).sort();
        return `<optgroup label="${label}">${names.map(function (n) {
            return `<option value="${safeAttr(key + ":" + n)}">${safe(n)}</option>`;
        }).join("")}</optgroup>`;
    };
    const load = async function (category) {
        const { data, error } = await supabaseClient.from("schedules").select("*, rooms(name, building)").eq("category_id", category);
        if (error) {
            throw new ExportError("Could not load the schedules. Check your connection and try again.");
        }
        return admin ? data : data.filter(isOwnClass);
    };

    const dialog = reportDialog("Download schedules", `
        <label>Category <select name="category">${categoryOptions(document.getElementById("sched-category").value)}</select></label>
        <label>Schedule <select name="schedule"></select></label>`, {
        formats: ["csv", "sheets"],
        validate: function () { return ""; },
        run: async function (form) {
            const category = schedCategories.find(function (c) { return c.id === form.elements.category.value; }).name;
            const [key, ...rest] = form.elements.schedule.value.split(":");
            const only = rest.join(":");
            const rows = (await load(form.elements.category.value)).filter(function (r) { return !key || r[key] === only; }).sort(bySchoolDay);
            const title = category + (only ? " - " + only : "");
            return {
                title: title,
                name: title.replace(/[^\w-]+/g, "-").toLowerCase(),
                columns: ["Category", "Day", "Start", "End", "Subject", "Section", "Teacher", "Room", "Building"],
                rows: rows.map(function (r) {
                    const room = r.rooms || {};
                    return [category, r.day, time12(r.start_time), time12(r.end_time), r.subject, r.section, r.teacher_name || "", room.name || "", room.building || ""];
                })
            };
        }
    });
    const form = dialog.querySelector("form");
    const fill = async function () {
        const category = form.elements.category.value;
        form.elements.schedule.innerHTML = `<option value="">Every schedule in this category</option>`;
        const rows = await load(category).catch(function () { return []; });  // the download itself says what went wrong
        if (form.elements.category.value !== category) {
            return;
        }
        form.elements.schedule.innerHTML = `<option value="">Every schedule in this category (${rows.length})</option>`
            + group("One section", "section", rows) + (admin ? group("One teacher", "teacher_name", rows) : "");
    };
    form.elements.category.addEventListener("change", fill);
    fill();
}
