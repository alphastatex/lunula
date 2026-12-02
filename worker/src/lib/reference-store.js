// LUNULA — приватное хранилище референсов на Cloudflare KV.
// Публичных URL нет: объекты читаются только через Worker.

/** @param {Record<string, any>} env */
export function referenceStoreAvailable(env) {
  return Boolean(env?.REFERENCES_KV);
}

/**
 * @param {Record<string, any>} env
 * @param {string} key
 * @param {Uint8Array} bytes
 * @param {string} contentType
 */
export async function putReference(env, key, bytes, contentType) {
  await env.REFERENCES_KV.put(key, bytes, {
    metadata: { contentType },
  });
}

/**
 * @param {Record<string, any>} env
 * @param {string} key
 * @returns {Promise<{ body: ArrayBuffer, size: number, contentType: string|null } | null>}
 */
export async function getReference(env, key) {
  const { value, metadata } = await env.REFERENCES_KV.getWithMetadata(key, {
    type: "arrayBuffer",
  });
  if (value == null) return null;
  return {
    body: value,
    size: value.byteLength,
    contentType:
      typeof metadata?.contentType === "string" ? metadata.contentType : null,
  };
}

/**
 * @param {Record<string, any>} env
 * @param {string[]} keys
 * @returns {Promise<number>}
 */
export async function deleteReferences(env, keys) {
  const unique = [
    ...new Set(
      (keys ?? []).filter((key) => typeof key === "string" && key.length > 0),
    ),
  ];
  if (!unique.length) return 0;
  await env.REFERENCES_KV.delete(unique);
  return unique.length;
}
