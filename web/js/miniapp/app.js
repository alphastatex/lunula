// LUNULA — Mini App: оркестрация шагов записи.
import {
  ApiError,
  cancelAppointment,
  createAppointment,
  getAvailability,
  getInitData,
  getMasters,
  getMyAppointments,
  getServices,
  makeIdempotencyKey,
  uploadReference,
} from "./api.js";
import {
  formatDateLabel,
  formatDuration,
  formatMoney,
  moscowDates,
  renderDates,
  renderMasters,
  renderMyAppointments,
  renderServices,
  renderSlots,
  renderSummary,
} from "./render.js";
import {
  MAX_REFERENCES,
  prepareReference,
  releaseReference,
} from "./references.js";
import { createStepper, showPane } from "./steps.js";
import {
  mountTurnstile,
  resetTurnstile,
  turnstileEnabled,
  turnstileToken,
} from "./turnstile.js";

const state = {
  /** @type {number} */
  step: 1,
  /** @type {Array<{id:number,slug:string,name:string,durationMin:number,priceRub:number,bufferMin:number}>} */
  services: [],
  /** @type {{id:number,slug:string,name:string,durationMin:number,priceRub:number}|null} */
  service: null,
  /** @type {Array<{id:number,slug:string,name:string}>} */
  masters: [],
  /** @type {{id:number,slug:string,name:string}|null} */
  master: null,
  dates: moscowDates(14),
  /** @type {string|null} */
  date: null,
  /** @type {Array<{start:number,label:string}>} */
  slots: [],
  /** @type {{start:number,label:string}|null} */
  slot: null,
  contact: { name: "", phone: "", comment: "" },
  idempotencyKey: makeIdempotencyKey(),
  /** @type {Array<{ id:string, blob:Blob, url:string, name:string }>} */
  references: [],
  refsPreparing: 0,
  refsUploading: false,
  refsFailed: false,
  bookedAppointmentId: null,
  refsUploadKey: "",
};

const tg = /** @type {any} */ (globalThis).Telegram?.WebApp;
if (tg && typeof tg.ready === "function") {
  tg.ready();
  if (typeof tg.expand === "function") tg.expand();
}

const stepper = createStepper(mustGet("stepper"));
const serviceList = mustGet("service-list");
const serviceError = mustGet("service-error");
const masterList = mustGet("master-list");
const masterError = mustGet("master-error");
const dateRow = mustGet("date-row");
const slotList = mustGet("slot-list");
const slotError = mustGet("slot-error");
const toContacts = mustGet("to-contacts");
const contactForm = mustGet("contact-form");
const formError = mustGet("form-error");
const summary = mustGet("summary");
const confirmError = mustGet("confirm-error");
const done = mustGet("done");
const doneCode = mustGet("done-code");
const confirmButton = mustGet("confirm");
const nameInput = /** @type {HTMLInputElement} */ (mustGet("name"));
const phoneInput = /** @type {HTMLInputElement} */ (mustGet("phone"));
const commentInput = /** @type {HTMLInputElement} */ (mustGet("comment"));
const refsInput = /** @type {HTMLInputElement} */ (mustGet("refs-input"));
const refsAdd = mustGet("refs-add");
const refsList = mustGet("refs-list");
const refsCount = mustGet("refs-count");
const refsError = mustGet("refs-error");
const refsStatus = mustGet("refs-status");
const retryRefs = /** @type {HTMLButtonElement} */ (mustGet("retry-refs"));
const turnstileEl = mustGet("turnstile");
const myButton = mustGet("my-appointments");
const mineSheet = mustGet("mine-sheet");
const mineList = mustGet("mine-list");
const mineNotice = mustGet("mine-notice");
const mineClose = mustGet("mine-close");

const TURNSTILE_ERROR =
  "Не удалось загрузить проверку безопасности. Проверьте связь и попробуйте ещё раз.";

if (getInitData()) {
  myButton.hidden = false;
}

/** @param {string} id */
function mustGet(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`miniapp: missing #${id}`);
  return node;
}

/** @param {HTMLElement} node @param {string} message */
function setNotice(node, message) {
  if (message) {
    node.textContent = message;
    node.hidden = false;
  } else {
    node.textContent = "";
    node.hidden = true;
  }
}

