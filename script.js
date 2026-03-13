const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const body = document.body;
const yearNode = document.querySelector("#year");
const cursorGlow = document.querySelector(".cursor-glow");
const siteHeader = document.querySelector(".site-header");
const heroStage = document.querySelector(".hero-stage");
const eyeCreature = document.querySelector("#eye-creature");
const revealNodes = [...document.querySelectorAll("[data-reveal]")];
const tiltCards = [...document.querySelectorAll(".tilt-card")];
const faqItems = [...document.querySelectorAll(".faq-item")];
const parallaxNodes = [...document.querySelectorAll("[data-depth]")];

if (yearNode) {
  yearNode.textContent = new Date().getFullYear();
}

body.classList.add("js-ready");
body.classList.add("is-idle");

const pointer = {
  x: window.innerWidth / 2,
  y: window.innerHeight / 2,
  currentX: window.innerWidth / 2,
  currentY: window.innerHeight / 2,
};

let cursorFrame = 0;
let idleTimer = 0;

const syncHeaderHeight = () => {
  if (!siteHeader) {
    return;
  }

  const headerHeight = Math.ceil(siteHeader.getBoundingClientRect().height);
  document.documentElement.style.setProperty("--header-height", `${headerHeight}px`);
};

const setIdleState = () => {
  window.clearTimeout(idleTimer);
  body.classList.remove("is-idle");
  idleTimer = window.setTimeout(() => {
    body.classList.add("is-idle");
  }, 1400);
};

const animateCursor = () => {
  pointer.currentX += (pointer.x - pointer.currentX) * 0.14;
  pointer.currentY += (pointer.y - pointer.currentY) * 0.14;

  if (cursorGlow) {
    cursorGlow.style.transform = `translate3d(${pointer.currentX}px, ${pointer.currentY}px, 0)`;
  }

  cursorFrame = window.requestAnimationFrame(animateCursor);
};

if (!prefersReducedMotion.matches) {
  animateCursor();
}

syncHeaderHeight();

if (siteHeader && "ResizeObserver" in window) {
  const headerObserver = new ResizeObserver(() => {
    syncHeaderHeight();
  });

  headerObserver.observe(siteHeader);
}

if (document.fonts?.ready) {
  document.fonts.ready.then(syncHeaderHeight).catch(() => {});
}

window.addEventListener("pointermove", (event) => {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  setIdleState();
});

window.addEventListener("pointerdown", setIdleState);
window.addEventListener("keydown", setIdleState);

const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        revealObserver.unobserve(entry.target);
      }
    });
  },
  {
    threshold: 0.16,
    rootMargin: "0px 0px -10% 0px",
  },
);

revealNodes.forEach((node) => {
  revealObserver.observe(node);
});

const setOpenFaq = (targetItem) => {
  faqItems.forEach((item) => {
    const isTarget = item === targetItem;
    const trigger = item.querySelector(".faq-item__trigger");

    item.classList.toggle("is-open", isTarget);

    if (trigger) {
      trigger.setAttribute("aria-expanded", String(isTarget));
    }
  });
};

faqItems.forEach((item) => {
  const trigger = item.querySelector(".faq-item__trigger");

  if (!trigger) {
    return;
  }

  trigger.addEventListener("click", () => {
    const isOpen = item.classList.contains("is-open");
    setOpenFaq(isOpen ? null : item);
  });
});

tiltCards.forEach((card) => {
  const resetTilt = () => {
    card.style.setProperty("--rx", "0deg");
    card.style.setProperty("--ry", "0deg");
  };

  card.addEventListener("pointermove", (event) => {
    const bounds = card.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const rotateY = ((x / bounds.width) - 0.5) * 10;
    const rotateX = (0.5 - y / bounds.height) * 10;

    card.style.setProperty("--rx", `${rotateX.toFixed(2)}deg`);
    card.style.setProperty("--ry", `${rotateY.toFixed(2)}deg`);
  });

  card.addEventListener("pointerleave", resetTilt);
  card.addEventListener("pointercancel", resetTilt);
});

if (heroStage && parallaxNodes.length > 0 && !prefersReducedMotion.matches) {
  const updateParallax = (event) => {
    const bounds = heroStage.getBoundingClientRect();
    const px = (event.clientX - bounds.left) / bounds.width - 0.5;
    const py = (event.clientY - bounds.top) / bounds.height - 0.5;

    parallaxNodes.forEach((node) => {
      const depth = Number(node.dataset.depth || 0.1);
      const moveX = px * depth * 46;
      const moveY = py * depth * 34;
      node.style.translate = `${moveX.toFixed(2)}px ${moveY.toFixed(2)}px`;
    });
  };

  const resetParallax = () => {
    parallaxNodes.forEach((node) => {
      node.style.translate = "0px 0px";
    });
  };

  heroStage.addEventListener("pointermove", updateParallax);
  heroStage.addEventListener("pointerleave", resetParallax);
}

const blinkLoop = () => {
  if (!eyeCreature || prefersReducedMotion.matches) {
    return;
  }

  const nextBlinkDelay = 1600 + Math.random() * 2600;

  window.setTimeout(() => {
    eyeCreature.classList.add("is-blinking");

    window.setTimeout(() => {
      eyeCreature.classList.remove("is-blinking");
      blinkLoop();
    }, 180);
  }, nextBlinkDelay);
};

blinkLoop();

document.addEventListener("visibilitychange", () => {
  if (document.hidden && cursorFrame) {
    window.cancelAnimationFrame(cursorFrame);
    cursorFrame = 0;
  }

  if (!document.hidden && !cursorFrame && !prefersReducedMotion.matches) {
    animateCursor();
  }
});

window.addEventListener("resize", () => {
  pointer.x = window.innerWidth / 2;
  pointer.y = window.innerHeight / 2;
  syncHeaderHeight();
});

window.addEventListener("load", syncHeaderHeight);

if (prefersReducedMotion.matches) {
  body.classList.remove("is-idle");
  revealNodes.forEach((node) => {
    node.classList.add("is-visible");
  });
}
