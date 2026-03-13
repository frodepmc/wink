import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const artifactDir = path.join(rootDir, "playwright-audit");
const screenshotDir = path.join(artifactDir, "screenshots");

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
};

const breakpoints = [
  { name: "desktop-1440", width: 1440, height: 1600 },
  { name: "desktop-1280", width: 1280, height: 1400 },
  { name: "laptop-1024", width: 1024, height: 1366 },
  { name: "tablet-834", width: 834, height: 1194, isMobile: true, hasTouch: true },
  { name: "tablet-768", width: 768, height: 1024, isMobile: true, hasTouch: true },
  { name: "mobile-430", width: 430, height: 932, isMobile: true, hasTouch: true },
  { name: "mobile-390", width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: "mobile-360", width: 360, height: 800, isMobile: true, hasTouch: true },
];

const criticalSelectors = [
  ".site-header",
  ".site-nav",
  ".header-cta",
  ".hero-layout",
  ".hero-copy",
  ".hero-title",
  ".hero-signals",
  ".hero-stage",
  ".eye-creature",
  ".hero-notes",
  ".manifesto-layout",
  ".manifesto-collage",
  ".spectrum-grid",
  ".mutations-grid",
  ".rituals-layout",
  ".scenes-grid",
  ".notes-grid",
  ".voices-wall",
  ".faq-list",
  ".footer-cta",
  ".site-footer",
];

const ensureArtifacts = async () => {
  await fs.mkdir(screenshotDir, { recursive: true });
};

const resolveRequestPath = (requestUrl) => {
  const url = new URL(requestUrl, "http://127.0.0.1");
  const pathname = decodeURIComponent(url.pathname);
  const requested = pathname === "/" ? "/index.html" : pathname;
  const normalized = path.normalize(requested).replace(/^(\.\.(\/|\\|$))+/, "");
  return path.join(rootDir, normalized);
};

const startStaticServer = async () => {
  const server = http.createServer(async (req, res) => {
    try {
      const filePath = resolveRequestPath(req.url || "/");

      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      const stat = await fs.stat(filePath);
      const finalPath = stat.isDirectory() ? path.join(filePath, "index.html") : filePath;
      const ext = path.extname(finalPath).toLowerCase();
      const mimeType = mimeTypes[ext] || "application/octet-stream";
      const buffer = await fs.readFile(finalPath);

      res.writeHead(200, { "content-type": mimeType });
      res.end(buffer);
    } catch (error) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
    }
  });

  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 4173;
  return { server, port };
};

