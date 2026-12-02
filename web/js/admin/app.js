// LUNULA — админ-CRM: логин, календарь, график, блокировки.
import {
  AdminApiError,
  createTimeOff,
  deleteTimeOff,
  getAppointments,
  getMasters,
  getSchedule,
  getSession,
  login,
  logout,
  saveWorkingHours,
  updateAppointmentStatus,
} from "./api.js";
import { API_BASE } from "../config.js";
import {
  fillMasterSelect,
  renderAppointments,
  renderSchedule,
  renderTimeOff,
  timeToMinutes,
} from "./render.js";

const MOSCOW_OFFSET = 3 * 3600;

/** @param {string} id */
function mustGet(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`admin: missing #${id}`);
  return node;
}

const loginView = mustGet("login-view");
const appView = mustGet("app-view");
const loginForm = /** @type {HTMLFormElement} */ (mustGet("login-form"));
const loginUsername = /** @type {HTMLInputElement} */ (
  mustGet("login-username")
);
const loginPassword = /** @type {HTMLInputElement} */ (
  mustGet("login-password")
);
const loginSubmit = /** @type {HTMLButtonElement} */ (mustGet("login-submit"));
const loginError = mustGet("login-error");
const originWarning = mustGet("origin-warning");
const adminUser = mustGet("admin-user");
const logoutButton = /** @type {HTMLButtonElement} */ (mustGet("logout"));

const tabAppointments = /** @type {HTMLButtonElement} */ (
  mustGet("tab-appointments")
);
const tabSchedule = /** @type {HTMLButtonElement} */ (mustGet("tab-schedule"));
const tabTimeOff = /** @type {HTMLButtonElement} */ (mustGet("tab-timeoff"));
const panelAppointments = mustGet("panel-appointments");
const panelSchedule = mustGet("panel-schedule");
const panelTimeOff = mustGet("panel-timeoff");
const tabList = document.querySelector(".admin-tabs");

const filterFrom = /** @type {HTMLInputElement} */ (mustGet("filter-from"));
const filterTo = /** @type {HTMLInputElement} */ (mustGet("filter-to"));
const filterMaster = /** @type {HTMLSelectElement} */ (
  mustGet("filter-master")
);
const filterStatus = /** @type {HTMLSelectElement} */ (
  mustGet("filter-status")
);
const appointmentsNotice = mustGet("appointments-notice");
const appointmentsList = mustGet("appointments-list");

const scheduleMaster = /** @type {HTMLSelectElement} */ (
  mustGet("schedule-master")
);
const scheduleNotice = mustGet("schedule-notice");
const scheduleDays = mustGet("schedule-days");
const scheduleSave = /** @type {HTMLButtonElement} */ (
  mustGet("schedule-save")
);

const timeOffMaster = /** @type {HTMLSelectElement} */ (
  mustGet("timeoff-master")
);
const timeOffNotice = mustGet("timeoff-notice");
const timeOffForm = /** @type {HTMLFormElement} */ (mustGet("timeoff-form"));
const timeOffStart = /** @type {HTMLInputElement} */ (mustGet("timeoff-start"));
const timeOffEnd = /** @type {HTMLInputElement} */ (mustGet("timeoff-end"));
const timeOffReason = /** @type {HTMLInputElement} */ (
  mustGet("timeoff-reason")
);
const timeOffAdd = /** @type {HTMLButtonElement} */ (mustGet("timeoff-add"));
const timeOffList = mustGet("timeoff-list");

const state = {
  admin: null,
  masters: [],
  mastersLoaded: false,
  activeTab: "appointments",
  scheduleMaster: "",
  timeOffMaster: "",
};

const HINT_COOKIE = "lunula_admin_hint";

function hasSessionHint() {
  // UI на Pages, API на Worker: hint-cookie чужого домена не видна,
  // поэтому cross-origin всегда проверяем сессию через /api/admin/session.
  try {
    if (new URL(API_BASE).origin !== globalThis.location.origin) return true;
  } catch {
    // ignore and fall back to cookie hint
  }
  return document.cookie
    .split(";")
    .some((part) => part.trim() === `${HINT_COOKIE}=1`);
}

