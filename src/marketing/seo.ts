import type { MarketingRoute } from "./routes";

import { buildJsonLd, SITE } from "./structured-data";
export { buildJsonLd, SITE } from "./structured-data";

function upsert(selector: string, create: () => HTMLElement, set: (el: HTMLElement) => void) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  set(el);
}

function meta(attr: "name" | "property", key: string, content: string) {
  upsert(
    `meta[${attr}="${key}"]`,
    () => {
      const m = document.createElement("meta");
      m.setAttribute(attr, key);
      return m;
    },
    (m) => m.setAttribute("content", content),
  );
}

/** Sets title, description, canonical, social cards and structured data for one public page. */
export function applySeo(route: MarketingRoute) {
  const url = `${SITE}${route.path === "/" ? "/" : route.path}`;
  const title = route.path === "/" ? "Oslr: Smarter healthcare talent sourcing" : `${route.title} | Oslr`;
  document.title = title;
  meta("name", "description", route.description);
  meta("name", "robots", "index, follow, max-image-preview:large, max-snippet:-1");
  meta("property", "og:title", title);
  meta("property", "og:description", route.description);
  meta("property", "og:url", url);
  meta("property", "og:type", route.path.split("/").filter(Boolean).length > 1 ? "article" : "website");
  meta("name", "twitter:title", title);
  meta("name", "twitter:description", route.description);
  upsert(
    'link[rel="canonical"]',
    () => {
      const l = document.createElement("link");
      l.rel = "canonical";
      return l;
    },
    (l) => l.setAttribute("href", url),
  );
  upsert(
    'script[data-oslr-ld="page"]',
    () => {
      const s = document.createElement("script");
      s.type = "application/ld+json";
      s.dataset.oslrLd = "page";
      return s;
    },
    (s) => (s.textContent = JSON.stringify(buildJsonLd(route))),
  );
}

export function clearSeo() {
  document.head.querySelector('script[data-oslr-ld="page"]')?.remove();
  document.head.querySelector('meta[name="robots"]')?.remove();
}
