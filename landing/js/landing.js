import { initBooking } from "./booking.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const navToggle = document.querySelector("[data-nav-toggle]");
const mobileMenu = document.querySelector("[data-mobile-menu]");

function setMenu(open) {
  if (!(navToggle instanceof HTMLButtonElement) || !(mobileMenu instanceof HTMLElement)) {
    return;
  }
  navToggle.setAttribute("aria-expanded", open ? "true" : "false");
  mobileMenu.hidden = !open;
}

if (navToggle instanceof HTMLButtonElement && mobileMenu instanceof HTMLElement) {
  navToggle.addEventListener("click", () => {
    setMenu(navToggle.getAttribute("aria-expanded") !== "true");
  });

  mobileMenu.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) {
      setMenu(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || mobileMenu.hidden) return;
    setMenu(false);
    navToggle.focus();
  });

  const desktop = window.matchMedia("(min-width: 980px)");
  desktop.addEventListener("change", (event) => {
    if (event.matches) setMenu(false);
  });
}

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
  if (!section.hasAttribute("tabindex")) section.setAttribute("tabindex", "-1");
  section.focus({ preventScroll: true });
}

document.addEventListener("click", onAnchorClick);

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
    { threshold: 0.14, rootMargin: "0px 0px -6% 0px" },
  );

  for (const node of revealNodes) {
    node.classList.add("reveal");
    observer.observe(node);
  }
}

const parallaxNodes = Array.from(document.querySelectorAll("[data-parallax]"));
const wideScreen = window.matchMedia("(min-width: 860px)");
let parallaxFrame = 0;

function updateParallax() {
  parallaxFrame = 0;
  if (reduceMotion || !wideScreen.matches) {
    for (const node of parallaxNodes) node.style.setProperty("--py", "0px");
    return;
  }
  const viewport = window.innerHeight;
  for (const node of parallaxNodes) {
    const rect = node.getBoundingClientRect();
    if (rect.bottom < -200 || rect.top > viewport + 200) continue;
    const factor = Number(node.dataset.parallax) || 0;
    const center = rect.top + rect.height / 2;
    const offset = Math.max(-40, Math.min(40, (viewport / 2 - center) * factor));
    node.style.setProperty("--py", `${offset.toFixed(2)}px`);
  }
}

function requestParallax() {
  if (parallaxFrame) return;
  parallaxFrame = window.requestAnimationFrame(updateParallax);
}

if (parallaxNodes.length) {
  updateParallax();
  window.addEventListener("scroll", requestParallax, { passive: true });
  window.addEventListener("resize", requestParallax);
  wideScreen.addEventListener("change", requestParallax);
}

const rail = document.querySelector("[data-rail]");
const railTrack = document.querySelector("[data-rail-track]");
const railMedia = window.matchMedia("(min-width: 980px)");
let railDistance = 0;
let railFrame = 0;

function updateRail() {
  railFrame = 0;
  if (!railDistance) return;
  const top = rail.getBoundingClientRect().top;
  const progress = Math.min(1, Math.max(0, -top / railDistance));
  railTrack.style.transform = `translate3d(${(-progress * railDistance).toFixed(2)}px, 0, 0)`;
}

function requestRail() {
  if (railFrame) return;
  railFrame = window.requestAnimationFrame(updateRail);
}

function layoutRail() {
  if (!(rail instanceof HTMLElement) || !(railTrack instanceof HTMLElement)) return;
  if (reduceMotion || !railMedia.matches) {
    rail.style.height = "";
    railTrack.style.transform = "";
    railDistance = 0;
    return;
  }
  railDistance = Math.max(0, railTrack.scrollWidth - window.innerWidth);
  rail.style.height = `${window.innerHeight + railDistance}px`;
  updateRail();
}

if (rail instanceof HTMLElement && railTrack instanceof HTMLElement) {
  layoutRail();
  window.addEventListener("resize", layoutRail);
  window.addEventListener("load", layoutRail, { once: true });
  if (document.fonts?.ready) {
    document.fonts.ready.then(layoutRail).catch(() => {});
  }
  window.addEventListener("scroll", requestRail, { passive: true });
}

function supportsWebGL() {
  try {
    const probe = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (probe.getContext("webgl2") || probe.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

const stage = document.querySelector("[data-stage]");
const canvas = document.getElementById("nail-canvas");

function initHero() {
  if (!(stage instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement)) {
    return;
  }
  if (!supportsWebGL()) return;

  import("./hero.js")
    .then((module) =>
      module.initNailScene({ canvas, stage, reducedMotion: reduceMotion }),
    )
    .then(() => {
      stage.classList.add("is-3d-ready");
    })
    .catch((error) => {
      console.warn("[lunula] 3D hero disabled:", error);
    });
}

function scheduleHero() {
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(initHero, { timeout: 1800 });
  } else {
    window.setTimeout(initHero, 400);
  }
}

if (document.readyState === "complete") {
  scheduleHero();
} else {
  window.addEventListener("load", scheduleHero, { once: true });
}

initBooking();
