// campus-map.js: the Campus Map page: the map with its search and controls, the details of the selected place, and Room
// Availability. Rooms show as free, occupied, suspended, closed to students, or not set up, for a chosen date and time.
// The map is a drawing of the official layout with two views, flat (campus-map-2d.js) and 3D (campus-map-3d.js). Both show
// the same places (campus-places.js), buildings (campus-buildings.js) and surroundings (campus-scenery.js).

// Text for each room status.
const MAP_STATUS_TEXT = {
    free: "Free",
    busy: "Occupied",
    suspended: "Suspended - unavailable",
    closed: "Not open to students",
    missing: "Not set up yet"
};

// Status and room details per room key, and the key of the place currently selected.
let mapState = {};
let selectedArea = "";

// Finds the room record that belongs to a map area by comparing names.
function areaRoom(area, rooms) {
    const expected = area.key.replace(/[^a-z0-9]/g, "");

    return rooms.find(function (room) {
        const name = room.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        return name === expected || name.indexOf(expected) === 0 || name.indexOf(expected) !== -1;
    });
}

// Returns the suspension affecting a room's classes at the chosen time, if any.
function roomSuspension(room, schedules, suspensions) {
    const inRoom = schedules.filter(function (row) { return row.room_id === room.id; });
    return suspensions.find(function (change) {
        return inRoom.some(function (row) { return suspends(change, row); });
    }) || null;
}

// Default time range: now until one hour from now.
function mapDefaultTimes() {
    const now = new Date();
    const later = new Date(now.getTime() + 60 * 60 * 1000);
    const start = pad(now.getHours()) + ":" + pad(now.getMinutes());
    let end = pad(later.getHours()) + ":" + pad(later.getMinutes());

    if (end <= start) {
        end = "23:59";
    }

    return { start: start, end: end };
}

