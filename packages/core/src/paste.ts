/**
 * Paste sanitization shared by both shells through the `PasteClean` extension.
 *
 * Pasted HTML (web pages, Word, Google Docs, other editors) is rebuilt from scratch into the
 * small, schema-compatible subset the editor understands instead of letting arbitrary markup
 * reach ProseMirror:
 * - dangerous / non-content tags (`script`, `style`, `iframe`, `svg`, form controls, ...)
 *   are dropped together with their content;
 * - semantic tags and inline styles become editor marks (`<strong>`, `<em>`, `<u>`, `<s>`,
 *   `<code>`), so Word / Google Docs `font-weight` / `text-decoration` survive and
 *   `<b style="font-weight: normal">` wrappers do not turn a whole paste bold;
 * - links and images are kept only with safe URLs (protocol allowlist, relative URLs allowed,
 *   `javascript:` / `data:` / `vbscript:` / `file:` rejected);
 * - code blocks keep their `language-*` class, tables keep `colspan` / `rowspan`;
 * - block containers (`div`, `section`, ...) are flattened into paragraphs and supported blocks.
 *
 * Internal ProseMirror clipboard HTML (`data-pm-slice`) is detected separately and passed
 * through untouched by the extension, so copying inside the editor keeps slice semantics.
 */

const DROP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "applet",
  "svg",
  "math",
  "canvas",
  "video",
  "audio",
  "source",
  "track",
  "map",
  "area",
  "link",
  "meta",
  "base",
  "title",
  "head",
  "input",
  "select",
  "option",
  "optgroup",
  "textarea",
  "button",
  "dialog",
  "slot",
  "param",
]);

/** Tags that carry inline formatting (or no structure) and can live inside a paragraph. */
const INLINE_TAGS = new Set([
  "a",
  "abbr",
  "acronym",
  "b",
  "bdi",
  "bdo",
  "big",
  "br",
  "cite",
  "code",
  "data",
  "del",
  "dfn",
  "em",
  "font",
  "i",
  "ins",
  "kbd",
  "label",
  "mark",
  "nobr",
  "q",
  "rp",
  "rt",
  "ruby",
  "s",
  "samp",
  "small",
  "span",
  "strike",
  "strong",
  "sub",
  "sup",
  "time",
  "tt",
  "u",
  "var",
  "wbr",
]);

/** Same default protocol allowlist as `@tiptap/extension-link`'s `isAllowedUri`. */
const ALLOWED_HREF_PROTOCOLS = new Set([
  "http",
  "https",
  "ftp",
  "ftps",
  "mailto",
  "tel",
  "callto",
  "sms",
  "cid",
  "xmpp",
]);

const ALLOWED_IMAGE_PROTOCOLS = new Set(["http", "https"]);
const LANGUAGE_CLASS = /(?:^|\s)lang(?:uage)?-([a-z0-9+#._-]+)(?:\s|$)/i;
const INTERNAL_SLICE = /\sdata-pm-slice="\d+\s+\d+(?:\s+-\d+)?\s+[\[{]/;

const escapeText = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const escapeAttr = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** True when the inline HTML has visible text (tags such as `<br>` alone do not count). */
const hasVisibleContent = (html: string): boolean => html.replace(/<[^>]*>/g, "").trim().length > 0;

/**
 * Lowercased scheme of a URL, ignoring leading whitespace and embedded control characters
 * (`java\tscript:` is detected as `javascript`). Returns "" for relative URLs.
 */
const probeProtocol = (value: string): string => {
  const compact = value
    .replace(/[\u0000-\u001f\u007f]+/g, "")
    .trim()
    .toLowerCase();
  const match = /^([a-z][a-z0-9+.-]*):/.exec(compact);
  return match ? match[1] : "";
};

/** Keep a pasted href when its protocol is allowed (or it is relative); otherwise "". */
export function sanitizePastedHref(raw: string): string {
  const href = raw.trim();
  if (!href) return "";
  const protocol = probeProtocol(href);
  if (protocol) return ALLOWED_HREF_PROTOCOLS.has(protocol) ? href : "";
  return href;
}

/** Keep a pasted image src only for http(s) or relative URLs (`data:` / `javascript:` rejected). */
export function sanitizePastedImageSrc(raw: string): string {
  const src = raw.trim();
  if (!src) return "";
  const protocol = probeProtocol(src);
  if (protocol) return ALLOWED_IMAGE_PROTOCOLS.has(protocol) ? src : "";
  return src;
}

/** Internal ProseMirror clipboard payloads (copy inside the editor) skip cleaning. */
export function isInternalClipboardHtml(html: string): boolean {
  return INTERNAL_SLICE.test(html);
}

interface InlineState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  link: boolean;
}

const INITIAL_INLINE: InlineState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  link: false,
};

