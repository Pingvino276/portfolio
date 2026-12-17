(function () {
  const menuBtn = document.getElementById("menuBtn");
  const mobileDrawer = document.getElementById("mobileDrawer");
  const totalPriceEl = document.getElementById("totalPrice");
  const totalHoursEl = document.getElementById("totalHours");
  const stickyTotalEl = document.getElementById("stickyTotal");
  const selectedList = document.getElementById("selectedList");
  const stoForm = document.getElementById("stoForm");
  const stoError = document.getElementById("stoError");
  const stoSubmitBtn = document.getElementById("stoSubmitBtn");
  const tgPreview = document.getElementById("tgPreview");
  const tgTitle = document.getElementById("tgTitle");
  const tgBody = document.getElementById("tgBody");

  menuBtn.addEventListener("click", () => {
    const isOpen = !mobileDrawer.hidden;
    mobileDrawer.hidden = isOpen;
    menuBtn.setAttribute("aria-expanded", String(!isOpen));
  });

  mobileDrawer.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      mobileDrawer.hidden = true;
      menuBtn.setAttribute("aria-expanded", "false");
    });
  });

  // Scroll-triggered stagger reveal with reduced-motion support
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

  function roundTo50(num) {
    return Math.round(num / 50) * 50;
  }

  function formatUAH(num) {
    return `${Math.round(num).toLocaleString("uk-UA")} грн`;
  }

  function getState() {
    const carRadio = document.querySelector('input[name="carClass"]:checked');
    const coeff = Number(carRadio.dataset.coeff);
    const carLabel = carRadio.dataset.label;
    const visitSlot = document.querySelector('input[name="visitSlot"]:checked').value;

    const works = Array.from(document.querySelectorAll('input[name="work"]:checked')).map((el) => ({
      label: el.dataset.label,
      price: roundTo50(Number(el.dataset.price) * coeff),
      hours: Number(el.dataset.hours)
    }));

    const total = works.reduce((sum, w) => sum + w.price, 0);
    const hours = works.reduce((sum, w) => sum + w.hours, 0);

    return { carLabel, visitSlot, works, total, hours };
  }

  function render() {
    const state = getState();
    const priceText = state.total > 0 ? `від ${formatUAH(state.total)}` : "0 грн";
    totalPriceEl.textContent = state.total > 0 ? priceText : "0 грн (оберіть послугу)";
    stickyTotalEl.textContent = priceText;
    totalHoursEl.textContent = state.hours > 0 ? `~${state.hours} год` : "за запитом";

    selectedList.innerHTML = "";
    if (state.works.length === 0) {
      const li = document.createElement("li");
      li.textContent = "Оберіть хоча б одну послугу зліва";
      selectedList.appendChild(li);
      return;
    }

    state.works.forEach((item) => {
      const li = document.createElement("li");
      const span = document.createElement("span");
      span.textContent = item.label;
      const strong = document.createElement("strong");
      strong.className = "mono";
      strong.textContent = `від ${formatUAH(item.price)}`;
      li.appendChild(span);
      li.appendChild(strong);
      selectedList.appendChild(li);
    });
  }

  // Category filtering inside calculator
  const tabBtns = document.querySelectorAll(".tab-btn");
  const workCards = document.querySelectorAll(".work-card");

  function setCategoryFilter(filter) {
    tabBtns.forEach((b) => {
      const active = b.dataset.filter === filter;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    });
    workCards.forEach((card) => {
      card.hidden = filter !== "all" && card.dataset.category !== filter;
    });
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => setCategoryFilter(btn.dataset.filter));
  });

  // Hero quick picks
  document.querySelectorAll(".quick-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const workVal = btn.dataset.work;
      setCategoryFilter("all");
      const checkbox = document.querySelector(`input[name="work"][value="${workVal}"]`);
      if (checkbox) {
        checkbox.checked = true;
        render();
      }
      document.getElementById("calculator").scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth" });
      document.getElementById("carModel").focus({ preventScroll: true });
    });
  });

  document.querySelectorAll('input[name="carClass"], input[name="work"], input[name="visitSlot"]').forEach((input) => {
    input.addEventListener("change", render);
  });

  async function sendToTelegram(text) {
    const cfg = window.STO_CONFIG || {};
    if (!cfg.telegramBotToken || !cfg.telegramChatId) {
      return { mode: "demo" };
    }

    const url = `https://api.telegram.org/bot${cfg.telegramBotToken}/sendMessage`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: cfg.telegramChatId, text })
    });

    if (!res.ok) {
      throw new Error("Помилка доставки заявки в Telegram");
    }
    return { mode: "live" };
  }

  stoForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    stoError.hidden = true;
    tgPreview.hidden = true;

    const state = getState();
    const carModel = document.getElementById("carModel").value.trim();
    const name = document.getElementById("driverName").value.trim();
    const phone = document.getElementById("driverPhone").value.trim();
    const comment = document.getElementById("visitComment").value.trim();

    if (state.works.length === 0) {
      stoError.textContent = "Оберіть хоча б одну роботу в калькуляторі.";
      stoError.hidden = false;
      return;
    }

    if (carModel.length < 3) {
      stoError.textContent = "Вкажіть марку та модель авто.";
      stoError.hidden = false;
      document.getElementById("carModel").focus();
      return;
    }

    if (name.length < 2 || phone.length < 6) {
      stoError.textContent = "Вкажіть ім'я та контакт для зв'язку.";
      stoError.hidden = false;
      return;
    }

    const worksSummary = state.works.map((w) => `- ${w.label}`).join("\n");
    const lines = [
      `Нова заявка на СТО — ${(window.STO_CONFIG && window.STO_CONFIG.serviceName) || "AutoPoint СТО"}`,
      `Клієнт: ${name}`,
      `Контакт: ${phone}`,
      `Авто: ${carModel} (${state.carLabel})`,
      `Час візиту: ${state.visitSlot}`,
      `Роботи:\n${worksSummary}`,
      `Орієнтовна сума: від ${formatUAH(state.total)}`
    ];
    if (comment) {
      lines.push(`Коментар: ${comment}`);
    }

    const message = lines.join("\n");

    stoSubmitBtn.disabled = true;
    stoSubmitBtn.textContent = "Надсилаємо...";

    try {
      const res = await sendToTelegram(message);
      tgTitle.textContent =
        res.mode === "live"
          ? "Заявку надіслано майстру в Telegram"
          : "Демо-режим: ось таке повідомлення приходить майстру СТО";
      tgBody.textContent = message;
      tgPreview.hidden = false;
    } catch (err) {
      stoError.textContent = err.message || "Помилка відправки.";
      stoError.hidden = false;
    } finally {
      stoSubmitBtn.disabled = false;
      stoSubmitBtn.textContent = "Записатися в Telegram";
    }
  });

  render();
})();