// Draws the map page: the map with the selected place's details beside it, and Room Availability (date and time,
// filters, every room) below both.
async function renderMap() {
    const content = document.getElementById("main-content");
    const times = mapDefaultTimes();
    const today = new Date().toLocaleDateString("en-CA");

    map3dDispose();
    selectedArea = "";
    mapState = {};
    mapHovered = null;
    mapFits = true;
    mapCam.x = 0;

    const buildings = MAP_AREAS
        .map(function (area) { return area.building; })
        .filter(function (name, i, all) { return all.indexOf(name) === i; });

    content.innerHTML = `
        <h2>Campus Map</h2>
        <p>Find a building or facility on the campus. Rooms also show if they are free and what is scheduled there, and the SAO shows which of its offices are open.</p>

        <section id="map-wrap" data-view="2d" style="--map-shape:${MAP_H / MAP_W}" aria-label="Campus map">
            <div class="map-bar">
                <div class="map-find">
                    <label class="search-field">${classIcon("search")}<input type="search" id="map-find" placeholder="Search locations" aria-label="Search campus locations" aria-controls="map-results" autocomplete="off"></label>
                    <div id="map-results" class="map-results" hidden></div>
                </div>
                <div class="map-view" role="group" aria-label="Map view">
                    <button type="button" class="ghost" data-map-view="2d" aria-pressed="true">2D</button>
                    <button type="button" class="ghost" data-map-view="3d" aria-pressed="false">3D</button>
                </div>
                <div class="map-tools" role="group" aria-label="Zoom">
                    <button type="button" class="ghost" data-map-tool="top" aria-pressed="false">Top view</button>
                    <button type="button" class="ghost" data-map-tool="out" aria-label="Zoom out" title="Zoom out">${classIcon("minus")}</button>
                    <button type="button" class="ghost" data-map-tool="in" aria-label="Zoom in" title="Zoom in">${classIcon("plus")}</button>
                    <button type="button" class="ghost" data-map-tool="reset">${classIcon("fit")}Reset view</button>
                </div>
            </div>

            <div class="map-body">
                <div id="map-stage" class="map-stage">
                    <div id="map-box"></div>
                    <div id="map-tip" class="map-tip" hidden></div>
                    <div id="map3d" class="map3d" tabindex="0" role="group" aria-label="3D campus map. Drag to rotate, right-drag or two fingers to pan, scroll or pinch to zoom. Arrow keys pan, plus and minus zoom, R resets. Use the search above to pick a place with the keyboard."></div>
                </div>

                <section id="map-info" class="panel map-info" hidden>
                    <div class="sched-banner">
                        <img src="assets/images/banner-2.jpg" alt="">
                        <div>
                            <h3 id="map-name" tabindex="-1"></h3>
                            <strong id="map-category"></strong>
                            <span id="map-day"></span>
                        </div>
                        <button type="button" class="icon-btn" id="map-close" aria-label="Close and return to the map" title="Close">${classIcon("x")}</button>
                    </div>
                    <div id="map-panel" tabindex="0" role="region" aria-labelledby="map-name"></div>
                </section>
            </div>

            <ul class="map-legend" aria-label="Legend">
                ${Object.keys(MAP_STATUS_TEXT).map(function (key) { return `<li>${mapMarkerIcon(key)}${MAP_STATUS_TEXT[key]}</li>`; }).join("")}
                <li>${mapMarkerIcon("")}Other place</li>
                <li><i class="map-key-open"></i>Open roof on posts, no walls</li>
                <li><i class="map-key-selected"></i>Selected</li>
            </ul>
            <p class="hint">This map is a drawing based on the official campus layout, not GPS, so positions are approximate. <span class="map-how">Zoom with the buttons, a pinch, or Ctrl and scroll, and drag to move around.</span></p>
        </section>

        <section class="panel map-avail" aria-labelledby="map-avail-h">
            <h3 id="map-avail-h">Room Availability</h3>
        <form id="map-form" class="grid-form">
            <label>Date <input type="date" id="map-date" value="${today}" required></label>
            <label>From <input type="time" id="map-start" value="${times.start}" required></label>
            <label>Until <input type="time" id="map-end" value="${times.end}" required></label>
            <button type="submit">Check rooms</button>
        </form>
        <p id="map-status" class="status"></p>
        <div id="map-admin"></div>

        <div class="map-toolbar">
            <label>Find a room
                <input type="search" id="map-search" placeholder="Room or building name" autocomplete="off">
            </label>
            <label>Building
                <select id="map-cat">
                    <option value="">All buildings</option>
                    ${buildings.map(function (name) { return `<option value="${safe(name)}">${safe(name)}</option>`; }).join("")}
                </select>
            </label>
            <label>Status
                <select id="map-filter-status">
                    <option value="">Any status</option>
                    ${Object.keys(MAP_STATUS_TEXT).map(function (key) { return `<option value="${key}">${MAP_STATUS_TEXT[key]}</option>`; }).join("")}
                </select>
            </label>
        </div>

            <h4 class="sub">All rooms</h4>
            <div id="map-chips" class="map-chips"></div>
            <p id="map-none" class="empty" hidden>No rooms match these filters.</p>
        </section>
    `;

    document.getElementById("map-form").addEventListener("submit", function (event) {
        event.preventDefault();
        refreshMap();
    });

    ["map-search", "map-cat", "map-filter-status"].forEach(function (id) {
        document.getElementById(id).addEventListener("input", mapApplyFilter);
    });
    document.getElementById("map-search").addEventListener("keydown", function (event) {
        if (event.key !== "Enter") {
            return;
        }
        event.preventDefault();
        const first = document.querySelector("#map-chips .map-chip:not([hidden])");
        if (first) {
            selectPlace(first.dataset.area);
        }
    });
    document.querySelectorAll("[data-map-view]").forEach(function (button) {
        button.addEventListener("click", function () { mapSetView(button.dataset.mapView); });
    });
    document.querySelectorAll("[data-map-tool]").forEach(function (button) {
        button.addEventListener("click", function () { mapTool(button.dataset.mapTool); });
    });
    document.getElementById("map-close").addEventListener("click", closePlace);
    document.getElementById("map-wrap").addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            closePlace();
        }
    });

    mapSearchListen();
    mapListen();
    drawMap();
    new ResizeObserver(mapResize).observe(document.getElementById("map-box"));

    startOffices();
    await refreshMap();
}