type InlineSegment = { kind: "inline"; html: string } | { kind: "image"; html: string };

const mergeSegments = (segments: InlineSegment[]): InlineSegment[] => {
  const merged: InlineSegment[] = [];
  for (const segment of segments) {
    if (segment.kind === "inline" && segment.html === "") continue;
    const last = merged[merged.length - 1];
    if (segment.kind === "inline" && last?.kind === "inline") last.html += segment.html;
    else merged.push({ ...segment });
  }
  return merged;
};

const wrapInlineSegments = (
  segments: InlineSegment[],
  open: string,
  close: string,
): InlineSegment[] =>
  segments.map((segment) =>
    segment.kind === "inline" && segment.html !== ""
      ? { kind: "inline", html: open + segment.html + close }
      : segment,
  );

const cleanImage = (el: Element): string => {
  const src = sanitizePastedImageSrc(el.getAttribute("src") ?? "");
  if (!src) return "";
  const alt = el.getAttribute("alt") ?? "";
  const title = el.getAttribute("title") ?? "";
  return `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}"${
    title ? ` title="${escapeAttr(title)}"` : ""
  }>`;
};

const styleValue = (
  el: Element,
  property: "fontWeight" | "fontStyle" | "textDecoration",
): string => {
  const style = (el as HTMLElement).style;
  if (!style) return "";
  if (property === "textDecoration") {
    return (style.textDecorationLine || style.textDecoration || "").trim().toLowerCase();
  }
  return (style[property] || "").trim().toLowerCase();
};

interface ElementMarks {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
}

/**
 * Marks implied by an inline element. Inline styles are authoritative when they declare the
 * property, which is what neutralises Google Docs' `<b style="font-weight: normal">` wrapper.
 */
const getElementMarks = (el: Element, tag: string): ElementMarks => {
  const weight = styleValue(el, "fontWeight");
  const fontStyle = styleValue(el, "fontStyle");
  const decoration = styleValue(el, "textDecoration");
  return {
    bold:
      weight !== ""
        ? weight === "bold" || weight === "bolder" || /^[5-9]\d{2,}$/.test(weight)
        : tag === "b" || tag === "strong",
    italic:
      fontStyle !== ""
        ? fontStyle === "italic" || fontStyle === "oblique"
        : tag === "i" || tag === "em",
    underline: decoration !== "" ? decoration.includes("underline") : tag === "u" || tag === "ins",
    strike:
      decoration !== ""
        ? decoration.includes("line-through")
        : tag === "s" || tag === "strike" || tag === "del",
    code: tag === "code" || tag === "kbd" || tag === "samp" || tag === "tt",
  };
};

/**
 * Serialize inline nodes into text/mark runs. Images are emitted as separate `image`
 * segments so callers can flush the surrounding paragraph and place the block image after it.
 */