function renderReferences() {
  refsList.replaceChildren();
  state.references.forEach((item, index) => {
    const li = document.createElement("li");
    li.className = "refs__item";

    const image = document.createElement("img");
    image.src = item.url;
    image.alt = `Референс ${index + 1}`;
    image.loading = "lazy";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "refs__remove";
    remove.textContent = "Удалить";
    remove.setAttribute("aria-label", `Удалить референс ${index + 1}`);
    remove.addEventListener("click", () => {
      releaseReference(item);
      state.references = state.references.filter(
        (candidate) => candidate.id !== item.id,
      );
      setNotice(refsError, "");
      renderReferences();
    });

    li.append(image, remove);
    refsList.append(li);
  });

  const total = state.references.length + state.refsPreparing;
  if (state.refsPreparing > 0) {
    refsCount.textContent = `Обрабатываем фото… ${state.references.length}/${MAX_REFERENCES}`;
  } else if (state.references.length > 0) {
    refsCount.textContent = `Добавлено ${state.references.length} из ${MAX_REFERENCES}`;
  } else {
    refsCount.textContent = "";
  }
  refsCount.hidden = total === 0;

  const full = total >= MAX_REFERENCES;
  refsInput.disabled = full;
  refsAdd.setAttribute("aria-disabled", String(full));
}

/** @param {string} message @param {boolean} isError */
function setRefsStatus(message, isError) {
  refsStatus.textContent = message;
  refsStatus.classList.toggle("refs__status--error", isError);
  refsStatus.hidden = !message;
}

async function onReferencesChange() {
  const files = Array.from(refsInput.files || []);
  refsInput.value = "";
  if (!files.length) return;

  setNotice(refsError, "");
  const free = MAX_REFERENCES - state.references.length;
  if (free <= 0) {
    setNotice(refsError, `Можно добавить не больше ${MAX_REFERENCES} фото.`);
    return;
  }

  const selected = files.slice(0, free);
  if (files.length > free) {
    setNotice(
      refsError,
      `Можно добавить только ${free} из ${files.length} фото.`,
    );
  }

  state.refsPreparing += selected.length;
  renderReferences();

  for (const file of selected) {
    try {
      const prepared = await prepareReference(file);
      state.references.push(prepared);
    } catch (error) {
      setNotice(
        refsError,
        error instanceof Error ? error.message : "Не удалось добавить фото.",
      );
    } finally {
      state.refsPreparing -= 1;
      renderReferences();
    }
  }
}

async function uploadReferences() {
  const appointmentId = state.bookedAppointmentId;
  if (!appointmentId || !state.references.length || state.refsUploading) {
    return;
  }

  state.refsUploading = true;
  state.refsFailed = false;
  retryRefs.classList.add("is-hidden");
  setRefsStatus("Отправляем фото мастеру…", false);

  const items = state.references.slice();
  let failed = 0;
  /** @type {unknown} */
  let lastError = null;

  for (let index = 0; index < items.length; index += 1) {
    try {
      await uploadReference(
        appointmentId,
        items[index].blob,
        `${state.refsUploadKey}:${index}`,
      );
    } catch (error) {
      failed += 1;
      lastError = error;
    }
  }

  state.refsUploading = false;
  state.refsFailed = failed > 0;

  if (failed > 0) {
    const detail =
      lastError instanceof ApiError ? lastError.message : "";
    setRefsStatus(
      detail
        ? `Запись создана, но фото не отправились: ${detail}`
        : "Запись создана, но фото не отправились.",
      true,
    );
    retryRefs.classList.remove("is-hidden");
    return;
  }

  setRefsStatus("Фото отправлены мастеру.", false);
}

function resetReferences() {
  for (const item of state.references) releaseReference(item);
  state.references = [];
  state.refsPreparing = 0;
  state.refsUploading = false;
  state.refsFailed = false;
  state.bookedAppointmentId = null;
  state.refsUploadKey = "";
  refsInput.value = "";
  setNotice(refsError, "");
  setRefsStatus("", false);
  retryRefs.classList.add("is-hidden");
  renderReferences();
}

/** @param {number} step */
function go(step) {
  state.step = step;
  stepper.update(step);
  showPane(step);
}

/** Загрузка услуг. */
async function loadServices() {
  setNotice(serviceError, "");
  serviceList.replaceChildren();
  for (let i = 0; i < 3; i += 1) {
    const skeleton = document.createElement("div");
    skeleton.className = "skeleton";
    serviceList.append(skeleton);
  }
  try {
    state.services = await getServices();
  } catch (error) {
    state.services = [];
    setNotice(serviceError, errorMessage(error));
  }
  renderServices(serviceList, state.services, state.service?.slug ?? null, selectService);
}

/** @param {string} slug */
async function selectService(slug) {
  const service = state.services.find((item) => item.slug === slug);
  if (!service) return;
  state.service = service;
  state.master = null;
  state.date = null;
  state.slot = null;
  state.slots = [];
  renderServices(serviceList, state.services, slug, selectService);
  go(2);
  await loadMasters();
}

