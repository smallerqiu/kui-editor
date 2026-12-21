import { sanitizePastedHref, sanitizePastedImageSrc } from "./paste";

/**
 * DOM-free HTML sanitizer for server responses, stored content and previews.
 *
 * Unlike `cleanPastedHTML` (which rebuilds pasted HTML through DOMParser and the editor
 * schema), this function is a pure string transform that runs in Node / workers / SSR
 * without a DOM. It keeps the tag/attribute subset the editor produces and drops
 * everything else:
 * - dangerous raw-text tags (`script`, `style`, `iframe`, `svg`, ...) are removed together
 *   with their content;
 * - unknown tags are unwrapped (their text remains), stray closing tags and comments are removed;
 * - links/images keep only safe URLs (protocol allowlist, relative URLs allowed);
 * - inline `style` keeps a small safe subset (alignment, indent, width, text/background color);
 * - event handlers (`onclick`, ...) and every other attribute are dropped.
 *
 * The result is balanced and escaped; it is intended as a defense-in-depth layer, not a
 * replacement for the browser sanitizer on paste.
 */
const DROP_WITH_CONTENT_TAGS = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "noscript",
  "template",
  "textarea",
  "title",
  "svg",
  "math",
  "xmp",
];

const DROP_WITH_CONTENT = new RegExp(
  `<(${DROP_WITH_CONTENT_TAGS.join("|")})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>|<(${DROP_WITH_CONTENT_TAGS.join("|")})\\b[\\s\\S]*$`,
  "gi",
);

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "strike",
  "del",
  "ins",
  "code",
  "pre",
  "blockquote",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "a",
  "img",
  "hr",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "figure",
  "figcaption",
  "div",
  "span",
  "sub",
  "sup",
  "mark",
]);

const VOID_TAGS = new Set(["br", "img", "hr"]);

