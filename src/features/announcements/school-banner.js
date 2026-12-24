// school-banner.js: the slideshow of school photos at the top of the Announcements page.

// To change the photos, replace these files (wide ones, about 1600 by 500) or add more lines.
// All three are cut from campus-web-large.jpg so the signs stay in view on phones and wide screens.
const BANNER_SLIDES = [
    { src: "assets/images/banner-1.jpg", alt: "The UM Ilang High School name on the campus roof sign" },
    { src: "assets/images/banner-2.jpg", alt: "The UM 80 anniversary sign in front of the school building" },
    { src: "assets/images/banner-3.jpg", alt: "Potted bougainvillea in the school garden" }
];
const BANNER_MS = 6000;

function bannerHtml() {
    return `
        <section class="school-banner" id="school-banner" aria-roledescription="carousel" aria-label="School photos">
            ${BANNER_SLIDES.map(function (s, i) {
                return `<img src="${s.src}" alt="${safeAttr(s.alt)}"${i ? ` aria-hidden="true" loading="lazy"` : ` class="active"`} width="1600" height="500">`;
            }).join("")}
            <div class="banner-controls">
                ${BANNER_SLIDES.map(function (s, i) {
                    return `<button type="button" class="banner-dot" data-slide="${i}" aria-label="Photo ${i + 1} of ${BANNER_SLIDES.length}" aria-pressed="${!i}"></button>`;
                }).join("")}
                <button type="button" class="banner-play" data-slide-play></button>
            </div>
        </section>`;
}

// Changes the photo every few seconds, except while the pointer or keyboard is on it, or after Pause.
// It starts paused for people who ask their device for less motion.
function startBanner() {
    const banner = document.getElementById("school-banner");
    const play = banner.querySelector("[data-slide-play]");
    let at = 0;
    let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;

    const show = function (next) {
        at = next % BANNER_SLIDES.length;
        banner.querySelectorAll("img").forEach(function (img, i) {
            img.classList.toggle("active", i === at);
            img.toggleAttribute("aria-hidden", i !== at);
            if (i !== at) img.setAttribute("aria-hidden", "true");
        });
        banner.querySelectorAll(".banner-dot").forEach(function (dot, i) { dot.setAttribute("aria-pressed", String(i === at)); });
    };
    const drawPlay = function () { play.textContent = playing ? "Pause" : "Play"; };
    drawPlay();

    banner.addEventListener("click", function (event) {
        const dot = event.target.closest("[data-slide]");
        if (dot) {
            show(Number(dot.dataset.slide));
        } else if (event.target === play) {
            playing = !playing;
            drawPlay();
        }
    });
    const timer = setInterval(function () {
        if (!banner.isConnected) {
            clearInterval(timer);  // another page is open
        } else if (playing && !document.hidden && !banner.matches(":hover, :focus-within")) {
            show(at + 1);
        }
    }, BANNER_MS);
}
