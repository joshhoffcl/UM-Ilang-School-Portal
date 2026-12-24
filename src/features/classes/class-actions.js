// class-actions.js: the one click handler for the whole Classes page; it calls the functions in the other files.

// ======================================================================
// 7. Click handling
// ======================================================================
// One click listener for the whole Classes page. Buttons say what they do with data-* attributes
// (e.g. data-delete-class="<id>"), so content redrawn with innerHTML needs no new listeners.
// Each branch handles one kind of button and returns.
document.addEventListener("click", async function (event) {
    if (currentPage !== "classes") {
        return;
    }

    const target = event.target;

    // Copy a class code.
    const copy = target.closest("[data-copy-code]");
    if (copy) {
        copyClassCode(copy.dataset.copyCode);
        return;
    }

    // Delete a class after confirming. Returns to the class list if that class was open.
    const del = target.closest("[data-delete-class]");
    if (del) {
        const cls = classCache.find(function (c) { return c.id === del.dataset.deleteClass; });
        if (!cls || !await askConfirm("Delete the class \"" + cls.name + "\"? Its tasks, attendance and members will be removed. This cannot be undone.")) {
            return;
        }
        del.disabled = true;
        const { error } = await supabaseClient.from("classes").delete().eq("id", cls.id);
        del.disabled = false;
        if (error) {
            toast("Could not delete the class. Please try again.");
            return;
        }
        toast("Class \"" + cls.name + "\" deleted.", false);
        if (openClass && openClass.id === cls.id) {
            renderClasses();
        } else {
            loadClassList();
        }
        return;
    }

    // Retry loading the teacher's subjects.
    if (target.closest("[data-subject-retry]")) {
        loadMySubjects();
        return;
    }

    // Open a subject workspace.
    const openSub = target.closest("[data-open-subject]");
    if (openSub) {
        openSubjectDetail(openSub.dataset.openSubject);
        return;
    }

    // Delete a subject after confirming. Its tasks and announcements stay, without the subject tag.
    const delSub = target.closest("[data-delete-subject]");
    if (delSub) {
        const id = delSub.dataset.deleteSubject;
        const subject = openSubject && openSubject.id === id ? openSubject : mySubjects.find(function (s) { return s.id === id; });
        const name = subject ? subject.name : "this subject";
        if (!await askConfirm("Delete " + name + "? Its tasks and announcements stay in their classes without the subject tag.")) {
            return;
        }
        delSub.disabled = true;
        const { data, error } = await supabaseClient.from("subjects").delete().eq("id", id).select("id");
        delSub.disabled = false;
        if (error || !data.length) {
            toast("Could not delete the subject. Please try again.");
            return;
        }
        toast("Subject \"" + name + "\" deleted.", false);
        if (openSubject) {
            renderClasses();
        } else {
            loadMySubjects();
        }
        return;
    }

    // Take a subject off one class after confirming.
    const unlink = target.closest("[data-unlink-subject]");
    if (unlink) {
        if (!await askConfirm("Remove this subject from " + className(unlink.dataset.class) + "? Its tasks stay in the class without the subject tag.")) {
            return;
        }
        const { data, error } = await supabaseClient
            .from("subject_classes")
            .delete()
            .eq("subject_id", unlink.dataset.unlinkSubject)
            .eq("class_id", unlink.dataset.class)
            .select("class_id");
        if (error || !data.length) {
            toast("Could not remove the subject. Please try again.");
            return;
        }
        toast("Subject removed from " + className(unlink.dataset.class) + ".", false);
        if (openSubject) {
            openSubjectDetail(openSubject.id, "overview");
        } else {
            loadClassSubjectList();
        }
        return;
    }

    // Show only one subject's tasks in the Assignments section.
    const subTasks = target.closest("[data-subject-tasks]");
    if (subTasks) {
        classTaskSubject = subTasks.dataset.subjectTasks;
        classTaskFilter = "all";
        classTaskQuery = "";
        showTab("assignments");
        return;
    }

    // Switch subject workspace section.
    const stab = target.closest("[data-stab]");
    if (stab) {
        showSubjectTab(stab.dataset.stab);
        return;
    }

    // Retry loading subject announcements.
    if (target.closest("[data-sw-ann-retry]")) {
        loadSubjectAnnouncements();
        return;
    }

    // Choose a saved attendance sheet, then open it.
    if (target.closest("[data-att-saved]")) {
        openSavedSheets();
        return;
    }
    const attDay = target.closest("[data-att-day]");
    if (attDay) {
        document.getElementById("att-date").value = attDay.dataset.attDay;
        attDay.closest("dialog").close();
        loadAttendance();
        return;
    }

    // Retry loading the saved attendance days.
    if (target.closest("[data-att-dates-retry]")) {
        loadAttendanceDates();
        return;
    }

    // Make a new class code after confirming (retries if the random code is taken).
    const setLevel = target.closest("[data-set-level]");
    if (setLevel) {
        openClassLevelDialog(openClass && openClass.id === setLevel.dataset.setLevel ? openClass
            : classCache.find(function (c) { return c.id === setLevel.dataset.setLevel; }));
        return;
    }

    const newCode = target.closest("[data-new-code]");
    if (newCode) {
        if (!await askConfirm("Make a new class code? The old code will stop working for new students.")) {
            return;
        }
        for (let attempt = 0; attempt < 4; attempt++) {
            const code = makeCode();
            const { error } = await supabaseClient
                .from("classes")
                .update({ code: code })
                .eq("id", newCode.dataset.newCode);

            if (!error) {
                const cls = classCache.find(function (c) { return c.id === newCode.dataset.newCode; });
                if (cls) {
                    cls.code = code;
                }
                const label = document.getElementById("cw-code");
                const copyButton = document.getElementById("cw-copy");
                if (label) {
                    label.textContent = code;
                }
                if (copyButton) {
                    copyButton.dataset.copyCode = code;
                }
                toast("New class code: " + code + ". The old code no longer works.", false);
                return;
            }

            if (error.code !== "23505") {
                break;
            }
        }
        toast("Could not create a new code. Please try again.");
        return;
    }

    // Retry loading the class list.
    if (target.closest("[data-class-retry]")) {
        renderClasses();
        return;
    }

    // Open the New class form.
    if (target.closest("[data-class-form-open]")) {
        toggleClassForm(true);
        return;
    }

    // Clear the class search and filter.
    if (target.closest("[data-class-clear]")) {
        classQuery = "";
        classFilter = "all";
        document.getElementById("class-search").value = "";
        document.querySelectorAll("[data-class-filter]").forEach(function (chip) {
            chip.classList.toggle("active", chip.dataset.classFilter === "all");
            chip.setAttribute("aria-pressed", String(chip.dataset.classFilter === "all"));
        });
        drawClassGrid();
        return;
    }

    // Apply a class filter chip.
    const filter = target.closest("[data-class-filter]");
    if (filter) {
        classFilter = filter.dataset.classFilter;
        document.querySelectorAll("[data-class-filter]").forEach(function (chip) {
            const on = chip === filter;
            chip.classList.toggle("active", on);
            chip.setAttribute("aria-pressed", String(on));
        });
        drawClassGrid();
        return;
    }

    // Back from a workspace to the class list.
    if (target.closest("[data-classes-back]")) {
        renderClasses();
        return;
    }

    // Apply a task filter chip.
    const taskFilter = target.closest("[data-ctask-filter]");
    if (taskFilter) {
        classTaskFilter = taskFilter.dataset.ctaskFilter;
        document.querySelectorAll("[data-ctask-filter]").forEach(function (chip) {
            const on = chip === taskFilter;
            chip.classList.toggle("active", on);
            chip.setAttribute("aria-pressed", String(on));
        });
        drawAssignments();
        return;
    }

    // Clear the task search and filters.
    if (target.closest("[data-ctask-clear]")) {
        classTaskFilter = "all";
        classTaskQuery = "";
        classTaskSubject = "all";
        document.getElementById("task-search").value = "";
        document.getElementById("task-subject").value = "all";
        document.querySelectorAll("[data-ctask-filter]").forEach(function (chip) {
            const on = chip.dataset.ctaskFilter === "all";
            chip.classList.toggle("active", on);
            chip.setAttribute("aria-pressed", String(on));
        });
        drawAssignments();
        return;
    }

    // Post an assignment or a class announcement.
    const post = target.closest("[data-cw-post]");
    if (post) {
        openWorkspacePost(post.dataset.cwPost);
        return;
    }

    // Open an assignment's details.
    const taskOpen = target.closest("[data-task-open]");
    if (taskOpen) {
        openTaskDialog(taskOpen.dataset.taskOpen);
        return;
    }

    // Edit a task.
    const taskEdit = target.closest("[data-task-edit]");
    if (taskEdit) {
        const task = (classTasks || []).find(function (t) { return t.id === taskEdit.dataset.taskEdit; });
        taskEdit.closest("dialog").close();
        openWorkspacePost("assignment", { task: task });
        return;
    }

    // Open or close a task's score entry.
    const taskScores = target.closest("[data-task-scores]");
    if (taskScores) {
        toggleScores(taskScores.dataset.taskScores);
        return;
    }

    // Mark every student present (not saved until Save is pressed).
    if (target.closest("[data-att-all]")) {
        document.querySelectorAll('#att-list .att-row input[value="Present"]').forEach(function (input) {
            input.checked = true;
        });
        updateAttendanceSummary();
        showStatus("att-status", "Everyone is marked present. Save to keep it.", false);
        return;
    }

    // Retry loading class announcements.
    if (target.closest("[data-cw-ann-retry]")) {
        loadClassAnnouncements();
        return;
    }

    // Remove an announcement after confirming.
    const annDel = target.closest("[data-cw-ann-del]");
    if (annDel) {
        if (!await askConfirm("Remove this announcement from all its sections?")) {
            return;
        }
        // Every copy of the post (same post_group); RLS limits it to copies this user may remove.
        const { error } = await supabaseClient.from("announcements").delete().eq("post_group", annDel.dataset.group);
        if (error) {
            toast("Could not remove it. You can only remove announcements you are allowed to manage.");
            return;
        }
        toast("Announcement removed.", false);
        reloadAnnouncements();
        return;
    }

    // Edit an announcement.
    const annEdit = target.closest("[data-cw-ann-edit]");
    if (annEdit) {
        openWorkspacePost("class", { announcement: classAnnRows.find(function (r) { return r.id === annEdit.dataset.cwAnnEdit; }) });
        return;
    }

    // Student: mark a task done (Completed), or unsubmit it.
    const taskStep = target.closest("[data-task-step]");
    if (taskStep) {
        const id = taskStep.dataset.id;
        const step = taskStep.dataset.taskStep;
        if (step === "undo" && !await askConfirm("Unsubmit this task? It will no longer count as completed until you mark it done again.")) {
            return;
        }
        taskStep.disabled = true;
        const table = supabaseClient.from("assignment_completions");
        // .select() so a change blocked by RLS (zero rows, no error) is reported as a failure.
        const { data, error } = step === "done"
            ? await table.upsert({ assignment_id: id, student_id: currentUserId, completed_at: new Date().toISOString() }, { onConflict: "assignment_id,student_id" }).select("assignment_id")
            : await table.update({ completed_at: null }).eq("assignment_id", id).eq("student_id", currentUserId).select("assignment_id");
        taskStep.disabled = false;
        if (error || !data.length) {
            toast("Could not update the task. Please try again.");
            return;
        }
        classDone[step === "done" ? "add" : "delete"](id);
        toast(step === "done" ? "Marked as done." : "Unsubmitted.", "success");
        drawAssignments();
        drawTaskDetail(id);
        return;
    }

    // Teacher: download or export the class overview, student progress, scores or attendance (class-reports.js).
    const report = target.closest("[data-class-report]");
    if (report) {
        ({ overview: openOverviewReport, progress: openProgressExport, scores: openScoresExport, attendance: openAttendanceReport })[report.dataset.classReport](report.dataset.id);
        return;
    }

    if (target.closest("[data-read-announcements]")) {
        ackNotices("class:" + openClass.id + ":announcements");
        return;
    }

    // Teacher: show each student's status for one task.
    const taskProgress = target.closest("[data-task-progress]");
    if (taskProgress) {
        toggleTaskProgress(taskProgress.dataset.taskProgress);
        return;
    }

    // Teacher: remove a student from the class after confirming. Their account is kept.
    const removeStudent = target.closest("[data-remove-student]");
    if (removeStudent) {
        if (!await askConfirm("Remove " + removeStudent.dataset.name + " from this class? Their account is kept, and they can join again with the class code.")) {
            return;
        }
        const { data, error } = await supabaseClient
            .from("class_members")
            .delete()
            .eq("class_id", openClass.id)
            .eq("student_id", removeStudent.dataset.removeStudent)
            .select("student_id");
        if (error || !data.length) {
            showStatus("officer-status", "Could not remove the student. Please try again.", true);
            return;
        }
        classTasks = null;
        toast(removeStudent.dataset.name + " was removed from the class.", false);
        loadOfficers();
        return;
    }

    // Switch class workspace section (from the menu or from a tile or button). Some buttons also preset a task filter or open the task form.
    const tab = target.closest("[data-tab]");
    if (tab) {
        if (tab.dataset.taskPreset) {
            classTaskFilter = tab.dataset.taskPreset;
            classTaskQuery = "";
        }
        if (tab.dataset.tab === "assignments" && tab.hasAttribute("data-task-new")) {
            showTab("assignments");
            openWorkspacePost("assignment");
            return;
        }
        showTab(tab.dataset.tab);
        if (tab.closest(".cw-menu") === null) {
            document.getElementById("class-tab").focus({ preventScroll: true });
        }
        return;
    }

    // Remove a task after confirming.
    const remove = target.closest("[data-cdel]");
    if (remove) {
        if (!await askConfirm("Remove this task from all its sections? This cannot be undone.")) {
            return;
        }

        // Every copy of the task (same post_group); RLS limits it to copies this user may remove.
        const { error } = await supabaseClient.from(remove.dataset.cdel).delete().eq("post_group", remove.dataset.group);

        if (error) {
            toast("Could not remove it. Please try again.");
            return;
        }

        toast("Assignment removed.", false);
        remove.closest("dialog").close();
        reloadTasks();
        return;
    }

    // Save one student's officer settings and permissions.
    const save = target.closest("[data-save-officer]");
    if (save) {
        const row = save.closest("[data-officer-row]");
        const get = function (name) {
            return row.querySelector('[data-f="' + name + '"]');
        };

        setBusy(save, true, "Saving...");

        const { data: saved, error } = await supabaseClient
            .from("class_members")
            .update({
                is_officer: get("is_officer").checked,
                officer_title: get("officer_title").value.trim(),
                can_attendance: get("can_attendance").checked
            })
            .eq("class_id", openClass.id)
            .eq("student_id", save.dataset.saveOfficer)
            .select("student_id");

        setBusy(save, false);

        // RLS can block an update without an error, leaving zero rows changed.
        if (error || !saved || !saved.length) {
            showStatus("officer-status", "Could not save. Please try again.", true);
            return;
        }

        row.classList.toggle("is-officer", get("is_officer").checked);
        showStatus("officer-status", "", false);
        toast("Officer settings saved.", false);
        return;
    }

    // Class owner: remove a co-teacher after confirming. Their subjects are taken off the class too.
    const cot = target.closest("[data-remove-cot]");
    if (cot) {
        if (!await askConfirm("Remove this teacher from the class? Their subjects are taken off this class too.")) {
            return;
        }

        // The function also unlinks that teacher's subjects from this class (owner only).
        const { error } = await supabaseClient.rpc("remove_class_teacher", {
            p_class: openClass.id,
            p_teacher: cot.dataset.removeCot
        });

        if (error) {
            toast("Could not remove the teacher. Please try again.");
            return;
        }

        classTasks = null;
        toast("Teacher removed.", false);
        loadCoTeachers();
        return;
    }

    // Open a class (clicking a card or its Open button, but not its inputs or links).
    const open = target.closest("[data-open-class]");
    if (open && !target.closest("a, input, select, textarea")) {
        openClassDetail(open.dataset.openClass);
    }
});
