// LUNULA — референсы к записи: загрузка владельцем в приватный KV.
import {
  appointmentCode,
  getOwnedAppointment,
} from "../lib/booking.js";
import { ApiError } from "../lib/errors.js";
import {
  MAX_REFERENCE_BYTES,
  MAX_REFERENCE_TOTAL_BYTES,
  REFERENCE_LIMIT,
  detectImageType,
  referenceExtension,
} from "../lib/references.js";
import {
  deleteReferences,
  putReference,
  referenceStoreAvailable,
} from "../lib/reference-store.js";
import { sendPhoto } from "../lib/telegram.js";
import { nowSeconds } from "../lib/time.js";

const ALLOWED_STATUSES = new Set(["pending", "confirmed"]);

/**
 * @param {any} row
 */
function serialize(row) {
  return {
    id: row.id,
    contentType: row.contentType,
    size: Number(row.size),
    sort: Number(row.sort),
  };
}

/**
 * @param {Record<string, any>} env
 * @param {string} uploadKey
 * @param {string} appointmentId
 */
async function findByIdempotencyKey(env, uploadKey, appointmentId) {
  const row = await env.DB.prepare(
    `SELECT id, appointment_id AS appointmentId, content_type AS contentType,
            size_bytes AS size, sort
       FROM appointment_references
      WHERE upload_key = ?`,
  )
    .bind(uploadKey)
    .first();
  if (!row) return null;
  if (row.appointmentId !== appointmentId) return null;
  return serialize(row);
}

/**
 * @param {Record<string, any>} env
 * @param {{ source:string, user:any }} identity
 * @param {string} appointmentId
 * @param {Request} request
 * @param {ExecutionContext} [ctx]
 */
