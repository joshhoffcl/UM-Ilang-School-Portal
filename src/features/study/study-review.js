// study-review.js: reviewing cards and sorting them into piles.

// ======================================================================
// Flashcard review
// ======================================================================
// The cards of a set the user last sorted into "Still learning".
function stillLearning(set) {
    return set.cards.filter(function (card) { return studyLearning.includes(card.id); });
}

// Puts cards in the "Still learning" pile (learning true) or takes them out, and saves the pile on this device.
function markLearning(cards, learning) {
    studyLearning = updatePile(studyLearning, cards.map(function (card) { return card.id; }), learning);
    studyWriteList("learning", studyLearning);
}

// Starts reviewing a set: all its cards, or only the ones given.
function startReview(id, cards) {
    const set = findSet(id);
    if (!set || !set.cards.length) {
        toast("Add flashcards before starting a review.", "warning");
        return;
    }
    studyActiveSetId = id;
    if (!ownsSet(set)) {
        ackNotices("study:" + id);
    }
    // sorted: card id -> true for Got it, false for Still learning.
    studyReview = { setId: id, cards: cards && cards.length ? cards : set.cards.slice(), index: 0, flipped: false, sorted: {} };
    renderReview();
}

// How many cards of this review went to one pile.
function pileCount(gotIt) {
    return Object.values(studyReview.sorted).filter(function (value) { return value === gotIt; }).length;
}

// One of the two piles. During a review it is also the button that sorts the current card into it.
function reviewPile(gotIt, current) {
    const count = pileCount(gotIt);
    return `
        <button type="button" class="pile ${gotIt ? "pile-got" : "pile-learning"}" data-study="${gotIt ? "got" : "learning"}"
            data-depth="${Math.min(3, count)}" aria-pressed="${current === gotIt}" ${studyReview.flipped ? "" : "disabled"}>
            <span>${gotIt ? "Got it" : "Still learning"}</span><b aria-label="${plural(count, "card")} so far">${count}</b>
        </button>
    `;
}

// Draws the current card with the two piles below it, or the summary after the last card.
function renderReview() {
    const set = studyReview && findSet(studyReview.setId);
    if (!set) {
        studyHome("sets");
        return;
    }

    const total = studyReview.cards.length;

    if (studyReview.index >= total) {
        const got = pileCount(true);
        const learning = pileCount(false);
        const skipped = total - got - learning;
        studyContent().innerHTML = `
            ${studyHeader("Review finished", safe(set.title), "open", "Back to set", set.id)}
            <div class="review-wrap">
                <dl class="pile-totals">
                    <div class="pile-learning" data-depth="${Math.min(3, learning)}"><dt>Still learning</dt><dd>${learning}</dd></div>
                    <div class="pile-got" data-depth="${Math.min(3, got)}"><dt>Got it</dt><dd>${got}</dd></div>
                </dl>
                ${skipped ? `<p class="hint">${plural(skipped, "card")} skipped.</p>` : ""}
                <div class="study-main-actions">
                    ${learning ? `<button type="button" data-study="review-again" data-id="${set.id}">Review the ${learning} still learning</button>` : ""}
                    <button type="button" class="${learning ? "study-second" : ""}" data-study="quiz" data-id="${set.id}">Take a quiz</button>
                    <button type="button" class="study-second" data-study="review" data-id="${set.id}">Review all cards</button>
                </div>
            </div>
        `;
        return;
    }

    const card = studyReview.cards[studyReview.index];
    const number = studyReview.index + 1;

    studyContent().innerHTML = `
        ${studyHeader(set.title, "", "open", "Back to set", set.id)}
        <div class="review-wrap">
            <div class="review-bar">
                <span role="status">Card ${number} of ${total}${studyReview.shuffled ? " · shuffled" : ""}</span>
                <button type="button" class="study-link" data-study="shuffle" ${total - studyReview.index > 1 ? "" : "disabled"}>Shuffle</button>
            </div>
            <button type="button" id="study-flashcard" class="flip-card ${studyReview.flipped ? "flipped" : ""}" data-study="flip" aria-label="${safeAttr(reviewLabel(card))}">
                <span class="flip-inner">
                    <span class="flip-face front">
                        <span class="flip-head"><span>Question</span><span>${number}</span></span>
                        <span class="flip-body">
                            <span class="flip-text">${safe(card.question)}</span>
                            ${card.description ? `<span class="flip-sub">${safe(card.description)}</span>` : ""}
                            ${card.image ? `<img src="${card.image}" alt="">` : ""}
                        </span>
                        <span class="flip-hint">Flip to see the answer</span>
                    </span>
                    <span class="flip-face back">
                        <span class="flip-head"><span>Answer</span><span>${number}</span></span>
                        <span class="flip-body">
                            <span class="flip-text">${safe(card.answer)}</span>
                            ${card.explanation ? `<span class="flip-sub">${safe(card.explanation)}</span>` : ""}
                        </span>
                    </span>
                </span>
            </button>
            <div class="piles">
                ${reviewPile(false, studyReview.sorted[card.id])}
                ${reviewPile(true, studyReview.sorted[card.id])}
            </div>
            <div class="review-bar">
                <button type="button" class="study-link" data-study="prev" ${studyReview.index === 0 ? "disabled" : ""}>Previous card</button>
                <button type="button" class="study-link" data-study="next">Skip</button>
            </div>
            <p class="hint review-keys">Space flips the card. Then press 1 for Still learning or 2 for Got it. Arrow keys move between cards.</p>
        </div>
    `;
}

