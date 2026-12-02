// LUNULA — выдача референсов только через админ-сессию.
import { ApiError } from "../../lib/errors.js";
import { referenceExtension } from "../../lib/references.js";

/**
 * @param {Record<string, any>} env
 * @param {string} id
 */
export async function getAdminReference(env, id) {
  if (!env.REFERENCES) {
    throw new ApiError("UNAVAILABLE", "Референсы временно недоступны.");
  }

  const row = await env.DB.prepare(
    "SELECT r2_key AS r2Key, content_type AS contentType FROM appointment_references WHERE id = ?",
  )
    .bind(id)
    .first();
  if (!row) throw new ApiError("NOT_FOUND", "Референс не найден.");

  const object = await env.REFERENCES.get(row.r2Key);
  if (!object) throw new ApiError("NOT_FOUND", "Референс не найден.");

  return new Response(object.body, {
    status: 200,
    headers: {
      "content-type": row.contentType,
      "content-length": String(object.size),
      "content-disposition": `inline; filename="reference.${referenceExtension(row.contentType)}"`,
      "cache-control": "private, no-store",
    },
  });
}
