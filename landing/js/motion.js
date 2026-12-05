// LUNULA landing — progressive scroll reveals.
// Native IntersectionObserver only; no dependencies. Motion is skipped when
// the visitor prefers reduced motion or the browser lacks IntersectionObserver.
// The form and booking flow are intentionally excluded.

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const SELECTORS = [
  ".section-head",
  ".pain",
  ".bento__item",
  ".work",
  ".about__copy",
  ".master",
  ".step-card",
  ".review",
  ".booking__aside",
  ".booking__faq > *",
  ".contacts__card",
  ".contacts__map",
];

function collectTargets() {
  const targets = [];
  for (const selector of SELECTORS) {
    for (const element of document.querySelectorAll(selector)) {
      if (!targets.includes(element)) targets.push(element);
    }
  }
  return targets;
}

function inViewport(element) {
  const rect = element.getBoundingClientRect();
  return rect.top < window.innerHeight * 0.92 && rect.bottom > 0;
}

function initMotion() {
  if (reduceMotion.matches || typeof IntersectionObserver !== "function") return;

  const targets = collectTargets();
  if (!targets.length) return;

  for (const element of targets) {
    element.setAttribute("data-reveal", "");
  }

  for (const element of targets) {
    const siblings = [...element.parentElement.children].filter((sibling) =>
      sibling.hasAttribute("data-reveal"),
    );
    const index = siblings.indexOf(element);
    if (index > 0) {
      element.style.setProperty("--reveal-delay", `${Math.min(index, 4) * 70}ms`);
    }
    if (inViewport(element)) {
      element.classList.add("is-visible");
    }
  }

  document.documentElement.classList.add("motion-ready");

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
  );

  for (const element of targets) {
    if (!element.classList.contains("is-visible")) observer.observe(element);
  }
}

initMotion();
