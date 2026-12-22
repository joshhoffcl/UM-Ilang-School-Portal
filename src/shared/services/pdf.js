// pdf.js: builds the downloadable PDF reports (Class Overview and Class Attendance) in the browser.
// jsPDF and its table plugin load from the CDN on first use only, so pages that never export pay nothing.
// The data comes from the user's own queries, so row level security already limits a report to what they may see.

const PDF_LIBS = [
    "https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js",
    "https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js"
];
let pdfLibsReady = null;

function loadScriptOnce(src) {
    return new Promise(function (resolve, reject) {
        const tag = document.createElement("script");
        tag.src = src;
        tag.onload = resolve;
        tag.onerror = function () { tag.remove(); reject(new Error("Could not load " + src)); };
        document.head.appendChild(tag);
    });
}

// Loads both libraries in order (the plugin needs jsPDF). A failure clears the cache so the next try reloads.
function loadPdfLibs() {
    if (!pdfLibsReady) {
        pdfLibsReady = PDF_LIBS.reduce(function (chain, src) {
            return chain.then(function () { return loadScriptOnce(src); });
        }, Promise.resolve()).catch(function (error) {
            pdfLibsReady = null;
            throw error;
        });
    }
    return pdfLibsReady;
}

// "Grade 10 - Rizal" -> "grade-10-rizal" for file names.
function pdfSlug(text) {
    return String(text || "report").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "report";
}

// Builds and downloads one PDF.
// report: { title, filename, meta: [[label, value]], sections: [{ heading, summary?, columns, rows, empty? }] }
async function downloadReportPdf(report) {
    await loadPdfLibs();
    const doc = new window.jspdf.jsPDF({ unit: "pt", format: "a4" });
    const brand = [139, 26, 46];   // --primary
    const ink = [43, 26, 29];      // --text
    const muted = [122, 90, 96];   // --muted
    const margin = 44;
    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    const generated = new Date().toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" });

    // Header block.
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor.apply(doc, brand);
    doc.text("EDUCENTRAL · UM ILANG HIGH SCHOOL", margin, margin);
    doc.setFontSize(18);
    doc.setTextColor.apply(doc, ink);
    doc.text(report.title, margin, margin + 24);

    let y = margin + 46;
    doc.setFontSize(10);
    report.meta.concat([["Generated", generated]]).forEach(function (pair) {
        if (pair[1] == null || pair[1] === "") {
            return;
        }
        const lines = doc.splitTextToSize(String(pair[1]), width - margin * 2 - 110);
        doc.setFont("helvetica", "bold");
        doc.setTextColor.apply(doc, muted);
        doc.text(pair[0], margin, y);
        doc.setFont("helvetica", "normal");
        doc.setTextColor.apply(doc, ink);
        doc.text(lines, margin + 110, y);
        y += 15 * lines.length;
    });
    doc.setDrawColor(232, 208, 212);
    doc.line(margin, y, width - margin, y);
    y += 26;

    report.sections.forEach(function (section) {
        if (y > height - 140) {
            doc.addPage();
            y = margin;
        }
        doc.setFont("helvetica", "bold");
        doc.setFontSize(13);
        doc.setTextColor.apply(doc, ink);
        doc.text(section.heading, margin, y);
        if (section.summary) {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(10);
            doc.setTextColor.apply(doc, muted);
            const lines = doc.splitTextToSize(section.summary, width - margin * 2);
            doc.text(lines, margin, y + 16);
            y += 4 + lines.length * 12;
        }
        doc.autoTable({
            startY: y + 14,
            margin: { left: margin, right: margin, bottom: 50 },
            head: [section.columns],
            body: section.rows.length ? section.rows : [[{ content: section.empty || "Nothing to show.", colSpan: section.columns.length }]],
            theme: "grid",
            styles: { font: "helvetica", fontSize: 9, cellPadding: 5, textColor: ink, lineColor: [232, 208, 212], lineWidth: 0.5, overflow: "linebreak" },
            headStyles: { fillColor: brand, textColor: [255, 255, 255], fontStyle: "bold" },
            alternateRowStyles: { fillColor: [253, 245, 246] }
        });
        y = doc.lastAutoTable.finalY + 30;
    });

    // Footer on every page: title and page numbers.
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor.apply(doc, muted);
        doc.text(report.title, margin, height - 24);
        doc.text("Page " + i + " of " + pages, width - margin, height - 24, { align: "right" });
    }

    doc.save(report.filename);
}

// Reads every row of a query in pages of 1000, so the API's row cap cannot cut a report short.
// build(from, to) returns a fresh query with .range(from, to) applied.
async function fetchAllRows(build) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await build(from, from + 999);
        if (error) {
            throw error;
        }
        rows.push.apply(rows, data);
        if (data.length < 1000) {
            return rows;
        }
    }
}