function clearSessionHint() {
  const secure = globalThis.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${HINT_COOKIE}=; Max-Age=0; Path=/; SameSite=Strict${secure}`;
}

/** @param {HTMLElement} node @param {string} message @param {"error"|""} [kind] */
function setNotice(node, message, kind = "") {
  node.classList.toggle("notice--error", kind === "error");
  if (message) {
    node.textContent = message;
    node.hidden = false;
  } else {
    node.textContent = "";
    node.hidden = true;
  }
}

function moscowToday() {
  return new Date(Date.now() + MOSCOW_OFFSET * 1000).toISOString().slice(0, 10);
}

/**
 * @param {string} dateStr
 * @param {number} days
 */
function addDays(dateStr, days) {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

/** @param {string} value */
function moscowInputToSeconds(value) {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value || "");
  if (!match) return Number.NaN;
  return (
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      Number(match[6] || 0),
    ) /
      1000 -
    MOSCOW_OFFSET
  );
}

/** @param {number} epochSeconds */
function secondsToMoscowInput(epochSeconds) {
  const date = new Date((Number(epochSeconds) + MOSCOW_OFFSET) * 1000);
  const pad = (/** @type {number} */ value) => String(value).padStart(2, "0");
  return [
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`,
    `T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`,
  ].join("");
}

/** @param {unknown} error */
function errorMessage(error) {
  if (error instanceof AdminApiError) return error.message;
  return "Что-то пошло не так. Попробуйте ещё раз.";
}

/**
 * @param {unknown} error
 * @param {HTMLElement} notice
 * @returns {boolean} true, если увели на логин
 */
function handleApiError(error, notice) {
  if (error instanceof AdminApiError && error.status === 401) {
    clearSessionHint();
    showLogin();
    return true;
  }
  setNotice(notice, errorMessage(error), "error");
  return false;
}

/** @param {string} [message] */
function showLogin(message = "") {
  appView.hidden = true;
  loginView.hidden = false;
  adminUser.hidden = true;
  logoutButton.hidden = true;
  setNotice(loginError, message, "error");
  loginUsername.focus({ preventScroll: true });
}

function showApp() {
  loginView.hidden = true;
  appView.hidden = false;
  setNotice(loginError, "");
  adminUser.textContent = state.admin ? `Вы: ${state.admin.username}` : "";
  adminUser.hidden = false;
  logoutButton.hidden = false;
}

/** @param {any} data */
function applySession(data) {
  state.admin = data.admin ?? null;
}

async function ensureMasters() {
  if (state.mastersLoaded) return;
  const data = await getMasters();
  state.masters = data.masters ?? [];
  state.mastersLoaded = true;

  fillMasterSelect(filterMaster, state.masters, filterMaster.value, {
    all: true,
  });
  fillMasterSelect(scheduleMaster, state.masters, state.scheduleMaster);
  fillMasterSelect(timeOffMaster, state.masters, state.timeOffMaster);
  state.scheduleMaster = scheduleMaster.value;
  state.timeOffMaster = timeOffMaster.value;
}

function initAppointmentsRange() {
  if (filterFrom.value && filterTo.value) return;
  const from = moscowToday();
  filterFrom.value = from;
  filterTo.value = addDays(from, 13);
}

async function loadAppointments() {
  setNotice(appointmentsNotice, "");
  try {
    const data = await getAppointments({
      from: filterFrom.value,
      to: filterTo.value,
      master: filterMaster.value,
      status: filterStatus.value,
    });
    renderAppointments(
      appointmentsList,
      data.appointments ?? [],
      changeStatus,
    );
  } catch (error) {
    if (handleApiError(error, appointmentsNotice)) return;
    appointmentsList.replaceChildren();
  }
}

/**
 * @param {any} appointment
 * @param {string} status
 * @param {HTMLButtonElement} button
 */
async function changeStatus(appointment, status, button) {
  if (
    status === "cancelled" &&
    !globalThis.confirm(`Отменить запись #${appointment.code}?`)
  ) {
    return;
  }
  button.disabled = true;
  try {
    await updateAppointmentStatus(appointment.id, status);
    await loadAppointments();
  } catch (error) {
    handleApiError(error, appointmentsNotice);
  } finally {
    button.disabled = false;
  }
}

