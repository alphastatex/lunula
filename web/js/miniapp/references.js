// LUNULA — подготовка референсов: сжатие в браузере и превью.
export const MAX_REFERENCES = 3;
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
const FALLBACK_MESSAGE =
  "Не удалось открыть фото. Сохраните его как JPG или сделайте скриншот.";

/** @param {HTMLCanvasElement} canvas */
function toBlob(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", JPEG_QUALITY);
  });
}

/** @param {File} file */
async function loadSource(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        image: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Safari/HEIC иногда не умеет createImageBitmap — пробуем <img>.
    }
  }

  const url = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = "async";
  try {
    await new Promise((resolve, reject) => {
      image.onload = () => resolve(undefined);
      image.onerror = () => reject(new Error(FALLBACK_MESSAGE));
      image.src = url;
    });
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }

  return {
    image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    cleanup: () => URL.revokeObjectURL(url),
  };
}

/**
 * @param {File} file
 * @returns {Promise<{ id:string, blob:Blob, url:string, name:string }>}
 */
export async function prepareReference(file) {
  if (
    (file.type && !file.type.startsWith("image/")) ||
    file.type === "image/svg+xml"
  ) {
    throw new Error("Это не изображение. Нужны JPG, PNG или WebP.");
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("Фото слишком большое. Выберите файл поменьше.");
  }

  const source = await loadSource(file);
  try {
    if (!source.width || !source.height) {
      throw new Error(FALLBACK_MESSAGE);
    }

    const scale = Math.min(
      1,
      MAX_DIMENSION / Math.max(source.width, source.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error(FALLBACK_MESSAGE);

    const background =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--surface")
        .trim() || "#ffffff";
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source.image, 0, 0, canvas.width, canvas.height);

    const blob = await toBlob(canvas);
    if (!blob) throw new Error(FALLBACK_MESSAGE);

    const id =
      globalThis.crypto?.randomUUID?.() ??
      `ref-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    return {
      id,
      blob,
      url: URL.createObjectURL(blob),
      name: file.name || "reference.jpg",
    };
  } finally {
    source.cleanup();
  }
}

/** @param {{ url:string }} item */
export function releaseReference(item) {
  URL.revokeObjectURL(item.url);
}
