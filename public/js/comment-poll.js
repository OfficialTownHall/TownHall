/**
 * TownHall — Create a Comment Poll modal behaviour.
 *
 * The modal fragment (partials/modals/comment-poll.html) is injected into
 * #modal-root by js/modals.js, so an inline <script> inside the fragment
 * would not reliably run after injection. This file therefore delegates
 * from `document` and only acts on clicks inside #modal-root.
 *
 * - Clicking a red ".poll-remove" X deletes that option row and renumbers
 *   the remaining "Option N:" labels (and their input ids/names).
 * - Clicking ".poll-add" ("+ Add Option") appends a new option row with the
 *   same markup as the others (label + text input + its own red X).
 * - At least one option row is always kept: removing the last row is ignored.
 *
 * Include this file on every page that can open the comment-poll modal
 * (individual-petition-page.html today; the coordinator adds it site-wide
 * for the other comment pages).
 */
(function () {
  function renumber(list) {
    var rows = list.querySelectorAll(".poll-option");
    rows.forEach(function (row, i) {
      var n = i + 1;
      var label = row.querySelector(".poll-option-label");
      var input = row.querySelector("input");
      var removeBtn = row.querySelector(".poll-remove");
      if (label) {
        label.textContent = "Option " + n + ":";
        label.setAttribute("for", "poll-option-" + n);
      }
      if (input) {
        input.id = "poll-option-" + n;
        input.name = "poll-option-" + n;
      }
      if (removeBtn) removeBtn.setAttribute("aria-label", "Remove option " + n);
    });
  }

  function optionRowHTML(n) {
    return (
      '<div class="poll-option flex flex-wrap items-center gap-3">' +
      '<label class="poll-option-label w-16 shrink-0 sm:w-24 text-right text-lg font-bold text-gray-500" for="poll-option-' +
      n +
      '">Option ' +
      n +
      ':</label>' +
      '<input type="text" id="poll-option-' +
      n +
      '" name="poll-option-' +
      n +
      '" class="min-w-0 flex-1 rounded-md border border-gray-400 px-4 py-3 text-lg focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/40" />' +
      '<button type="button" class="poll-remove flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#a61e22] text-2xl font-bold text-white transition hover:bg-[#8a181c]" aria-label="Remove option ' +
      n +
      '">X</button>' +
      "</div>"
    );
  }

  document.addEventListener("click", function (e) {
    var root = document.getElementById("modal-root");
    if (!root) return;

    var removeBtn = e.target.closest(".poll-remove");
    if (removeBtn && root.contains(removeBtn)) {
      var list = removeBtn.closest("#poll-options");
      if (!list) return;
      if (list.querySelectorAll(".poll-option").length <= 1) return; // keep at least one option
      var row = removeBtn.closest(".poll-option");
      if (row) row.remove();
      renumber(list);
      return;
    }

    var addBtn = e.target.closest(".poll-add");
    if (addBtn && root.contains(addBtn)) {
      var listEl = document.getElementById("poll-options");
      if (!listEl) return;
      var next = listEl.querySelectorAll(".poll-option").length + 1;
      listEl.insertAdjacentHTML("beforeend", optionRowHTML(next));
    }
  });
})();