// ======================================================================
// Views and controls
// ======================================================================
// Switches between the flat map and the 3D view, which is only loaded when it is first opened.
function mapSetView(view) {
    const wrap = document.getElementById("map-wrap");
    if (!wrap) {
        return;
    }
    wrap.dataset.view = view;
    document.querySelectorAll("[data-map-view]").forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.dataset.mapView === view));
    });
    if (view === "2d") {
        mapResize();
        if (selectedArea) {
            mapReveal(findPlace(selectedArea));  // it may have been chosen in 3D
        }
        return;
    }
    ["in", "out", "reset"].forEach(function (name) { mapToolState(name, false); });
    mapShowTip(null);
    if (map3d) {
        map3dRequest();
        return;
    }
    if (map3dSupported()) {
        map3dInit(document.getElementById("map3d"));
    } else {
        mapFallback2d("This device cannot show the 3D map, so the flat map is shown instead.");
    }
}

// Goes back to 2D and disables the 3D button with a reason (e.g. no WebGL).
function mapFallback2d(message) {
    mapSetView("2d");
    const button = document.querySelector('[data-map-view="3d"]');
    if (button) {
        button.disabled = true;
        button.title = message;
        toast(message, "warning");
    }
}

// The zoom controls work on whichever view is open.
function mapTool(name) {
    if (document.getElementById("map-wrap").dataset.view === "3d") {
        map3dTool(name);
    } else if (name === "reset") {
        mapReset();
    } else {
        mapZoom(name === "in" ? 1.5 : 1 / 1.5);
    }
}

// ======================================================================
// Search
// ======================================================================
// Lists the places that match what is typed, under the search box. With nothing typed it lists every place.
function mapDrawResults() {
    const typed = field("map-find");
    const found = findPlaces(typed);
    const box = document.getElementById("map-results");

    box.hidden = false;
    box.innerHTML = `<p class="hint" role="status">${found.length ? countOf(found.length, "place", "places") : `No place on the campus map matches "${safe(typed)}".`}</p>`
        + found.map(function (place) {
            const state = mapState[place.key];
            // The room list may spell a name differently from the printed layout.
            const about = [place.where, mapOtherName(place), place.building !== place.label && place.building, state && MAP_STATUS_TEXT[state.status]]
                .concat(placeOffices(place).map(function (office) { return office.name + (office.is_open ? " open" : " closed"); })).filter(Boolean);
            return `<button type="button" data-area="${place.key}">${mapMarkerIcon(state && state.status)}<span>${safe(place.label)}${about.length ? `<small>${safe(about.join(" · "))}</small>` : ""}</span></button>`;
        }).join("");
}

function mapCloseResults() {
    const box = document.getElementById("map-results");
    if (box) {
        box.hidden = true;
    }
}

// Opens the list on focus or typing. Down and Up move through it, Enter takes the first match, Escape closes it.
function mapSearchListen() {
    const input = document.getElementById("map-find");
    const box = document.getElementById("map-results");

    input.addEventListener("focus", mapDrawResults);
    input.addEventListener("input", mapDrawResults);
    input.closest(".map-find").addEventListener("keydown", function (event) {
        const buttons = box.hidden ? [] : Array.from(box.querySelectorAll("button"));
        const at = buttons.indexOf(document.activeElement);  // -1 in the search box

        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (box.hidden) {
                mapDrawResults();
                return;
            }
            const to = buttons[at + (event.key === "ArrowDown" ? 1 : -1)] || (event.key === "ArrowUp" ? input : null);
            if (to) {
                to.focus();
            }
        } else if (event.key === "Enter" && at === -1 && buttons.length && input.value.trim()) {
            event.preventDefault();
            selectPlace(buttons[0].dataset.area);
        } else if (event.key === "Escape" && !box.hidden) {
            event.preventDefault();  // a search box would also clear itself, which opens the list again
            event.stopPropagation();
            input.focus();
            mapCloseResults();
        }
    });
    // Tabbing out of the search closes the list; a tap elsewhere does so in the pointerdown handler below.
    input.closest(".map-find").addEventListener("focusout", function (event) {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
            mapCloseResults();
        }
    });
}

