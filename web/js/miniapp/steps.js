// LUNULA — навигация по шагам Mini App.

/** @param {HTMLElement} stepper */
export function createStepper(stepper) {
  const items = /** @type {HTMLElement[]} */ ([
    ...stepper.querySelectorAll("[data-step]"),
  ]);

  /** @param {number} active */
  function update(active) {
    for (const item of items) {
      const step = Number(item.dataset.step);
      item.dataset.state =
        step < active ? "done" : step === active ? "active" : "idle";
      if (step === active) {
        item.setAttribute("aria-current", "step");
      } else {
        item.removeAttribute("aria-current");
      }
    }
  }

  return { update };
}

/**
 * Показать только нужную панель.
 * @param {number} step
 */
export function showPane(step) {
  for (const pane of document.querySelectorAll("[data-pane]")) {
    const paneStep = Number(/** @type {HTMLElement} */ (pane).dataset.pane);
    /** @type {HTMLElement} */ (pane).hidden = paneStep !== step;
  }
  const heading = document.querySelector(
    `[data-pane="${step}"] .step__title`,
  );
  if (heading instanceof HTMLElement) {
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }
  window.scrollTo({ top: 0, behavior: "auto" });
}
