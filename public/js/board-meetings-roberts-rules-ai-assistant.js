/**
 * Board meeting room — page-specific behaviour (front-end only).
 * - Robert's Rules wizard: clicking a step activates it and shows its panel.
 * - Question 1 Yes/No toggle.
 * - Placeholder chat (Chat tab): Send appends your message; nothing is sent
 *   anywhere and nothing is stored.
 * - AI Agent toolbar: dropdown options update their button label; B/I/U
 *   buttons toggle a pressed state (no editor is wired in).
 */
document.addEventListener("DOMContentLoaded", () => {
  /* ---------- Robert's Rules wizard ---------- */
  const stepButtons = Array.from(document.querySelectorAll("[data-wizard-step]"));
  const wizardPanels = Array.from(document.querySelectorAll("[data-wizard-panel]"));

  function setStep(name) {
    stepButtons.forEach((btn) => {
      const on = btn.dataset.wizardStep === name;
      const label = btn.querySelector(".wizard-step");
      if (label) label.classList.toggle("active", on);
      const dot = btn.querySelector(".wizard-dot");
      if (dot) {
        dot.classList.toggle("bg-brand", on);
        dot.classList.toggle("border-brand", on);
        dot.classList.toggle("bg-gray-400", !on);
        dot.classList.toggle("border-gray-400", !on);
      }
      btn.setAttribute("aria-current", on ? "step" : "false");
    });
    wizardPanels.forEach((panel) => {
      panel.classList.toggle("hidden", panel.dataset.wizardPanel !== name);
    });
  }

  stepButtons.forEach((btn) => {
    btn.addEventListener("click", () => setStep(btn.dataset.wizardStep));
  });

  /* ---------- Question 1: Yes / No toggle ---------- */
  const yesBtn = document.getElementById("question-yes");
  const noBtn = document.getElementById("question-no");
  if (yesBtn && noBtn) {
    const VOTE_ON = "bg-[#2e9be6]";
    const VOTE_OFF = "bg-gray-400";
    const paintVote = (btn, on) => {
      const box = btn.querySelector(".vote-box");
      if (box) {
        box.classList.toggle(VOTE_ON, on);
        box.classList.toggle(VOTE_OFF, !on);
      }
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    };
    const setVote = (choice) => {
      paintVote(yesBtn, choice === "yes");
      paintVote(noBtn, choice === "no");
    };
    yesBtn.addEventListener("click", () => setVote("yes"));
    noBtn.addEventListener("click", () => setVote("no"));
  }

  /* ---------- Placeholder chat (Chat tab) ---------- */
  const chatList = document.getElementById("chat-messages");
  const chatInput = document.getElementById("chat-input");
  const chatSend = document.getElementById("chat-send");
  const youTemplate = document.getElementById("chat-template-you");

  function sendChat() {
    if (!chatList || !chatInput || !youTemplate) return;
    const text = chatInput.value.trim();
    if (text === "") return;
    const node = youTemplate.content.cloneNode(true);
    const textEl = node.querySelector(".chat-text");
    if (textEl) textEl.textContent = text;
    chatList.appendChild(node);
    chatInput.value = "";
    chatList.scrollTop = chatList.scrollHeight;
    chatInput.focus();
  }

  if (chatSend) chatSend.addEventListener("click", sendChat);
  if (chatInput) {
    chatInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        sendChat();
      }
    });
  }

  /* ---------- AI Agent toolbar: dropdown options update the button label ---------- */
  document.querySelectorAll("[data-dropdown-btn]").forEach((btn) => {
    const menu = btn.parentElement.querySelector("[data-dropdown-menu]");
    if (!menu) return;
    menu.querySelectorAll("[data-dropdown-option]").forEach((opt) => {
      opt.addEventListener("click", () => {
        const label = btn.querySelector("[data-dropdown-label]");
        if (label) label.textContent = opt.dataset.dropdownOption;
      });
    });
  });

  /* ---------- AI Agent toolbar: B / I / U pressed state (visual only) ---------- */
  document.querySelectorAll("[data-format-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const on = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.style.backgroundColor = on ? "#d1d5db" : "";
    });
  });
});
