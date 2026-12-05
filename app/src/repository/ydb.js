// LUNULA — YDB-адаптер Repository. Схема создаётся при старте.
// Внимание: локально этот адаптер не проверяется (нет YDB); проверка — в YC.
import { randomUUID } from "node:crypto";
import ydbSdk from "ydb-sdk";
import { buildReminders } from "../lunula/reminders.js";
import { slotStartsFor } from "../lunula/slots.js";
import { dayRange, nowSeconds, parseDate, weekdayOf } from "../lunula/time.js";
import { conflict, notFound, badRequest } from "../lunula/errors.js";
import { evaluateTransition } from "../lunula/status.js";

const { Driver, TypedValues, getCredentialsFromEnv } = ydbSdk;

const TABLES = `
CREATE TABLE IF NOT EXISTS leads (
  id Utf8, source Utf8, name Utf8, contact Utf8, text Utf8, status Utf8,
  createdAt Utf8, telegramUserId Utf8, PRIMARY KEY (id)
);
CREATE TABLE IF NOT EXISTS services (
  slug Utf8, name Utf8, durationMin Uint32, priceRub Uint32, bufferMin Uint32,
  sort Uint32, active Bool, PRIMARY KEY (slug)
);
CREATE TABLE IF NOT EXISTS masters (
  slug Utf8, name Utf8, role Utf8, bio Utf8, sort Uint32, active Bool,
  PRIMARY KEY (slug)
);
CREATE TABLE IF NOT EXISTS master_services (
  masterSlug Utf8, serviceSlug Utf8, PRIMARY KEY (masterSlug, serviceSlug)
);
CREATE TABLE IF NOT EXISTS working_hours (
  masterSlug Utf8, weekday Uint32, startMin Uint32, endMin Uint32, active Bool,
  PRIMARY KEY (masterSlug, weekday)
);
CREATE TABLE IF NOT EXISTS time_off (
  id Utf8, masterSlug Utf8, startsAt Uint64, endsAt Uint64, reason Utf8,
  PRIMARY KEY (id)
);
CREATE TABLE IF NOT EXISTS appointments (
  id Utf8, clientName Utf8, phone Utf8, telegramUserId Utf8, source Utf8,
  masterSlug Utf8, serviceSlug Utf8, slotStart Uint64, slotEnd Uint64,
  status Utf8, idempotencyKey Utf8, comment Utf8,
  createdAt Uint64, updatedAt Uint64, PRIMARY KEY (id)
);
CREATE TABLE IF NOT EXISTS appointment_slots (
  masterSlug Utf8, slotStart Uint64, appointmentId Utf8,
  PRIMARY KEY (masterSlug, slotStart)
);
CREATE TABLE IF NOT EXISTS notifications (
  id Utf8, appointmentId Utf8, kind Utf8, scheduledAt Uint64, sentAt Uint64,
  status Utf8, PRIMARY KEY (id)
);
CREATE TABLE IF NOT EXISTS appointment_refs (
  appointmentId Utf8, idx Uint32, mime Utf8, size Uint32, bytes String,
  createdAt Uint64, PRIMARY KEY (appointmentId, idx)
);
`;

function appointmentCode(id) {
  return String(id).replace(/-/g, "").slice(0, 8).toUpperCase();
}

function u64(value) {
  return TypedValues.uint64(Number(value) || 0);
}

function u32(value) {
  return TypedValues.uint32(Number(value) || 0);
}

async function collect(resultSets) {
  const rows = [];
  for await (const resultSet of resultSets) {
    for await (const row of resultSet.rows) rows.push(row);
  }
  return rows;
}

function readRefMeta(row) {
  return {
    index: Number(row.idx),
    mime: row.mime,
    size: Number(row.size),
    createdAt: Number(row.createdAt),
  };
}

