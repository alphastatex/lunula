// LUNULA — GET /api/masters?service=<slug>
import { ApiError } from "../lib/errors.js";

export async function listMasters(env, serviceSlug) {
  if (!serviceSlug) {
    throw new ApiError("VALIDATION", "Укажите услугу.");
  }

  const service = await env.DB.prepare(
    "SELECT id FROM services WHERE slug = ? AND active = 1",
  )
    .bind(serviceSlug)
    .first();
  if (!service) {
    throw new ApiError("NOT_FOUND", "Услуга не найдена.");
  }

  const { results } = await env.DB.prepare(
    `SELECT m.id, m.slug, m.name_ru AS name
       FROM masters m
       JOIN master_services ms ON ms.master_id = m.id
      WHERE ms.service_id = ? AND m.active = 1
      ORDER BY m.sort, m.id`,
  )
    .bind(service.id)
    .all();

  return results ?? [];
}
