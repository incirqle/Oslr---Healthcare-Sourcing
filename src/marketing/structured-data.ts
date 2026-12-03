export const SITE = "https://oslr.health";
const OG_IMAGE = `${SITE}/og-image.jpg?v=4`;

const SECTION: Record<string, string> = {
  guides: "Resources",
  compare: "Comparisons",
  product: "Products",
};

/** Structured data an AI engine or search engine can read and cite. */
export function buildJsonLd(route: { path: string; title: string; description: string }) {
  const url = `${SITE}${route.path === "/" ? "/" : route.path}`;
  const parts = route.path.split("/").filter(Boolean);
  const crumbs = [{ name: "Oslr", url: `${SITE}/` }];
  if (parts.length) {
    const sec = parts[0];
    crumbs.push({ name: SECTION[sec] ?? route.title, url: `${SITE}/${sec}` });
    if (parts.length > 1) crumbs.push({ name: route.title, url });
  }
  const graph: Record<string, unknown>[] = [
    {
      "@type": "WebPage",
      "@id": `${url}#webpage`,
      url,
      name: route.title,
      description: route.description,
      inLanguage: "en-US",
      isPartOf: { "@id": `${SITE}/#website` },
      publisher: { "@id": `${SITE}/#organization` },
    },
  ];
  if (crumbs.length > 1) {
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })),
    });
  }
  const isArticle = (parts[0] === "guides" || parts[0] === "compare") && parts.length > 1;
  if (isArticle) {
    graph.push({
      "@type": parts[0] === "guides" ? "TechArticle" : "Article",
      headline: route.title,
      description: route.description,
      url,
      mainEntityOfPage: { "@id": `${url}#webpage` },
      image: OG_IMAGE,
      inLanguage: "en-US",
      about: "Healthcare and clinical recruiting",
      audience: { "@type": "Audience", audienceType: "Healthcare recruiters, health systems, surgery centers and private practices" },
      author: { "@id": `${SITE}/#organization` },
      publisher: { "@id": `${SITE}/#organization` },
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