// A room's name in the portal when it is spelled differently on the printed layout, otherwise "".
function mapOtherName(place) {
    const room = mapState[place.key] && mapState[place.key].room;
    const name = room ? room.name : place.name || "";
    return name.toLowerCase() === place.label.toLowerCase() ? "" : name;
}

// ======================================================================
// Room statuses
// ======================================================================
// Whether an area matches the search text, building filter and status filter.
function mapMatches(area) {
    const text = field("map-search").trim().toLowerCase();
    const category = field("map-cat");
    const status = field("map-filter-status");
    const state = mapState[area.key];
    const roomBuilding = state && state.room && state.room.building ? state.room.building.toLowerCase() : "";

    return (!text || area.name.toLowerCase().indexOf(text) !== -1 || area.building.toLowerCase().indexOf(text) !== -1 || roomBuilding.indexOf(text) !== -1)
        && (!category || area.building === category)
        && (!status || (state && state.status === status));
}

// Hides the rooms that don't match the filters in the list, and fades them in both views of the map. The filters are
// about rooms, so while one is on the other places fade too.
function mapApplyFilter() {
    if (!document.getElementById("map-search")) {
        return;
    }
    const rooms = MAP_AREAS.filter(function (area) { return mapMatches(area); });
    const hidden = rooms.length === MAP_AREAS.length ? [] : MAP_PLACES.concat(MAP_UNNAMED)
        .filter(function (place) { return rooms.indexOf(place) === -1; })
        .map(function (place) { return place.key; });

    document.querySelectorAll("#map-chips .map-chip").forEach(function (chip) {
        chip.hidden = hidden.indexOf(chip.dataset.area) !== -1;
    });
    document.querySelectorAll("#map-stage [data-area]").forEach(function (part) {
        part.classList.toggle("dim", hidden.indexOf(part.dataset.area) !== -1);
    });

    document.getElementById("map-none").hidden = rooms.length > 0;
    map3dFilter(hidden);
}

// "14:30" becomes "2:30 PM".
function to12h(time24) {
    const [h, m] = time24.split(":").map(Number);
    const period = h >= 12 ? "PM" : "AM";
    const hour = h % 12 || 12;
    return hour + ":" + String(m).padStart(2, "0") + " " + period;
}

// Works out each area's status for the chosen date and time from rooms, schedules, exams and changes, then redraws.
async function refreshMap() {
    const start = field("map-start");
    const end = field("map-end");

    if (end <= start) {
        showStatus("map-status", "The end time must be after the start time.", true);
        return;
    }

    showStatus("map-status", "Checking rooms...", false);

    const rooms = await getRooms();
    const date = field("map-date");
    const day = WEEKDAYS[new Date(date + "T00:00:00").getDay()];

    const [availability, changesResult, schedulesResult] = await Promise.all([
        supabaseClient.rpc("room_availability", {
            p_date: date,
            p_start: start,
            p_end: end
        }),
        supabaseClient
            .from("schedule_changes")
            .select("*")
            .eq("change_date", date)
            .eq("kind", "Suspension"),
        supabaseClient
            .from("active_schedules")
            .select("id, room_id, section")
            .eq("day", day)
            .lt("start_time", end)
            .gt("end_time", start),
        loadScheduleCategories(),
        loadSectionLevels()
    ]);
    if (!document.getElementById("map-category")) {
        return;  // another page was opened meanwhile
    }

    const data = availability.data;
    const error = availability.error || changesResult.error || schedulesResult.error;
    const suspensions = changesResult.data || [];
    const schedules = schedulesResult.data || [];

    // getRooms gives an empty list when it fails, which would make every room look "not set up yet".
    if (error || (data.length && !rooms.length)) {
        showStatus("map-status", "Could not check the rooms. Please try again.", true);
        // Statuses from an earlier check would be for another time.
        mapState = {};
        mapShowState();
        drawAdmin();
        return;
    }

    const counts = { free: 0, busy: 0, suspended: 0, closed: 0, missing: 0 };
    mapState = {};

    const wholeSchool = suspensions.find(function (change) {
        return !change.schedule_id && !change.section && change.audience === "all";
    });

    MAP_AREAS.forEach(function (area) {
        const room = areaRoom(area, rooms);
        const suspension = wholeSchool || (room && roomSuspension(room, schedules, suspensions));
        let status;

        if (suspension) {
            status = "suspended";
        } else if (area.key === "atis") {
            const result = room && data.find(function (item) { return item.room_id === room.id; });
            status = result && !result.is_free ? "busy" : "free";
        } else if (!room) {
            status = "missing";
        } else if (room.student_visible === false) {
            status = "closed";
        } else {
            const result = data.find(function (item) { return item.room_id === room.id; });
            status = result ? (result.is_free ? "free" : "busy") : "closed";
        }

        counts[status] += 1;
        mapState[area.key] = { room: room, status: status, suspension: suspension || null };
    });

    const free = counts.free;
    const busy = counts.busy;
    const suspended = counts.suspended;

    const summary = wholeSchool
        ? "Classes are suspended school-wide" + (wholeSchool.reason ? " (" + wholeSchool.reason + ")" : "") + ". All rooms are unavailable"
        : free + " free, " + busy + " occupied" + (suspended ? ", " + suspended + " suspended" : "");
    showStatus("map-status", summary + " from " + to12h(start) + " to " + to12h(end) + ".", Boolean(wholeSchool));

    mapShowState();
    drawAdmin();
}