// What a screen reader says for the card's visible side.
function reviewLabel(card) {
    return studyReview.flipped
        ? ["Answer: " + card.answer, card.explanation, "Select to see the question"].filter(Boolean).join("; ")
        : ["Question: " + card.question, card.description, "Select to see the answer"].filter(Boolean).join("; ");
}

// Keeps keyboard users on the card after the screen is redrawn.
function focusReviewCard() {
    const card = document.getElementById("study-flashcard");
    if (card) {
        card.focus({ preventScroll: true });
    }
}

// Goes to the previous (-1) or next (+1) card without sorting this one.
function moveReview(step) {
    if (!studyReview || studyReview.index + step < 0) {
        return;
    }
    studyReview.index += step;
    studyReview.flipped = false;
    renderReview();
    focusReviewCard();
}

// Flips the current card. Changes the card in place (no redraw) so the turn can animate.
function flipReview() {
    const card = document.getElementById("study-flashcard");
    if (!studyReview || !card) {
        return;
    }
    studyReview.flipped = !studyReview.flipped;
    card.classList.toggle("flipped", studyReview.flipped);
    card.setAttribute("aria-label", reviewLabel(studyReview.cards[studyReview.index]));
    document.querySelectorAll(".pile").forEach(function (pile) { pile.disabled = !studyReview.flipped; });
}

// Sorts the current card into a pile and goes to the next one.
function sortReview(gotIt) {
    if (!studyReview || !studyReview.flipped) {
        return;
    }
    const card = studyReview.cards[studyReview.index];
    studyReview.sorted[card.id] = gotIt;
    markLearning([card], !gotIt);
    moveReview(1);
}

// Shuffles this card and the ones after it; cards already gone through keep their place.
function shuffleReview() {
    const done = studyReview.cards.slice(0, studyReview.index);
    studyReview.shuffled = true;
    studyReview.cards = done.concat(shuffled(studyReview.cards.slice(studyReview.index)));
    studyReview.flipped = false;
    renderReview();
    focusReviewCard();
}

// Review keyboard shortcuts (Space/Enter flips, 1 and 2 sort, arrows move). Ignored while typing in a field.
document.addEventListener("keydown", function (event) {
    if (currentPage !== "study" || !document.getElementById("study-flashcard")) {
        return;
    }
    if (event.target.matches("input, textarea, select") || event.altKey || event.ctrlKey || event.metaKey) {
        return;
    }
    if (event.key === " " || event.key === "Enter") {
        if (event.target.closest("button") && event.target.id !== "study-flashcard") {
            return;
        }
        event.preventDefault();
        flipReview();
    } else if (event.key === "1" || event.key === "2") {
        sortReview(event.key === "2");
    } else if (event.key === "ArrowRight") {
        moveReview(1);
    } else if (event.key === "ArrowLeft") {
        moveReview(-1);
    }
});
