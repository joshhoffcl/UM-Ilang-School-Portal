// time.js: reading, comparing and showing times.

// "13:30:00" becomes "13:30".
function shortTime(value) {
    return value ? value.slice(0, 5) : "";
}

// Display form of a time: "13:30" or "13:30:00" -> "1:30 PM". Use shortTime() for comparisons, not this.
function time12(value) {
    const hm = shortTime(value);
    if (!/^\d{1,2}:\d{2}$/.test(hm)) {
        return hm;
    }
    const [h, m] = hm.split(":").map(Number);
    return (h % 12 || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM");
}

// True when two time ranges overlap (used to spot room clashes).
function overlaps(startA, endA, startB, endB) {
    return startA < endB && endA > startB;
}
