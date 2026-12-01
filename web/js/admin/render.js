// LUNULA — рендер админки. Данные клиента вставляем только через textContent.

export const STATUS_LABELS = {
  pending: "Ожидает",
  confirmed: "Подтверждена",
  completed: "Завершена",
  cancelled: "Отменена",
  no_show: "Неявка",
};

const WEEKDAYS = [
  "Воскресенье",
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
];

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** @param {string} dateStr YYYY-MM-DD */
export function formatDay(dateStr) {
  const date = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat("ru-RU", {
    weekday: "short",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(date);
}

/** @param {number} epochSeconds */
export function formatDateTime(epochSeconds) {
  const date = new Date((Number(epochSeconds) + 3 * 3600) * 1000);
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

/** @param {number} minutes */
export function minutesToTime(minutes) {
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mins = String(minutes % 60).padStart(2, "0");
  return `${hours}:${mins}`;
}

/** @param {string} value */
export function timeToMinutes(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value || "");
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * @param {HTMLSelectElement} select
 * @param {Array<{ slug:string, name:string }>} masters
 * @param {string} selected
 * @param {{ all?: boolean }} [options]
 */
export function fillMasterSelect(select, masters, selected, options = {}) {
  select.replaceChildren();
  if (options.all) {
    const all = el("option", null, "Все мастера");
    all.value = "";
    select.append(all);
  }
  for (const master of masters) {
    const option = el("option", null, master.name);
    option.value = master.slug;
    select.append(option);
  }
  if (selected && masters.some((master) => master.slug === selected)) {
    select.value = selected;
  } else if (!options.all && masters[0]) {
    select.value = masters[0].slug;
  }
}

/**
 * @param {any} appointment
 * @param {(appointment:any, status:string, button:HTMLButtonElement) => void} onStatus
 * @param {number} now
 */
function renderCard(appointment, onStatus, now) {
  const card = el("article", "appointment");
  card.dataset.status = appointment.status;

  const time = el("div", "appointment__time");
  time.append(
    el("strong", null, appointment.time),
    el("span", "appointment__code", `#${appointment.code}`),
  );

  const body = el("div", "appointment__body");
  body.append(el("p", "appointment__client", appointment.client.name));
  const phone = el("a", "appointment__phone", appointment.client.phone);
  phone.href = `tel:${String(appointment.client.phone).replace(/[^\d+]/g, "")}`;
  body.append(phone);
  body.append(
    el(
      "p",
      "appointment__meta",
      `${appointment.service.name} · ${appointment.master.name}`,
    ),
  );
  if (appointment.comment) {
    body.append(el("p", "appointment__comment", appointment.comment));
  }
  if (appointment.references?.length) {
    const refs = el("div", "appointment__refs");
    appointment.references.forEach((reference, index) => {
      const link = document.createElement("a");
      link.className = "appointment__ref";
      link.href = reference.url;
      link.target = "_blank";
      link.rel = "noopener";
      const image = document.createElement("img");
      image.src = reference.url;
      image.alt = `Референс ${index + 1}`;
      image.loading = "lazy";
      link.append(image);
      refs.append(link);
    });
    body.append(refs);
  }

  const side = el("div", "appointment__side");
  side.append(
    el(
      "span",
      `status status--${appointment.status}`,
      STATUS_LABELS[appointment.status] || appointment.status,
    ),
  );

  const actions = el("div", "appointment__actions");
  const addAction = (label, status, variant) => {
    const button = el("button", `btn btn--small ${variant}`, label);
    button.type = "button";
    button.addEventListener("click", () => onStatus(appointment, status, button));
    actions.append(button);
  };

  if (appointment.status === "pending") {
    addAction("Подтвердить", "confirmed", "");
    addAction("Отменить", "cancelled", "btn--danger");
  } else if (appointment.status === "confirmed") {
    if (Number(appointment.slotStart) <= now) {
      addAction("Завершить", "completed", "");
      addAction("Неявка", "no_show", "btn--ghost");
    }
    addAction("Отменить", "cancelled", "btn--danger");
  }

  card.append(time, body, side);
  if (actions.childElementCount) card.append(actions);
  return card;
}

/**
 * @param {HTMLElement} container
 * @param {any[]} appointments
 * @param {(appointment:any, status:string, button:HTMLButtonElement) => void} onStatus
 */
export function renderAppointments(container, appointments, onStatus) {
  container.replaceChildren();
  if (!appointments.length) {
    container.append(el("p", "empty", "На этот период записей нет."));
    return;
  }

  const now = Math.floor(Date.now() / 1000);
  /** @type {Map<string, any[]>} */
  const groups = new Map();
  for (const appointment of appointments) {
    const list = groups.get(appointment.date) || [];
    list.push(appointment);
    groups.set(appointment.date, list);
  }

  for (const [date, items] of groups) {
    const section = el("section", "day");
    section.append(el("h3", "day__title", formatDay(date)));
    const list = el("div", "day__list");
    for (const appointment of items) {
      list.append(renderCard(appointment, onStatus, now));
    }
    section.append(list);
    container.append(section);
  }
}

/**
 * @param {HTMLElement} container
 * @param {Array<{ id:number, startsAt:number, endsAt:number, reason:string|null }>} items
 * @param {(item:any, button:HTMLButtonElement) => void} onDelete
 */
export function renderTimeOff(container, items, onDelete) {
  container.replaceChildren();
  if (!items.length) {
    container.append(el("p", "empty", "Блокировок нет."));
    return;
  }

  for (const item of items) {
    const row = el("div", "timeoff-item");
    const info = el("div");
    info.append(
      el(
        "p",
        "timeoff-item__range",
        `${formatDateTime(item.startsAt)} — ${formatDateTime(item.endsAt)}`,
      ),
    );
    if (item.reason) info.append(el("p", "timeoff-item__reason", item.reason));

    const button = el("button", "btn btn--small btn--danger", "Удалить");
    button.type = "button";
    button.addEventListener("click", () => onDelete(item, button));

    row.append(info, button);
    container.append(row);
  }
}

/**
 * @param {HTMLElement} container
 * @param {Array<{ weekday:number, startMin:number, endMin:number, active:boolean }>} days
 */
export function renderSchedule(container, days) {
  container.replaceChildren();
  const byDay = new Map(days.map((day) => [day.weekday, day]));

  for (let weekday = 0; weekday < 7; weekday += 1) {
    const day = byDay.get(weekday) ?? {
      weekday,
      startMin: 600,
      endMin: 1260,
      active: false,
    };
    const row = el("div", "schedule-row");
    row.dataset.weekday = String(weekday);
    row.dataset.active = String(day.active);

    const activeLabel = el("label", "schedule-day");
    const active = document.createElement("input");
    active.type = "checkbox";
    active.id = `wh-${weekday}-active`;
    active.checked = Boolean(day.active);
    activeLabel.append(active, document.createTextNode(WEEKDAYS[weekday]));

    const startLabel = el("label", "schedule-time");
    startLabel.append(el("span", null, "Начало"));
    const start = document.createElement("input");
    start.className = "input";
    start.type = "time";
    start.step = "900";
    start.value = minutesToTime(day.startMin);
    start.setAttribute("aria-label", `${WEEKDAYS[weekday]}: начало`);
    startLabel.append(start);

    const endLabel = el("label", "schedule-time");
    endLabel.append(el("span", null, "Конец"));
    const end = document.createElement("input");
    end.className = "input";
    end.type = "time";
    end.step = "900";
    end.value = minutesToTime(day.endMin);
    end.setAttribute("aria-label", `${WEEKDAYS[weekday]}: конец`);
    endLabel.append(end);

    active.addEventListener("change", () => {
      row.dataset.active = String(active.checked);
    });

    row.append(activeLabel, startLabel, endLabel);
    container.append(row);
  }
}
