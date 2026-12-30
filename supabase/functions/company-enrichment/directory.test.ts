import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildDirectory, directoryIndex, nameTokens, onSite, readDirectory, sitemapLocs } from "./directory.ts";

const doctors = ["sabrina-strickland", "alejandro-gonzalez-della-valle", "stephane-owusu-sarpong", "michael-fu", "william-smith", "katherine-jones-md", "robert-marx", "anne-kelly", "david-mayman", "scott-rodeo", "edwin-su"];
const site = [
  "https://www.hss.edu/", "https://www.hss.edu/about/leadership", "https://www.hss.edu/departments/sports-medicine/doctors",
  ...doctors.map((d) => `https://www.hss.edu/profiles/doctors/${d}`),
  ...doctors.map((d) => `https://hss.edu/profiles/doctors/${d}`),
  ...Array.from({ length: 12 }, (_, i) => `https://www.hss.edu/health-library/knee-pain-${i}`),
];

Deno.test("nameTokens: credentials, accents, initials and double names", () => {
  assertEquals(nameTokens("FAAFP Carlos Hernández-Torres, MD"), ["carlos", "hernandez", "torres"]);
  assertEquals(nameTokens("Munish C. Gupta"), ["munish", "gupta"]);
  assertEquals(nameTokens("J. Patrick Connors"), ["patrick", "connors"]);
  assertEquals(nameTokens("Anh Do"), ["anh", "do"]);
  assertEquals(nameTokens("Sean B."), ["sean", "b"]);
});

Deno.test("buildDirectory: finds the folder of people, counts each person once, ignores topic pages", () => {
  const dir = buildDirectory(site)!;
  assertEquals(dir.source, "hss.edu/profiles/doctors");
  assertEquals(dir.url, "https://www.hss.edu/profiles/doctors");
  assertEquals(dir.listed, doctors.length);
  assertEquals(buildDirectory(site.filter((u) => !u.includes("/profiles/"))), null);
});

Deno.test("buildDirectory: A-to-Z folders are one directory", () => {
  const urls = ["a", "b", "c"].flatMap((l) => Array.from({ length: 5 }, (_, i) => `https://www.denverhealth.org/provider-directory/${l}/${l}ann-${l}smith${"abcde"[i]}`));
  const dir = buildDirectory(urls)!;
  assertEquals(dir.source, "denverhealth.org/provider-directory");
  assertEquals(dir.listed, 15);
});

Deno.test("directoryIndex: forgiving toward listed, honest about what it cannot check", () => {
  const on = directoryIndex(buildDirectory(site)!);
  assertEquals(on("Sabrina Strickland"), "listed");
  assertEquals(on("Stephane Owusu-Sarpong, MD"), "listed");
  assertEquals(on("Bill Smith"), "listed"); // nickname
  assertEquals(on("Kate Jones"), "listed"); // nickname, credential in the page name
  assertEquals(on("Rob Marx"), "listed"); // short form
  assertEquals(on("Anne Kelly Rodriguez"), "listed"); // married name added
  assertEquals(on("Michael C. Fu"), "listed"); // two-letter family name
  assertEquals(on("William Schairer"), "not_listed");
  assertEquals(on("Scott Smith"), "not_listed"); // first and family name from two different people
  assertEquals(on("Sean B."), "unknown");
  assertEquals(on("Madonna"), "unknown");
});

Deno.test("readDirectory: robots.txt, a sitemap index, then the staff sitemap; never throws", async () => {
  const pages: Record<string, string> = {
    "https://www.hss.edu/robots.txt": "User-agent: *\nSitemap: https://www.hss.edu/sitemap.xml",
    "https://www.hss.edu/sitemap.xml": `<sitemapindex><sitemap><loc>https://www.hss.edu/sitemap-pages.xml</loc></sitemap><sitemap><loc>https://www.hss.edu/sitemap-doctors.xml</loc></sitemap></sitemapindex>`,
    "https://www.hss.edu/sitemap-pages.xml": `<urlset><url><loc>https://www.hss.edu/about</loc></url></urlset>`,
    "https://www.hss.edu/sitemap-doctors.xml": `<urlset>${doctors.map((d) => `<url><loc><![CDATA[https://www.hss.edu/profiles/doctors/${d}]]></loc></url>`).join("")}</urlset>`,
  };
  const dir = await readDirectory("https://www.hss.edu/", (u) => Promise.resolve(pages[u] ?? null));
  assertEquals(dir?.listed, doctors.length);
  assertEquals(await readDirectory("hss.edu", () => Promise.resolve(null)), null);
  assertEquals(await readDirectory("", () => Promise.reject(new Error("x"))), null);
  assertEquals(sitemapLocs("<loc>https://a.org/x?a=1&amp;b=2</loc>"), ["https://a.org/x?a=1&b=2"]);
});

Deno.test("readDirectory: only the facility's own site is ever fetched", async () => {
  assertEquals(onSite("https://doctors.hss.edu/sitemap.xml", "hss.edu"), true);
  assertEquals(onSite("http://www.hss.edu/sitemap.xml", "hss.edu"), false);
  assertEquals(onSite("https://evilhss.edu/sitemap.xml", "hss.edu"), false);
  assertEquals(onSite("https://169.254.169.254/latest", "169.254.169.254"), false);
  assertEquals(onSite("https://localhost/x", "localhost"), false);
  const asked: string[] = [];
  const pages: Record<string, string> = {
    "https://www.hss.edu/robots.txt": "Sitemap: http://169.254.169.254/a.xml\nSitemap: https://internal.example.com/b.xml\nSitemap: https://www.hss.edu/sitemap.xml",
    "https://www.hss.edu/sitemap.xml": "<sitemapindex><sitemap><loc>https://10.0.0.1/c.xml</loc></sitemap><sitemap><loc>https://other.org/d.xml</loc></sitemap></sitemapindex>",
  };
  await readDirectory("hss.edu", (u) => { asked.push(u); return Promise.resolve(pages[u] ?? null); });
  assertEquals(asked.every((u) => onSite(u, "hss.edu")), true);
  assertEquals(await readDirectory("10.0.0.1", (u) => { asked.push(u); return Promise.resolve(null); }), null);
  assertEquals(asked.some((u) => u.includes("10.0.0.1")), false);
});
