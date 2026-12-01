// LUNULA — лендинг: минимальное поведение без зависимостей.
/** @type {boolean} */
const reduceMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
).matches;

/**
 * Плавная прокрутка к anchor с учётом reduced-motion.
 * @param {MouseEvent} event
 */
function onAnchorClick(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const link = target.closest('a[href^="#"]');
  if (!(link instanceof HTMLAnchorElement)) return;
  const id = link.getAttribute("href");
  if (!id || id === "#") return;
  const section = document.querySelector(id);
  if (!(section instanceof HTMLElement)) return;
  event.preventDefault();
  section.scrollIntoView({
    behavior: reduceMotion ? "auto" : "smooth",
    block: "start",
  });
  section.focus?.({ preventScroll: true });
}

document.addEventListener("click", onAnchorClick);

// Один signature-момент: слои hero мягко реагируют на курсор.
const hero = document.querySelector(".hero");
if (
  hero instanceof HTMLElement &&
  !reduceMotion &&
  window.matchMedia("(pointer: fine)").matches
) {
  let frame = 0;
  let nextX = 0;
  let nextY = 0;

  const apply = () => {
    frame = 0;
    hero.style.setProperty("--mx", nextX.toFixed(3));
    hero.style.setProperty("--my", nextY.toFixed(3));
  };

  hero.addEventListener("pointermove", (event) => {
    const rect = hero.getBoundingClientRect();
    nextX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    nextY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    if (!frame) frame = requestAnimationFrame(apply);
  });

  hero.addEventListener("pointerleave", () => {
    nextX = 0;
    nextY = 0;
    if (!frame) frame = requestAnimationFrame(apply);
  });
}

// Мягкое появление секций; без JS и при reduced-motion всё видно сразу.
const revealNodes = Array.from(document.querySelectorAll("[data-reveal]"));
if (!reduceMotion && "IntersectionObserver" in window && revealNodes.length) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.16, rootMargin: "0px 0px -8% 0px" },
  );

  for (const node of revealNodes) {
    node.classList.add("reveal");
    observer.observe(node);
  }
}