export async function addAppointmentReferences(
  env,
  identity,
  appointmentId,
  request,
  ctx,
) {
  if (!referenceStoreAvailable(env)) {
    throw new ApiError("UNAVAILABLE", "Загрузка референсов временно недоступна.");
  }

  const telegramId = identity.user?.id ?? null;
  const appointment = await getOwnedAppointment(
    env,
    appointmentId,
    telegramId,
  );
  if (!appointment) {
    throw new ApiError("NOT_FOUND", "Запись не найдена.");
  }
  if (!ALLOWED_STATUSES.has(appointment.status)) {
    throw new ApiError("CONFLICT", "К этой записи уже нельзя добавить фото.");
  }
  if (Number(appointment.slotStart) <= nowSeconds()) {
    throw new ApiError("CONFLICT", "Визит уже начался.");
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    throw new ApiError("VALIDATION", "Прикрепите фото файлами.");
  }

  const uploadKey = (request.headers.get("X-Idempotency-Key") || "").trim();
  if (uploadKey && (uploadKey.length < 8 || uploadKey.length > 160)) {
    throw new ApiError("VALIDATION", "Некорректный ключ идемпотентности.");
  }

  // Ретрай уже сохранённого файла: тело можно не читать.
  if (uploadKey) {
    const existing = await findByIdempotencyKey(env, uploadKey, appointmentId);
    if (existing) {
      return { status: 200, body: { references: [existing] } };
    }
  }

  /** @type {FormData} */
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError("VALIDATION", "Не удалось прочитать файлы.");
  }

  const files = form
    .getAll("files")
    .filter(
      (value) =>
        value &&
        typeof value === "object" &&
        typeof (/** @type {any} */ (value).arrayBuffer) === "function" &&
        "size" in value,
    );

  if (!files.length) {
    throw new ApiError("VALIDATION", "Выберите хотя бы одно фото.");
  }
  if (uploadKey && files.length !== 1) {
    throw new ApiError("VALIDATION", "Отправляйте фото по одному.");
  }

  const existing = await env.DB.prepare(
    "SELECT COUNT(*) AS count FROM appointment_references WHERE appointment_id = ?",
  )
    .bind(appointmentId)
    .first();
  const existingCount = Number(existing?.count ?? 0);
  if (existingCount + files.length > REFERENCE_LIMIT) {
    throw new ApiError(
      "CONFLICT",
      `Можно добавить не больше ${REFERENCE_LIMIT} фото.`,
    );
  }

  /** @type {Array<{ bytes:Uint8Array, type:string, size:number }>} */
  const prepared = [];
  let totalBytes = 0;

  for (const file of files) {
    const typed = /** @type {any} */ (file);
    const size = Number(typed.size);
    if (!Number.isFinite(size) || size <= 0) {
      throw new ApiError("VALIDATION", "Один из файлов пустой.");
    }
    if (size > MAX_REFERENCE_BYTES) {
      throw new ApiError("PAYLOAD_TOO_LARGE", "Фото больше 3 МБ.");
    }

    const bytes = new Uint8Array(await typed.arrayBuffer());
    const type = detectImageType(bytes);
    if (!type) {
      throw new ApiError(
        "UNSUPPORTED_MEDIA",
        "Поддерживаются JPG, PNG или WebP.",
      );
    }
    totalBytes += bytes.byteLength;
    prepared.push({ bytes, type, size: bytes.byteLength });
  }

  if (totalBytes > MAX_REFERENCE_TOTAL_BYTES) {
    throw new ApiError("PAYLOAD_TOO_LARGE", "Слишком большой общий размер фото.");
  }

  const now = nowSeconds();
  /** @type {Array<{ id:string, key:string, type:string, size:number, sort:number, uploadKey:string|null }>} */
  const created = [];
  const storedKeys = [];

  try {
    for (let index = 0; index < prepared.length; index += 1) {
      const item = prepared[index];
      const id = crypto.randomUUID();
      const key = `appointments/${appointmentId}/${id}.${referenceExtension(item.type)}`;
      await putReference(env, key, item.bytes, item.type);
      storedKeys.push(key);
      created.push({
        id,
        key,
        type: item.type,
        size: item.size,
        sort: existingCount + index,
        uploadKey: uploadKey || null,
      });
    }

    await env.DB.batch(
      created.map((item) =>
        env.DB.prepare(
          `INSERT INTO appointment_references
             (id, appointment_id, r2_key, content_type, size_bytes, sort, created_at, upload_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          item.id,
          appointmentId,
          item.key,
          item.type,
          item.size,
          item.sort,
          now,
          item.uploadKey,
        ),
      ),
    );
  } catch (error) {
    if (uploadKey) {
      const raced = await findByIdempotencyKey(env, uploadKey, appointmentId);
      if (raced) {
        if (storedKeys.length) {
          try {
            await deleteReferences(env, storedKeys);
          } catch {
            // Дубль объекта не критичен; метаданные уже указывают на первый.
          }
        }
        return { status: 200, body: { references: [raced] } };
      }
    }
    if (storedKeys.length) {
      try {
        await deleteReferences(env, storedKeys);
      } catch {
        // Осиротевшие объекты допустимы: их уберёт автоочистка.
      }
    }
    throw error;
  }

  if (ctx && env.OWNER_CHAT_ID) {
    for (let index = 0; index < created.length; index += 1) {
      const item = created[index];
      ctx.waitUntil(
        sendPhoto(
          env,
          env.OWNER_CHAT_ID,
          {
            bytes: prepared[index].bytes,
            type: item.type,
            filename: `reference.${referenceExtension(item.type)}`,
          },
          `Референс к записи #${appointmentCode(appointmentId)}`,
        ),
      );
    }
  }

  return {
    status: 201,
    body: {
      references: created.map((item) => ({
        id: item.id,
        contentType: item.type,
        size: item.size,
        sort: item.sort,
      })),
    },
  };
}

/**
 * Автоочистка: фото после визита живут 30 дней.
 * @param {Record<string, any>} env
 */
export async function purgeExpiredReferences(env) {
  const cutoff = nowSeconds() - 30 * 24 * 60 * 60;
  try {
    const { results } = await env.DB.prepare(
      `SELECT r.r2_key AS r2Key
         FROM appointment_references r
         JOIN appointments a ON a.id = r.appointment_id
        WHERE a.slot_start < ?`,
    )
      .bind(cutoff)
      .all();
    const keys = (results ?? [])
      .map((row) => row.r2Key)
      .filter((key) => typeof key === "string" && key.length > 0);

    if (keys.length && referenceStoreAvailable(env)) {
      try {
        await deleteReferences(env, keys);
      } catch {
        // Осиротевшие объекты уберёт автоочистка.
      }
    }

    await env.DB.prepare(
      `DELETE FROM appointment_references
        WHERE appointment_id IN (
          SELECT id FROM appointments WHERE slot_start < ?
        )`,
    )
      .bind(cutoff)
      .run();

    return { deleted: keys.length };
  } catch {
    return { deleted: 0 };
  }
}