const TAG_RE =
  /<!--[\s\S]*?-->|<\/\s*([a-zA-Z][a-zA-Z0-9:-]*)\s*[^>]*>|<([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|(<)/g;

const ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

const escapeAttr = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const decodeEntities = (value: string): string =>
  value
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");

const STYLE_RULES: Array<[RegExp, (value: string) => string | null]> = [
  [/^(left|center|right|justify)$/i, (value) => value.toLowerCase()],
  [/^\d+(?:\.\d+)?(?:em)$/i, (value) => value.toLowerCase()],
  [/^\d+(?:\.\d+)?(?:%|px)$/i, (value) => value.toLowerCase()],
  [/^#[0-9a-f]{3,8}$/i, (value) => value],
  [
    /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i,
    (value) => value,
  ],
  [
    /^hsla?\(\s*\d{1,3}\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i,
    (value) => value,
  ],
  [/^transparent$/i, () => "transparent"],
];

function sanitizeStyle(raw: string): string {
  const declarations: string[] = [];
  for (const part of raw.split(";")) {
    const separator = part.indexOf(":");
    if (separator === -1) continue;
    const property = part.slice(0, separator).trim().toLowerCase();
    const value = part.slice(separator + 1).trim();
    if (!property || !value) continue;
    if ((property==="font-family" && /^(Arial|Georgia|monospace|serif|sans-serif)$/i.test(value)) ||
      (property==="line-height" && /^(1|1.5|2|2.5)$/.test(value)) ||
      (property==="vertical-align" && /^(top|middle|bottom)$/.test(value)) ||
      (["margin-bottom","font-size"].includes(property)&&/^\d{1,3}px$/.test(value))){
        declarations.push(property+": "+value); continue;
    }
    if (
      property !== "text-align" &&
      property !== "margin-left" &&
      property !== "width" &&
      property !== "color" &&
      property !== "background-color"
    ) {
      continue;
    }
    for (const [pattern, normalize] of STYLE_RULES) {
      if (!pattern.test(value)) continue;
      const normalized = normalize(value);
      if (normalized) declarations.push(`${property}: ${normalized}`);
      break;
    }
  }
  return declarations.join("; ");
}

function sanitizeClass(tag: string, raw: string): string {
  const tokens = raw.split(/\s+/).filter(Boolean);
  if (tag === "code") {
    return tokens.filter((token) => /^language-[a-z0-9+#_-]+$/i.test(token)).join(" ");
  }
  if (tag === "figure") {
    return tokens.filter((token) => token === "k-editor-image").join(" ");
  }
  if (tag === "table") {
    return tokens.filter((token) => token === "k-editor-table").join(" ");
  }
  if (tag === "span") {
    return tokens.filter((token) => token === "k-editor-mention").join(" ");
  }
  return "";
}

function sanitizeSpan(value: string): string {
  return value.replace(/[^\d]/g, "").slice(0, 4);
}

function sanitizeAttributes(tag: string, raw: string): string {
  const output: string[] = [];
  ATTR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR_RE.exec(raw))) {
    const name = match[1].toLowerCase();
    const value = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
    let next: string | null = null;
    if (name === "title") {
      next = value;
    } else if (name === "href" && tag === "a") {
      const href = sanitizePastedHref(value);
      next = href || null;
    } else if (name === "src" && tag === "img") {
      const src = sanitizePastedImageSrc(value);
      next = src || null;
    } else if (name === "alt" && tag === "img") {
      next = value;
    } else if (name === "target" && tag === "a") {
      next = value === "_blank" ? "_blank" : null;
    } else if (name === "rel" && tag === "a") {
      const tokens = value
        .toLowerCase()
        .split(/\s+/)
        .filter((token) => ["noopener", "noreferrer", "nofollow"].includes(token));
      next = tokens.length ? tokens.join(" ") : null;
    } else if ((name === "colspan" || name === "rowspan") && (tag === "td" || tag === "th")) {
      const span = sanitizeSpan(value);
      next = span ? span : null;
    } else if (name === "start" && tag === "ol") {
      const start = Number.parseInt(value, 10);
      next = Number.isFinite(start) && start >= 0 ? String(start) : null;
    } else if (name === "style") {
      next = sanitizeStyle(value) || null;
    } else if (name === "class") {
      next = sanitizeClass(tag, value) || null;
    } else if (name === "data-align" && tag === "figure") {
      next = ["left", "center", "right"].includes(value) ? value : null;
    } else if (name === "data-type" && tag === "span" && value === "mention") {
      next = "mention";
    } else if (
      tag === "span" &&
      (name === "data-id" || name === "data-label" || name === "data-mention-suggestion-char") &&
      value
    ) {
      next = value;
    } else if (name === "data-type" && tag === "ul" && value === "taskList") {
      next = "taskList";
    } else if (name === "data-type" && tag === "li" && value === "taskItem") {
      next = "taskItem";
    } else if (name === "data-checked" && tag === "li" && (value === "true" || value === "false")) {
      next = value;
    } else if (name === "data-indent" && ["p", "h1", "h2", "h3", "h4", "h5", "h6"].includes(tag)) {
      const indent = Number.parseInt(value, 10);
      next = Number.isFinite(indent) && indent >= 1 && indent <= 8 ? String(indent) : null;
    }
    if (next !== null) output.push(`${name}="${escapeAttr(next)}"`);
  }
  return output.length ? ` ${output.join(" ")}` : "";
}

/** Pure, DOM-free HTML sanitizer safe to call in Node/SSR. */
export function sanitizeHTML(html: string): string {
  if (!html) return "";
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, "").replace(DROP_WITH_CONTENT, "");
  const stack: string[] = [];
  let output = "";
  TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG_RE.exec(cleaned))) {
    const [token, closingName, openName, rawAttrs, text, strayLt] = match;
    if (text !== undefined) {
      output += text;
      continue;
    }
    if (strayLt !== undefined) {
      output += "&lt;";
      continue;
    }
    if (closingName) {
      const tag = closingName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag) || VOID_TAGS.has(tag)) continue;
      const index = stack.lastIndexOf(tag);
      if (index === -1) continue;
      while (stack.length > index) {
        output += `</${stack.pop()}>`;
      }
      continue;
    }
    if (!openName) {
      // Comment matched by the alternation: drop it.
      void token;
      continue;
    }
    const tag = openName.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) continue;
    output += `<${tag}${sanitizeAttributes(tag, rawAttrs ?? "")}>`;
    if (!VOID_TAGS.has(tag) && !/\/\s*$/.test(rawAttrs ?? "")) {
      stack.push(tag);
    }
  }
  while (stack.length) {
    output += `</${stack.pop()}>`;
  }
  return output;
}
