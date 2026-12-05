// LUNULA landing — optional reference photos after a successful web booking.
// Loads only when booking.js dispatches "lunula:booked" with a refsToken.
(() => {
  const panel = document.getElementById("booking-success");
  if (!panel) return;

  const box = panel.querySelector("[data-refs]");
  const input = panel.querySelector("[data-refs-input]");
  const picker = input ? input.closest("label") : null;
  const previews = panel.querySelector("[data-refs-previews]");
  const send = panel.querySelector("[data-refs-send]");
  const status = panel.querySelector("[data-refs-status]");
  const reset = panel.querySelector("[data-reset]");
  if (!box || !input || !previews || !send || !status) return;

  const MAX_REFS = 3;
  const MAX_DIMENSION = 1280;
  const MAX_BYTES = 1024 * 1024;
  const ALLOWED_TYPES = /^image\/(jpeg|png|webp)$/;

  const state = { id: "", token: "", refs: [] };

  function setStatus(text, kind) {
    if (!text) {
      status.hidden = true;
      status.textContent = "";
      return;
    }
    status.textContent = text;
    status.className = `success-refs__status success-refs__status--${kind}`;
    status.hidden = false;
  }

  function loadBitmap(file) {
    if ("createImageBitmap" in window) {
      return createImageBitmap(file, { imageOrientation: "from-image" }).catch(() =>
        createImageBitmap(file),
      );
    }
    return new Promise((resolve, reject) => {
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Не удалось прочитать фото."));
      };
      image.src = url;
    });
  }

  function canvasToBlob(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Не удалось сжать фото."))),
        "image/jpeg",
        quality,
      );
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error || new Error("Не удалось прочитать фото."));
      reader.readAsDataURL(blob);
    });
  }

  async function compress(file) {
    const bitmap = await loadBitmap(file);
    const sourceWidth = bitmap.width || bitmap.naturalWidth;
    const sourceHeight = bitmap.height || bitmap.naturalHeight;
    let maxDimension = MAX_DIMENSION;
    try {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
        const width = Math.max(1, Math.round(sourceWidth * scale));
        const height = Math.max(1, Math.round(sourceHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
        const quality = Math.max(0.5, 0.78 - attempt * 0.06);
        const blob = await canvasToBlob(canvas, quality);
        if (blob.size <= MAX_BYTES) return await blobToDataUrl(blob);
        maxDimension = Math.round(maxDimension * 0.8);
      }
    } finally {
      if (typeof bitmap.close === "function") bitmap.close();
    }
    throw new Error("Фото слишком большое даже после сжатия.");
  }

  function render() {
    previews.replaceChildren();
    state.refs.forEach((data, index) => {
      const figure = document.createElement("figure");
      figure.className = "success-refs__thumb";
      const image = document.createElement("img");
      image.src = data;
      image.alt = `Референс ${index + 1}`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "success-refs__remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Удалить фото ${index + 1}`);
      remove.addEventListener("click", () => {
        state.refs.splice(index, 1);
        render();
        setStatus("", "");
      });
      figure.append(image, remove);
      previews.append(figure);
    });
    send.disabled = state.refs.length === 0;
  }

  function resetRefs() {
    state.id = "";
    state.token = "";
    state.refs = [];
    input.value = "";
    input.disabled = false;
    if (picker) picker.hidden = false;
    send.hidden = false;
    send.disabled = true;
    setStatus("", "");
    render();
    box.hidden = true;
  }

  window.addEventListener("lunula:booked", (event) => {
    const detail = event.detail || {};
    const appointment = detail.appointment || {};
    if (!appointment.id || !detail.refsToken) {
      resetRefs();
      return;
    }
    state.id = appointment.id;
    state.token = detail.refsToken;
    state.refs = [];
    input.value = "";
    input.disabled = false;
    if (picker) picker.hidden = false;
    send.hidden = false;
    send.disabled = true;
    setStatus("", "");
    render();
    box.hidden = false;
  });

  if (reset) reset.addEventListener("click", resetRefs);

  input.addEventListener("change", async () => {
    const picked = [...(input.files || [])];
    input.value = "";
    if (!picked.length) return;
    const room = MAX_REFS - state.refs.length;
    if (room <= 0) {
      setStatus("Уже выбрано 3 фото.", "error");
      return;
    }
    setStatus("Сжимаем фото…", "");
    try {
      for (const file of picked.slice(0, room)) {
        if (!ALLOWED_TYPES.test(file.type)) {
          throw new Error("Поддерживаются JPEG, PNG и WebP.");
        }
        state.refs.push(await compress(file));
      }
      setStatus("", "");
    } catch (error) {
      setStatus(error.message || "Не удалось обработать фото.", "error");
    }
    render();
  });

  send.addEventListener("click", async () => {
    if (!state.id || !state.refs.length) return;
    send.disabled = true;
    setStatus("Отправляем…", "");
    const apiBase = (window.LUNULA_CONFIG && window.LUNULA_CONFIG.apiBase) || "";
    try {
      const response = await fetch(
        `${apiBase}/appointments/${encodeURIComponent(state.id)}/refs`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            refsToken: state.token,
            refs: state.refs.map((data) => ({ data })),
          }),
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(data.error || `HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      setStatus("Фото отправлены. Спасибо!", "ok");
      input.disabled = true;
      if (picker) picker.hidden = true;
      send.hidden = true;
    } catch (error) {
      const known = {
        401: "Ссылка на запись устарела — фото можно приложить в Telegram.",
        409: "Запись уже отменена.",
      };
      setStatus(known[error.status] || error.message || "Не удалось отправить фото.", "error");
      send.disabled = false;
    }
  });
})();
