// study-quiz.js: quiz options, the quiz and its results.

// ======================================================================
// Quiz
// ======================================================================
// Quiz options for a set: number of questions, question type (multiple choice or identification), shuffle, explanations.
function studyQuizSetup(id) {
    const set = findSet(id);
    if (!set || !set.cards.length) {
        toast("Add flashcards before taking a quiz.", "warning");
        return;
    }
    studyActiveSetId = id;
    const total = set.cards.length;
    const multiple = set.cards.filter(isMultipleChoice).length;

    studyContent().innerHTML = `
        ${studyHeader("Quiz", "", "open", "Back to set", set.id)}
        <form id="quiz-setup" class="paper quiz-setup">
            <header class="paper-head"><h3>${safe(set.title)}</h3><p>${plural(total, "card")} to draw from</p></header>
            <label>Number of questions
                <select id="quiz-count">
                    ${[5, 10, 15, 20].filter(function (n) { return n < total; }).map(function (n) { return `<option value="${n}">${n} questions</option>`; }).join("")}
                    <option value="all" selected>All ${plural(total, "question")}</option>
                </select>
            </label>
            <label>Question type
                <select id="quiz-type">
                    <option value="all">Mixed</option>
                    <option value="multiple" ${multiple ? "" : "disabled"}>Multiple choice only (${multiple})</option>
                    <option value="identification">Type the answer</option>
                </select>
            </label>
            <label class="check"><input type="checkbox" id="quiz-shuffle" checked> Shuffle questions</label>
            <label class="check"><input type="checkbox" id="quiz-explanations" checked> Show explanations in the results</label>
            <button type="submit">Start quiz</button>
        </form>
    `;

    document.getElementById("quiz-setup").addEventListener("submit", function (event) {
        event.preventDefault();
        const type = document.getElementById("quiz-type").value;
        const countValue = document.getElementById("quiz-count").value;
        let pool = type === "multiple" ? set.cards.filter(isMultipleChoice) : set.cards.slice();

        if (pool.length === 0) {
            toast("No cards have valid multiple-choice options. Add options that include the correct answer first.", "warning");
            return;
        }
        if (document.getElementById("quiz-shuffle").checked) {
            pool = shuffled(pool);
        }
        if (countValue !== "all") {
            pool = pool.slice(0, Number(countValue));
        }

        studyQuiz = {
            setId: set.id,
            title: set.title,
            showExplanations: document.getElementById("quiz-explanations").checked,
            questions: pool.map(function (card) {
                const multipleChoice = type !== "identification" && isMultipleChoice(card);
                return { card: card, type: multipleChoice ? "multiple" : "identification", choices: multipleChoice ? shuffled(card.choices) : [] };
            })
        };
        renderQuiz();
    });
}

// The letter for a choice: 0 is A, 1 is B. Past Z it starts over.
function choiceLetter(i) {
    return String.fromCharCode(65 + i % 26);
}

// Draws the quiz as one test paper: choices for multiple-choice cards, a text box for the rest.
function renderQuiz() {
    const quiz = studyQuiz;
    const total = quiz.questions.length;

    studyContent().innerHTML = `
        ${studyHeader("Quiz", "", "open", "Leave quiz", quiz.setId)}
        <form id="quiz-form" class="paper" novalidate>
            <header class="paper-head"><h3>${safe(quiz.title)}</h3><p>${plural(total, "question")}</p></header>
            <p class="quiz-progress" id="quiz-progress" aria-live="polite">0 of ${total} answered</p>
            <ol class="paper-items">${quiz.questions.map(function (q, index) {
                const card = q.card;
                return `
                    <li>
                        <span class="paper-number" aria-hidden="true">${index + 1}.</span>
                        <fieldset>
                            <legend><span class="study-sr">Question ${index + 1}: </span>${safe(card.question)}</legend>
                            ${card.description ? `<p class="hint">${safe(card.description)}</p>` : ""}
                            ${card.image ? `<img src="${card.image}" alt="">` : ""}
                            ${q.type === "multiple"
                                ? q.choices.map(function (choice, i) {
                                    return `<label class="quiz-option"><input type="radio" name="q${index}" value="${i}"><span class="quiz-letter" aria-hidden="true">${choiceLetter(i)}</span><span>${safe(choice)}</span></label>`;
                                }).join("")
                                : `<input type="text" class="quiz-line" name="q${index}" aria-label="Your answer to question ${index + 1}" autocomplete="off">`}
                        </fieldset>
                    </li>
                `;
            }).join("")}</ol>
            <div class="paper-foot"><button type="submit">Submit quiz</button></div>
        </form>
    `;

    const form = document.getElementById("quiz-form");

    function answers() {
        return quiz.questions.map(function (q, index) {
            if (q.type === "multiple") {
                const picked = form.querySelector(`[name="q${index}"]:checked`);
                return picked ? q.choices[Number(picked.value)] : "";
            }
            return form.querySelector(`[name="q${index}"]`).value.trim();
        });
    }

    form.addEventListener("input", function () {
        const done = answers().filter(Boolean).length;
        document.getElementById("quiz-progress").textContent = done + " of " + total + " answered";
    });

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const given = answers();
        const missing = given.filter(function (a) { return !a; }).length;
        if (missing && !await askConfirm("You have " + plural(missing, "unanswered question") + ". Submit anyway?")) {
            return;
        }
        finishQuiz(given);
    });
}

