/**
 * About Us — logo slider.
 *
 * Multi-logo carousel: the window shows 5 logos at a time on desktop
 * (3 on small screens, 2 on mobile — each slide is w-1/5 / sm:w-1/3 /
 * w-1/2) and each step — chevron, dot, or the auto-advance timer —
 * moves the track by exactly ONE logo.
 *
 * There are only 5 unique logos, so the track holds TWO copies of the
 * set (10 slides). `pos` is the leftmost visible logo, 0..5; at pos 5
 * the window shows the second copy, which is identical to pos 0, so
 * after the slide finishes the track snaps back to 0 with no transition
 * and the loop is seamless. Stepping back from 0 does the reverse
 * (snap to 5, then animate to 4).
 *
 * This slider is NOT the shared site.js track slider (that one moves a
 * full slide width per step); the section deliberately has no
 * [data-slider] attribute so site.js leaves it alone.
 */
document.addEventListener("DOMContentLoaded", () => {
  const slider = document.getElementById("logo-slider");
  if (!slider) return;
  const track = slider.querySelector(".slider-track");
  const slides = Array.from(slider.querySelectorAll(".logo-slide"));
  const dots = Array.from(slider.querySelectorAll("[data-slide-to]"));
  const prev = slider.querySelector("[data-slider-prev]");
  const next = slider.querySelector("[data-slider-next]");
  if (!track || slides.length === 0) return;

  const UNIQUE = 5; // unique logos; slides.length is 2 * UNIQUE
  const TRANSITION_MS = 550; // matches .slider-track in css/input.css
  const DELAY_MS = 4000;

  let pos = 0; // leftmost visible logo, 0..UNIQUE
  let snapTimer = null;
  let paused = false;

  function stepWidth() {
    return slides[0].getBoundingClientRect().width;
  }

  function render(animate) {
    track.style.transition = animate ? "" : "none";
    track.style.transform = "translateX(" + -pos * stepWidth() + "px)";
  }

  function updateDots() {
    const active = pos % UNIQUE;
    dots.forEach((dot, i) => {
      const isActive = i === active;
      dot.classList.toggle("bg-brand", isActive);
      dot.classList.toggle("bg-gray-300", !isActive);
      dot.setAttribute("aria-current", isActive ? "true" : "false");
    });
  }

  function clearSnap() {
    if (snapTimer !== null) {
      window.clearTimeout(snapTimer);
      snapTimer = null;
    }
  }

  function goTo(n) {
    clearSnap();
    pos = n;
    render(true);
    updateDots();
    if (pos === UNIQUE) {
      // Window now shows the second copy (= pos 0); snap back invisibly.
      snapTimer = window.setTimeout(() => {
        pos = 0;
        render(false);
        snapTimer = null;
      }, TRANSITION_MS + 50);
    }
  }

  function stepNext() {
    if (pos === UNIQUE) {
      // Mid-snap (or a fast double-click): restart cleanly from 0.
      pos = 0;
      render(false);
    }
    goTo(pos + 1);
  }

  function stepPrev() {
    clearSnap();
    if (pos === 0) {
      // Jump to the identical second copy, then animate one logo back.
      pos = UNIQUE;
      render(false);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => goTo(UNIQUE - 1));
      });
    } else {
      goTo(pos - 1);
    }
  }

  /* ---------- Auto-advance: every ~4s, pausing on hover ---------- */
  let timer = null;
  function start() {
    stop();
    timer = window.setInterval(() => {
      if (!paused) stepNext();
    }, DELAY_MS);
  }
  function stop() {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  }

  slider.addEventListener("mouseenter", () => {
    paused = true;
  });
  slider.addEventListener("mouseleave", () => {
    paused = false;
  });
  slider.addEventListener("click", (event) => {
    if (event.target.closest("[data-slider-prev], [data-slider-next], [data-slide-to]")) {
      start(); // manual use restarts the timer
    }
  });

  if (prev) prev.addEventListener("click", stepPrev);
  if (next) next.addEventListener("click", stepNext);
  dots.forEach((dot) => {
    dot.addEventListener("click", () => goTo(Number(dot.dataset.slideTo)));
  });

  // Item widths change with the viewport; keep the window aligned.
  window.addEventListener("resize", () => render(false));

  render(false);
  updateDots();
  start();
});
