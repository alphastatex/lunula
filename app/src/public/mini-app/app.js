const form = document.getElementById("lead-form");
const serviceSelect = document.getElementById("service");
const masterSelect = document.getElementById("master");
const dateInput = document.getElementById("date");
const slotsBox = document.getElementById("slots");
const submit = document.getElementById("submit");
const message = document.getElementById("message");
const serviceHint = document.getElementById("service-hint");

const webApp = window.Telegram && window.Telegram.WebApp;
if (webApp) {
  try {
    webApp.ready();
    webApp.expand();
  } catch {
    // открыто вне Telegram — это нормально
  }
}

const state = {
  services: [],
  masters: [],
  selectedSlot: null,
};

function moscowToday() {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

function setMessage(text, kind) {
  message.textContent = text;
  message.className = `message message--${kind}`;
  message.hidden = false;
}

function hideMessage() {
  message.hidden = true;
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || `HTTP ${res.status}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

function option(value, label) {
  const node = document.createElement("option");
  node.value = value;
  node.textContent = label;
  return node;
}

function renderServices() {
  serviceSelect.replaceChildren(option("", "Выберите услугу"));
  for (const service of state.services) {
    serviceSelect.append(
      option(service.slug, `${service.name} · ${service.durationMin} мин · ${service.priceRub} ₽`),
    );
  }
}

function renderMasters() {
  masterSelect.replaceChildren(
    state.masters.length ? option("", "Выберите мастера") : option("", "Сначала выберите услугу"),
  );
  for (const master of state.masters) {
    masterSelect.append(option(master.slug, master.name));
  }
  masterSelect.disabled = state.masters.length === 0;
}

function resetSlots(text) {
  state.selectedSlot = null;
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = text;
  slotsBox.replaceChildren(hint);
}

function renderSlots(slots) {
  state.selectedSlot = null;
  if (!slots.length) {
    resetSlots("На эту дату свободного времени нет. Попробуйте другой день.");
    return;
  }
  slotsBox.replaceChildren();
  for (const slot of slots) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "slot";
    button.textContent = slot.time;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      state.selectedSlot = slot;
      for (const node of slotsBox.querySelectorAll(".slot")) {
        node.setAttribute("aria-pressed", "false");
      }
      button.setAttribute("aria-pressed", "true");
      hideMessage();
    });
    slotsBox.append(button);
  }
}

async function loadServices() {
  try {
    const data = await api("/api/services");
    state.services = data.services || [];
    renderServices();
  } catch {
    setMessage("Не удалось загрузить услуги. Обновите страницу.", "error");
  }
}

async function loadMasters() {
  const service = serviceSelect.value;
  state.masters = [];
  renderMasters();
  resetSlots("Выберите мастера и дату.");
  if (!service) return;

  try {
    const data = await api(`/api/masters?service=${encodeURIComponent(service)}`);
    state.masters = data.masters || [];
    renderMasters();
  } catch {
    setMessage("Не удалось загрузить мастеров.", "error");
  }
}

async function loadAvailability() {
  const master = masterSelect.value;
  const date = dateInput.value;
  if (!serviceSelect.value || !master || !date) return;

  const selected = state.services.find((item) => item.slug === serviceSelect.value);
  serviceHint.textContent = selected
    ? `${selected.name} · ${selected.durationMin} мин · ${selected.priceRub} ₽`
    : "";

  slotsBox.setAttribute("aria-busy", "true");
  resetSlots("Ищем свободное время…");
  try {
    const data = await api(
      `/api/availability?master=${encodeURIComponent(master)}&service=${encodeURIComponent(
        serviceSelect.value,
      )}&date=${encodeURIComponent(date)}`,
    );
    renderSlots(data.slots || []);
  } catch {
    resetSlots("Не удалось получить слоты. Попробуйте ещё раз.");
  } finally {
    slotsBox.removeAttribute("aria-busy");
  }
}

serviceSelect.addEventListener("change", loadMasters);
masterSelect.addEventListener("change", loadAvailability);
dateInput.addEventListener("change", loadAvailability);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideMessage();

  const data = new FormData(form);
  const payload = {
    service: serviceSelect.value,
    master: masterSelect.value,
    date: dateInput.value,
    slotStart: state.selectedSlot ? state.selectedSlot.start : null,
    name: String(data.get("name") || "").trim(),
    phone: String(data.get("phone") || "").trim(),
    comment: String(data.get("comment") || "").trim(),
    website: String(data.get("website") || ""),
    initData: webApp ? webApp.initData || "" : "",
  };

  if (!payload.service || !payload.master || !payload.date) {
    setMessage("Выберите услугу, мастера и дату.", "error");
    return;
  }
  if (!payload.slotStart) {
    setMessage("Выберите время.", "error");
    return;
  }
  if (!payload.name || !payload.phone) {
    setMessage("Укажите имя и телефон.", "error");
    return;
  }

  submit.disabled = true;
  try {
    const result = await api("/api/appointments", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    form.reset();
    state.selectedSlot = null;
    state.masters = [];
    renderMasters();
    resetSlots("Выберите мастера и дату.");
    const code = result.appointment && result.appointment.code;
    setMessage(
      code
        ? `Записались. Код записи: ${code}. Напомним за сутки и за 2 часа.`
        : "Записались. Мы свяжемся с вами.",
      "ok",
    );
    if (webApp && webApp.HapticFeedback) {
      webApp.HapticFeedback.notificationOccurred("success");
    }
    await loadServices();
  } catch (error) {
    const known = {
      "Это время уже занято.": "Это время только что заняли. Выберите другое.",
      "Слишком много попыток. Подождите минуту.": "Слишком много попыток. Подождите минуту.",
    };
    if (error.status === 401) {
      setMessage("Откройте запись через Telegram-бота и попробуйте снова.", "error");
    } else {
      setMessage(known[error.message] || "Не удалось записаться. Попробуйте ещё раз.", "error");
      if (error.status === 409) await loadAvailability();
    }
  } finally {
    submit.disabled = false;
  }
});

(async function boot() {
  const today = moscowToday();
  dateInput.min = today;
  await loadServices();
})();