// Marks the answers, shows the marked paper, puts missed cards in "Still learning" and adds the score to the history (last 100 kept).
function finishQuiz(given) {
    const quiz = studyQuiz;
    let score = 0;

    const results = quiz.questions.map(function (q, index) {
        const correct = normAnswer(given[index]) === normAnswer(q.card.answer) && given[index] !== "";
        if (correct) {
            score++;
        }
        return { card: q.card, answer: given[index], correct: correct };
    });

    const total = results.length;
    const percentage = Math.round((score / total) * 100);

    studyHistory.unshift({
        id: studyId(),
        setId: quiz.setId,
        title: quiz.title,
        score: score,
        total: total,
        percentage: percentage,
        date: new Date().toISOString()
    });
    studyHistory = studyHistory.slice(0, 100);
    studyWriteList("history", studyHistory);

    quiz.missed = results.filter(function (r) { return !r.correct; }).map(function (r) { return r.card; });
    if (quiz.missed.length) {
        markLearning(quiz.missed, true);
    }

    const message = percentage >= 90 ? "Excellent work! You know this material well."
        : percentage >= 75 ? "Good job! Review the questions you missed."
        : percentage >= 50 ? "Keep practicing. You are making progress."
        : "Take some time to review the flashcards, then try again.";

    studyContent().innerHTML = `
        ${studyHeader("Quiz results", "", "open", "Back to set", quiz.setId)}
        <article class="paper">
            <header class="paper-head paper-marked">
                <div><h3>${safe(quiz.title)}</h3><p>${message}</p></div>
                <p class="paper-score"><span class="study-sr">Score: </span><strong>${score}/${total}</strong><span>${percentage}%</span></p>
            </header>
            <div class="study-main-actions">
                ${quiz.missed.length ? `<button type="button" data-study="review-missed" data-id="${quiz.setId}">Review the ${quiz.missed.length === 1 ? "one" : quiz.missed.length} you missed</button>` : ""}
                <button type="button" class="${quiz.missed.length ? "study-second" : ""}" data-study="quiz" data-id="${quiz.setId}">Try again</button>
            </div>
            <ol class="paper-items">${results.map(function (r, index) {
                return `
                    <li class="${r.correct ? "is-right" : "is-wrong"}">
                        <span class="paper-number" aria-hidden="true">${index + 1}.</span>
                        <div>
                            <h4>${safe(r.card.question)}</h4>
                            <p class="paper-given"><svg class="ico" role="img" aria-label="${r.correct ? "Correct" : "Incorrect"}"><use href="#i-${r.correct ? "tick" : "x"}"/></svg><span><span class="study-sr">Your answer: </span>${r.answer ? (r.correct ? safe(r.answer) : `<s>${safe(r.answer)}</s>`) : "No answer"}</span></p>
                            ${r.correct ? "" : `<p class="paper-correction">Answer: <strong>${safe(r.card.answer)}</strong></p>`}
                            ${quiz.showExplanations && r.card.explanation ? `<p class="hint">${safe(r.card.explanation)}</p>` : ""}
                        </div>
                    </li>
                `;
            }).join("")}</ol>
        </article>
    `;
    window.scrollTo(0, 0);
}