async function loadMasters() {
  if (!state.service) return;
  setNotice(masterError, "");
  masterList.replaceChildren();
  for (let i = 0; i < 2; i += 1) {
    const skeleton = document.createElement("div");
    skeleton.className = "skeleton";
    masterList.append(skeleton);
  }
  try {
    state.masters = await getMasters(state.service.slug);
  } catch (error) {
    state.masters = [];
    setNotice(masterError, errorMessage(error));
  }
  renderMasters(masterList, state.masters, state.master?.slug ?? null, selectMaster);
}

/** @param {string} slug */
function selectMaster(slug) {
  state.master = state.masters.find((item) => item.slug === slug) ?? null;
  state.date = null;
  state.slot = null;
  state.slots = [];
  renderMasters(masterList, state.masters, slug, selectMaster);
  renderDates(dateRow, state.dates, null, selectDate);
  slotList.replaceChildren(emptySlots("Выберите дату"));
  toContacts.disabled = true;
  go(3);
}

/** @param {string} value */
async function selectDate(value) {
  state.date = value;
  state.slot = null;
  toContacts.disabled = true;
  renderDates(dateRow, state.dates, value, selectDate);
  await loadSlots();
}

let slotsRequest = 0;

async function loadSlots() {
  if (!state.service || !state.master || !state.date) return;
  const requestId = (slotsRequest += 1);
  const requestedDate = state.date;
  setNotice(slotError, "");
  slotList.replaceChildren(emptySlots("Загружаем свободное время…"));

  let slots = [];
  let failure = null;
  try {
    const result = await getAvailability({
      master: state.master.slug,
      service: state.service.slug,
      date: requestedDate,
    });
    slots = result.slots;
  } catch (error) {
    failure = error;
  }

  // Устаревший ответ: дату уже сменили — не перетираем актуальные слоты.
  if (requestId !== slotsRequest || state.date !== requestedDate) return;

  state.slots = failure ? [] : slots;
  if (failure) setNotice(slotError, errorMessage(failure));
  renderSlots(slotList, state.slots, state.slot?.start ?? null, selectSlot);
}

/** @param {number} start */
function selectSlot(start) {
  state.slot = state.slots.find((item) => item.start === start) ?? null;
  renderSlots(slotList, state.slots, start, selectSlot);
  toContacts.disabled = !state.slot;
}

function openContacts() {
  if (!state.slot) return;
  nameInput.value = state.contact.name;
  phoneInput.value = state.contact.phone;
  commentInput.value = state.contact.comment;
  setNotice(formError, "");
  go(4);
  nameInput.focus({ preventScroll: true });
}

function openConfirm() {
  const name = nameInput.value.trim();
  const phone = phoneInput.value.trim();
  const digits = phone.replace(/\D/g, "");
  if (name.length < 2) {
    setNotice(formError, "Укажите имя — минимум 2 символа.");
    nameInput.focus();
    return;
  }
  if (digits.length < 6) {
    setNotice(formError, "Укажите телефон для связи.");
    phoneInput.focus();
    return;
  }
  state.contact = { name, phone, comment: commentInput.value.trim() };
  setNotice(formError, "");
  buildSummary();
  setNotice(confirmError, "");
  go(5);
  mountTurnstile(turnstileEl).catch(() =>
    setNotice(confirmError, TURNSTILE_ERROR),
  );
}

function buildSummary() {
  if (!state.service || !state.master || !state.date || !state.slot) return;
  const rows = [
    { label: "Услуга", value: state.service.name },
    { label: "Мастер", value: state.master.name },
    { label: "Дата", value: formatDateLabel(state.date) },
    { label: "Время", value: state.slot.label },
    { label: "Длительность", value: formatDuration(state.service.durationMin) },
    { label: "Стоимость", value: formatMoney(state.service.priceRub) },
    { label: "Имя", value: state.contact.name },
    { label: "Телефон", value: state.contact.phone },
  ];
  renderSummary(summary, rows);
}

async function confirmBooking() {
  if (!state.service || !state.master || !state.slot) return;
  if (state.refsPreparing > 0) {
    setNotice(confirmError, "Фото ещё обрабатываются. Подождите секунду.");
    return;
  }
  if (turnstileEnabled() && !turnstileToken()) {
    setNotice(confirmError, TURNSTILE_ERROR);
    return;
  }

  setNotice(confirmError, "");
  confirmButton.disabled = true;
  confirmButton.textContent = "Записываем…";
  state.refsUploadKey = makeIdempotencyKey();

  try {
    const result = await createAppointment(
      {
        master: state.master.slug,
        service: state.service.slug,
        slotStart: state.slot.start,
        name: state.contact.name,
        phone: state.contact.phone,
        comment: state.contact.comment || undefined,
      },
      state.idempotencyKey,
      turnstileToken(),
    );
    resetTurnstile();
    state.bookedAppointmentId = result.appointment?.id ?? null;
    showDone(result.appointment?.code ?? result.appointment?.id ?? "—");
    if (state.bookedAppointmentId && state.references.length) {
      void uploadReferences();
    }
  } catch (error) {
    if (error instanceof ApiError && error.code === "CONFLICT") {
      setNotice(confirmError, "");
      state.slot = null;
      go(3);
      await loadSlots();
      setNotice(slotError, "Это время только что заняли. Выберите другой слот.");
    } else {
      setNotice(confirmError, errorMessage(error));
    }
  } finally {
    confirmButton.disabled = false;
    confirmButton.textContent = "Подтвердить";
    resetTurnstile();
  }
}

