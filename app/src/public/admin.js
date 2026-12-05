const $ = (id) => document.getElementById(id);

const STATUS_LABELS = {
  pending: "Ожидает",
  confirmed: "Подтверждена",
  completed: "Завершена",
  cancelled: "Отменена",
  no_show: "Неявка",
};

const SOURCE_LABELS = {
  web: "Сайт",
  telegram: "Telegram",
};

const WEEKDAYS = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

const state = {
  masters: [],
  schedule: null,
};

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || `HTTP ${res.status}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

function setStatus(text) {
  $("status").textContent = text;
}

function showLogin() {
  $("login-view").hidden = false;
  $("app-view").hidden = true;
  $("logout").hidden = true;
  $("login").focus();
}

async function showApp(login) {
  $("login-view").hidden = true;
  $("app-view").hidden = false;
  $("logout").hidden = false;
  setStatus(login ? `вы: ${login}` : "");
  await loadMasters();
  await loadAppointments();
}

function moscowToday() {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

function addDays(dateStr, days) {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function moscowTime(epochSeconds) {
  return new Date((Number(epochSeconds) + 3 * 3600) * 1000)
    .toISOString()
    .slice(11, 16);
}

function moscowDate(epochSeconds) {
  return new Date((Number(epochSeconds) + 3 * 3600) * 1000).toISOString().slice(0, 10);
}

function moscowDateLabel(epochSeconds) {
  const [year, month, day] = moscowDate(epochSeconds).split("-");
  return `${day}.${month}.${year}`;
}

function minutesToTime(minutes) {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function timeToMinutes(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value || "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function option(value, label) {
  const node = document.createElement("option");
  node.value = value;
  node.textContent = label;
  return node;
}

function fillMasterSelect(select, withAll) {
  const current = select.value;
  select.replaceChildren(option("", withAll ? "Все" : "Выберите мастера"));
  for (const master of state.masters) select.append(option(master.slug, master.name));
  if ([...select.options].some((item) => item.value === current)) select.value = current;
}

async function loadMasters() {
  const data = await api("/api/admin/masters");
  state.masters = data.masters || [];
  fillMasterSelect($("filter-master"), true);
  fillMasterSelect($("schedule-master"), false);
  fillMasterSelect($("timeoff-master"), false);
}

function appointmentCard(appointment) {
  const card = document.createElement("article");
  card.className = `card card--${appointment.status}`;

  const head = document.createElement("div");
  head.className = "card__head";
  const when = document.createElement("p");
  when.className = "card__when";
  when.textContent = `${moscowDateLabel(appointment.slotStart)} · ${moscowTime(appointment.slotStart)}`;
  const badge = document.createElement("span");
  badge.className = `badge badge--${appointment.status}`;
  badge.textContent = STATUS_LABELS[appointment.status] || appointment.status;
  head.append(when, badge);

  const body = document.createElement("dl");
  body.className = "card__body";
  const rows = [
    ["Клиент", `${appointment.clientName || "—"} · ${appointment.phone || "—"}`],
    ["Услуга", appointment.serviceName],
    ["Мастер", appointment.masterName],
    ["Дата визита", `${moscowDateLabel(appointment.slotStart)} · ${moscowTime(appointment.slotStart)}`],
    ["Источник", SOURCE_LABELS[appointment.source] || appointment.source || "—"],
    ["Код", appointment.code],
  ];
  if (appointment.comment) rows.push(["Комментарий", appointment.comment]);
  for (const [term, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = term;
    const dd = document.createElement("dd");
    dd.textContent = value;
    body.append(dt, dd);
  }

  const refs = document.createElement("div");
  refs.className = "card__refs";
  const refList = Array.isArray(appointment.refs) ? appointment.refs : [];
  for (const ref of refList) {
    const link = document.createElement("a");
    link.className = "card__ref";
    link.href = `/api/admin/appointments/${appointment.id}/refs/${ref.index}`;
    link.target = "_blank";
    link.rel = "noopener";
    const image = document.createElement("img");
    image.src = link.href;
    image.alt = `Референс ${ref.index + 1}`;
    image.loading = "lazy";
    link.append(image);
    refs.append(link);
  }
  refs.hidden = refList.length === 0;

  const actions = document.createElement("div");
  actions.className = "card__actions";
  const addAction = (label, status) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn--ghost";
    button.textContent = label;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await api(`/api/admin/appointments/${appointment.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        });
        setStatus("статус обновлён");
        await loadAppointments();
      } catch (error) {
        setStatus(`ошибка: ${error.message}`);
        button.disabled = false;
      }
    });
    actions.append(button);
  };

  if (appointment.status === "pending") {
    addAction("Подтвердить", "confirmed");
    addAction("Отменить", "cancelled");
  } else if (appointment.status === "confirmed") {
    addAction("Завершить", "completed");
    addAction("Неявка", "no_show");
    addAction("Отменить", "cancelled");
  }
  if (!actions.children.length) actions.hidden = true;

  card.append(head, body, refs, actions);
  return card;
}

