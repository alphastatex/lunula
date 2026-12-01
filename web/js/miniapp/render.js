// LUNULA — чистые рендер-хелперы Mini App. Без innerHTML с пользовательскими данными.

const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000;

/** @param {number} value */
export function formatMoney(value) {
  return `${value.toLocaleString("ru-RU")} ₽`;
}

/** @param {number} minutes */
export function formatDuration(minutes) {
  if (minutes < 60) return `${minutes} мин`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} ч ${rest} мин` : `${hours} ч`;
}

/** Список ближайших дат в Europe/Moscow. @param {number} [count] */
export function moscowDates(count = 14) {
  const now = new Date();
  const moscow = new Date(now.getTime() + MOSCOW_OFFSET_MS);
  const base = Date.UTC(
    moscow.getUTCFullYear(),
    moscow.getUTCMonth(),
    moscow.getUTCDate(),
  );
  const dowFormatter = new Intl.DateTimeFormat("ru-RU", {
    weekday: "short",
    timeZone: "UTC",
  });

  /** @type {Array<{value:string, dow:string, day:number}>} */
  const dates = [];
  for (let i = 0; i < count; i += 1) {
    const date = new Date(base + i * 86_400_000);
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    const day = String(date.getUTCDate()).padStart(2, "0");
    dates.push({
      value: `${year}-${month}-${day}`,
      dow: dowFormatter.format(date),
      day: date.getUTCDate(),
    });
  }
  return dates;
}

/** @param {string} value YYYY-MM-DD */
export function formatDateLabel(value) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    weekday: "short",
    timeZone: "UTC",
  }).format(date);
}

/** @param {HTMLElement} node */
function clear(node) {
  node.replaceChildren();
}

/**
 * @param {HTMLElement} container
 * @param {Array<{slug:string,name:string,durationMin:number,priceRub:number,bufferMin:number}>} services
 * @param {string|null} selected
 * @param {(slug:string) => void} onSelect
 */
export function renderServices(container, services, selected, onSelect) {
  clear(container);
  if (!services.length) {
    container.append(textNode("slots-empty", "Пока нет услуг."));
    return;
  }
  for (const service of services) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "option";
    button.setAttribute("aria-pressed", String(service.slug === selected));

    const name = textNode("option__name", service.name);
    const price = textNode("option__price", formatMoney(service.priceRub));
    const meta = textNode(
      "option__meta",
      `${formatDuration(service.durationMin)} · буфер ${service.bufferMin} мин`,
    );
    button.append(name, price, meta);
    button.addEventListener("click", () => onSelect(service.slug));
    container.append(button);
  }
}

/**
 * @param {HTMLElement} container
 * @param {Array<{slug:string,name:string}>} masters
 * @param {string|null} selected
 * @param {(slug:string) => void} onSelect
 */
export function renderMasters(container, masters, selected, onSelect) {
  clear(container);
  if (!masters.length) {
    container.append(textNode("slots-empty", "Нет мастеров под эту услугу."));
    return;
  }
  for (const master of masters) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "option option--master";
    button.setAttribute("aria-pressed", String(master.slug === selected));

    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = master.name.trim().charAt(0).toUpperCase();

    const name = textNode("option__name", master.name);
    button.append(avatar, name);
    button.addEventListener("click", () => onSelect(master.slug));
    container.append(button);
  }
}

/**
 * @param {HTMLElement} container
 * @param {Array<{value:string,dow:string,day:number}>} dates
 * @param {string|null} selected
 * @param {(value:string) => void} onSelect
 */
export function renderDates(container, dates, selected, onSelect) {
  clear(container);
  for (const date of dates) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "date-chip";
    button.setAttribute("aria-pressed", String(date.value === selected));
    button.append(
      textNode("date-chip__dow", date.dow),
      textNode("date-chip__day", String(date.day)),
    );
    button.addEventListener("click", () => onSelect(date.value));
    container.append(button);
  }
}

/**
 * @param {HTMLElement} container
 * @param {Array<{start:number,label:string}>} slots
 * @param {number|null} selected
 * @param {(start:number) => void} onSelect
 */
export function renderSlots(container, slots, selected, onSelect) {
  clear(container);
  if (!slots.length) {
    container.append(
      textNode("slots-empty", "На эту дату свободных слотов нет. Попробуйте другой день."),
    );
    return;
  }
  for (const slot of slots) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "slot";
    button.setAttribute("aria-pressed", String(slot.start === selected));
    button.textContent = slot.label;
    button.addEventListener("click", () => onSelect(slot.start));
    container.append(button);
  }
}

/**
 * @param {HTMLElement} list
 * @param {Array<{label:string,value:string}>} rows
 */
export function renderSummary(list, rows) {
  clear(list);
  for (const row of rows) {
    const wrap = document.createElement("div");
    wrap.className = "summary__row";
    const term = document.createElement("dt");
    term.textContent = row.label;
    const desc = document.createElement("dd");
    desc.textContent = row.value;
    wrap.append(term, desc);
    list.append(wrap);
  }
}

const STATUS_LABELS = {
  pending: "Ожидает",
  confirmed: "Подтверждена",
  completed: "Завершена",
  cancelled: "Отменена",
  no_show: "Не пришла",
};

/**
 * @param {HTMLElement} container
 * @param {Array<{
 *   id:string, code:string, status:string, date:string, time:string,
 *   serviceName:string, masterName:string, canCancel:boolean
 * }>} appointments
 * @param {(appointment:any) => void} onCancel
 */
export function renderMyAppointments(container, appointments, onCancel) {
  clear(container);
  if (!appointments.length) {
    container.append(textNode("slots-empty", "Пока нет предстоящих записей."));
    return;
  }

  for (const appointment of appointments) {
    const card = document.createElement("article");
    card.className = "mine-card";

    const head = document.createElement("div");
    head.className = "mine-card__head";
    const when = document.createElement("strong");
    when.className = "mine-card__when";
    when.textContent = `${formatDateLabel(appointment.date)}, ${appointment.time}`;
    const status = textNode(
      `status status--${appointment.status}`,
      STATUS_LABELS[appointment.status] ?? appointment.status,
    );
    head.append(when, status);

    const title = textNode("mine-card__title", appointment.serviceName);
    const meta = textNode(
      "mine-card__meta",
      `${appointment.masterName} · код ${appointment.code}`,
    );

    card.append(head, title, meta);

    if (appointment.canCancel) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn--ghost mine-card__cancel";
      button.textContent = "Отменить";
      button.addEventListener("click", () => onCancel(appointment));
      card.append(button);
    }

    container.append(card);
  }
}

/**
 * @param {string} className
 * @param {string} text
 */
function textNode(className, text) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}
