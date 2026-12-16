(function () {
  const areaInput = document.getElementById("areaInput");
  const areaRange = document.getElementById("areaRange");
  const priceRangeEl = document.getElementById("priceRange");
  const durationTextEl = document.getElementById("durationText");
  const breakdownList = document.getElementById("breakdownList");
  const leadForm = document.getElementById("leadForm");
  const leadError = document.getElementById("leadError");
  const leadSubmitBtn = document.getElementById("leadSubmitBtn");
  const tgBox = document.getElementById("tgBox");
  const tgBoxTitle = document.getElementById("tgBoxTitle");
  const tgBoxBody = document.getElementById("tgBoxBody");

  const TIERS = {
    cosmetic: { label: "Косметичний ремонт", rate: 3400, weeksPer40Sqm: 3 },
    capital: { label: "Капітальний ремонт", rate: 5800, weeksPer40Sqm: 6 },
    turnkey: { label: "Ремонт під ключ", rate: 8200, weeksPer40Sqm: 9 }
  };

  function formatUAH(amount) {
    return `${Math.round(amount).toLocaleString("uk-UA")} грн`;
  }

  function clampArea(value) {
    const num = Number(value);
    if (Number.isNaN(num)) return 54;
    return Math.min(200, Math.max(20, Math.round(num)));
  }

  function getCalculation() {
    const area = clampArea(areaInput.value);
    const propertyType = document.querySelector('input[name="propertyType"]:checked').value;
    const tierKey = document.querySelector('input[name="tier"]:checked').value;
    const bathrooms = Number(document.querySelector('input[name="bathrooms"]:checked').value);

    const tier = TIERS[tierKey];
    const baseWork = area * tier.rate;
    const secondaryCoeff = propertyType === "secondary" ? 1.12 : 1;
    const secondaryDelta = Math.round(baseWork * (secondaryCoeff - 1));
    const extraBath = bathrooms === 2 ? 42000 : 0;

    const checkedExtras = Array.from(document.querySelectorAll('input[name="extras"]:checked')).map((el) => ({
      label: el.dataset.label,
      price: Number(el.dataset.price)
    }));

    const extrasTotal = checkedExtras.reduce((sum, item) => sum + item.price, 0);
    const subtotal = baseWork + secondaryDelta + extraBath + extrasTotal;

    const minTotal = Math.round((subtotal * 0.95) / 1000) * 1000;
    const maxTotal = Math.round((subtotal * 1.07) / 1000) * 1000;

    const baseWeeks = Math.max(2, Math.round((area / 40) * tier.weeksPer40Sqm));
    const extraWeeks = (propertyType === "secondary" ? 1 : 0) + (checkedExtras.length >= 2 ? 1 : 0);
    const minWeeks = baseWeeks + extraWeeks;
    const maxWeeks = minWeeks + 2;

    return {
      area,
      propertyLabel: propertyType === "secondary" ? "Вторинне житло (+12%)" : "Новобудова",
      tierLabel: tier.label,
      baseWork,
      secondaryDelta,
      extraBath,
      checkedExtras,
      minTotal,
      maxTotal,
      minWeeks,
      maxWeeks
    };
  }

  function render() {
    const calc = getCalculation();
    priceRangeEl.textContent = `${Math.round(calc.minTotal).toLocaleString("uk-UA")} – ${formatUAH(calc.maxTotal)}`;
    durationTextEl.textContent = `${calc.minWeeks} – ${calc.maxWeeks} тижнів`;

    const items = [
      { name: `${calc.tierLabel} (${calc.area} м²)`, val: formatUAH(calc.baseWork) }
    ];

    if (calc.secondaryDelta > 0) {
      items.push({ name: "Підготовка вторинного житла", val: `+${formatUAH(calc.secondaryDelta)}` });
    }
    if (calc.extraBath > 0) {
      items.push({ name: "Другий санвузол", val: `+${formatUAH(calc.extraBath)}` });
    }
    calc.checkedExtras.forEach((ex) => {
      items.push({ name: ex.label, val: `+${formatUAH(ex.price)}` });
    });

    breakdownList.innerHTML = "";
    items.forEach((item) => {
      const li = document.createElement("li");
      const span = document.createElement("span");
      span.textContent = item.name;
      const strong = document.createElement("strong");
      strong.textContent = item.val;
      li.appendChild(span);
      li.appendChild(strong);
      breakdownList.appendChild(li);
    });
  }

  areaRange.addEventListener("input", () => {
    areaInput.value = areaRange.value;
    render();
  });

  areaInput.addEventListener("input", () => {
    const val = clampArea(areaInput.value);
    areaRange.value = String(val);
    render();
  });

  areaInput.addEventListener("blur", () => {
    areaInput.value = String(clampArea(areaInput.value));
    render();
  });

  document.querySelectorAll('input[type="radio"], input[type="checkbox"]').forEach((input) => {
    input.addEventListener("change", render);
  });

  async function sendToTelegram(text) {
    const cfg = window.CALC_CONFIG || {};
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
      throw new Error("Не вдалося доставити заявку в Telegram");
    }
    return { mode: "live" };
  }

  leadForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    leadError.hidden = true;
    tgBox.hidden = true;

    const name = document.getElementById("leadName").value.trim();
    const phone = document.getElementById("leadPhone").value.trim();

    if (name.length < 2) {
      leadError.textContent = "Вкажіть ваше ім'я.";
      leadError.hidden = false;
      return;
    }

    if (phone.length < 6) {
      leadError.textContent = "Вкажіть номер телефону або @username у Telegram.";
      leadError.hidden = false;
      return;
    }

    const calc = getCalculation();
    const extrasText =
      calc.checkedExtras.length > 0
        ? calc.checkedExtras.map((e) => e.label).join(", ")
        : "Без додаткових робіт";

    const message = [
      `Заявка з калькулятора (${(window.CALC_CONFIG && window.CALC_CONFIG.companyName) || "RemontCalc"})`,
      `Клієнт: ${name}`,
      `Контакт: ${phone}`,
      `Об'єкт: ${calc.propertyLabel}, ${calc.area} м²`,
      `Формат: ${calc.tierLabel}`,
      `Додатково: ${extrasText}`,
      `Орієнтовний бюджет: ${calc.minTotal.toLocaleString("uk-UA")} – ${formatUAH(calc.maxTotal)}`,
      `Термін: ${calc.minWeeks} – ${calc.maxWeeks} тижнів`
    ].join("\n");

    leadSubmitBtn.disabled = true;
    leadSubmitBtn.textContent = "Надсилаємо...";

    try {
      const result = await sendToTelegram(message);
      tgBoxTitle.textContent =
        result.mode === "live"
          ? "Розрахунок надіслано майстру в Telegram"
          : "Демо-режим: ось такий кошторис падає майстру в Telegram";
      tgBoxBody.textContent = message;
      tgBox.hidden = false;
    } catch (err) {
      leadError.textContent = err.message || "Помилка відправки.";
      leadError.hidden = false;
    } finally {
      leadSubmitBtn.disabled = false;
      leadSubmitBtn.textContent = "Надіслати розрахунок у Telegram";
    }
  });

  render();
})();
