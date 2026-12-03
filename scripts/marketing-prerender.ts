import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { Plugin } from "vite";
import { buildJsonLd, SITE } from "../src/marketing/structured-data";

export const MAX_PRERENDER_PAGES = 200;
export type PublicPage = { path: string; title: string; description: string; file: string };

/** Read the existing registry without executing its browser-only HTML imports. */
export function readPublicPages(root: string): PublicPage[] {
  const source = ts.createSourceFile("routes.ts", readFileSync(path.join(root, "src/marketing/routes.ts"), "utf8"), ts.ScriptTarget.Latest, true);
  const pages: PublicPage[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === "MARKETING_ROUTES" && node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
      for (const entry of node.initializer.elements) {
        if (!ts.isObjectLiteralExpression(entry)) throw new Error("Public page registry must contain literal entries");
        const values: Record<string, string> = {};
        let file = "";
        for (const prop of entry.properties) {
          if (!ts.isPropertyAssignment(prop)) continue;
          const key = prop.name.getText(source);
          if (ts.isStringLiteral(prop.initializer)) values[key] = prop.initializer.text;
          if (key === "load") {
            const findImport = (child: ts.Node) => {
              if (ts.isCallExpression(child) && child.expression.kind === ts.SyntaxKind.ImportKeyword) {
                const arg = child.arguments[0];
                if (arg && ts.isStringLiteral(arg)) file = arg.text.replace(/\?raw$/, "");
              }
              ts.forEachChild(child, findImport);
            };
            findImport(prop.initializer);
          }
        }
        if (!values.path || !values.title || !values.description || !file.startsWith("./pages/") || file.includes("..")) throw new Error("Incomplete public page registry entry");
        if (!/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(values.path) || /^\/(?:auth|dashboard|admin|settings|projects|search|agents|contacts)(?:\/|$)/.test(values.path)) throw new Error("Unsafe public page path");
        pages.push({ path: values.path, title: values.title, description: values.description, file: path.join(root, "src/marketing", file) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (!pages.length || pages.length > MAX_PRERENDER_PAGES || new Set(pages.map(p => p.path)).size !== pages.length) throw new Error("Invalid or oversized public page registry");
  return pages;
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Same actual page body for people and bots; never invent a separate SEO page. */
export function renderPublicPage(shell: string, page: PublicPage, body: string): string {
  if (!/<h1[ >]/.test(body)) throw new Error(`Missing public content: ${page.path}`);
  if (!shell.includes('<div id="root"></div>')) throw new Error("Missing application root in HTML shell");
  const url = `${SITE}${page.path}`;
  const title = page.path === "/" ? "Oslr: Smarter healthcare talent sourcing" : `${page.title} | Oslr`;
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}">`,
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(page.description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:type" content="${page.path.split("/").filter(Boolean).length > 1 ? "article" : "website"}">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(page.description)}">`,
    `<link id="oslr-prerender-css" rel="stylesheet" href="/site/assets/css/oslr.css">`,
    `<link id="oslr-prerender-font" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..700&display=swap">`,
    `<script type="application/ld+json" data-oslr-ld="page">${JSON.stringify(buildJsonLd(page)).replace(/</g, "\\u003c")}</script>`,
  ].join("\n");
  return shell
    .replace(/<title>[\s\S]*?<\/title>/gi, "")
    .replace(/<meta\b[^>]*(?:name="(?:description|robots|twitter:title|twitter:description)"|property="og:(?:title|description|url|type)")[^>]*>/gi, "")
    .replace(/<link\b[^>]*rel="canonical"[^>]*>/gi, "")
    .replace("</head>", `${tags}\n</head>`)
    .replace(/<html\b/, '<html class="oslr-site"')
    .replace('<div id="root"></div>', `<div id="root"><div class="oslr-site-root">${body}</div></div>`);
}

export function marketingPrerender(): Plugin {
  let root = process.cwd();
  return {
    name: "oslr-public-page-prerender",
    enforce: "post",
    configResolved(config) { root = config.root; },
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        if (!ctx.server) return html;
        const pathname = (ctx.originalUrl ?? ctx.path).split("?")[0].replace(/\/index\.html$/, "/").replace(/\/$/, "") || "/";
        const page = readPublicPages(root).find(p => p.path === pathname);
        return page ? renderPublicPage(html, page, readFileSync(page.file, "utf8")) : html;
      },
    },
    // Vite emits the HTML in its own generateBundle hook. Run after it,
    // including when Lovable supplies its preview build configuration.
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
      const index = bundle["index.html"];
      if (!index || index.type !== "asset") throw new Error("Public prerender requires index.html output");
      const shell = String(index.source);
      for (const page of readPublicPages(root)) {
        const source = renderPublicPage(shell, page, readFileSync(page.file, "utf8"));
        if (page.path === "/") index.source = source;
        else this.emitFile({ type: "asset", fileName: `${page.path.slice(1)}/index.html`, source });
      }
      },
    },
  };
}