function readAppointment(row, service, master) {
  if (!row) return null;
  return {
    id: row.id,
    code: appointmentCode(row.id),
    clientName: row.clientName || "",
    phone: row.phone || "",
    telegramUserId: row.telegramUserId || "",
    source: row.source || (row.telegramUserId ? "telegram" : "web"),
    masterSlug: row.masterSlug,
    serviceSlug: row.serviceSlug,
    masterName: master ? master.name : row.masterSlug,
    serviceName: service ? service.name : row.serviceSlug,
    slotStart: Number(row.slotStart),
    slotEnd: Number(row.slotEnd),
    status: row.status,
    idempotencyKey: row.idempotencyKey || "",
    comment: row.comment || "",
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

export async function createYdbRepository({ endpoint, database }) {
  const driver = new Driver({ endpoint, database, authService: getCredentialsFromEnv() });
  await driver.ready();

  async function run(fn) {
    return driver.queryClient.do({ fn, idempotent: false });
  }

  async function exec(session, text, parameters) {
    await session.execute({ text, parameters });
  }

  async function query(session, text, parameters) {
    const { resultSets } = await session.execute({ text, parameters });
    return collect(resultSets);
  }

  async function ensureTables() {
    await run(async (session) => {
      for (const statement of TABLES.split(";").map((s) => s.trim()).filter(Boolean)) {
        await session.execute({ text: statement });
      }
      // Идемпотентная миграция для уже существующей таблицы: колонка source.
      // Если колонка уже есть, YDB вернёт ошибку — она здесь ожидаема.
      try {
        await session.execute({ text: "ALTER TABLE appointments ADD COLUMN source Utf8;" });
      } catch {
        /* column already exists */
      }
    });
  }

  async function getService(session, slug) {
    const rows = await query(
      session,
      `DECLARE $slug AS Utf8;
       SELECT slug, name, durationMin, priceRub, bufferMin, sort, active
         FROM services WHERE slug = $slug;`,
      { $slug: TypedValues.utf8(slug) },
    );
    const row = rows[0];
    return row
      ? {
          slug: row.slug,
          name: row.name,
          durationMin: Number(row.durationMin),
          priceRub: Number(row.priceRub),
          bufferMin: Number(row.bufferMin),
          sort: Number(row.sort),
          active: row.active !== false,
        }
      : null;
  }

  async function getMaster(session, slug) {
    const rows = await query(
      session,
      `DECLARE $slug AS Utf8;
       SELECT slug, name, role, bio, sort, active FROM masters WHERE slug = $slug;`,
      { $slug: TypedValues.utf8(slug) },
    );
    const row = rows[0];
    return row
      ? {
          slug: row.slug,
          name: row.name,
          role: row.role,
          bio: row.bio || "",
          sort: Number(row.sort),
          active: row.active !== false,
        }
      : null;
  }

  async function readWorkingHours(session, masterSlug, weekday) {
    const rows = await query(
      session,
      `DECLARE $masterSlug AS Utf8; DECLARE $weekday AS Uint32;
       SELECT weekday, startMin, endMin, active
         FROM working_hours WHERE masterSlug = $masterSlug AND weekday = $weekday;`,
      { $masterSlug: TypedValues.utf8(masterSlug), $weekday: u32(weekday) },
    );
    const row = rows[0];
    return row
      ? {
          weekday: Number(row.weekday),
          startMin: Number(row.startMin),
          endMin: Number(row.endMin),
          active: row.active !== false,
        }
      : null;
  }

  async function readTimeOff(session, masterSlug, from, to) {
    const rows = await query(
      session,
      `DECLARE $masterSlug AS Utf8; DECLARE $from AS Uint64; DECLARE $to AS Uint64;
       SELECT id, masterSlug, startsAt, endsAt, reason FROM time_off
        WHERE masterSlug = $masterSlug AND startsAt < $to AND endsAt > $from;`,
      {
        $masterSlug: TypedValues.utf8(masterSlug),
        $from: u64(from),
        $to: u64(to),
      },
    );
    return rows.map((row) => ({
      id: row.id,
      masterSlug: row.masterSlug,
      startsAt: Number(row.startsAt),
      endsAt: Number(row.endsAt),
      reason: row.reason || "",
    }));
  }

  async function fetchAppointment(session, id) {
    const rows = await query(
      session,
      `DECLARE $id AS Utf8;
       SELECT * FROM appointments WHERE id = $id;`,
      { $id: TypedValues.utf8(id) },
    );
    const row = rows[0];
    if (!row) return null;
    const service = await getService(session, row.serviceSlug);
    const master = await getMaster(session, row.masterSlug);
    return readAppointment(row, service, master);
  }

  function appointmentParams(row) {
    return {
      $id: TypedValues.utf8(row.id),
      $clientName: TypedValues.utf8(row.clientName),
      $phone: TypedValues.utf8(row.phone),
      $telegramUserId: TypedValues.utf8(row.telegramUserId || ""),
      $source: TypedValues.utf8(row.source || "web"),
      $masterSlug: TypedValues.utf8(row.masterSlug),
      $serviceSlug: TypedValues.utf8(row.serviceSlug),
      $slotStart: u64(row.slotStart),
      $slotEnd: u64(row.slotEnd),
      $status: TypedValues.utf8(row.status),
      $idempotencyKey: TypedValues.utf8(row.idempotencyKey || ""),
      $comment: TypedValues.utf8(row.comment || ""),
      $createdAt: u64(row.createdAt),
      $updatedAt: u64(row.updatedAt),
    };
  }

  const INSERT_APPOINTMENT = `
    DECLARE $id AS Utf8; DECLARE $clientName AS Utf8; DECLARE $phone AS Utf8;
    DECLARE $telegramUserId AS Utf8; DECLARE $source AS Utf8; DECLARE $masterSlug AS Utf8;
    DECLARE $serviceSlug AS Utf8; DECLARE $slotStart AS Uint64;
    DECLARE $slotEnd AS Uint64; DECLARE $status AS Utf8;
    DECLARE $idempotencyKey AS Utf8; DECLARE $comment AS Utf8;
    DECLARE $createdAt AS Uint64; DECLARE $updatedAt AS Uint64;
    INSERT INTO appointments (
      id, clientName, phone, telegramUserId, source, masterSlug, serviceSlug,
      slotStart, slotEnd, status, idempotencyKey, comment, createdAt, updatedAt
    ) VALUES (
      $id, $clientName, $phone, $telegramUserId, $source, $masterSlug, $serviceSlug,
      $slotStart, $slotEnd, $status, $idempotencyKey, $comment, $createdAt, $updatedAt
    );`;

  const INSERT_SLOT = `
    DECLARE $masterSlug AS Utf8; DECLARE $slotStart AS Uint64; DECLARE $appointmentId AS Utf8;
    INSERT INTO appointment_slots (masterSlug, slotStart, appointmentId)
    VALUES ($masterSlug, $slotStart, $appointmentId);`;

  const INSERT_NOTIFICATION = `
    DECLARE $id AS Utf8; DECLARE $appointmentId AS Utf8; DECLARE $kind AS Utf8;
    DECLARE $scheduledAt AS Uint64; DECLARE $sentAt AS Uint64; DECLARE $status AS Utf8;
    INSERT INTO notifications (id, appointmentId, kind, scheduledAt, sentAt, status)
    VALUES ($id, $appointmentId, $kind, $scheduledAt, $sentAt, $status);`;

  await ensureTables();

  const repository = {
    async seed({ services = [], masters = [], masterServices = [], workingHours = [] }) {
      await run(async (session) => {
        for (const row of services) {
          await exec(
            session,
            `DECLARE $slug AS Utf8; DECLARE $name AS Utf8; DECLARE $durationMin AS Uint32;
             DECLARE $priceRub AS Uint32; DECLARE $bufferMin AS Uint32;
             DECLARE $sort AS Uint32; DECLARE $active AS Bool;
             UPSERT INTO services (slug, name, durationMin, priceRub, bufferMin, sort, active)
             VALUES ($slug, $name, $durationMin, $priceRub, $bufferMin, $sort, $active);`,
            {
              $slug: TypedValues.utf8(row.slug),
              $name: TypedValues.utf8(row.name),
              $durationMin: u32(row.durationMin),
              $priceRub: u32(row.priceRub),
              $bufferMin: u32(row.bufferMin ?? 15),
              $sort: u32(row.sort ?? 0),
              $active: TypedValues.bool(row.active !== false),
            },
          );
        }
        for (const row of masters) {
          await exec(
            session,
            `DECLARE $slug AS Utf8; DECLARE $name AS Utf8; DECLARE $role AS Utf8;
             DECLARE $bio AS Utf8; DECLARE $sort AS Uint32; DECLARE $active AS Bool;
             UPSERT INTO masters (slug, name, role, bio, sort, active)
             VALUES ($slug, $name, $role, $bio, $sort, $active);`,
            {
              $slug: TypedValues.utf8(row.slug),
              $name: TypedValues.utf8(row.name),
              $role: TypedValues.utf8(row.role || "master"),
              $bio: TypedValues.utf8(row.bio || ""),
              $sort: u32(row.sort ?? 0),
              $active: TypedValues.bool(row.active !== false),
            },
          );
        }
        for (const [masterSlug, serviceSlug] of masterServices) {
          await exec(
            session,
            `DECLARE $masterSlug AS Utf8; DECLARE $serviceSlug AS Utf8;
             UPSERT INTO master_services (masterSlug, serviceSlug)
             VALUES ($masterSlug, $serviceSlug);`,
            {
              $masterSlug: TypedValues.utf8(masterSlug),
              $serviceSlug: TypedValues.utf8(serviceSlug),
            },
          );
        }
        for (const row of workingHours) {
          await exec(
            session,
            `DECLARE $masterSlug AS Utf8; DECLARE $weekday AS Uint32;
             DECLARE $startMin AS Uint32; DECLARE $endMin AS Uint32; DECLARE $active AS Bool;
             UPSERT INTO working_hours (masterSlug, weekday, startMin, endMin, active)
             VALUES ($masterSlug, $weekday, $startMin, $endMin, $active);`,
            {
              $masterSlug: TypedValues.utf8(row.masterSlug),
              $weekday: u32(row.weekday),
              $startMin: u32(row.startMin),
              $endMin: u32(row.endMin),
              $active: TypedValues.bool(row.active !== false),
            },
          );
        }
      });
      return { services: services.length, masters: masters.length, masterServices: masterServices.length };
    },

    // --- leads (template compatibility) ---
    async createLead(input) {
      const lead = {
        id: randomUUID(),
        status: "new",
        createdAt: new Date().toISOString(),
        ...input,
        telegramUserId: input.telegramUserId != null ? String(input.telegramUserId) : "",
      };
      await run(async (session) => {
        await exec(
          session,
          `DECLARE $id AS Utf8; DECLARE $source AS Utf8; DECLARE $name AS Utf8;
           DECLARE $contact AS Utf8; DECLARE $text AS Utf8; DECLARE $status AS Utf8;
           DECLARE $createdAt AS Utf8; DECLARE $telegramUserId AS Utf8;
           UPSERT INTO leads (id, source, name, contact, text, status, createdAt, telegramUserId)
           VALUES ($id, $source, $name, $contact, $text, $status, $createdAt, $telegramUserId);`,
          {
            $id: TypedValues.utf8(lead.id),
            $source: TypedValues.utf8(lead.source || ""),
            $name: TypedValues.utf8(lead.name || ""),
            $contact: TypedValues.utf8(lead.contact || ""),
            $text: TypedValues.utf8(lead.text || ""),
            $status: TypedValues.utf8(lead.status),
            $createdAt: TypedValues.utf8(lead.createdAt),
            $telegramUserId: TypedValues.utf8(lead.telegramUserId || ""),
          },
        );
      });
      return lead;
    },

    async listLeads() {
      return run(async (session) => {
        const rows = await query(
          session,
          `SELECT id, source, name, contact, text, status, createdAt, telegramUserId
             FROM leads ORDER BY createdAt DESC;`,
        );
        return rows.map((row) => ({ ...row, telegramUserId: row.telegramUserId || null }));
      });
    },

    async getLead(id) {
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $id AS Utf8;
           SELECT id, source, name, contact, text, status, createdAt, telegramUserId
             FROM leads WHERE id = $id;`,
          { $id: TypedValues.utf8(id) },
        );
        const row = rows[0];
        return row ? { ...row, telegramUserId: row.telegramUserId || null } : null;
      });
    },

    async updateLeadStatus(id, status) {
      const existing = await repository.getLead(id);
      if (!existing) return null;
      await run(async (session) => {
        await exec(
          session,
          `DECLARE $id AS Utf8; DECLARE $status AS Utf8;
           UPDATE leads SET status = $status WHERE id = $id;`,
          { $id: TypedValues.utf8(id), $status: TypedValues.utf8(status) },
        );
      });
      return { ...existing, status };
    },

    async deleteLead(id) {
      const existing = await repository.getLead(id);
      if (!existing) return false;
      await run(async (session) => {
        await exec(
          session,
          `DECLARE $id AS Utf8; DELETE FROM leads WHERE id = $id;`,
          { $id: TypedValues.utf8(id) },
        );
      });
      return true;
    },

    // --- LUNULA domain ---
    async listServices() {
      return run(async (session) => {
        const rows = await query(
          session,
          `SELECT slug, name, durationMin, priceRub, bufferMin, sort, active
             FROM services ORDER BY sort;`,
        );
        return rows
          .filter((row) => row.active !== false)
          .map((row) => ({
            slug: row.slug,
            name: row.name,
            durationMin: Number(row.durationMin),
            priceRub: Number(row.priceRub),
            bufferMin: Number(row.bufferMin),
            sort: Number(row.sort),
            active: true,
          }));
      });
    },

    async getService(slug) {
      return run((session) => getService(session, slug));
    },

    async listMasters() {
      return run(async (session) => {
        const rows = await query(
          session,
          `SELECT slug, name, role, bio, sort, active FROM masters ORDER BY sort;`,
        );
        return rows
          .filter((row) => row.active !== false)
          .map((row) => ({
            slug: row.slug,
            name: row.name,
            role: row.role,
            bio: row.bio || "",
            sort: Number(row.sort),
            active: true,
          }));
      });
    },

    async listMastersForService(serviceSlug) {
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $serviceSlug AS Utf8;
           SELECT m.slug AS slug, m.name AS name, m.role AS role, m.bio AS bio,
                  m.sort AS sort, m.active AS active
             FROM master_services ms
             JOIN masters m ON m.slug = ms.masterSlug
            WHERE ms.serviceSlug = $serviceSlug
            ORDER BY m.sort;`,
          { $serviceSlug: TypedValues.utf8(serviceSlug) },
        );
        return rows
          .filter((row) => row.active !== false)
          .map((row) => ({
            slug: row.slug,
            name: row.name,
            role: row.role,
            bio: row.bio || "",
            sort: Number(row.sort),
            active: true,
          }));
      });
    },

    async getMaster(slug) {
      return run((session) => getMaster(session, slug));
    },

    async getWorkingHours(masterSlug, weekday) {
      return run((session) => readWorkingHours(session, masterSlug, weekday));
    },

    async listTimeOff(masterSlug, from, to) {
      return run((session) => readTimeOff(session, masterSlug, from, to));
    },

    async listBookedStarts(masterSlug, from, to) {
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $masterSlug AS Utf8; DECLARE $from AS Uint64; DECLARE $to AS Uint64;
           SELECT slotStart FROM appointment_slots
            WHERE masterSlug = $masterSlug AND slotStart >= $from AND slotStart < $to;`,
          {
            $masterSlug: TypedValues.utf8(masterSlug),
            $from: u64(from),
            $to: u64(to),
          },
        );
        return new Set(rows.map((row) => Number(row.slotStart)));
      });
    },

    async createAppointment(input) {
      return run(async (session) => {
        const service = await getService(session, input.serviceSlug);
        const master = await getMaster(session, input.masterSlug);
        if (!service) throw badRequest("Выберите услугу.");
        if (!master) throw badRequest("Выберите мастера.");

        const offered = await query(
          session,
          `DECLARE $masterSlug AS Utf8; DECLARE $serviceSlug AS Utf8;
           SELECT masterSlug FROM master_services
            WHERE masterSlug = $masterSlug AND serviceSlug = $serviceSlug;`,
          {
            $masterSlug: TypedValues.utf8(master.slug),
            $serviceSlug: TypedValues.utf8(service.slug),
          },
        );
        if (!offered.length) throw badRequest("Мастер не оказывает эту услугу.");

        const slotStart = Number(input.slotStart);
        if (!Number.isFinite(slotStart) || slotStart % (15 * 60) !== 0) {
          throw badRequest("Время вне сетки слотов.");
        }

        if (input.idempotencyKey) {
          const existing = await query(
            session,
            `DECLARE $key AS Utf8;
             SELECT id FROM appointments WHERE idempotencyKey = $key;`,
            { $key: TypedValues.utf8(String(input.idempotencyKey)) },
          );
          if (existing[0]) {
            const appointment = await fetchAppointment(session, existing[0].id);
            return { appointment, created: false };
          }
        }

        const parts = parseDate(input.date);
        if (!parts) throw badRequest("Выберите дату.");
        const hours = await readWorkingHours(session, master.slug, weekdayOf(parts));
        if (!hours || !hours.active) throw conflict("В этот день мастер не принимает.");
        const dayStart = Date.UTC(parts.year, parts.month - 1, parts.day) / 1000 - 3 * 3600;
        const offsetMin = (slotStart - dayStart) / 60;
        const totalMin = service.durationMin + service.bufferMin;
        if (offsetMin < hours.startMin || offsetMin + totalMin > hours.endMin) {
          throw conflict("Это время вне графика мастера.");
        }

        const occupied = await query(
          session,
          `DECLARE $masterSlug AS Utf8; DECLARE $from AS Uint64; DECLARE $to AS Uint64;
           SELECT slotStart FROM appointment_slots
            WHERE masterSlug = $masterSlug AND slotStart >= $from AND slotStart < $to;`,
          {
            $masterSlug: TypedValues.utf8(master.slug),
            $from: u64(slotStart),
            $to: u64(slotStart + totalMin * 60),
          },
        );
        if (occupied.length) throw conflict("Это время уже занято.");

        const now = nowSeconds();
        const id = randomUUID();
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

        const starts = slotStartsFor(slotStart, service.durationMin, service.bufferMin);
        await exec(session, INSERT_APPOINTMENT, appointmentParams(appointment));
        for (const start of starts) {
          await exec(session, INSERT_SLOT, {
            $masterSlug: TypedValues.utf8(master.slug),
            $slotStart: u64(start),
            $appointmentId: TypedValues.utf8(id),
          });
        }
        for (const reminder of buildReminders(slotStart, now)) {
          await exec(session, INSERT_NOTIFICATION, {
            $id: TypedValues.utf8(randomUUID()),
            $appointmentId: TypedValues.utf8(id),
            $kind: TypedValues.utf8(reminder.kind),
            $scheduledAt: u64(reminder.scheduledAt),
            $sentAt: u64(0),
            $status: TypedValues.utf8("pending"),
          });
        }

        return { appointment: readAppointment(appointment, service, master), created: true };
      });
    },

    async listAppointmentsByUser(telegramUserId) {
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $user AS Utf8; DECLARE $now AS Uint64;
           SELECT * FROM appointments
            WHERE telegramUserId = $user
              AND (status = 'pending' OR status = 'confirmed')
              AND slotStart >= $now
            ORDER BY slotStart;`,
          { $user: TypedValues.utf8(String(telegramUserId)), $now: u64(nowSeconds()) },
        );
        const result = [];
        for (const row of rows) {
          const service = await getService(session, row.serviceSlug);
          const master = await getMaster(session, row.masterSlug);
          result.push(readAppointment(row, service, master));
        }
        return result;
      });
    },

    async getAppointment(id) {
      return run((session) => fetchAppointment(session, id));
    },

    async cancelAppointment(id, { telegramUserId } = {}) {
      return run(async (session) => {
        const appointment = await fetchAppointment(session, id);
        if (!appointment) throw notFound("Запись не найдена.");
        if (telegramUserId != null && String(appointment.telegramUserId) !== String(telegramUserId)) {
          throw notFound("Запись не найдена.");
        }
        if (appointment.status === "cancelled") return appointment;
        if (appointment.status !== "pending" && appointment.status !== "confirmed") {
          throw conflict("Эту запись уже нельзя отменить.");
        }
        if (Number(appointment.slotStart) <= nowSeconds()) {
          throw conflict("Визит уже начался.");
        }
        appointment.status = "cancelled";
        appointment.updatedAt = nowSeconds();
        await exec(
          session,
          `DECLARE $id AS Utf8; DECLARE $status AS Utf8; DECLARE $updatedAt AS Uint64;
           UPDATE appointments SET status = $status, updatedAt = $updatedAt WHERE id = $id;`,
          {
            $id: TypedValues.utf8(id),
            $status: TypedValues.utf8("cancelled"),
            $updatedAt: u64(appointment.updatedAt),
          },
        );
        await exec(
          session,
          `DECLARE $id AS Utf8; DELETE FROM appointment_slots WHERE appointmentId = $id;`,
          { $id: TypedValues.utf8(id) },
        );
        await exec(
          session,
          `DECLARE $id AS Utf8;
           UPDATE notifications SET status = 'skipped'
            WHERE appointmentId = $id AND status = 'pending';`,
          { $id: TypedValues.utf8(id) },
        );
        await exec(
          session,
          `DECLARE $id AS Utf8; DELETE FROM appointment_refs WHERE appointmentId = $id;`,
          { $id: TypedValues.utf8(id) },
        );
        return appointment;
      });
    },

    async listAdminAppointments({ from, to, masterSlug, status, source } = {}) {
      const range = dayRange(from, to);
      if (!range) throw badRequest("Некорректный диапазон дат.");
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $from AS Uint64; DECLARE $to AS Uint64;
           SELECT * FROM appointments WHERE slotStart >= $from AND slotStart < $to
            ORDER BY slotStart;`,
          { $from: u64(range.fromEpoch), $to: u64(range.toEpoch) },
        );
        const result = [];
        for (const row of rows) {
          if (masterSlug && row.masterSlug !== masterSlug) continue;
          if (status && row.status !== status) continue;
          if (source) {
            const rowSource = row.source || (row.telegramUserId ? "telegram" : "web");
            if (rowSource !== source) continue;
          }
          const service = await getService(session, row.serviceSlug);
          const master = await getMaster(session, row.masterSlug);
          result.push(readAppointment(row, service, master));
        }
        return result;
      });
    },

    async updateAppointmentStatus(id, status, now = nowSeconds()) {
      return run(async (session) => {
        const appointment = await fetchAppointment(session, id);
        if (!appointment) throw notFound("Запись не найдена.");
        const result = evaluateTransition({
          from: appointment.status,
          to: status,
          slotStart: Number(appointment.slotStart),
          now,
        });
        if (!result.ok) {
          if (result.reason === "unknown-status") throw badRequest("Неизвестный статус.");
          if (result.reason === "too-early") throw conflict("Итог возможен только после начала визита.");
          throw conflict("Недопустимый переход статуса.");
        }
        if (result.noop) return appointment;
        appointment.status = status;
        appointment.updatedAt = now;
        await exec(
          session,
          `DECLARE $id AS Utf8; DECLARE $status AS Utf8; DECLARE $updatedAt AS Uint64;
           UPDATE appointments SET status = $status, updatedAt = $updatedAt WHERE id = $id;`,
          {
            $id: TypedValues.utf8(id),
            $status: TypedValues.utf8(status),
            $updatedAt: u64(now),
          },
        );
        if (status === "cancelled") {
          await exec(
            session,
            `DECLARE $id AS Utf8; DELETE FROM appointment_slots WHERE appointmentId = $id;`,
            { $id: TypedValues.utf8(id) },
          );
          await exec(
            session,
            `DECLARE $id AS Utf8;
             UPDATE notifications SET status = 'skipped'
              WHERE appointmentId = $id AND status = 'pending';`,
            { $id: TypedValues.utf8(id) },
          );
        }
        if (status === "cancelled" || status === "no_show") {
          await exec(
            session,
            `DECLARE $id AS Utf8; DELETE FROM appointment_refs WHERE appointmentId = $id;`,
            { $id: TypedValues.utf8(id) },
          );
        }
        return appointment;
      });
    },

    async listAppointmentRefs(appointmentId) {
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $id AS Utf8;
           SELECT appointmentId, idx, mime, size, createdAt
             FROM appointment_refs WHERE appointmentId = $id ORDER BY idx;`,
          { $id: TypedValues.utf8(appointmentId) },
        );
        return rows.map(readRefMeta);
      });
    },

    async getAppointmentRef(appointmentId, index) {
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $id AS Utf8; DECLARE $idx AS Uint32;
           SELECT appointmentId, idx, mime, size, bytes, createdAt
             FROM appointment_refs WHERE appointmentId = $id AND idx = $idx;`,
          { $id: TypedValues.utf8(appointmentId), $idx: TypedValues.uint32(index) },
        );
        const row = rows[0];
        if (!row) return null;
        return { ...readRefMeta(row), bytes: Buffer.from(row.bytes) };
      });
    },

    async replaceAppointmentRefs(appointmentId, refs) {
      return run(async (session) => {
        await exec(
          session,
          `DECLARE $id AS Utf8; DELETE FROM appointment_refs WHERE appointmentId = $id;`,
          { $id: TypedValues.utf8(appointmentId) },
        );
        const createdAt = nowSeconds();
        for (const ref of refs) {
          await exec(
            session,
            `DECLARE $id AS Utf8; DECLARE $idx AS Uint32; DECLARE $mime AS Utf8;
             DECLARE $size AS Uint32; DECLARE $bytes AS String; DECLARE $createdAt AS Uint64;
             INSERT INTO appointment_refs (appointmentId, idx, mime, size, bytes, createdAt)
             VALUES ($id, $idx, $mime, $size, $bytes, $createdAt);`,
            {
              $id: TypedValues.utf8(appointmentId),
              $idx: TypedValues.uint32(ref.index),
              $mime: TypedValues.utf8(ref.mime),
              $size: TypedValues.uint32(ref.bytes.length),
              $bytes: TypedValues.bytes(Buffer.from(ref.bytes)),
              $createdAt: u64(createdAt),
            },
          );
        }
        return refs.map((ref, position) => ({
          index: Number(ref.index ?? position),
          mime: ref.mime,
          size: ref.bytes.length,
          createdAt,
        }));
      });
    },

    async deleteAppointmentRefs(appointmentId) {
      return run(async (session) => {
        await exec(
          session,
          `DECLARE $id AS Utf8; DELETE FROM appointment_refs WHERE appointmentId = $id;`,
          { $id: TypedValues.utf8(appointmentId) },
        );
        return true;
      });
    },

    async getSchedule(masterSlug) {
      return run(async (session) => {
        const master = await getMaster(session, masterSlug);
        if (!master) throw badRequest("Выберите мастера.");
        const rows = await query(
          session,
          `DECLARE $masterSlug AS Utf8;
           SELECT weekday, startMin, endMin, active FROM working_hours
            WHERE masterSlug = $masterSlug;`,
          { $masterSlug: TypedValues.utf8(masterSlug) },
        );
        const byDay = new Map(rows.map((row) => [Number(row.weekday), row]));
        const workingHours = [];
        for (let weekday = 0; weekday <= 6; weekday += 1) {
          const row = byDay.get(weekday);
          workingHours.push(
            row
              ? {
                  weekday,
                  startMin: Number(row.startMin),
                  endMin: Number(row.endMin),
                  active: row.active !== false,
                }
              : { weekday, startMin: 600, endMin: 1260, active: false },
          );
        }
        const blocks = await readTimeOff(session, masterSlug, 0, 9_999_999_999);
        return { master, workingHours, timeOff: blocks };
      });
    },

    async saveWorkingHours(masterSlug, rows) {
      if (!Array.isArray(rows)) throw badRequest("Ожидается массив дней.");
      return run(async (session) => {
        const master = await getMaster(session, masterSlug);
        if (!master) throw badRequest("Выберите мастера.");
        for (const row of rows) {
          const weekday = Number(row.weekday);
          const startMin = Number(row.startMin);
          const endMin = Number(row.endMin);
          if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
            throw badRequest("Некорректный день недели.");
          }
          if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) {
            throw badRequest("Некорректные часы работы.");
          }
          await exec(
            session,
            `DECLARE $masterSlug AS Utf8; DECLARE $weekday AS Uint32;
             DECLARE $startMin AS Uint32; DECLARE $endMin AS Uint32; DECLARE $active AS Bool;
             UPSERT INTO working_hours (masterSlug, weekday, startMin, endMin, active)
             VALUES ($masterSlug, $weekday, $startMin, $endMin, $active);`,
            {
              $masterSlug: TypedValues.utf8(masterSlug),
              $weekday: u32(weekday),
              $startMin: u32(startMin),
              $endMin: u32(endMin),
              $active: TypedValues.bool(row.active !== false),
            },
          );
        }
        const byDay = new Map();
        for (let weekday = 0; weekday <= 6; weekday += 1) {
          const row = await readWorkingHours(session, masterSlug, weekday);
          byDay.set(weekday, row);
        }
        const workingHours = [];
        for (let weekday = 0; weekday <= 6; weekday += 1) {
          const row = byDay.get(weekday);
          workingHours.push(
            row || { weekday, startMin: 600, endMin: 1260, active: false },
          );
        }
        const blocks = await readTimeOff(session, masterSlug, 0, 9_999_999_999);
        return { master, workingHours, timeOff: blocks };
      });
    },

    async createTimeOff({ masterSlug, startsAt, endsAt, reason } = {}) {
      const start = Number(startsAt);
      const end = Number(endsAt);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        throw badRequest("Некорректный интервал блокировки.");
      }
      const id = randomUUID();
      return run(async (session) => {
        const master = await getMaster(session, masterSlug);
        if (!master) throw badRequest("Выберите мастера.");
        await exec(
          session,
          `DECLARE $id AS Utf8; DECLARE $masterSlug AS Utf8; DECLARE $startsAt AS Uint64;
           DECLARE $endsAt AS Uint64; DECLARE $reason AS Utf8;
           INSERT INTO time_off (id, masterSlug, startsAt, endsAt, reason)
           VALUES ($id, $masterSlug, $startsAt, $endsAt, $reason);`,
          {
            $id: TypedValues.utf8(id),
            $masterSlug: TypedValues.utf8(masterSlug),
            $startsAt: u64(start),
            $endsAt: u64(end),
            $reason: TypedValues.utf8(String(reason || "").trim()),
          },
        );
        return { id, masterSlug, startsAt: start, endsAt: end, reason: String(reason || "").trim() };
      });
    },

    async deleteTimeOff(id) {
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $id AS Utf8; SELECT id FROM time_off WHERE id = $id;`,
          { $id: TypedValues.utf8(id) },
        );
        if (!rows.length) throw notFound("Блокировка не найдена.");
        await exec(
          session,
          `DECLARE $id AS Utf8; DELETE FROM time_off WHERE id = $id;`,
          { $id: TypedValues.utf8(id) },
        );
        return true;
      });
    },

    async listDueNotifications(now = nowSeconds()) {
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $now AS Uint64;
           SELECT id, appointmentId, kind, scheduledAt, sentAt, status
             FROM notifications
            WHERE status = 'pending' AND scheduledAt <= $now
            ORDER BY scheduledAt LIMIT 50;`,
          { $now: u64(now) },
        );
        return rows.map((row) => ({
          id: row.id,
          appointmentId: row.appointmentId,
          kind: row.kind,
          scheduledAt: Number(row.scheduledAt),
          sentAt: Number(row.sentAt) || null,
          status: row.status,
        }));
      });
    },

    async markNotification(id, status, sentAt = null) {
      return run(async (session) => {
        await exec(
          session,
          `DECLARE $id AS Utf8; DECLARE $status AS Utf8; DECLARE $sentAt AS Uint64;
           UPDATE notifications SET status = $status, sentAt = $sentAt WHERE id = $id;`,
          {
            $id: TypedValues.utf8(id),
            $status: TypedValues.utf8(status),
            $sentAt: u64(sentAt || 0),
          },
        );
        return true;
      });
    },

    async listNotifications(appointmentId) {
      return run(async (session) => {
        const rows = await query(
          session,
          `DECLARE $id AS Utf8;
           SELECT id, appointmentId, kind, scheduledAt, sentAt, status
             FROM notifications WHERE appointmentId = $id;`,
          { $id: TypedValues.utf8(appointmentId) },
        );
        return rows.map((row) => ({
          id: row.id,
          appointmentId: row.appointmentId,
          kind: row.kind,
          scheduledAt: Number(row.scheduledAt),
          sentAt: Number(row.sentAt) || null,
          status: row.status,
        }));
      });
    },
  };

  return repository;
}
