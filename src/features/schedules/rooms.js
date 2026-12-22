// rooms.js: room lists, room names and the room manager.

// <option> list of rooms for a select menu.
function roomOptions(rooms) {
    return rooms.map(function (room) {
        return `<option value="${room.id}">${safe(room.name)}</option>`;
    }).join("");
}

// Room name with its building, or "To be announced" when no room is set.
function roomLabel(room) {
    if (!room) {
        return "To be announced";
    }
    return safe(room.name) + (room.building ? " (" + safe(room.building) + ")" : "");
}

// All rooms, sorted by name.
async function getRooms() {
    const { data } = await supabaseClient.from("rooms").select("*").order("name");
    return data || [];
}

// ======================================================================
// Rooms
// ======================================================================
// The room list, opened from the Campus Map by staff who manage schedules and rooms. The map itself shows which
// rooms are free, so there is no separate finder. The map is redrawn when the dialog closes.
function openRoomManager() {
    const dialog = openAppDialog("Manage rooms", `
        <form id="room-form" class="grid-form">
            <input type="text" id="room-name" placeholder="Room name" required>
            <input type="text" id="room-building" placeholder="Building">
            <input type="number" id="room-capacity" placeholder="Capacity" min="1">
            <label class="check"><input type="checkbox" id="room-visible" checked> Visible to students</label>
            <button type="submit">Add room</button>
        </form>
        <p id="room-status" class="status"></p>
        <div id="room-list" aria-busy="true">${classSkeleton("rows", 3)}</div>`, "lg");
    dialog.querySelector("#room-form").addEventListener("submit", addRoom);
    dialog.addEventListener("close", function () {
        if (currentPage === "map") {
            refreshMap();
        }
    });
    loadRoomManager();
}

// Teacher: adds a room.
async function addRoom(event) {
    event.preventDefault();

    const capacity = field("room-capacity");

    const { error } = await supabaseClient.from("rooms").insert({
        name: field("room-name"),
        building: field("room-building"),
        capacity: capacity ? Number(capacity) : null,
        student_visible: document.getElementById("room-visible").checked
    });

    if (error) {
        showStatus("room-status", "Could not add the room. The name may already exist.", true);
        return;
    }

    document.getElementById("room-form").reset();
    document.getElementById("room-visible").checked = true;
    showStatus("room-status", "Room added.", false);
    loadRoomManager();
}

// Teacher: lists rooms with a button to show or hide each one from students.
async function loadRoomManager() {
    const rooms = await getRooms();
    const list = document.getElementById("room-list");
    if (!list) {
        return;  // the dialog was closed while loading
    }

    const rows = rooms.map(function (room) {
        return `
            <tr>
                <td>${safe(room.name)}</td>
                <td>${safe(room.building)}</td>
                <td>${room.capacity || ""}</td>
                <td><button class="ghost" data-toggle-room="${room.id}" data-visible="${room.student_visible}">
                    ${room.student_visible ? "Shown to students" : "Hidden from students"}
                </button></td>
                <td><button class="danger" data-delete="rooms" data-id="${room.id}">Remove</button></td>
            </tr>
        `;
    });

    list.setAttribute("aria-busy", "false");
    list.innerHTML = buildTable(["Room", "Building", "Capacity", "Student access", ""], rows);
}
