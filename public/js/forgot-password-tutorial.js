/* Forgot-password tutorial modal (login / register / forgot password).
   The council-meeting image on the right of those pages carries a play
   button; clicking it opens this modal and plays
   videos/forgot-password-tutorial.mp4 (logo intro/outro, captions).
   Close button, backdrop click and Escape close it and stop playback;
   focus returns to the play button. */
(function () {
  "use strict";
  var play = document.getElementById("forgot-tutorial-play");
  var modal = document.getElementById("forgot-tutorial-modal");
  var video = document.getElementById("forgot-tutorial-video");
  var closeBtn = document.getElementById("forgot-tutorial-close");
  var fsBtn = document.getElementById("forgot-tutorial-fullscreen");
  if (!play || !modal || !video || !closeBtn) return;

  function open() {
    modal.hidden = false;
    modal.style.display = "flex";
    document.body.style.overflow = "hidden";
    try { video.currentTime = 0; } catch (e) { /* not loaded yet */ }
    var p = video.play();
    if (p && p.catch) p.catch(function () {
      /* Autoplay with sound blocked: retry muted so the tutorial
         still starts; the visitor can unmute in the controls. */
      video.muted = true;
      video.play().catch(function () { /* controls remain available */ });
    });
    closeBtn.focus();
  }
  function close() {
    video.pause();
    try { video.currentTime = 0; } catch (e) { /* ignore */ }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(function () { /* ignore */ });
    }
    modal.hidden = true;
    modal.style.display = "none";
    document.body.style.overflow = "";
    play.focus();
  }
  play.addEventListener("click", open);
  closeBtn.addEventListener("click", close);
  modal.addEventListener("click", function (e) { if (e.target === modal) close(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !modal.hidden) close();
  });
  if (fsBtn) fsBtn.addEventListener("click", function () {
    var box = video.parentElement;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(function () { /* ignore */ });
    } else if (box && box.requestFullscreen) {
      box.requestFullscreen().catch(function () {
        if (video.requestFullscreen) video.requestFullscreen().catch(function () { /* ignore */ });
      });
    } else if (video.requestFullscreen) {
      video.requestFullscreen().catch(function () { /* ignore */ });
    }
  });
})();
