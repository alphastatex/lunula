import { randomUUID } from "node:crypto";
import { buildReminders } from "../lunula/reminders.js";
import { slotStartsFor } from "../lunula/slots.js";
import {
  dayRange,
  nowSeconds,
  parseDate,
  weekdayOf,
} from "../lunula/time.js";
import { conflict, notFound, badRequest } from "../lunula/errors.js";
import { evaluateTransition } from "../lunula/status.js";

function appointmentCode(id) {
  return String(id).replace(/-/g, "").slice(0, 8).toUpperCase();
}

function clone(value) {
  return structuredClone(value);
}

export function createMemoryRepository() {
  const leads = new Map();
  const services = new Map();
  const masters = new Map();
  const masterServices = new Set();
  const workingHours = new Map();
  const timeOff = new Map();
  const appointments = new Map();
  const slots = new Map();
  const idempotency = new Map();
  const notifications = new Map();
  const refs = new Map();

  function slotKey(masterSlug, start) {
    return `${masterSlug}:${start}`;
  }

  function serializeAppointment(row) {
    if (!row) return null;
    const service = services.get(row.serviceSlug);
    const master = masters.get(row.masterSlug);
    return {
      ...row,
      code: appointmentCode(row.id),
      serviceName: service ? service.name : row.serviceSlug,
      masterName: master ? master.name : row.masterSlug,
    };
  }

  function requireService(slug) {
    const service = services.get(slug);
    if (!service) throw badRequest("Выберите услугу.");
    return service;
  }

  function requireMaster(slug) {
    const master = masters.get(slug);
    if (!master) throw badRequest("Выберите мастера.");
    return master;
  }

  function requireMasterService(masterSlug, serviceSlug) {
    if (!masterServices.has(`${masterSlug}:${serviceSlug}`)) {
      throw badRequest("Мастер не оказывает эту услугу.");
    }
  }

  function addReminders(appointment) {
    const now = nowSeconds();
    for (const reminder of buildReminders(Number(appointment.slotStart), now)) {
      const id = randomUUID();
      notifications.set(id, {
        id,
        appointmentId: appointment.id,
        kind: reminder.kind,
        scheduledAt: reminder.scheduledAt,
        sentAt: null,
        status: "pending",
      });
    }
  }

  function releaseSlots(appointmentId, masterSlug) {
    for (const key of [...slots.keys()]) {
      if (slots.get(key) === appointmentId) slots.delete(key);
    }
  }

  function skipPendingReminders(appointmentId) {
    for (const row of notifications.values()) {
      if (row.appointmentId === appointmentId && row.status === "pending") {
        row.status = "skipped";
      }
    }
  }

  function refKey(appointmentId, index) {
    return `${appointmentId}:${index}`;
  }

  function refMeta(row) {
    return {
      index: Number(row.index),
      mime: row.mime,
      size: row.bytes.length,
      createdAt: Number(row.createdAt),
    };
  }

  function deleteRefsFor(appointmentId) {
    for (const key of [...refs.keys()]) {
      if (refs.get(key).appointmentId === appointmentId) refs.delete(key);
    }
  }

  return {
    seed({ services: serviceRows = [], masters: masterRows = [], masterServices: pairs = [], workingHours: hours = [] }) {
      for (const row of serviceRows) {
        const entry = {
          id: Number(row.id),
          slug: String(row.slug),
          name: String(row.name),
          durationMin: Number(row.durationMin),
          priceRub: Number(row.priceRub),
          bufferMin: Number(row.bufferMin ?? 15),
          active: row.active !== false,
          sort: Number(row.sort ?? 0),
        };
        services.set(entry.slug, entry);
      }
      for (const row of masterRows) {
        const entry = {
          id: Number(row.id),
          slug: String(row.slug),
          name: String(row.name),
          role: String(row.role || "master"),
          bio: row.bio || "",
          active: row.active !== false,
          sort: Number(row.sort ?? 0),
        };
        masters.set(entry.slug, entry);
      }
      for (const [masterSlug, serviceSlug] of pairs) {
        masterServices.add(`${masterSlug}:${serviceSlug}`);
      }
      for (const row of hours) {
        workingHours.set(`${row.masterSlug ?? "__default"}:${row.weekday}`, {
          weekday: Number(row.weekday),
          startMin: Number(row.startMin),
          endMin: Number(row.endMin),
          active: row.active !== false,
        });
      }
      return {
        services: services.size,
        masters: masters.size,
        masterServices: masterServices.size,
      };
    },

    // --- template compatibility (leads) ---
    async createLead(input) {
      const lead = {
        id: randomUUID(),
        status: "new",
        createdAt: new Date().toISOString(),
        ...input,
      };
      leads.set(lead.id, lead);
      return lead;
    },
    async listLeads() {
      return [...leads.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    },
    async getLead(id) {
      return leads.get(id) || null;
    },
    async updateLeadStatus(id, status) {
      const lead = leads.get(id);
      if (!lead) return null;
      const updated = { ...lead, status };
      leads.set(id, updated);
      return updated;
    },
    async deleteLead(id) {
      return leads.delete(id);
    },

    // --- LUNULA domain ---
    async listServices() {
      return [...services.values()]
        .filter((row) => row.active)
        .sort((a, b) => a.sort - b.sort || a.id - b.id)
        .map(clone);
    },

    async getService(slug) {
      return clone(services.get(slug)) || null;
    },

    async listMastersForService(serviceSlug) {
      return [...masters.values()]
        .filter((row) => row.active && masterServices.has(`${row.slug}:${serviceSlug}`))
        .sort((a, b) => a.sort - b.sort || a.id - b.id)
        .map(clone);
    },

    async getMaster(slug) {
      return clone(masters.get(slug)) || null;
    },

    async listMasters() {
      return [...masters.values()]
        .filter((row) => row.active)
        .sort((a, b) => a.sort - b.sort || a.id - b.id)
        .map(clone);
    },

    async getWorkingHours(masterSlug, weekday) {
      const row = workingHours.get(`${masterSlug}:${weekday}`);
      return row ? clone(row) : null;
    },

    async listTimeOff(masterSlug, from, to) {
      return [...timeOff.values()]
        .filter(
          (row) =>
            row.masterSlug === masterSlug &&
            Number(row.startsAt) < to &&
            Number(row.endsAt) > from,
        )
        .map(clone);
    },

    async listBookedStarts(masterSlug, from, to) {
      const result = new Set();
      for (const [key, appointmentId] of slots.entries()) {
        const [slug, start] = key.split(":");
        const startNumber = Number(start);
        if (slug === masterSlug && startNumber >= from && startNumber < to) {
          const appointment = appointments.get(appointmentId);
          if (appointment && appointment.status !== "cancelled") result.add(startNumber);
        }
      }
      return result;
    },

    async createAppointment(input) {
      const service = requireService(input.serviceSlug);
      const master = requireMaster(input.masterSlug);
      requireMasterService(master.slug, service.slug);

      const slotStart = Number(input.slotStart);
      if (!Number.isFinite(slotStart)) throw badRequest("Выберите время.");
      if (slotStart % (15 * 60) !== 0) throw badRequest("Время вне сетки слотов.");

      if (input.idempotencyKey && idempotency.has(input.idempotencyKey)) {
        const existing = appointments.get(idempotency.get(input.idempotencyKey));
        return { appointment: serializeAppointment(existing), created: false };
      }

      const parts = parseDate(input.date);
      const weekday = parts ? weekdayOf(parts) : null;
      const hours = weekday == null ? null : workingHours.get(`${master.slug}:${weekday}`);
      if (!hours || !hours.active) throw conflict("В этот день мастер не принимает.");
      if (!parts) throw badRequest("Выберите дату.");

      const dayStart = Date.UTC(parts.year, parts.month - 1, parts.day) / 1000 - 3 * 3600;
      const offsetMin = (slotStart - dayStart) / 60;
      const totalMin = service.durationMin + service.bufferMin;
      if (offsetMin < hours.startMin || offsetMin + totalMin > hours.endMin) {
        throw conflict("Это время вне графика мастера.");
      }

      const dayEnd = dayStart + 24 * 3600;
      const booked = await this.listBookedStarts(master.slug, slotStart, slotStart + totalMin * 60);
      const starts = slotStartsFor(slotStart, service.durationMin, service.bufferMin);
      if (starts.some((start) => booked.has(start))) {
        throw conflict("Это время уже занято.");
      }

      const id = randomUUID();
      const now = nowSeconds();
      const appointment = {
        id,
        clientName: String(input.clientName || "").trim(),
        phone: String(input.phone || "").trim(),
        telegramUserId: input.telegramUserId != null ? String(input.telegramUserId) : "",
        source: input.source === "telegram" ? "telegram" : "web",
        masterSlug: master.slug,
        serviceSlug: service.slug,
        slotStart,
        slotEnd: slotStart + service.durationMin * 60,
        status: "pending",
        idempotencyKey: String(input.idempotencyKey || ""),
        comment: String(input.comment || "").trim(),
        createdAt: now,
        updatedAt: now,
      };
      appointments.set(id, appointment);
      if (input.idempotencyKey) idempotency.set(String(input.idempotencyKey), id);
      for (const start of starts) slots.set(slotKey(master.slug, start), id);
      addReminders(appointment);
      return { appointment: serializeAppointment(appointment), created: true };
    },

    async listAppointmentsByUser(telegramUserId) {
      const now = nowSeconds();
      return [...appointments.values()]
        .filter(
          (row) =>
            String(row.telegramUserId) === String(telegramUserId) &&
            (row.status === "pending" || row.status === "confirmed") &&
            Number(row.slotStart) >= now,
        )
        .sort((a, b) => a.slotStart - b.slotStart)
        .map(serializeAppointment);
    },

    async getAppointment(id) {
      return serializeAppointment(appointments.get(id));
    },

    async cancelAppointment(id, { telegramUserId } = {}) {
      const row = appointments.get(id);
      if (!row) throw notFound("Запись не найдена.");
      if (telegramUserId != null && String(row.telegramUserId) !== String(telegramUserId)) {
        throw notFound("Запись не найдена.");
      }
      if (row.status === "cancelled") {
        return serializeAppointment(row);
      }
      if (row.status !== "pending" && row.status !== "confirmed") {
        throw conflict("Эту запись уже нельзя отменить.");
      }
      if (Number(row.slotStart) <= nowSeconds()) {
        throw conflict("Визит уже начался.");
      }
      row.status = "cancelled";
      row.updatedAt = nowSeconds();
      releaseSlots(id, row.masterSlug);
      skipPendingReminders(id);
      deleteRefsFor(id);
      return serializeAppointment(row);
    },

    async listAdminAppointments({ from, to, masterSlug, status, source } = {}) {
      const range = dayRange(from, to);
      if (!range) throw badRequest("Некорректный диапазон дат.");
      const { fromEpoch, toEpoch } = range;
      return [...appointments.values()]
        .filter((row) => {
          if (Number(row.slotStart) < fromEpoch || Number(row.slotStart) >= toEpoch) return false;
          if (masterSlug && row.masterSlug !== masterSlug) return false;
          if (status && row.status !== status) return false;
          if (source && row.source !== source) return false;
          return true;
        })
        .sort((a, b) => a.slotStart - b.slotStart)
        .map(serializeAppointment);
    },

    async updateAppointmentStatus(id, status, now = nowSeconds()) {
      const row = appointments.get(id);
      if (!row) throw notFound("Запись не найдена.");
      const result = evaluateTransition({
        from: row.status,
        to: status,
        slotStart: Number(row.slotStart),
        now,
      });
      if (!result.ok) {
        if (result.reason === "unknown-status") throw badRequest("Неизвестный статус.");
        if (result.reason === "too-early") throw conflict("Итог возможен только после начала визита.");
        throw conflict("Недопустимый переход статуса.");
      }
      if (result.noop) return serializeAppointment(row);
      row.status = status;
      row.updatedAt = now;
      if (status === "cancelled") {
        releaseSlots(id, row.masterSlug);
        skipPendingReminders(id);
      }
      if (status === "cancelled" || status === "no_show") {
        deleteRefsFor(id);
      }
      return serializeAppointment(row);
    },

    async listAppointmentRefs(appointmentId) {
      return [...refs.values()]
        .filter((row) => row.appointmentId === appointmentId)
        .sort((a, b) => a.index - b.index)
        .map(refMeta);
    },

    async getAppointmentRef(appointmentId, index) {
      const row = refs.get(refKey(appointmentId, index));
      return row ? { ...refMeta(row), bytes: Buffer.from(row.bytes) } : null;
    },

    async replaceAppointmentRefs(appointmentId, rows) {
      deleteRefsFor(appointmentId);
      const createdAt = nowSeconds();
      for (const row of rows) {
        const index = Number(row.index);
        refs.set(refKey(appointmentId, index), {
          appointmentId,
          index,
          mime: row.mime,
          bytes: Buffer.from(row.bytes),
          createdAt,
        });
      }
      return this.listAppointmentRefs(appointmentId);
    },

    async deleteAppointmentRefs(appointmentId) {
      deleteRefsFor(appointmentId);
      return true;
    },

    async getSchedule(masterSlug) {
      const master = requireMaster(masterSlug);
      const hours = [];
      for (let weekday = 0; weekday <= 6; weekday += 1) {
        const row = workingHours.get(`${master.slug}:${weekday}`);
        hours.push(
          row
            ? clone(row)
            : { weekday, startMin: 600, endMin: 1260, active: false },
        );
      }
      const blocks = [...timeOff.values()]
        .filter((row) => row.masterSlug === master.slug)
        .sort((a, b) => a.startsAt - b.startsAt)
        .map(clone);
      return { master: clone(master), workingHours: hours, timeOff: blocks };
    },

    async saveWorkingHours(masterSlug, rows) {
      requireMaster(masterSlug);
      if (!Array.isArray(rows)) throw badRequest("Ожидается массив дней.");
      const next = new Map();
      for (const row of rows) {
        const weekday = Number(row.weekday);
        if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
          throw badRequest("Некорректный день недели.");
        }
        const startMin = Number(row.startMin);
        const endMin = Number(row.endMin);
        if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) {
          throw badRequest("Некорректные часы работы.");
        }
        if (startMin < 0 || endMin > 1440) throw badRequest("Часы вне суток.");
        next.set(`${masterSlug}:${weekday}`, {
          weekday,
          startMin,
          endMin,
          active: row.active !== false,
        });
      }
      for (const [key, value] of next) workingHours.set(key, value);
      return this.getSchedule(masterSlug);
    },

    async createTimeOff({ masterSlug, startsAt, endsAt, reason } = {}) {
      requireMaster(masterSlug);
      const start = Number(startsAt);
      const end = Number(endsAt);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        throw badRequest("Некорректный интервал блокировки.");
      }
      const id = randomUUID();
      const row = {
        id,
        masterSlug,
        startsAt: start,
        endsAt: end,
        reason: String(reason || "").trim(),
      };
      timeOff.set(id, row);
      return clone(row);
    },

    async deleteTimeOff(id) {
      const removed = timeOff.delete(id);
      if (!removed) throw notFound("Блокировка не найдена.");
      return true;
    },

    async listDueNotifications(now = nowSeconds()) {
      return [...notifications.values()]
        .filter((row) => row.status === "pending" && Number(row.scheduledAt) <= now)
        .sort((a, b) => a.scheduledAt - b.scheduledAt)
        .slice(0, 50)
        .map(clone);
    },

    async markNotification(id, status, sentAt = null) {
      const row = notifications.get(id);
      if (!row) return null;
      row.status = status;
      row.sentAt = sentAt;
      return clone(row);
    },

    async listNotifications(appointmentId) {
      return [...notifications.values()]
        .filter((row) => row.appointmentId === appointmentId)
        .map(clone);
    },
  };
}
