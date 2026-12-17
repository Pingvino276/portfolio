(function () {
  const menuToggle = document.getElementById("menuToggle");
  const mobileNav = document.getElementById("mobileNav");
  const form = document.getElementById("bookingForm");
  const serviceSelect = document.getElementById("serviceSelect");
  const masterSelect = document.getElementById("masterSelect");
  const visitDate = document.getElementById("visitDate");
  const visitTime = document.getElementById("visitTime");
  const summaryService = document.getElementById("summaryService");
  const summaryTime = document.getElementById("summaryTime");
  const stickyService = document.getElementById("stickyService");
  const stickyTime = document.getElementById("stickyTime");
  const formError = document.getElementById("formError");
  const telegramPreview = document.getElementById("telegramPreview");
  const previewTitle = document.getElementById("previewTitle");
  const previewBody = document.getElementById("previewBody");
  const submitBtn = document.getElementById("submitBtn");

  const today = new Date().toISOString().split("T")[0];
  visitDate.value = today;
  visitDate.min = today;

  // Scroll reveal
  const revealItems = document.querySelectorAll(".reveal-item");
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReduced || !("IntersectionObserver" in window)) {
    revealItems.forEach((el) => el.classList.add("is-visible"));
  } else {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry, idx) => {
          if (entry.isIntersecting) {
            entry.target.style.transitionDelay = `${Math.min(idx * 60, 240)}ms`;
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealItems.forEach((el) => observer.observe(el));
  }

  function syncSummary() {
    summaryService.textContent = serviceSelect.value;
    summaryTime.textContent = `${visitDate.value} • ${visitTime.value}`;
    stickyService.textContent = serviceSelect.value;
    stickyTime.textContent = `${visitDate.value === today ? "Сьогодні" : visitDate.value} • ${visitTime.value}`;
  }

  menuToggle.addEventListener("click", () => {
    const isOpen = !mobileNav.hidden;
    mobileNav.hidden = isOpen;
    menuToggle.setAttribute("aria-expanded", String(!isOpen));
  });

  mobileNav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      mobileNav.hidden = true;
      menuToggle.setAttribute("aria-expanded", "false");
    });
  });

  // Service category tabs
  const filterTabs = document.querySelectorAll(".filter-tab");
  const serviceCards = document.querySelectorAll(".service-card");

  filterTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const cat = tab.dataset.cat;
      filterTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", String(active));
      });
      serviceCards.forEach((card) => {
        card.hidden = cat !== "all" && card.dataset.cat !== cat;
      });
    });
  });

  function scrollToBooking() {
    document.getElementById("booking").scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth" });
  }

  document.querySelectorAll(".slot-pick").forEach((btn) => {
    btn.addEventListener("click", () => {
      serviceSelect.value = btn.dataset.service;
      visitTime.value = btn.dataset.time;
      visitDate.value = today;
      syncSummary();
      scrollToBooking();
      document.getElementById("clientName").focus({ preventScroll: true });
    });
  });

  document.querySelectorAll(".select-service").forEach((btn) => {
    btn.addEventListener("click", () => {
      serviceSelect.value = btn.dataset.service;
      syncSummary();
      scrollToBooking();
    });
  });

  document.querySelectorAll(".select-master").forEach((btn) => {
    btn.addEventListener("click", () => {
      masterSelect.value = btn.dataset.master;
      syncSummary();
      scrollToBooking();
    });
  });

  serviceSelect.addEventListener("change", syncSummary);
  visitDate.addEventListener("change", syncSummary);
  visitTime.addEventListener("change", syncSummary);

  async function sendToTelegram(text) {
    const cfg = window.APP_CONFIG || {};
    if (!cfg.telegramBotToken || !cfg.telegramChatId) {
      return { sent: false, mode: "demo" };
    }

    const url = `https://api.telegram.org/bot${cfg.telegramBotToken}/sendMessage`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: cfg.telegramChatId,
        text
      })
    });

    if (!res.ok) {
      throw new Error("Не вдалося доставити повідомлення в Telegram");
    }
    return { sent: true, mode: "live" };
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    formError.hidden = true;
    telegramPreview.hidden = true;

    const name = document.getElementById("clientName").value.trim();
    const phone = document.getElementById("clientPhone").value.trim();

    if (name.length < 2) {
      formError.textContent = "Вкажіть ваше ім'я (мінімум 2 символи).";
      formError.hidden = false;
      document.getElementById("clientName").focus();
      return;
    }

    if (phone.length < 6) {
      formError.textContent = "Вкажіть номер телефону або @username у Telegram для зв'язку.";
      formError.hidden = false;
      document.getElementById("clientPhone").focus();
      return;
    }

    const messageText = [
      `Новий запис — ${(window.APP_CONFIG && window.APP_CONFIG.brandName) || "KRAFT CUT"}`,
      `Клієнт: ${name}`,
      `Контакт: ${phone}`,
      `Послуга: ${serviceSelect.value}`,
      `Майстер: ${masterSelect.value}`,
      `Дата і час: ${visitDate.value} о ${visitTime.value}`
    ].join("\n");

    submitBtn.disabled = true;
    submitBtn.textContent = "Надсилаємо...";

    try {
      const result = await sendToTelegram(messageText);
      previewTitle.textContent =
        result.mode === "live"
          ? "Заявку надіслано адміністратору в Telegram"
          : "Демо-режим: ось таке повідомлення приходить у Telegram";
      previewBody.textContent = messageText;
      telegramPreview.hidden = false;
      form.reset();
      visitDate.value = today;
      syncSummary();
    } catch (err) {
      formError.textContent = err.message || "Помилка відправки. Спробуйте ще раз.";
      formError.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Записатися онлайн";
    }
  });

  syncSummary();
})();
