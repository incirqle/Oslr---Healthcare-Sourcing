import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { marketingPrerender, readPublicPages, renderPublicPage, MAX_PRERENDER_PAGES } from "../../scripts/marketing-prerender";

const root = process.cwd();
const pages = readPublicPages(root);
const shell = readFileSync(`${root}/index.html`, "utf8");

describe("public HTML delivery", () => {
  it("covers exactly the public sitemap and all five named competitors", () => {
    const sitemap = readFileSync(`${root}/public/sitemap.xml`, "utf8");
    const paths = [...sitemap.matchAll(/<loc>https:\/\/oslr\.health([^<]*)<\/loc>/g)].map(m => m[1]);
    expect(pages.map(p => p.path).sort()).toEqual(paths.sort());
    for (const competitor of ["doximity", "apollo", "hireez", "juicebox", "seekout"]) {
      expect(pages.some(p => p.path === `/compare/${competitor}`)).toBe(true);
    }
    expect(pages.length).toBeLessThanOrEqual(MAX_PRERENDER_PAGES);
    expect(pages.some(p => /^\/(auth|dashboard|settings|projects|search|agents|contacts)(\/|$)/.test(p.path))).toBe(false);
  });

  it.each(pages)("delivers $path with its actual content and self-referencing metadata", page => {
    const body = readFileSync(page.file, "utf8");
    const doc = new JSDOM(renderPublicPage(shell, page, body)).window.document;
    const expected = new JSDOM(body).window.document;
    expect(doc.querySelector("#root > .oslr-site-root")?.textContent).toBe(expected.body.textContent);
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    expect(doc.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`https://oslr.health${page.path}`);
    expect(doc.querySelectorAll('meta[name="description"]')).toHaveLength(1);
    expect(doc.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(page.description);
    expect(doc.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe(`https://oslr.health${page.path}`);
    const schema = JSON.parse(doc.querySelector('script[data-oslr-ld="page"]')?.textContent ?? "{}");
    expect(schema["@graph"][0].url).toBe(`https://oslr.health${page.path}`);
    expect(doc.querySelectorAll('script[type="module"]')).toHaveLength(1);
  });

  it("emits real nested pages and preserves the app entry script", () => {
    const plugin = marketingPrerender();
    const bundle = { "index.html": { type: "asset", source: shell.replace('/src/main.tsx', '/assets/app.js') } };
    const emitted: { fileName: string; source: string }[] = [];
    const hook = plugin.generateBundle;
    if (!hook || typeof hook === "function") throw new Error("Public generation must run after Vite emits HTML");
    expect(plugin.enforce).toBe("post");
    expect(hook.order).toBe("post");
    hook.handler.call({ emitFile: (asset: { fileName: string; source: string }) => emitted.push(asset) } as never, {} as never, bundle as never, false);
    expect(emitted.map(p => p.fileName).sort()).toEqual(pages.filter(p => p.path !== "/").map(p => `${p.path.slice(1)}/index.html`).sort());
    expect(emitted.find(p => p.fileName === "compare/doximity/index.html")?.source).toContain('/assets/app.js');
    expect(bundle["index.html"].source).toContain('<main id="main">');
  });

  it("fails rather than silently emitting an empty page", () => {
    expect(() => renderPublicPage(shell, pages[0], "")).toThrow("Missing public content");
    expect(() => renderPublicPage("<html></html>", pages[0], readFileSync(pages[0].file, "utf8"))).toThrow("Missing application root");
  });
});