const collectSegments = (nodes: ArrayLike<Node>, state: InlineState): InlineSegment[] => {
  const segments: InlineSegment[] = [];
  for (let index = 0; index < nodes.length; index += 1) {
    const child = nodes[index];
    if (child.nodeType === 3) {
      const text = child.nodeValue ?? "";
      if (text) segments.push({ kind: "inline", html: escapeText(text) });
      continue;
    }
    if (child.nodeType !== 1) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP_TAGS.has(tag)) continue;
    if (tag === "br") {
      segments.push({ kind: "inline", html: "<br>" });
      continue;
    }
    if (tag === "img") {
      const image = cleanImage(el);
      if (image) segments.push({ kind: "image", html: image });
      continue;
    }
    if (state.code) {
      const text = el.textContent ?? "";
      if (text) segments.push({ kind: "inline", html: escapeText(text) });
      continue;
    }
    if (!INLINE_TAGS.has(tag)) {
      // Unknown or block element inside inline context: keep its text, drop its wrapper.
      segments.push(...collectSegments(el.childNodes, state));
      continue;
    }

    const marks = getElementMarks(el, tag);
    if (marks.code) {
      const text = el.textContent ?? "";
      if (text) segments.push({ kind: "inline", html: `<code>${escapeText(text)}</code>` });
      continue;
    }

    const nextState: InlineState = {
      ...state,
      bold: state.bold || marks.bold,
      italic: state.italic || marks.italic,
      underline: state.underline || marks.underline,
      strike: state.strike || marks.strike,
    };
    let children = mergeSegments(collectSegments(el.childNodes, nextState));

    if (tag === "a" && !state.link) {
      const href = sanitizePastedHref(el.getAttribute("href") ?? "");
      if (href) {
        const title = (el.getAttribute("title") ?? "").trim();
        const open = `<a href="${escapeAttr(href)}"${
          title ? ` title="${escapeAttr(title)}"` : ""
        }>`;
        children = wrapInlineSegments(children, open, "</a>");
      }
    }
    if (marks.strike && !state.strike) {
      children = wrapInlineSegments(children, "<s>", "</s>");
    }
    if (marks.underline && !state.underline) {
      children = wrapInlineSegments(children, "<u>", "</u>");
    }
    if (marks.italic && !state.italic) {
      children = wrapInlineSegments(children, "<em>", "</em>");
    }
    if (marks.bold && !state.bold) {
      children = wrapInlineSegments(children, "<strong>", "</strong>");
    }
    segments.push(...children);
  }
  return segments;
};

interface BlockContext {
  inTable: boolean;
}

/** Emit paragraph-like blocks (`p`, headings): inline runs become the block, images split it. */
const emitParagraphLike = (el: Element, out: string[], tag: "p" | "h1" | "h2" | "h3"): void => {
  let inlineHtml = "";
  const flush = () => {
    if (hasVisibleContent(inlineHtml)) out.push(`<${tag}>${inlineHtml}</${tag}>`);
    inlineHtml = "";
  };
  for (const segment of collectSegments(el.childNodes, INITIAL_INLINE)) {
    if (segment.kind === "inline") {
      inlineHtml += segment.html;
    } else {
      flush();
      out.push(segment.html);
    }
  }
  flush();
};

const cleanList = (el: Element, tag: "ul" | "ol", ctx: BlockContext): string => {
  const items: string[] = [];
  for (const child of Array.from(el.children)) {
    if (child.tagName.toLowerCase() !== "li") continue;
    const blocks: string[] = [];
    emitBlocks(child.childNodes, blocks, ctx);
    if (blocks.length > 0) items.push(`<li>${blocks.join("")}</li>`);
  }
  if (items.length === 0) return "";
  let start = "";
  if (tag === "ol") {
    const raw = (el.getAttribute("start") ?? "").trim();
    if (/^[1-9]\d{0,5}$/.test(raw) && raw !== "1") start = ` start="${raw}"`;
  }
  return `<${tag}${start}>${items.join("")}</${tag}>`;
};

const cleanPre = (el: Element): string => {
  const codeEl = el.querySelector("code");
  const rawText = (codeEl ?? el).textContent ?? "";
  const text = rawText.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  if (text === "") return "";
  let language = "";
  for (const candidate of [el, ...Array.from(el.querySelectorAll("code"))]) {
    const match = LANGUAGE_CLASS.exec(candidate.getAttribute("class") ?? "");
    if (match) {
      language = match[1].toLowerCase();
      break;
    }
  }
  return `<pre><code${language ? ` class="language-${language}"` : ""}>${escapeText(text)}</code></pre>`;
};

const collectTableRows = (table: Element): Element[] => {
  const rows: Element[] = [];
  for (const child of Array.from(table.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === "tr") {
      rows.push(child);
    } else if (tag === "thead" || tag === "tbody" || tag === "tfoot") {
      for (const row of Array.from(child.children)) {
        if (row.tagName.toLowerCase() === "tr") rows.push(row);
      }
    }
  }
  return rows;
};

