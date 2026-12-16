/**
 * TownHall — Change Password modal behaviour (front-end demo only).
 *
 * The modal markup is injected into #modal-root at open time
 * (js/modals.js), so all listeners are delegated from #modal-root.
 * Uses the vendored zxcvbn (js/vendor/zxcvbn.js, loaded on security.html)
 * to score the "New Password" field and update a strength meter
 * (bar + label: Weak / Fair / Good / Strong). Also checks that
 * "New Password" matches "Confirm Password" on input and on submit
 * attempt, showing an error below the fields when they differ.
 * Nothing is submitted or stored anywhere.
 */
document.addEventListener("DOMContentLoaded", () => {
  // #modal-root is injected by tools/assemble.js; fall back to document
  // so the handlers still work if the page is viewed pre-assembly.
  var root = document.getElementById("modal-root") || document;

  var LABELS = ["Weak", "Weak", "Fair", "Good", "Strong"];
  var COLORS = ["#dc2626", "#dc2626", "#f59e0b", "#2e7cc0", "#16a34a"];

  function updateStrength(value) {
    var bar = document.getElementById("cp-strength-bar");
    var label = document.getElementById("cp-strength-label");
    if (!bar || !label) return;
    if (!value) {
      bar.style.width = "0%";
      label.textContent = "";
      return;
    }
    var score = 0;
    if (typeof window.zxcvbn === "function") {
      try {
        score = window.zxcvbn(value).score; // 0-4
      } catch (e) {
        score = 0;
      }
    }
    bar.style.width = (score + 1) * 20 + "%";
    bar.style.backgroundColor = COLORS[score];
    label.textContent = LABELS[score];
  }

  function checkMatch() {
    var next = document.getElementById("cp-new");
    var confirm = document.getElementById("cp-confirm");
    var error = document.getElementById("cp-match-error");
    if (!next || !confirm || !error) return true;
    var mismatch =
      confirm.value !== "" && next.value !== confirm.value;
    error.classList.toggle("hidden", !mismatch);
    return !mismatch;
  }

  root.addEventListener("input", (e) => {
    if (!e.target || !e.target.id) return;
    if (e.target.id === "cp-new") {
      updateStrength(e.target.value);
      checkMatch();
    }
    if (e.target.id === "cp-confirm") checkMatch();
  });

  root.addEventListener("click", (e) => {
    var submit = e.target && e.target.closest
      ? e.target.closest("#cp-submit")
      : null;
    if (!submit) return;
    // Placeholder link to "#": validate only, never submit or store.
    var next = document.getElementById("cp-new");
    var confirm = document.getElementById("cp-confirm");
    var error = document.getElementById("cp-match-error");
    if (!checkMatch()) return;
    if (next && confirm && (next.value === "" || confirm.value === "")) {
      if (error) {
        error.textContent = "Please enter a new password and confirm it.";
        error.classList.remove("hidden");
      }
    }
  });
});
