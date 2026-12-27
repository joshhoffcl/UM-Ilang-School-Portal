// campus-offices.js: the offices in the SAO building (Registrar, SAO and Cashier) on the Campus Map, each open or closed
// on its own (public.offices). Everyone signed in sees them. Opening or closing one needs the offices.manage permission,
// which the database checks too.

// rows: null until they have loaded, and after a failed load (error). saving: the ones being changed right now.
const officeState = { rows: null, error: false, saving: new Set(), request: 0, channel: null, timer: 0 };

// Called by renderMap. The offices stay in step the way notifications do: through Supabase Realtime, with a poll every
// minute as a fallback.
function startOffices() {
    stopOffices();
    Object.assign(officeState, { rows: null, error: false });
    officeState.channel = supabaseClient
        .channel("offices-" + Date.now())  // its own name each time, so the last one closing cannot close this one
        .on("postgres_changes", { event: "*", schema: "public", table: "offices" }, loadOffices)
        .subscribe();
    officeState.timer = setInterval(loadOffices, NOTIF_POLL_MS);
    loadOffices();
}

function stopOffices() {
    if (officeState.channel) {
        supabaseClient.removeChannel(officeState.channel);
    }
    clearInterval(officeState.timer);
    officeState.channel = null;
}

// Loads the offices and shows them. Once another page is open, the updates stop here.
async function loadOffices() {
    if (currentPage !== "map") {
        stopOffices();
        return;
    }
    const request = ++officeState.request;
    const { data, error } = await supabaseClient.from("offices").select("id, building, name, is_open").order("position");
    if (request !== officeState.request) {
        return;  // a newer load is on its way
    }
    const same = !error && JSON.stringify(data) === JSON.stringify(officeState.rows);
    officeState.rows = error ? null : data;
    officeState.error = Boolean(error);
    if (!same) {
        showOffices();
    }
}

// Coming back to the tab catches up at once instead of waiting for the next poll.
document.addEventListener("visibilitychange", function () {
    if (!document.hidden && currentPage === "map") {
        loadOffices();
    }
});

// The offices of a place, in order: none for most places, and none until they have loaded.
function placeOffices(place) {
    return (officeState.rows || []).filter(function (office) { return office.building === place.offices; });
}

// "2 of 3 offices open", or "" for a place without offices.
function officeSummary(place) {
    const offices = placeOffices(place);
    const open = offices.filter(function (office) { return office.is_open; });
    return offices.length ? open.length + " of " + offices.length + " offices open" : "";
}

// The details of a place with offices: the status of each, and a switch for the staff who may change it.
function officesHtml(place) {
    if (officeState.error) {
        return classState("error", "door", "Could not load the offices", "Check your connection and try again.",
            `<button type="button" class="ghost" data-office-reload>Try again</button>`);
    }
    if (!officeState.rows) {
        return `<p class="empty">Loading the offices...</p>`;
    }
    const manage = currentRole === "teacher" && hasPermission(currentProfile, "offices.manage");

    return `<ul class="office-list">${placeOffices(place).map(function (office) {
        return `<li>
            <strong>${safe(office.name)}</strong>
            <span class="badge ${office.is_open ? "approved" : "rejected"}">${office.is_open ? "Open" : "Closed"}</span>
            ${manage ? `<button type="button" class="office-switch" role="switch" aria-checked="${office.is_open}" aria-busy="${officeState.saving.has(office.id)}" aria-label="${safeAttr(office.name)} open" data-office="${office.id}"></button>` : ""}
        </li>`;
    }).join("")}</ul>
    ${manage ? `<p class="hint">Changes are saved and shown to everyone right away.</p>` : ""}`;
}

// Fills in the details of a place with offices. Focus inside them stays on the switch in use, or on the details when that
// switch is gone.
function showOfficePanel(place) {
    const panel = document.getElementById("map-panel");
    const inside = panel.contains(document.activeElement);
    const inUse = document.activeElement.dataset.office;

    panel.innerHTML = officesHtml(place);
    if (inside) {
        (panel.querySelector(`[data-office="${inUse}"]`) || panel).focus({ preventScroll: true });
    }
}

// Shows the offices again wherever the map does: in the label of their place, and in its details when they are open.
function showOffices() {
    if (currentPage !== "map") {
        return;
    }
    const place = findPlace(selectedArea);

    mapPaint();
    if (map3d) {
        map3dRequest();  // the label in 3D is placed with the scene
    }
    if (place && place.offices) {
        showMapPanel(place.key);
    }
}

// Opens or closes one office. Without the permission the database changes nothing, so no row comes back.
async function switchOffice(id) {
    const office = officeState.rows.find(function (row) { return row.id === id; });
    const open = !office.is_open;

    if (officeState.saving.has(id)) {
        return;
    }
    officeState.saving.add(id);
    showOffices();

    const { data, error } = await supabaseClient.from("offices").update({ is_open: open }).eq("id", id).select("id");

    officeState.saving.delete(id);
    if (error) {
        toast("Could not update the " + office.name + ". Check your connection and try again.", "error");
    } else if (!data.length) {
        toast("Your account is not allowed to open or close offices. Ask the administrator.", "error");
    } else {
        // The list may have loaded again meanwhile, so the office is looked up in the one on screen.
        (officeState.rows || []).forEach(function (row) { row.is_open = row.id === id ? open : row.is_open; });
        toast("The " + office.name + " is now " + (open ? "open." : "closed."), "success");
    }
    showOffices();
    loadOffices();
}

document.addEventListener("click", function (event) {
    const button = event.target.closest("[data-office]");

    if (button) {
        switchOffice(button.dataset.office);
    } else if (event.target.closest("[data-office-reload]")) {
        officeState.error = false;
        showOffices();
        loadOffices();
    }
});