async function loadAppointments() {
  const params = new URLSearchParams();
  if ($("from").value) params.set("from", $("from").value);
  if ($("to").value) params.set("to", $("to").value);
  if ($("filter-master").value) params.set("master", $("filter-master").value);
  if ($("filter-status").value) params.set("status", $("filter-status").value);
  if ($("filter-source").value) params.set("source", $("filter-source").value);

  setStatus("загрузка…");
  try {
    const data = await api(`/api/admin/appointments?${params}`);
    const list = data.appointments || [];
    const box = $("appointments");
    box.replaceChildren(...list.map(appointmentCard));
    $("appointments-empty").hidden = list.length > 0;
    setStatus(`записей: ${list.length}`);
  } catch (error) {
    if (error.status === 401) return showLogin();
    setStatus(`ошибка: ${error.message}`);
  }
}

function scheduleRow(day) {
  const row = document.createElement("div");
  row.className = "schedule__row";

  const label = document.createElement("label");
  label.className = "schedule__day";
  const active = document.createElement("input");
  active.type = "checkbox";
  active.checked = Boolean(day.active);
  active.dataset.weekday = String(day.weekday);
  const name = document.createElement("span");
  name.textContent = WEEKDAYS[day.weekday];
  label.append(active, name);

  const start = document.createElement("input");
  start.type = "time";
  start.value = minutesToTime(day.startMin);
  start.dataset.role = "start";
  start.setAttribute("aria-label", `${WEEKDAYS[day.weekday]} начало`);

  const end = document.createElement("input");
  end.type = "time";
  end.value = minutesToTime(day.endMin);
  end.dataset.role = "end";
  end.setAttribute("aria-label", `${WEEKDAYS[day.weekday]} конец`);

  row.append(label, start, end);
  return row;
}

async function loadSchedule() {
  const master = $("schedule-master").value;
  if (!master) {
    $("schedule-rows").replaceChildren();
    return;
  }
  try {
    const data = await api(`/api/admin/schedule?master=${encodeURIComponent(master)}`);
    state.schedule = data;
    $("schedule-rows").replaceChildren(...(data.workingHours || []).map(scheduleRow));
  } catch (error) {
    if (error.status === 401) return showLogin();
    setStatus(`ошибка: ${error.message}`);
  }
}

async function saveSchedule() {
  const master = $("schedule-master").value;
  if (!master) return setStatus("выберите мастера");
  const rows = [];
  for (const row of $("schedule-rows").children) {
    const active = row.querySelector('input[type="checkbox"]');
    const start = row.querySelector('[data-role="start"]');
    const end = row.querySelector('[data-role="end"]');
    const startMin = timeToMinutes(start.value);
    const endMin = timeToMinutes(end.value);
    if (active.checked && (startMin == null || endMin == null || endMin <= startMin)) {
      return setStatus("проверьте часы работы");
    }
    rows.push({
      weekday: Number(active.dataset.weekday),
      startMin: startMin == null ? 600 : startMin,
      endMin: endMin == null ? 1260 : endMin,
      active: active.checked,
    });
  }
  try {
    await api(`/api/admin/working-hours/${encodeURIComponent(master)}`, {
      method: "PUT",
      body: JSON.stringify({ days: rows }),
    });
    setStatus("график сохранён");
    await loadSchedule();
  } catch (error) {
    setStatus(`ошибка: ${error.message}`);
  }
}