// Shows the statuses and the selected place everywhere: both views, the room list and the details.
function mapShowState() {
    mapPaint();
    map3dPaint();
    drawChips();
    if (selectedArea) {
        showMapPanel(selectedArea);
    }
}

// Draws the list of rooms under the map.
function drawChips() {
    document.getElementById("map-chips").innerHTML = MAP_AREAS.map(function (area) {
        const state = mapState[area.key];
        return `<div class="map-chip ${state ? state.status : ""}${area.key === selectedArea ? " selected" : ""}" data-area="${area.key}" tabindex="0" role="button">${area.name}</div>`;
    }).join("");
    mapApplyFilter();
}

// Teacher: lists areas that have no room record yet, with buttons to create them.
function drawAdmin() {
    const box = document.getElementById("map-admin");

    if (currentRole !== "teacher" || !hasPermission(currentProfile, "schedules.manage")) {
        box.innerHTML = "";
        return;
    }

    const manage = `<button type="button" class="ghost" id="map-rooms"><svg class="ico" aria-hidden="true"><use href="#i-door"/></svg>Manage rooms</button>`;
    const missing = MAP_AREAS.filter(function (area) {
        return mapState[area.key] && mapState[area.key].status === "missing";
    });

    if (missing.length === 0) {
        box.innerHTML = manage;
        return;
    }

    box.innerHTML = `
        <p class="hint">${missing.length} rooms on the map are not in the room list yet, so their status cannot be checked.</p>
        <div class="form-actions"><button type="button" id="map-seed">Add ${missing.length} missing rooms</button>${manage}</div>
    `;
}

// Teacher: creates room records for the given map areas.
async function addMapRooms(keys) {
    const rooms = await getRooms();

    const rows = MAP_AREAS
        .filter(function (area) {
            return keys.indexOf(area.key) !== -1 && !areaRoom(area, rooms);
        })
        .map(function (area) {
            return { name: area.name, building: area.building, student_visible: true };
        });

    if (rows.length === 0) {
        return;
    }

    const { error } = await supabaseClient.from("rooms").insert(rows);

    if (error) {
        showStatus("map-status", "Could not add the rooms. A room with the same name may already exist.", true);
        return;
    }

    await refreshMap();
}