/** @param {string} code */
function showDone(code) {
  doneCode.textContent = code;
  summary.classList.add("is-hidden");
  const nav = document.querySelector('[data-pane="5"] .step__nav');
  if (nav instanceof HTMLElement) nav.classList.add("is-hidden");
  const title = document.querySelector('[data-pane="5"] .step__title');
  if (title instanceof HTMLElement) title.classList.add("is-hidden");
  const hint = document.querySelector('[data-pane="5"] .step__hint');
  if (hint instanceof HTMLElement) hint.classList.add("is-hidden");
  done.classList.remove("is-hidden");
  done.focus?.();
}

/** @param {unknown} error */
function errorMessage(error) {
  if (error instanceof ApiError) return error.message;
  return "Что-то пошло не так. Попробуйте ещё раз.";
}

/** @param {string} text */
function emptySlots(text) {
  const span = document.createElement("span");
  span.className = "slots-empty";
  span.textContent = text;
  return span;
}

function openMine() {
  mineSheet.classList.remove("is-hidden");
  loadMine();
}

function closeMine() {
  mineSheet.classList.add("is-hidden");
}

async function loadMine() {
  setNotice(mineNotice, "");
  mineList.replaceChildren(emptySlots("Загружаем записи…"));
  try {
    const data = await getMyAppointments();
    renderMyAppointments(mineList, data.appointments ?? [], cancelMine);
  } catch (error) {
    mineList.replaceChildren();
    setNotice(mineNotice, errorMessage(error));
  }
}

/** @param {{ id:string, serviceName:string }} appointment */
async function cancelMine(appointment) {
  if (!window.confirm(`Отменить запись: ${appointment.serviceName}?`)) return;
  try {
    await cancelAppointment(appointment.id);
    await loadMine();
    if (state.date && state.master && state.service) await loadSlots();
  } catch (error) {
    setNotice(mineNotice, errorMessage(error));
  }
}

function reset() {
  state.step = 1;
  state.service = null;
  state.master = null;
  state.date = null;
  state.slot = null;
  state.slots = [];
  state.contact = { name: "", phone: "", comment: "" };
  state.idempotencyKey = makeIdempotencyKey();
  nameInput.value = "";
  phoneInput.value = "";
  commentInput.value = "";
  done.classList.add("is-hidden");
  summary.classList.remove("is-hidden");
  const nav = document.querySelector('[data-pane="5"] .step__nav');
  if (nav instanceof HTMLElement) nav.classList.remove("is-hidden");
  for (const selector of ['[data-pane="5"] .step__title', '[data-pane="5"] .step__hint']) {
    const node = document.querySelector(selector);
    if (node instanceof HTMLElement) node.classList.remove("is-hidden");
  }
  setNotice(confirmError, "");
  setNotice(formError, "");
  resetReferences();
  closeMine();
  resetTurnstile();
  renderDates(dateRow, state.dates, null, selectDate);
  slotList.replaceChildren(emptySlots("Выберите дату"));
  toContacts.disabled = true;
  go(1);
  loadServices();
}

// События
refsAdd.addEventListener("click", () => {
  if (!refsInput.disabled) refsInput.click();
});
refsInput.addEventListener("change", () => {
  void onReferencesChange();
});
retryRefs.addEventListener("click", () => {
  void uploadReferences();
});
toContacts.addEventListener("click", openContacts);
confirmButton.addEventListener("click", confirmBooking);
contactForm.addEventListener("submit", (event) => {
  event.preventDefault();
  openConfirm();
});
mustGet("to-confirm").addEventListener("click", openConfirm);
mustGet("reset").addEventListener("click", reset);
myButton.addEventListener("click", openMine);
mineClose.addEventListener("click", closeMine);
for (const node of document.querySelectorAll("[data-mine-close]")) {
  node.addEventListener("click", closeMine);
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMine();
});

for (const button of document.querySelectorAll("[data-back]")) {
  button.addEventListener("click", () => {
    const pane = button.closest("[data-pane]");
    const current = pane ? Number(/** @type {HTMLElement} */ (pane).dataset.pane) : 1;
    go(Math.max(1, current - 1));
  });
}

renderDates(dateRow, state.dates, null, selectDate);
renderReferences();
loadServices();
