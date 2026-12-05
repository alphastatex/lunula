const config = window.LUNULA_CONFIG || {};
const API_BASE = String(config.apiBase || "").replace(/\/+$/, "");
const WEB_BOOKING = config.webBooking !== false;

function formatPrice(value) {
  return `${new Intl.NumberFormat("ru-RU").format(value)} ₽`;
}

function startOfToday() {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  return date;
}

function toISODate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatSummaryDate(value) {
  if (!value) return "—";
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    weekday: "short",
  }).format(date);
}

function formatVisit(moment) {
  if (!moment) return "";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  }).format(moment);
}

function newKey() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function request(path, options = {}) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return { response, data };
  } finally {
    window.clearTimeout(timer);
  }
}

export function initBooking() {
  const form = document.getElementById("booking-form");
  if (!(form instanceof HTMLFormElement)) return;

  const serviceOptions = form.querySelector("#service-options");
  const masterOptions = form.querySelector("#master-options");
  const slotsEl = form.querySelector("#slots");
  const dateInput = form.querySelector("#booking-date");
  const dateChips = form.querySelector("#date-chips");
  const submitBtn = form.querySelector("[data-submit]");
  const formMessage = form.querySelector("#form-message");
  const successPanel = document.getElementById("booking-success");
  const resetBtn = successPanel ? successPanel.querySelector("[data-reset]") : null;
  const honeypot = form.querySelector('[name="website"]');
  const nameInput = form.elements.namedItem("name");
  const phoneInput = form.elements.namedItem("phone");
  const commentInput = form.elements.namedItem("comment");

  const stepEls = {
    service: form.querySelector('[data-step="service"]'),
    master: form.querySelector('[data-step="master"]'),
    date: form.querySelector('[data-step="date"]'),
    slots: form.querySelector('[data-step="slots"]'),
    contacts: form.querySelector('[data-step="contacts"]'),
  };

  const stateEls = {
    service: form.querySelector("#service-state"),
    master: form.querySelector("#master-state"),
    slots: form.querySelector("#slots-state"),
  };

  const summaryEls = {
    service: document.querySelector("[data-summary-service]"),
    master: document.querySelector("[data-summary-master]"),
    date: document.querySelector("[data-summary-date]"),
    time: document.querySelector("[data-summary-time]"),
  };

  const state = {
    services: [],
    service: null,
    master: null,
    date: "",
    slot: null,
    busy: false,
    key: "",
  };

  let mastersToken = 0;
  let availabilityToken = 0;

  function setStatus(element, message, options = {}) {
    if (!element) return;
    element.replaceChildren();
    element.hidden = !message && !options.retry;
    element.textContent = message || "";
    if (options.tone) {
      element.dataset.tone = options.tone;
    } else {
      delete element.dataset.tone;
    }
    if (options.retry) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "date-chip";
      retry.textContent = "Повторить";
      retry.addEventListener("click", options.retry);
      element.append(" ", retry);
    }
  }

  function setStep(name, enabled) {
    const step = stepEls[name];
    if (step) step.disabled = !enabled;
    if (name === "contacts") form.classList.toggle("is-ready", enabled);
  }

  function updateSummary() {
    summaryEls.service.textContent = state.service ? state.service.name : "—";
    summaryEls.master.textContent = state.master ? state.master.name : "—";
    summaryEls.date.textContent = formatSummaryDate(state.date);
    summaryEls.time.textContent = state.slot ? state.slot.time : "—";
  }

  function resetSlots() {
    state.slot = null;
    state.key = "";
    if (slotsEl) slotsEl.replaceChildren();
    setStep("contacts", false);
    updateSummary();
  }

  function makeChoice(name, value, title, meta) {
    const label = document.createElement("label");
    label.className = "choice";

    const input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = value;

    const body = document.createElement("span");
    body.className = "choice__body";

    const titleEl = document.createElement("span");
    titleEl.className = "choice__title";
    titleEl.textContent = title;

    const metaEl = document.createElement("span");
    metaEl.className = "choice__meta";
    metaEl.textContent = meta;

    body.append(titleEl, metaEl);
    label.append(input, body);
    return label;
  }

  function renderServices() {
    serviceOptions.replaceChildren();
    for (const service of state.services) {
      serviceOptions.append(
        makeChoice(
          "service",
          service.slug,
          service.name,
          `${service.durationMin} мин · ${formatPrice(service.priceRub)}`,
        ),
      );
    }
  }

  function renderMasters() {
    masterOptions.replaceChildren();
    for (const master of state.masters) {
      masterOptions.append(
        makeChoice("master", master.slug, master.name, master.bio || "мастер"),
      );
    }
  }

  function resetAfterService() {
    state.master = null;
    state.date = "";
    state.slot = null;
    state.key = "";
    dateInput.value = "";
    masterOptions.replaceChildren();
    slotsEl.replaceChildren();
    setStep("date", false);
    setStep("slots", false);
    setStep("contacts", false);
    setStatus(stateEls.slots, "Выберите мастера и дату.");
    syncChips();
    updateSummary();
  }

  function resetAfterMaster() {
    state.slot = null;
    state.key = "";
    slotsEl.replaceChildren();
    setStep("contacts", false);
    updateSummary();
  }

  function createChips() {
    const today = startOfToday();
    const formatter = new Intl.DateTimeFormat("ru-RU", {
      weekday: "short",
      day: "numeric",
    });
    dateChips.replaceChildren();
    for (let index = 0; index < 7; index += 1) {
      const date = new Date(today);
      date.setDate(date.getDate() + index);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "date-chip";
      button.dataset.date = toISODate(date);
      button.textContent = formatter.format(date);
      dateChips.append(button);
    }
  }

  function syncChips() {
    for (const chip of dateChips.querySelectorAll("[data-date]")) {
      chip.classList.toggle("is-active", chip.dataset.date === dateInput.value);
    }
  }

  async function loadServices() {
    setStatus(stateEls.service, "Загружаем услуги…");
    try {
      const { response, data } = await request("/services");
      if (!response.ok || !data || !Array.isArray(data.services)) {
        throw new Error("services request failed");
      }
      state.services = data.services;
      renderServices();
      setStatus(
        stateEls.service,
        state.services.length ? "" : "Пока нет доступных услуг.",
      );
    } catch {
      setStatus(stateEls.service, "Не удалось загрузить услуги.", {
        tone: "error",
        retry: loadServices,
      });
    }
  }

  async function loadMasters(serviceSlug) {
    const token = ++mastersToken;
    setStatus(stateEls.master, "Загружаем мастеров…");
    try {
      const { response, data } = await request(
        `/masters?service=${encodeURIComponent(serviceSlug)}`,
      );
      if (token !== mastersToken) return;
      if (!response.ok || !data || !Array.isArray(data.masters)) {
        throw new Error("masters request failed");
      }
      state.masters = data.masters;
      renderMasters();
      setStep("master", true);
      setStatus(
        stateEls.master,
        state.masters.length ? "" : "Для этой услуги пока нет мастеров.",
      );
    } catch {
      if (token !== mastersToken) return;
      setStatus(stateEls.master, "Не удалось загрузить мастеров.", {
        tone: "error",
        retry: () => loadMasters(serviceSlug),
      });
    }
  }

  async function loadAvailability() {
    if (!state.service || !state.master || !state.date) {
      setStatus(stateEls.slots, "Выберите мастера и дату.");
      return;
    }
    const token = ++availabilityToken;
    setStep("slots", true);
    setStep("contacts", false);
    setStatus(stateEls.slots, "Ищем свободное время…");
    slotsEl.replaceChildren();
    try {
      const query = new URLSearchParams({
        master: state.master.slug,
        service: state.service.slug,
        date: state.date,
      });
      const { response, data } = await request(`/availability?${query}`);
      if (token !== availabilityToken) return;
      if (!response.ok || !data || !Array.isArray(data.slots)) {
        throw new Error("availability request failed");
      }
      if (!data.slots.length) {
        setStatus(
          stateEls.slots,
          "На этот день свободных окон нет. Попробуйте другой.",
        );
        return;
      }
      setStatus(stateEls.slots, "");
      for (const slot of data.slots) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "slot";
        button.dataset.start = String(slot.start);
        button.dataset.time = slot.time;
        button.setAttribute("aria-pressed", "false");
        button.textContent = slot.time;
        slotsEl.append(button);
      }
    } catch {
      if (token !== availabilityToken) return;
      setStatus(stateEls.slots, "Не удалось получить свободное время.", {
        tone: "error",
        retry: loadAvailability,
      });
    }
  }

  function showFormMessage(message, tone = "error") {
    formMessage.textContent = message;
    formMessage.dataset.tone = tone;
    formMessage.hidden = !message;
  }

  function setBusy(busy) {
    state.busy = busy;
    submitBtn.disabled = busy;
    submitBtn.textContent = busy ? "Записываем…" : "Записаться";
    form.setAttribute("aria-busy", busy ? "true" : "false");
  }

  function focusFirstMissing() {
    const order = [
      stepEls.service,
      stepEls.master,
      stepEls.date,
      stepEls.slots,
      stepEls.contacts,
    ];
    for (const step of order) {
      if (!step || !step.disabled) continue;
      const focusable = step.querySelector("input, button, select, textarea");
      if (focusable) {
        focusable.focus();
        return;
      }
    }
  }

  function showSuccess(appointment) {
    form.hidden = true;
    successPanel.hidden = false;
    const when = appointment.slotStart
      ? formatVisit(new Date(appointment.slotStart * 1000))
      : formatSummaryDate(state.date);
    successPanel.querySelector("[data-success-when]").textContent = `Ждём вас ${when}.`;
    successPanel.querySelector("[data-success-code]").textContent =
      appointment.code || "—";
    successPanel.querySelector("[data-success-service]").textContent =
      appointment.serviceName || (state.service ? state.service.name : "—");
    successPanel.querySelector("[data-success-master]").textContent =
      appointment.masterName || (state.master ? state.master.name : "—");
    state.key = "";
    successPanel.focus();
  }

  function resetFlow() {
    form.hidden = false;
    successPanel.hidden = true;
    form.reset();
    state.service = null;
    state.master = null;
    state.date = "";
    state.slot = null;
    state.key = "";
    dateInput.value = "";
    masterOptions.replaceChildren();
    slotsEl.replaceChildren();
    setStep("master", false);
    setStep("date", false);
    setStep("slots", false);
    setStep("contacts", false);
    setStatus(stateEls.master, "Сначала выберите услугу.");
    setStatus(stateEls.slots, "Выберите мастера и дату.");
    setStatus(stateEls.service, "");
    renderServices();
    syncChips();
    updateSummary();
    showFormMessage("");
    const first = serviceOptions.querySelector("input");
    if (first) first.focus();
  }

  serviceOptions.addEventListener("change", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.name !== "service") return;
    state.service = state.services.find((item) => item.slug === input.value) || null;
    resetAfterService();
    setStep("master", Boolean(state.service));
    if (state.service) {
      loadMasters(state.service.slug);
    }
  });

  masterOptions.addEventListener("change", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.name !== "master") return;
    state.master = state.masters.find((item) => item.slug === input.value) || null;
    resetAfterMaster();
    setStep("date", Boolean(state.master));
    syncChips();
    if (state.master && state.date) {
      loadAvailability();
    } else {
      setStatus(stateEls.slots, "Выберите дату.");
    }
    updateSummary();
  });

  dateChips.addEventListener("click", (event) => {
    const button = event.target.closest("[data-date]");
    if (!(button instanceof HTMLElement)) return;
    dateInput.value = button.dataset.date || "";
    state.date = dateInput.value;
    resetSlots();
    syncChips();
    updateSummary();
    if (state.master && state.date) {
      loadAvailability();
    } else {
      setStep("slots", false);
    }
  });

  dateInput.addEventListener("change", () => {
    state.date = dateInput.value;
    resetSlots();
    syncChips();
    updateSummary();
    if (state.master && state.date) {
      loadAvailability();
    } else {
      setStep("slots", false);
    }
  });

  slotsEl.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-start]");
    if (!(button instanceof HTMLButtonElement)) return;
    for (const slot of slotsEl.querySelectorAll("button")) {
      slot.setAttribute("aria-pressed", "false");
    }
    button.setAttribute("aria-pressed", "true");
    state.slot = {
      start: Number(button.dataset.start),
      time: button.dataset.time || button.textContent,
    };
    state.key = "";
    setStep("contacts", true);
    updateSummary();
    showFormMessage("");
  });

  form.addEventListener("input", (event) => {
    if (!(event.target instanceof HTMLElement)) return;
    if (["name", "phone", "comment"].includes(event.target.getAttribute("name"))) {
      state.key = "";
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (state.busy) return;
    showFormMessage("");

    const name = nameInput ? String(nameInput.value).trim() : "";
    const phone = phoneInput ? String(phoneInput.value).trim() : "";
    const comment = commentInput ? String(commentInput.value).trim() : "";

    if (!state.service || !state.master || !state.date || !state.slot) {
      showFormMessage("Выберите услугу, мастера, дату и время.");
      focusFirstMissing();
      return;
    }
    if (!name || !phone) {
      showFormMessage("Укажите имя и телефон.");
      (name ? phoneInput : nameInput)?.focus();
      return;
    }

    if (!state.key) state.key = newKey();
    setBusy(true);

    try {
      const { response, data } = await request("/appointments", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-idempotency-key": state.key,
        },
        body: JSON.stringify({
          service: state.service.slug,
          master: state.master.slug,
          date: state.date,
          slotStart: state.slot.start,
          name,
          phone,
          comment,
          website: honeypot ? honeypot.value : "",
        }),
      });

      if (response.ok && data && data.appointment) {
        showSuccess(data.appointment);
        window.dispatchEvent(
          new CustomEvent("lunula:booked", {
            detail: { appointment: data.appointment, refsToken: data.refsToken || "" },
          }),
        );
        return;
      }

      if (response.status === 409) {
        state.key = "";
        resetSlots();
        showFormMessage("Это время только что заняли. Выберите другое.");
        await loadAvailability();
        return;
      }

      if (response.status === 401) {
        showFormMessage("Запись с сайта пока закрыта.");
        return;
      }

      if (response.status === 429) {
        showFormMessage("Слишком много попыток. Подождите минуту.");
        return;
      }

      if (response.status === 400) {
        showFormMessage((data && data.error) || "Проверьте имя и телефон.");
        return;
      }

      showFormMessage("Не получилось отправить. Попробуйте ещё раз.");
    } catch {
      showFormMessage("Сеть не отвечает. Попробуйте ещё раз.");
    } finally {
      setBusy(false);
    }
  });

  if (resetBtn) resetBtn.addEventListener("click", resetFlow);

  if (!API_BASE) {
    setStatus(stateEls.service, "Запись временно недоступна.", { tone: "error" });
    submitBtn.disabled = true;
    return;
  }

  if (!WEB_BOOKING) {
    showFormMessage("Запись с сайта пока закрыта.");
    submitBtn.disabled = true;
  }

  const today = startOfToday();
  dateInput.min = toISODate(today);
  createChips();
  syncChips();
  updateSummary();
  loadServices();
}