async function loadSchedule() {
  const master = scheduleMaster.value;
  if (!master) {
    scheduleDays.replaceChildren();
    return false;
  }
  state.scheduleMaster = master;
  setNotice(scheduleNotice, "");
  try {
    const data = await getSchedule(master);
    renderSchedule(scheduleDays, data.workingHours ?? []);
    return true;
  } catch (error) {
    if (handleApiError(error, scheduleNotice)) return false;
    scheduleDays.replaceChildren();
    return false;
  }
}

async function saveSchedule() {
  const master = scheduleMaster.value;
  if (!master) return;
  const rows = Array.from(scheduleDays.querySelectorAll(".schedule-row"));
  const days = rows.map((row) => {
    const weekdays = /** @type {HTMLElement} */ (row).dataset.weekday || "0";
    const active = /** @type {HTMLInputElement} */ (
      row.querySelector('input[type="checkbox"]')
    ).checked;
    const times = Array.from(row.querySelectorAll('input[type="time"]'));
    return {
      weekday: Number(weekdays),
      startMin: timeToMinutes(/** @type {HTMLInputElement} */ (times[0]).value),
      endMin: timeToMinutes(/** @type {HTMLInputElement} */ (times[1]).value),
      active,
    };
  });

  if (
    days.length !== 7 ||
    days.some((day) => !Number.isFinite(day.startMin) || !Number.isFinite(day.endMin))
  ) {
    setNotice(scheduleNotice, "Проверьте время начала и конца.", "error");
    return;
  }

  scheduleSave.disabled = true;
  try {
    await saveWorkingHours(master, days);
    const reloaded = await loadSchedule();
    if (reloaded) setNotice(scheduleNotice, "График сохранён.");
  } catch (error) {
    handleApiError(error, scheduleNotice);
  } finally {
    scheduleSave.disabled = false;
  }
}

function initTimeOffDefaults() {
  if (timeOffStart.value) return;
  const base = Math.ceil(Math.floor(Date.now() / 1000) / 900) * 900;
  timeOffStart.value = secondsToMoscowInput(base);
  timeOffEnd.value = secondsToMoscowInput(base + 3600);
}

async function loadTimeOff() {
  const master = timeOffMaster.value;
  if (!master) {
    timeOffList.replaceChildren();
    return false;
  }
  state.timeOffMaster = master;
  setNotice(timeOffNotice, "");
  try {
    const data = await getSchedule(master);
    renderTimeOff(timeOffList, data.timeOff ?? [], removeTimeOff);
    return true;
  } catch (error) {
    if (handleApiError(error, timeOffNotice)) return false;
    timeOffList.replaceChildren();
    return false;
  }
}

/**
 * @param {any} item
 * @param {HTMLButtonElement} button
 */
async function removeTimeOff(item, button) {
  if (!globalThis.confirm("Удалить блокировку?")) return;
  button.disabled = true;
  try {
    await deleteTimeOff(item.id);
    const reloaded = await loadTimeOff();
    if (reloaded) setNotice(timeOffNotice, "Блокировка удалена.");
  } catch (error) {
    handleApiError(error, timeOffNotice);
  } finally {
    button.disabled = false;
  }
}

async function addTimeOff() {
  const master = timeOffMaster.value;
  const startsAt = moscowInputToSeconds(timeOffStart.value);
  const endsAt = moscowInputToSeconds(timeOffEnd.value);

  if (!master) {
    setNotice(timeOffNotice, "Выберите мастера.", "error");
    return;
  }
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)) {
    setNotice(timeOffNotice, "Укажите начало и конец блокировки.", "error");
    return;
  }
  if (endsAt <= startsAt) {
    setNotice(timeOffNotice, "Конец должен быть позже начала.", "error");
    return;
  }

  timeOffAdd.disabled = true;
  try {
    await createTimeOff({
      master,
      startsAt,
      endsAt,
      reason: timeOffReason.value.trim(),
    });
    timeOffReason.value = "";
    timeOffStart.value = "";
    timeOffEnd.value = "";
    initTimeOffDefaults();
    const reloaded = await loadTimeOff();
    if (reloaded) setNotice(timeOffNotice, "Блокировка добавлена.");
  } catch (error) {
    handleApiError(error, timeOffNotice);
  } finally {
    timeOffAdd.disabled = false;
  }
}

