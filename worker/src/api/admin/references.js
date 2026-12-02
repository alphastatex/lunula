// LUNULA — выдача референсов только через админ-сессию.
import { ApiError } from "../../lib/errors.js";
import { referenceExtension } from "../../lib/references.js";
import {
  getReference,
  referenceStoreAvailable,
} from "../../lib/reference-store.js";

/**
 * @param {Record<string, any>} env
 * @param {string} id
 */
export async function getAdminReference(env, id) {
  if (!referenceStoreAvailable(env)) {
    throw new ApiError("UNAVAILABLE", "Референсы временно недоступны.");
  }

  const row = await env.DB.prepare(
    "SELECT r2_key AS r2Key, content_type AS contentType FROM appointment_references WHERE id = ?",
  )
    .bind(id)
    .first();
  if (!row) throw new ApiError("NOT_FOUND", "Референс не найден.");

  const object = await getReference(env, row.r2Key);
  if (!object) throw new ApiError("NOT_FOUND", "Референс не найден.");

  const contentType = object.contentType || row.contentType;
  return new Response(object.body, {
    status: 200,
    headers: {
      "content-type": contentType,
      "content-length": String(object.size),
      "content-disposition": `inline; filename="reference.${referenceExtension(contentType)}"`,
      "cache-control": "private, no-store",
    },
  });
}
