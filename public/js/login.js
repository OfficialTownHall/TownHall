/**
 * Login page — placeholder only.
 * The sign-in form never submits and credentials are never sent anywhere;
 * Google / Apple buttons are placeholders (no OAuth wired in).
 */
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("login-form");
  if (form) {
    form.addEventListener("submit", (e) => e.preventDefault());
  }
});
