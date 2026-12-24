// study-actions.js: the one click handler for the Flashcards & Quiz page.

// ======================================================================
// Clicks
// ======================================================================
// Every button on this page has data-study="<action>" (and data-id when needed); this runs the action.
document.addEventListener("click", async function (event) {
    const el = event.target.closest("[data-study]");
    if (!el || currentPage !== "study" || el.disabled) {
        return;
    }
    const id = el.dataset.id;

    switch (el.dataset.study) {
        case "home": studyHome("sets"); break;
        case "tab": studyFolderId = ""; studyHome(id); break;
        case "folder": studyFolderId = id; studyHome("folders"); break;
        case "new-folder": openFolderDialog(null, id); break;
        case "edit-folder": openFolderDialog(id); break;
        case "delete-folder": deleteFolder(id); break;
        case "new-set": studySetForm(null); break;
        case "edit-set": studySetForm(id); break;
        case "delete-set": deleteStudySet(id); break;
        case "copy": copyStudySet(id); break;
        case "share": openShareDialog(id, el); break;
        case "open": studyOpenSet(id); break;
        case "add-card": studyActiveSetId = id; studyCardForm(null); break;
        case "edit-card": studyCardForm(id); break;
        case "delete-card": deleteStudyCard(id); break;
        case "review": startReview(id); break;
        case "review-learning": startReview(id, stillLearning(findSet(id))); break;
        case "review-again": startReview(id, studyReview.cards.filter(function (card) { return studyReview.sorted[card.id] === false; })); break;
        case "review-missed": startReview(id, studyQuiz.missed); break;
        case "shuffle": shuffleReview(); break;
        case "learning": sortReview(false); break;
        case "got": sortReview(true); break;
        case "flip": flipReview(); break;
        case "prev": moveReview(-1); break;
        case "next": moveReview(1); break;
        case "quiz": studyQuizSetup(id); break;
        case "sync": syncStudySets(true); break;
        case "clear-history":
            if (await askConfirm("Clear all quiz history on this device?")) {
                studyHistory = [];
                studyWriteList("history", studyHistory);
                studyHome("history");
            }
            break;
        default: return;
    }

    if (["home", "tab", "new-set", "edit-set", "open", "add-card", "edit-card", "review", "review-learning", "review-again", "review-missed", "quiz"].includes(el.dataset.study)) {
        window.scrollTo(0, 0);
    }
});