/** @param {"appointments"|"schedule"|"timeoff"} name */
async function activateTab(name) {
  state.activeTab = name;
  const tabs = [
    { name: "appointments", button: tabAppointments, panel: panelAppointments },
    { name: "schedule", button: tabSchedule, panel: panelSchedule },
    { name: "timeoff", button: tabTimeOff, panel: panelTimeOff },
  ];
  for (const tab of tabs) {
    const active = tab.name === name;
    tab.button.setAttribute("aria-selected", String(active));
    tab.button.tabIndex = active ? 0 : -1;
    tab.panel.hidden = !active;
  }

  try {
    await ensureMasters();
    if (name === "appointments") {
      await loadAppointments();
    } else if (name === "schedule") {
      await loadSchedule();
    } else {
      initTimeOffDefaults();
      await loadTimeOff();
    }
  } catch (error) {
    const notice =
      name === "schedule"
        ? scheduleNotice
        : name === "timeoff"
          ? timeOffNotice
          : appointmentsNotice;
    if (!handleApiError(error, notice)) {
      setNotice(notice, errorMessage(error), "error");
    }
  }
}

async function boot() {
  initAppointmentsRange();

  if (globalThis.location.hostname.endsWith("github.io")) {
    originWarning.textContent =
      "Админка работает на домене Worker, а не на GitHub Pages.";
    originWarning.hidden = false;
    loginSubmit.disabled = true;
    showLogin();
    return;
  }

  // Без подсказки не дёргаем /session: первый визит сразу показывает вход.
  if (!hasSessionHint()) {
    showLogin();
    return;
  }

  try {
    const data = await getSession();
    applySession(data);
    showApp();
    await activateTab("appointments");
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 401) {
      clearSessionHint();
    }
    showLogin();
    if (!(error instanceof AdminApiError && error.status === 401)) {
      setNotice(loginError, errorMessage(error), "error");
    }
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (loginSubmit.disabled) return;
  const username = loginUsername.value.trim();
  const password = loginPassword.value;
  if (!username || !password) {
    setNotice(loginError, "Введите логин и пароль.", "error");
    return;
  }

  loginSubmit.disabled = true;
  loginSubmit.textContent = "Входим…";
  try {
    const data = await login(username, password);
    loginForm.reset();
    applySession(data);
    showApp();
    await activateTab("appointments");
  } catch (error) {
    setNotice(loginError, errorMessage(error), "error");
  } finally {
    loginSubmit.disabled = false;
    loginSubmit.textContent = "Войти";
  }
});

logoutButton.addEventListener("click", async () => {
  try {
    await logout();
  } catch {
    // Сессия могла уже истечь — всё равно показываем вход.
  }
  clearSessionHint();
  state.admin = null;
  showLogin();
});

tabAppointments.addEventListener("click", () => activateTab("appointments"));
tabSchedule.addEventListener("click", () => activateTab("schedule"));
tabTimeOff.addEventListener("click", () => activateTab("timeoff"));

if (tabList) {
  tabList.addEventListener("keydown", (event) => {
    const key = /** @type {KeyboardEvent} */ (event).key;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
    event.preventDefault();
    const tabs = [tabAppointments, tabSchedule, tabTimeOff];
    let index = tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
    if (index < 0) index = 0;
    if (key === "ArrowLeft") index = (index + tabs.length - 1) % tabs.length;
    if (key === "ArrowRight") index = (index + 1) % tabs.length;
    if (key === "Home") index = 0;
    if (key === "End") index = tabs.length - 1;
    const names = ["appointments", "schedule", "timeoff"];
    activateTab(/** @type {any} */ (names[index]));
    tabs[index].focus();
  });
}

for (const input of [filterFrom, filterTo]) {
  input.addEventListener("change", loadAppointments);
}
filterMaster.addEventListener("change", loadAppointments);
filterStatus.addEventListener("change", loadAppointments);
scheduleMaster.addEventListener("change", loadSchedule);
scheduleSave.addEventListener("click", saveSchedule);
timeOffMaster.addEventListener("change", () => {
  initTimeOffDefaults();
  loadTimeOff();
});
timeOffForm.addEventListener("submit", (event) => {
  event.preventDefault();
  addTimeOff();
});

boot();
