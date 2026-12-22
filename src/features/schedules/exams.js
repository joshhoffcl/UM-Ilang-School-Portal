// exams.js: exam room bookings on the Class Schedules page.

// ======================================================================
// Exam schedules
// ======================================================================
// Adds an exam after checking the room is free on that date and time.
async function addExam(event) {
    event.preventDefault();

    const entry = {
        subject: field("exam-subject"),
        section: field("exam-section"),
        proctor: field("exam-proctor"),
        room_id: field("exam-room"),
        exam_date: field("exam-date"),
        start_time: field("exam-start"),
        end_time: field("exam-end")
    };

    if (entry.end_time <= entry.start_time) {
        showStatus("exam-status", "The end time must be after the start time.", true);
        return;
    }

    const { data: rooms, error: checkError } = await supabaseClient.rpc("room_availability", {
        p_date: entry.exam_date,
        p_start: entry.start_time,
        p_end: entry.end_time
    });

    if (checkError) {
        showStatus("exam-status", "Could not check the room. Please try again.", true);
        return;
    }

    const chosen = rooms.find(function (room) {
        return room.room_id === entry.room_id;
    });

    if (chosen && !chosen.is_free) {
        showStatus("exam-status", chosen.name + " is already occupied at that time. Pick another room or time.", true);
        return;
    }

    const { error } = await supabaseClient.from("exam_assignments").insert(entry);

    if (error) {
        showStatus("exam-status", "Could not assign the room. Please try again.", true);
        return;
    }

    ["exam-subject", "exam-section", "exam-proctor", "exam-start", "exam-end"].forEach(function (id) { document.getElementById(id).value = ""; });
    showStatus("exam-status", "Room assigned.", false);
    loadExams("exam-list", true);
}

// Loads and draws exams into the given element. teacher adds remove buttons.
async function loadExams(targetId, teacher) {
    const { data, error } = await supabaseClient
        .from("exam_assignments")
        .select("*, rooms(name, building)");
    const list = document.getElementById(targetId);
    if (!list) {
        return;
    }

    list.setAttribute("aria-busy", "false");
    if (error) {
        list.innerHTML = classState("error", "exam", "Could not load exam rooms", "Check your connection and try again.",
            `<button type="button" class="ghost" onclick="loadExams('${targetId}', ${Boolean(teacher)})">Try again</button>`);
        return;
    }
    if (!data.length) {
        list.innerHTML = classState("empty", "exam", "No exam rooms yet", "Exam rooms and times will be listed here.");
        return;
    }

    data.sort(function (a, b) {
        return (a.exam_date + a.start_time).localeCompare(b.exam_date + b.start_time);
    });

    const rows = data.map(function (row) {
        return `
            <tr>
                <td>${row.exam_date}</td>
                <td>${time12(row.start_time)} to ${time12(row.end_time)}</td>
                <td>${safe(row.subject)}</td>
                <td>${safe(row.section)}</td>
                <td>${roomLabel(row.rooms)}</td>
                <td>${safe(row.proctor)}</td>
                ${teacher ? `<td><button class="danger" data-delete="exam_assignments" data-id="${row.id}">Remove</button></td>` : ""}
            </tr>
        `;
    });

    const headers = ["Date", "Time", "Subject", "Section", "Room", "Proctor"];
    list.innerHTML = buildTable(teacher ? headers.concat([""]) : headers, rows);
}
