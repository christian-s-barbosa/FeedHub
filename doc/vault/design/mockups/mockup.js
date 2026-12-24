/* Interactive helpers for FeedHub UI/UX mockups (strictly external, zero inline JS) */
(function () {
  const savedTheme = localStorage.getItem("feedhub_mockup_theme") || "kindle";
  const savedMode = localStorage.getItem("feedhub_mockup_mode") || "owner";

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("feedhub_mockup_theme", theme);
    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-set-theme") === theme);
    });
  }

  function applyMode(mode) {
    document.body.setAttribute("data-mode", mode);
    localStorage.setItem("feedhub_mockup_mode", mode);
    document.querySelectorAll("[data-set-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-set-mode") === mode);
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    applyTheme(savedTheme);
    applyMode(savedMode);

    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      btn.addEventListener("click", () => applyTheme(btn.getAttribute("data-set-theme")));
    });

    document.querySelectorAll("[data-set-mode]").forEach((btn) => {
      btn.addEventListener("click", () => applyMode(btn.getAttribute("data-set-mode")));
    });

    // Tabs on topic-tabs.html
    document.querySelectorAll("[data-tab-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-tab-target");
        document.querySelectorAll("[data-tab-target]").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        const panel = document.getElementById(target);
        if (panel) panel.classList.add("active");
      });
    });

    // TTS state simulator on article.html
    const ttsSelect = document.getElementById("tts-state-select");
    if (ttsSelect) {
      const updateTts = () => {
        document.querySelectorAll(".tts-state").forEach((el) => {
          el.classList.toggle("active", el.id === ttsSelect.value);
        });
      };
      ttsSelect.addEventListener("change", updateTts);
      updateTts();
    }
  });
})();