// ======================================================================
// The selected place
// ======================================================================
// Selects a place: outlines it on the map, brings it into view and opens its details. onMap: it was picked on the map
// itself, so the map is already on screen.
function selectPlace(key, onMap) {
    const place = findPlace(key);
    const name = document.getElementById("map-name");
    const stage = document.getElementById("map-stage");
    const height = stage.clientHeight;
    if (!place) {
        return;
    }
    selectedArea = key;
    mapCloseResults();
    document.getElementById("map-find").value = "";
    name.textContent = place.label;
    document.getElementById("map-info").hidden = false;

    mapShowState();
    mapReveal(place);
    map3dSelect(key);

    // The least scrolling that shows the map, the place's name and its offices; on phones the details are under the map,
    // which gets shorter for them.
    if (!onMap || stage.clientHeight < height) {
        stage.scrollIntoView({ block: "nearest" });
    }
    name.scrollIntoView({ block: "nearest" });
    document.querySelectorAll("#map-panel .office-list").forEach(function (list) { list.scrollIntoView({ block: "nearest" }); });
    name.focus({ preventScroll: true });
}

// Closes the details and goes back to the map, at the place that was open.
function closePlace() {
    const key = selectedArea;
    if (!key) {
        return;
    }
    selectedArea = "";
    document.getElementById("map-info").hidden = true;
    mapShowState();
    mapResize();
    document.querySelector(".map-bar").scrollIntoView({ block: "nearest" });  // the details may have scrolled the map away
    const back = document.getElementById("map-wrap").dataset.view === "3d" ? "#map3d" : '#map-box .map-pin[data-area="' + key + '"]';
    document.querySelector(back).focus({ preventScroll: true });
}

// Fills in the details of a place: for a room its status and what is scheduled there, for the SAO its offices. Other
// places have only a name, because the portal keeps nothing else about them.
async function showMapPanel(key) {
    const area = findPlace(key);
    const state = mapState[key];
    const panel = document.getElementById("map-panel");
    const date = field("map-date");

    document.getElementById("map-category").textContent = area.offices || area.where || (area.building && state ? activeCategory().name : "");
    document.getElementById("map-day").textContent = area.building && date ? msLongDate(date) : "";

    if (area.offices) {
        showOfficePanel(area);
        return;
    }
    if (!area.building) {
        panel.innerHTML = `<p>EduCentral has no other details about this place.</p>`;
        return;
    }
    if (!state) {
        panel.innerHTML = `<p>This room's status is not available yet. Use Check rooms under Room Availability to try again.</p>`;
        return;
    }

    const badge = state.status === "free"
        ? "approved"
        : (state.status === "busy" || state.status === "suspended" ? "rejected" : "");
    const otherName = mapOtherName(area);
    let html = `
            <div class="report-top">
                <span class="badge ${badge}">${MAP_STATUS_TEXT[state.status]}</span>
                <span class="hint">${safe((state.room && state.room.building) || area.building)}</span>
                ${state.room && state.room.capacity ? `<span class="hint">${state.room.capacity} seats</span>` : ""}
            </div>
            ${otherName ? `<p class="hint">Schedules call this room <strong>${safe(otherName)}</strong>.</p>` : ""}
    `;

    const selectedStart = field("map-start");
    const selectedEnd = field("map-end");
    const suspendedNote = state.suspension
        ? `<p class="notice-bar">Suspended - not available${state.suspension.reason ? ": " + safe(state.suspension.reason) : "."}</p>`
        : "";

    if (!state.room) {
        if (state.suspension) {
            html += suspendedNote;
        } else if (area.key === "atis") {
            html += `<p class="hint"><strong>Available:</strong> Open and free from ${to12h(selectedStart)} to ${to12h(selectedEnd)}.</p><p class="empty">Nothing is listed in this room on ${date}.</p>`;
        } else {
            html += `<p>This room has not been set up yet.</p>`;
        }
        if (currentRole === "teacher" && hasPermission(currentProfile, "schedules.manage")) {
            html += `<button type="button" data-map-add="${area.key}" style="margin-top:8px">Add this room</button>`;
        }
        panel.innerHTML = html;
        return;
    }

    if (state.status === "closed") {
        panel.innerHTML = html + `<p>This room is not open for student room checks.</p>`;
        return;
    }

    panel.innerHTML = html + `<p class="empty">Loading what is scheduled here...</p>`;

    const day = WEEKDAYS[new Date(date + "T00:00:00").getDay()];
    const roomId = state.room.id;

    const results = await Promise.all([
        supabaseClient.from("active_schedules").select("id, subject, section, start_time, end_time").eq("room_id", roomId).eq("day", day),
        supabaseClient.from("exam_assignments").select("subject, section, start_time, end_time").eq("room_id", roomId).eq("exam_date", date),
        supabaseClient.from("events").select("title, kind, start_time, end_time").eq("room_id", roomId).eq("event_date", date),
        supabaseClient.from("schedule_changes").select("kind, reason, schedule_id, section, audience").eq("change_date", date).eq("kind", "Suspension")
    ]);

    // Another place was picked, or the rooms were checked again, while this was loading.
    if (selectedArea !== key || mapState[key] !== state) {
        return;
    }

    if (results.some(function (result) { return result.error; })) {
        panel.innerHTML = html + `<p class="empty">Could not load what is scheduled here. Select the room again to retry.</p>`;
        return;
    }

    const items = [];
    const suspensions = results[3].data || [];

    (results[0].data || []).forEach(function (row) {
        const off = suspensions.some(function (change) { return suspends(change, row); });
        items.push({ start: row.start_time, end: row.end_time, text: "Class: " + row.subject + " (" + row.section + ")", suspended: off });
    });
    (results[1].data || []).forEach(function (row) {
        items.push({ start: row.start_time, end: row.end_time, text: "Exam: " + row.subject + " (" + row.section + ")" });
    });
    (results[2].data || []).forEach(function (row) {
        items.push({ start: row.start_time, end: row.end_time, text: row.kind + ": " + row.title });
    });

    items.sort(function (a, b) {
        return a.start.localeCompare(b.start);
    });

    const rows = items.map(function (item) {
        const cls = item.suspended ? "strike" : "";
        const badge = item.suspended ? ` <span class="badge rejected">Suspended</span>` : "";
        return `<tr${item.suspended ? ` class="suspended"` : ""}><td><span class="${cls}">${time12(item.start)} to ${time12(item.end)}</span></td><td><span class="${cls}">${safe(item.text)}</span>${badge}</td></tr>`;
    });

    if (state.status === "suspended") {
        html += suspendedNote;
    } else if (state.status === "free") {
        html += `<p class="hint"><strong>Available:</strong> Free from ${to12h(selectedStart)} to ${to12h(selectedEnd)}.</p>`;
    } else if (state.status === "busy") {
        html += `<p class="hint"><strong>Unavailable:</strong> Occupied from ${to12h(selectedStart)} to ${to12h(selectedEnd)}.</p>`;
    }

    html += `<h4>Room Schedule</h4>` + (rows.length ? buildTable(["Time", "What"], rows) : `<p class="empty">Nothing is listed in this room on this day.</p>`);

    panel.innerHTML = html;
}

