/**
 * Notification / privacy preference toggles.
 * Front-end only: clicking a switch flips its visual state and
 * aria-checked; nothing is saved or sent anywhere (no back end yet).
 * Track colour and knob position are set inline so the flip works
 * regardless of which Tailwind classes the CSS build includes.
 */
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".pref-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const on = btn.getAttribute("aria-checked") === "true";
      btn.setAttribute("aria-checked", String(!on));
      btn.style.backgroundColor = !on ? "#155282" : "#d1d5db";
      const knob = btn.querySelector(".toggle-knob");
      if (knob) knob.style.left = !on ? "2rem" : "0.25rem";
    });
    // Hover: a blue (on) toggle darkens, like every other blue button.
    // (The hover class on the element can't do this — the inline
    // backgroundColor above wins over classes.)
    btn.addEventListener("mouseenter", () => {
      if (btn.getAttribute("aria-checked") === "true") btn.style.backgroundColor = "#0e3a5c";
    });
    btn.addEventListener("mouseleave", () => {
      btn.style.backgroundColor = btn.getAttribute("aria-checked") === "true" ? "#155282" : "#d1d5db";
    });
  });
});