const sanitizeSpanAttr = (value: string | null): string => {
  const raw = (value ?? "").trim();
  if (!/^\d+$/.test(raw)) return "";
  const span = Number.parseInt(raw, 10);
  if (span <= 1) return "";
  return String(Math.min(span, 1000));
};

const cleanTable = (table: Element, ctx: BlockContext): string => {
  const rows: string[] = [];
  for (const row of collectTableRows(table)) {
    const cells: string[] = [];
    for (const cell of Array.from(row.children)) {
      const cellTag = cell.tagName.toLowerCase();
      if (cellTag !== "th" && cellTag !== "td") continue;
      const parts: string[] = [];
      emitBlocks(cell.childNodes, parts, { ...ctx, inTable: true });
      if (parts.length === 0) parts.push("<p></p>");
      const colspan = sanitizeSpanAttr(cell.getAttribute("colspan"));
      const rowspan = sanitizeSpanAttr(cell.getAttribute("rowspan"));
      const attrs = `${colspan ? ` colspan="${colspan}"` : ""}${
        rowspan ? ` rowspan="${rowspan}"` : ""
      }`;
      cells.push(`<${cellTag}${attrs}>${parts.join("")}</${cellTag}>`);
    }
    if (cells.length > 0) rows.push(`<tr>${cells.join("")}</tr>`);
  }
  return rows.length > 0 ? `<table>${rows.join("")}</table>` : "";
};

/**
 * Emit block-level content. Consecutive inline nodes are wrapped into `<p>`; block containers
 * (`div`, `section`, `figure`, ...) are flattened; unknown tags behave like containers.
 */
const emitBlocks = (nodes: ArrayLike<Node>, out: string[], ctx: BlockContext): void => {
  let inlineHtml = "";
  const flush = () => {
    if (hasVisibleContent(inlineHtml)) out.push(`<p>${inlineHtml}</p>`);
    inlineHtml = "";
  };

  for (let index = 0; index < nodes.length; index += 1) {
    const child = nodes[index];
    if (child.nodeType === 3) {
      inlineHtml += escapeText(child.nodeValue ?? "");
      continue;
    }
    if (child.nodeType !== 1) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP_TAGS.has(tag)) continue;

    if (tag === "img") {
      flush();
      const image = cleanImage(el);
      if (image) out.push(image);
      continue;
    }

    if (INLINE_TAGS.has(tag)) {
      for (const segment of collectSegments([el], INITIAL_INLINE)) {
        if (segment.kind === "inline") {
          inlineHtml += segment.html;
        } else {
          flush();
          out.push(segment.html);
        }
      }
      continue;
    }

    flush();
    switch (tag) {
      case "p":
        emitParagraphLike(el, out, "p");
        break;
      case "h1":
      case "h2":
      case "h3":
        emitParagraphLike(el, out, tag);
        break;
      case "h4":
      case "h5":
      case "h6":
        // Only h1-h3 exist in the schema; deeper headings keep their text as paragraphs.
        emitParagraphLike(el, out, "p");
        break;
      case "blockquote": {
        const parts: string[] = [];
        emitBlocks(el.childNodes, parts, ctx);
        if (parts.length > 0) out.push(`<blockquote>${parts.join("")}</blockquote>`);
        break;
      }
      case "ul":
      case "ol": {
        const list = cleanList(el, tag, ctx);
        if (list) out.push(list);
        break;
      }
      case "pre": {
        const pre = cleanPre(el);
        if (pre) out.push(pre);
        break;
      }
      case "hr":
        out.push("<hr>");
        break;
      case "table": {
        if (ctx.inTable) break;
        const table = cleanTable(el, ctx);
        if (table) out.push(table);
        break;
      }
      default:
        emitBlocks(el.childNodes, out, ctx);
    }
  }
  flush();
};

/**
 * Rebuild pasted HTML into the safe subset shared by both shells.
 * Returns clean HTML containing only schema-supported tags, marks, safe URLs and structure.
 */
export function cleanPastedHTML(html: string): string {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out: string[] = [];
  emitBlocks(doc.body.childNodes, out, { inTable: false });
  return out.join("");
}
