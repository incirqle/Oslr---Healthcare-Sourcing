/** Converts provider HTML to plain text without rendering or executing it. */
export function normalizeProfileText(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";

  const decoder = document.createElement("textarea");
  let text = value;
  // Some cached profiles contain escaped (or twice-escaped) formatting tags.
  for (let pass = 0; pass < 2; pass++) {
    decoder.innerHTML = text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const decoded = decoder.value;
    if (decoded === text) break;
    text = decoded;
  }

  const parsed = new DOMParser().parseFromString(text, "text/html");
  const blocks = new Set(["P", "DIV", "LI", "UL", "OL", "SECTION", "ARTICLE", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "TR"]);
  const hidden = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "IFRAME", "OBJECT"]);
  function read(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (!(node instanceof Element)) return "";
    if (hidden.has(node.tagName)) return "";
    if (node.tagName === "BR" || node.tagName === "HR") return "\n";
    const content = Array.from(node.childNodes, read).join("");
    return blocks.has(node.tagName) ? `\n${content}\n` : content;
  }
  return Array.from(parsed.body.childNodes, read).join("")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[\t ]+\n/g, "\n")
    .replace(/\n[\t ]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}