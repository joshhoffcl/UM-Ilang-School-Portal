// assignment-scores.js: entering and saving scores.

// Shows a score without trailing zeros, e.g. 10.50 becomes "10.5".
function scoreText(value) {
    return String(Number(value));
}

// Teacher: opens or closes the score entry list under a task, loading the students and their saved scores.
async function toggleScores(taskId) {
    const box = document.getElementById("scores-" + taskId);
    const button = document.querySelector('[data-task-scores="' + taskId + '"]');
    const task = (classTasks || []).find(function (t) { return t.id === taskId; });

    if (!box || !task) {
        return;
    }

    box.hidden = !box.hidden;
    button.setAttribute("aria-expanded", String(!box.hidden));
    if (box.hidden) {
        return;
    }

    box.innerHTML = classSkeleton("rows", 2);

    const results = await Promise.all([
        supabaseClient.rpc("class_roster", { p_class: task.class_id }),
        supabaseClient.from("assignment_scores").select("student_id, score").eq("assignment_id", taskId)
    ]);

    if (results[0].error || results[1].error) {
        box.innerHTML = `<p class="status bad">Could not load scores. Please try again.</p>`;
        return;
    }

    if (!results[0].data.length) {
        box.innerHTML = `<p class="hint">No students have joined this class yet.</p>`;
        return;
    }

    const scores = {};
    results[1].data.forEach(function (row) { scores[row.student_id] = row.score; });
    const total = scoreText(task.points);

    box.innerHTML = `
        <form class="score-form" data-scores-form="${safeAttr(taskId)}">
            <ul class="score-rows">
                ${results[0].data.map(function (student) {
                    const id = "sc-" + taskId + "-" + student.student_id;
                    const value = scores[student.student_id];
                    return `
                        <li>
                            <label for="${safeAttr(id)}">${safe(student.full_name || "Student")}</label>
                            <span class="score-input">
                                <input type="number" id="${safeAttr(id)}" data-student="${safeAttr(student.student_id)}" min="0" max="${safeAttr(total)}" step="any" inputmode="decimal" value="${value == null ? "" : safeAttr(scoreText(value))}">
                                <span>/${safe(total)}</span>
                            </span>
                        </li>`;
                }).join("")}
            </ul>
            <div class="form-actions">
                <button type="submit">Save scores</button>
            </div>
            <p class="status" role="status"></p>
        </form>
    `;

    box.querySelector("form").addEventListener("submit", saveScores);
}

// Teacher: saves the scores entered for a task. Blank boxes delete that student's score.
async function saveScores(event) {
    event.preventDefault();

    const form = event.target;
    const taskId = form.dataset.scoresForm;
    const task = classTasks.find(function (t) { return t.id === taskId; });
    const status = form.querySelector(".status");
    const button = form.querySelector('button[type="submit"]');
    const upserts = [];
    const cleared = [];

    for (const input of form.querySelectorAll("input[data-student]")) {
        const raw = input.value.trim();
        if (raw === "") {
            cleared.push(input.dataset.student);
            continue;
        }
        const score = Number(raw);
        if (!(score >= 0 && score <= Number(task.points))) {
            toast("Scores must be between 0 and " + scoreText(task.points) + ".", "warning");
            input.focus();
            return;
        }
        upserts.push({ assignment_id: taskId, student_id: input.dataset.student, score: score });
    }

    setBusy(button, true, "Saving...");

    const results = await Promise.all([
        upserts.length ? supabaseClient.from("assignment_scores").upsert(upserts) : { error: null },
        cleared.length ? supabaseClient.from("assignment_scores").delete().eq("assignment_id", taskId).in("student_id", cleared) : { error: null }
    ]);

    setBusy(button, false);

    if (results[0].error || results[1].error) {
        toast("Could not save the scores. Please try again.");
        return;
    }

    status.textContent = "";
    toast("Scores saved for \"" + task.title + "\".", false);
}
