import { describe, expect, it } from "vitest";
import {
  deleteReferences,
  getReference,
  putReference,
  referenceStoreAvailable,
} from "../../worker/src/lib/reference-store.js";

function fakeKv() {
  /** @type {Map<string, { bytes: Uint8Array, metadata: any }>} */
  const store = new Map();
  return {
    store,
    async put(key, value, options) {
      const bytes =
        value instanceof Uint8Array ? value : new Uint8Array(value);
      store.set(key, { bytes, metadata: options?.metadata ?? null });
    },
    async getWithMetadata(key) {
      const entry = store.get(key);
      if (!entry) return { value: null, metadata: null };
      const value = entry.bytes.buffer.slice(
        entry.bytes.byteOffset,
        entry.bytes.byteOffset + entry.bytes.byteLength,
      );
      return { value, metadata: entry.metadata };
    },
    async delete(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) store.delete(key);
    },
  };
}

describe("reference-store", () => {
  it("без binding хранилище недоступно", () => {
    expect(referenceStoreAvailable({})).toBe(false);
    expect(referenceStoreAvailable({ REFERENCES_KV: fakeKv() })).toBe(true);
  });

  it("кладёт и читает байты с content-type", async () => {
    const env = { REFERENCES_KV: fakeKv() };
    const bytes = new Uint8Array([1, 2, 3, 4]);
    await putReference(env, "appointments/a/1.jpg", bytes, "image/jpeg");

    const stored = await getReference(env, "appointments/a/1.jpg");
    expect(stored).not.toBe(null);
    expect(stored.contentType).toBe("image/jpeg");
    expect(stored.size).toBe(4);
    expect([...new Uint8Array(stored.body)]).toEqual([1, 2, 3, 4]);
  });

  it("несуществующий ключ — null", async () => {
    expect(await getReference({ REFERENCES_KV: fakeKv() }, "nope")).toBe(null);
  });

  it("удаляет пачкой, дубли и пустые значения не считает", async () => {
    const env = { REFERENCES_KV: fakeKv() };
    await putReference(env, "a", new Uint8Array([1]), "image/jpeg");
    await putReference(env, "b", new Uint8Array([2]), "image/png");

    expect(await deleteReferences(env, [])).toBe(0);
    expect(await deleteReferences(env, ["a", "a", "", null, "b"])).toBe(2);
    expect(await getReference(env, "a")).toBe(null);
    expect(await getReference(env, "b")).toBe(null);
  });
});
