(function () {
  const menuToggle = document.getElementById("menuToggle");
  const mobileNav = document.getElementById("mobileNav");
  const form = document.getElementById("bookingForm");
  const serviceSelect = document.getElementById("serviceSelect");
  const masterSelect = document.getElementById("masterSelect");
  const visitDate = document.getElementById("visitDate");
  const visitTime = document.getElementById("visitTime");
  const formError = document.getElementById("formError");
  const telegramPreview = document.getElementById("telegramPreview");
  const previewTitle = document.getElementById("previewTitle");
  const previewBody = document.getElementById("previewBody");
  const submitBtn = document.getElementById("submitBtn");

  // Мінімальна дата — сьогодні
  const today = new Date().toISOString().split("T")[0];
  visitDate.value = today;
  visitDate.min = today;

  // Мобільне меню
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

  function scrollToBooking() {
    document.getElementById("booking").scrollIntoView({ behavior: "smooth" });
  }

  // Швидкий вибір слота з першого екрана
  document.querySelectorAll(".slot-pick").forEach((btn) => {
    btn.addEventListener("click", () => {
      serviceSelect.value = btn.dataset.service;
      visitTime.value = btn.dataset.time;
      visitDate.value = today;
      scrollToBooking();
      document.getElementById("clientName").focus();
    });
  });

  // Вибір послуги з картки прайсу
  document.querySelectorAll(".select-service").forEach((btn) => {
    btn.addEventListener("click", () => {
      serviceSelect.value = btn.dataset.service;
      scrollToBooking();
    });
  });

  // Вибір майстра з картки команди
  document.querySelectorAll(".select-master").forEach((btn) => {
    btn.addEventListener("click", () => {
      masterSelect.value = btn.dataset.master;
      scrollToBooking();
    });
  });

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
      return;
    }

    if (phone.length < 6) {
      formError.textContent = "Вкажіть номер телефону або @username у Telegram для зв'язку.";
      formError.hidden = false;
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
    } catch (err) {
      formError.textContent = err.message || "Помилка відправки. Спробуйте ще раз.";
      formError.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Записатися онлайн";
    }
  });
})();
