// Shared Project Management System page script (revision round 2026-12-07).
// Round 9 (2026-12-08): the Reports "Show More" control is a real button
// again ([data-show-more], target #activity-extra) — the wiring below
// toggles the extra Activity Stream items and flips the label Show More /
// Show Less. (Round 3 had retired it to a placeholder link; Round 9 restored it.)
(function () {
  document.querySelectorAll('[data-show-more]').forEach(function (btn) {
    var target = btn.getAttribute('data-show-more-target');
    var panel = target ? document.querySelector(target) : null;
    if (!panel) return;
    btn.addEventListener('click', function () {
      var hidden = panel.classList.toggle('hidden');
      btn.textContent = hidden ? 'Show More' : 'Show Less';
      btn.setAttribute('aria-expanded', hidden ? 'false' : 'true');
    });
  });
})();