function timeOffCard(block) {
  const card = document.createElement("article");
  card.className = "card";

  const head = document.createElement("div");
  head.className = "card__head";
  const when = document.createElement("p");
  when.className = "card__when";
  when.textContent = `${moscowDate(block.startsAt)} · ${moscowTime(block.startsAt)}–${moscowTime(
    block.endsAt,
  )}`;
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "btn btn--ghost";
  remove.textContent = "Удалить";
  remove.addEventListener("click", async () => {
    remove.disabled = true;
    try {
      await api(`/api/admin/time-off/${block.id}`, { method: "DELETE" });
      await loadTimeOff();
    } catch (error) {
      setStatus(`ошибка: ${error.message}`);
      remove.disabled = false;
    }
  });
  head.append(when, remove);

  const text = document.createElement("p");
  text.className = "card__note";
  text.textContent = block.reason || "Без причины";

  card.append(head, text);
  return card;
}

async function loadTimeOff() {
  const master = $("timeoff-master").value;
  if (!master) {
    $("timeoff-list").replaceChildren();
    return;
  }
  try {
    const data = await api(`/api/admin/schedule?master=${encodeURIComponent(master)}`);
    const blocks = (data.timeOff || []).filter((block) => block.endsAt > block.startsAt);
    $("timeoff-list").replaceChildren(...blocks.map(timeOffCard));
  } catch (error) {
    if (error.status === 401) return showLogin();
    setStatus(`ошибка: ${error.message}`);
  }
}

function switchTab(name) {
  for (const tab of document.querySelectorAll(".tab")) {
    tab.setAttribute("aria-selected", String(tab.dataset.tab === name));
  }
  for (const panel of document.querySelectorAll("[data-panel]")) {
    panel.hidden = panel.dataset.panel !== name;
  }
  if (name === "appointments") loadAppointments();
  if (name === "schedule") loadSchedule();
  if (name === "timeoff") loadTimeOff();
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("login-error").hidden = true;
  try {
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ login: $("login").value, password: $("password").value }),
    });
    $("password").value = "";
    await showApp(data.login);
  } catch (error) {
    $("login-error").textContent =
      error.status === 401 ? "Неверный логин или пароль" : error.message;
    $("login-error").hidden = false;
  }
});

$("logout").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
  } finally {
    showLogin();
  }
});

for (const tab of document.querySelectorAll(".tab")) {
  tab.addEventListener("click", () => switchTab(tab.dataset.tab));
}

$("refresh").addEventListener("click", loadAppointments);
$("filter-master").addEventListener("change", loadAppointments);
$("filter-status").addEventListener("change", loadAppointments);
$("filter-source").addEventListener("change", loadAppointments);
$("schedule-master").addEventListener("change", loadSchedule);
$("schedule-save").addEventListener("click", saveSchedule);
$("timeoff-master").addEventListener("change", loadTimeOff);

$("timeoff-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const master = $("timeoff-master").value;
  if (!master) return setStatus("выберите мастера");
  try {
    await api("/api/admin/time-off", {
      method: "POST",
      body: JSON.stringify({
        masterSlug: master,
        date: $("timeoff-date").value,
        start: $("timeoff-start").value,
        end: $("timeoff-end").value,
        reason: $("timeoff-reason").value,
      }),
    });
    $("timeoff-reason").value = "";
    setStatus("блокировка добавлена");
    await loadTimeOff();
  } catch (error) {
    setStatus(`ошибка: ${error.message}`);
  }
});

(async function boot() {
  const today = moscowToday();
  $("from").value = today;
  $("to").value = addDays(today, 13);
  $("timeoff-date").value = today;
  try {
    const me = await api("/api/auth/me");
    await showApp(me.login);
  } catch {
    showLogin();
  }
})();