// Clicks: select a place from the search or the room list, create all missing rooms (#map-seed), or create one
// (data-map-add). Clicks on the map itself are handled in campus-map-2d.js.
document.addEventListener("click", async function (event) {
    const area = event.target.closest("[data-area]");

    if (area) {
        if (!area.closest("#map-box")) {
            selectPlace(area.dataset.area);
        }
        return;
    }

    if (event.target.closest("#map-rooms")) {
        openRoomManager();
        return;
    }

    if (event.target.closest("#map-seed")) {
        const missing = MAP_AREAS.filter(function (item) {
            return mapState[item.key] && mapState[item.key].status === "missing";
        }).map(function (item) { return item.key; });

        if (await askConfirm("Add " + missing.length + " rooms named after the map? Building names can be changed later.")) {
            addMapRooms(missing);
        }
        return;
    }

    const add = event.target.closest("[data-map-add]");

    if (add) {
        addMapRooms([add.dataset.mapAdd]);
    }
});

document.addEventListener("pointerdown", function (event) {
    if (!event.target.closest(".map-find")) {
        mapCloseResults();
    }
});

// Enter or Space on a focused marker, search result or room selects it (keyboard access).
document.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" && event.key !== " ") {
        return;
    }

    const area = event.target.closest && event.target.closest("[data-area]");

    if (area) {
        event.preventDefault();
        selectPlace(area.dataset.area, Boolean(area.closest("#map-box")));
    }
});
