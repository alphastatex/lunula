const form = document.getElementById("lead-form");
const serviceSelect = document.getElementById("service");
const masterSelect = document.getElementById("master");
const dateInput = document.getElementById("date");
const slotsBox = document.getElementById("slots");
const submit = document.getElementById("submit");
const message = document.getElementById("message");
const serviceHint = document.getElementById("service-hint");
const refsPanel = document.getElementById("refs-panel");
const refsInput = document.getElementById("refs-input");
const refsPreviews = document.getElementById("refs-previews");
const refsSend = document.getElementById("refs-send");
const refsStatus = document.getElementById("refs-status");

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
  refs: [],
  appointmentId: "",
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

const MAX_REFS = 3;
const MAX_REF_DIMENSION = 1280;
const MAX_REF_BYTES = 1024 * 1024;
const ALLOWED_REF_TYPES = /^image\/(jpeg|png|webp)$/;

function setRefsStatus(text, kind) {
  if (!text) {
    refsStatus.hidden = true;
    refsStatus.textContent = "";
    return;
  }
  refsStatus.textContent = text;
  refsStatus.className = `message message--${kind}`;
  refsStatus.hidden = false;
}

function loadBitmap(file) {
  if ("createImageBitmap" in window) {
    return createImageBitmap(file, { imageOrientation: "from-image" }).catch(() =>
      createImageBitmap(file),
    );
  }
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Не удалось прочитать фото."));
    };
    image.src = url;
  });
}

function canvasToBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Не удалось сжать фото."))),
      "image/jpeg",
      quality,
    );
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error("Не удалось прочитать фото."));
    reader.readAsDataURL(blob);
  });
}

async function compressRef(file) {
  const bitmap = await loadBitmap(file);
  const sourceWidth = bitmap.width || bitmap.naturalWidth;
  const sourceHeight = bitmap.height || bitmap.naturalHeight;
  let maxDimension = MAX_REF_DIMENSION;
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      context.drawImage(bitmap, 0, 0, width, height);
      const quality = Math.max(0.5, 0.78 - attempt * 0.06);
      const blob = await canvasToBlob(canvas, quality);
      if (blob.size <= MAX_REF_BYTES) return await blobToDataUrl(blob);
      maxDimension = Math.round(maxDimension * 0.8);
    }
  } finally {
    if (typeof bitmap.close === "function") bitmap.close();
  }
  throw new Error("Фото слишком большое даже после сжатия.");
}

function renderRefs() {
  refsPreviews.replaceChildren();
  state.refs.forEach((data, index) => {
    const figure = document.createElement("figure");
    figure.className = "refs__thumb";
    const image = document.createElement("img");
    image.src = data;
    image.alt = `Референс ${index + 1}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "refs__remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Удалить фото ${index + 1}`);
    remove.addEventListener("click", () => {
      state.refs.splice(index, 1);
      renderRefs();
      setRefsStatus("", "");
    });
    figure.append(image, remove);
    refsPreviews.append(figure);
  });
  refsSend.disabled = state.refs.length === 0;
}

function showRefsPanel(appointmentId) {
  state.appointmentId = appointmentId;
  state.refs = [];
  refsInput.value = "";
  refsInput.disabled = false;
  refsSend.hidden = false;
  refsSend.disabled = true;
  setRefsStatus("", "");
  renderRefs();
  refsPanel.hidden = false;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  refsPanel.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
}

refsInput.addEventListener("change", async () => {
  const picked = [...(refsInput.files || [])];
  refsInput.value = "";
  if (!picked.length) return;
  const room = MAX_REFS - state.refs.length;
  if (room <= 0) {
    setRefsStatus("Уже выбрано 3 фото.", "error");
    return;
  }
  setRefsStatus("Сжимаем фото…", "");
  try {
    for (const file of picked.slice(0, room)) {
      if (!ALLOWED_REF_TYPES.test(file.type)) {
        throw new Error("Поддерживаются JPEG, PNG и WebP.");
      }
      state.refs.push(await compressRef(file));
    }
    setRefsStatus("", "");
  } catch (error) {
    setRefsStatus(error.message || "Не удалось обработать фото.", "error");
  }
  renderRefs();
});

refsSend.addEventListener("click", async () => {
  if (!state.appointmentId || !state.refs.length) return;
  refsSend.disabled = true;
  setRefsStatus("Отправляем…", "");
  try {
    await api(`/api/appointments/${state.appointmentId}/refs`, {
      method: "PUT",
      body: JSON.stringify({
        initData: webApp ? webApp.initData || "" : "",
        refs: state.refs.map((data) => ({ data })),
      }),
    });
    setRefsStatus("Фото отправлены. Спасибо!", "ok");
    refsInput.disabled = true;
    refsSend.hidden = true;
  } catch (error) {
    const known = {
      401: "Откройте запись через Telegram-бота и попробуйте снова.",
      403: "Эта запись вам не принадлежит.",
      409: "Запись уже отменена.",
    };
    setRefsStatus(known[error.status] || error.message || "Не удалось отправить фото.", "error");
    refsSend.disabled = false;
  }
});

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
  refsPanel.hidden = true;
  state.appointmentId = "";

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
    if (result.appointment && result.appointment.id) {
      showRefsPanel(result.appointment.id);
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