const auditViewport = async (browser, baseUrl, viewport) => {
  const context = await browser.newContext({
    viewport: {
      width: viewport.width,
      height: viewport.height,
    },
    colorScheme: "dark",
    hasTouch: Boolean(viewport.hasTouch),
    isMobile: Boolean(viewport.isMobile),
    deviceScaleFactor: 1,
  });

  const page = await context.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  await page.evaluate(() => {
    document.body.classList.add("js-ready");
    document.querySelectorAll("[data-reveal]").forEach((node) => {
      node.classList.add("is-visible");
    });
    document.body.classList.add("is-idle");
    window.scrollTo(0, 0);
  });

  const metrics = await page.evaluate((selectors) => {
    const round = (value) => Math.round(value * 100) / 100;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    const describe = (element) => {
      if (!element) {
        return null;
      }

      const id = element.id ? `#${element.id}` : "";
      const classNames = [...element.classList].slice(0, 3).map((name) => `.${name}`).join("");
      return `${element.tagName.toLowerCase()}${id}${classNames}`;
    };

    const uniqueRowCount = (element) => {
      if (!element) {
        return 0;
      }

      return new Set(
        [...element.children].map((child) => Math.round(child.getBoundingClientRect().top)),
      ).size;
    };

    const selectorMetrics = selectors.map((selector) => {
      const node = document.querySelector(selector);

      if (!node) {
        return {
          selector,
          present: false,
        };
      }

      const rect = node.getBoundingClientRect();
      return {
        selector,
        present: true,
        left: round(rect.left),
        right: round(rect.right),
        top: round(rect.top),
        bottom: round(rect.bottom),
        width: round(rect.width),
        height: round(rect.height),
        overflowLeft: rect.left < -1,
        overflowRight: rect.right > viewportWidth + 1,
      };
    });

    const overflowingElements = [...document.querySelectorAll("body *")]
      .map((node) => {
        const rect = node.getBoundingClientRect();
        const style = window.getComputedStyle(node);
        const horizontalOverflow = rect.left < -4 || rect.right > viewportWidth + 4;

        if (
          !horizontalOverflow ||
          style.position === "fixed" ||
          node.closest(".tape-runner") ||
          node.closest(".floating-glyphs") ||
          node.closest(".site-nav")
        ) {
          return null;
        }

        return {
          descriptor: describe(node),
          left: round(rect.left),
          right: round(rect.right),
          width: round(rect.width),
        };
      })
      .filter(Boolean)
      .slice(0, 16);

    const heroSignals = document.querySelector(".hero-signals");
    const heroNotes = document.querySelector(".hero-notes");
    const heroLayout = document.querySelector(".hero-layout");
    const siteHeader = document.querySelector(".site-header");
    const siteNav = document.querySelector(".site-nav");
    const headerCta = document.querySelector(".header-cta");
    const heroTitle = document.querySelector(".hero-title");
    const eye = document.querySelector(".eye-creature");
    const footerTags = document.querySelector(".footer-tags");

    const heroTitleLineCount = heroTitle
      ? new Set(
          [...heroTitle.children].map((child) => Math.round(child.getBoundingClientRect().top)),
        ).size
      : 0;

    return {
      viewport: {
        width: viewportWidth,
        height: viewportHeight,
      },
      document: {
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        scrollHeight: document.documentElement.scrollHeight,
      },
      header: siteHeader
        ? {
            height: round(siteHeader.getBoundingClientRect().height),
            bottom: round(siteHeader.getBoundingClientRect().bottom),
            navRows: uniqueRowCount(siteNav),
            hasWrappedNav: uniqueRowCount(siteNav) > 1,
            hasWrappedHeader: uniqueRowCount(siteHeader) > 1,
            ctaWidth: headerCta ? round(headerCta.getBoundingClientRect().width) : 0,
          }
        : null,
      hero: {
        titleLineCount: heroTitleLineCount,
        signalsColumns: heroSignals
          ? window.getComputedStyle(heroSignals).gridTemplateColumns.split(" ").length
          : 0,
        noteCount: heroNotes ? heroNotes.children.length : 0,
        top: heroLayout ? round(heroLayout.getBoundingClientRect().top) : 0,
        headerGap:
          heroLayout && siteHeader
            ? round(heroLayout.getBoundingClientRect().top - siteHeader.getBoundingClientRect().bottom)
            : null,
        eyeWidth: eye ? round(eye.getBoundingClientRect().width) : 0,
        eyeBottom: eye ? round(eye.getBoundingClientRect().bottom) : 0,
      },
      footer: {
        tagsRows: uniqueRowCount(footerTags),
      },
      selectorMetrics,
      overflowingElements,
    };
  }, criticalSelectors);

  const heroShot = path.join(screenshotDir, `${viewport.name}-hero.png`);
  const fullShot = path.join(screenshotDir, `${viewport.name}-full.png`);

  await page.locator(".hero").screenshot({
    path: heroShot,
    animations: "disabled",
  });

  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });

  await page.screenshot({
    path: fullShot,
    fullPage: true,
    animations: "disabled",
  });

  await context.close();

  return {
    breakpoint: viewport,
    metrics,
    screenshots: {
      hero: path.relative(rootDir, heroShot),
      full: path.relative(rootDir, fullShot),
    },
  };
};

const summarizeFindings = (results) => {
  const findings = [];

  for (const result of results) {
    const { name, width } = result.breakpoint;
    const { metrics } = result;

    if (metrics.document.horizontalOverflow > 0) {
      findings.push(
        `[${name}] overflow horizontal de ${metrics.document.horizontalOverflow}px`,
      );
    }

    if (metrics.header?.height > Math.max(170, metrics.viewport.height * 0.22)) {
      findings.push(`[${name}] header demasiado alto (${metrics.header.height}px)`);
    }

    if (metrics.hero.headerGap !== null && metrics.hero.headerGap < 20) {
      findings.push(`[${name}] el hero arranca demasiado cerca del header (${metrics.hero.headerGap}px)`);
    }

    if (width <= 430 && metrics.header?.navRows > 2) {
      findings.push(`[${name}] navegación del header demasiado envuelta (${metrics.header.navRows} filas)`);
    }

    if (width <= 430 && metrics.hero.eyeWidth > width * 0.95) {
      findings.push(`[${name}] criatura principal demasiado ancha (${metrics.hero.eyeWidth}px)`);
    }

    if (metrics.overflowingElements.length > 0) {
      findings.push(
        `[${name}] ${metrics.overflowingElements.length} elementos sobresalen del viewport`,
      );
    }
  }

  return findings;
};

const run = async () => {
  await ensureArtifacts();
  const { server, port } = await startStaticServer();
  const browser = await chromium.launch({ headless: true });
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const results = [];

    for (const viewport of breakpoints) {
      const result = await auditViewport(browser, baseUrl, viewport);
      results.push(result);
      console.log(`audited ${viewport.name}`);
    }

    const summary = summarizeFindings(results);
    const report = {
      generatedAt: new Date().toISOString(),
      baseUrl,
      rootDir,
      breakpoints,
      summary,
      results,
    };

    const reportPath = path.join(artifactDir, "responsive-audit.json");
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2));

    console.log("");
    console.log(`report: ${path.relative(rootDir, reportPath)}`);
    console.log(`screenshots: ${path.relative(rootDir, screenshotDir)}`);

    if (summary.length === 0) {
      console.log("summary: no automatic responsive regressions detected");
    } else {
      console.log("summary:");
      summary.forEach((finding) => console.log(`- ${finding}`));
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
};

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
