/**
 * TownHall — Account Deactivation page behaviour (front-end demo only).
 *
 * The page used to be a two-column tab layout (left-hand option tabs +
 * right-hand detail panels) and this file kept each tab button's switch
 * visual in sync with the switch in its detail panel. That layout was
 * replaced by a single-column list of rows like security.html, so there
 * are no tabs or panels left to sync: the four toggles are now native
 * checkboxes whose on/off visuals are pure CSS (peer-checked).
 *
 * What this file does now:
 *  - Delete modals (partials/modals/delete-personal-information.html and
 *    delete-account-permanently.html): each modal's confirm button stays
 *    disabled until its "I understand..." checkbox is checked (the
 *    confirmation step). Confirming closes the modal and shows a
 *    front-end-demo notice on the page. No data is actually deleted.
 * All state is in-page only: nothing is deactivated or deleted.
 */
document.addEventListener("DOMContentLoaded", () => {
  var CONFIRMS = [
    { ack: "delete-personal-info-ack", confirm: "delete-personal-info-confirm" },
    { ack: "delete-account-ack", confirm: "delete-account-confirm" },
  ];

  // Reset a delete modal's checkbox and confirm button each time it
  // opens (site.js injects the markup synchronously in the same click
  // dispatch; reset on the next tick, after the markup is in place).
  document.addEventListener("click", (e) => {
    var trigger =
      e.target && e.target.closest
        ? e.target.closest(
            '[data-modal-open="delete-personal-information"], [data-modal-open="delete-account-permanently"]'
          )
        : null;
    if (!trigger) return;
    setTimeout(() => {
      CONFIRMS.forEach((pair) => {
        var ack = document.getElementById(pair.ack);
        var confirmBtn = document.getElementById(pair.confirm);
        if (ack) ack.checked = false;
        if (confirmBtn) confirmBtn.disabled = true;
      });
    }, 0);
  });

  // Confirmation step: enable the modal's Delete button only once its
  // acknowledgement checkbox is checked.
  document.addEventListener("change", (e) => {
    if (!e.target || !e.target.id) return;
    var pair = CONFIRMS.find((p) => p.ack === e.target.id);
    if (!pair) return;
    var confirmBtn = document.getElementById(pair.confirm);
    if (confirmBtn) confirmBtn.disabled = !e.target.checked;
  });

  // Confirming a delete is front-end only: show the demo notice on the
  // page and close the modal. Nothing is deleted.
  document.addEventListener("click", (e) => {
    var confirmBtn =
      e.target && e.target.closest
        ? e.target.closest(
            "#delete-personal-info-confirm, #delete-account-confirm"
          )
        : null;
    if (!confirmBtn || confirmBtn.disabled) return;
    var notice = document.getElementById("deactivation-notice");
    if (notice) {
      notice.textContent =
        confirmBtn.getAttribute("data-demo-notice") || "";
      notice.classList.remove("hidden");
    }
    if (window.TownhallModals) window.TownhallModals.close();
  });
});
