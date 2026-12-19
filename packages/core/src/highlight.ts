/**
 * Framework-agnostic syntax highlighting for code blocks.
 *
 * The built-in tokenizer covers a small set of common languages without any runtime
 * dependency. Applications that need full highlight.js / Shiki coverage pass a
 * `highlighter` to the editor; `fromHighlightJs` adapts a highlight.js instance
 * without importing it here (highlight.js stays an application dependency).
 */

export type HighlightTokenType =
  | "plain"
  | "comment"
  | "keyword"
  | "string"
  | "regexp"
  | "number"
  | "literal"
  | "function"
  | "property"
  | "tag"
  | "attr"
  | "operator"
  | "punctuation"
  | "variable"
  | "builtin"
  | "meta";

export const HIGHLIGHT_TOKEN_TYPES: readonly HighlightTokenType[] = [
  "plain",
  "comment",
  "keyword",
  "string",
  "regexp",
  "number",
  "literal",
  "function",
  "property",
  "tag",
  "attr",
  "operator",
  "punctuation",
  "variable",
  "builtin",
  "meta",
];

const TOKEN_TYPE_SET = new Set<string>(HIGHLIGHT_TOKEN_TYPES);

/** A contiguous slice of source code with a highlight type. */
export interface HighlightToken {
  text: string;
  type: HighlightTokenType;
}

/**
 * Custom syntax highlighter. Tokens must be contiguous and their text must cover the
 * whole `code` string; otherwise the editor falls back to the built-in tokenizer.
 */
export type EditorHighlighter = (code: string, language: string) => HighlightToken[];

export interface CodeLanguageOption {
  value: string;
  label: string;
}

/** Language stored on the node when syntax highlighting is disabled. */
export const DEFAULT_CODE_LANGUAGE = "text";

/** Built-in languages offered by the code block language selector. */
export const codeLanguages: readonly CodeLanguageOption[] = [
  { value: "text", label: "Plain text" },
  { value: "javascript", label: "JavaScript" },
  { value: "typescript", label: "TypeScript" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "json", label: "JSON" },
  { value: "bash", label: "Bash" },
  { value: "python", label: "Python" },
];

const LANGUAGE_ALIASES: Record<string, string> = {
  plain: "text",
  plaintext: "text",
  text: "text",
  txt: "text",
  js: "javascript",
  javascript: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "javascript",
  ts: "typescript",
  typescript: "typescript",
  tsx: "typescript",
  htm: "html",
  html: "html",
  xml: "html",
  svg: "html",
  vue: "html",
  css: "css",
  scss: "css",
  less: "css",
  json: "json",
  jsonc: "json",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  bash: "bash",
  py: "python",
  python: "python",
};

/**
 * Lower-case a language label and resolve aliases (`js` → `javascript`,
 * `language-ts` → `typescript`, empty → `text`). Unknown languages are kept as-is
 * so a custom highlighter can handle them.
 */
export function normalizeLanguage(language?: string | null): string {
  const raw = (language ?? "")
    .trim()
    .toLowerCase()
    .replace(/^language-/, "");
  if (!raw) return DEFAULT_CODE_LANGUAGE;
  return LANGUAGE_ALIASES[raw] ?? raw;
}

/** Options for the code language kui `Select`; appends the current value when it is not built in. */
export function getCodeLanguageOptions(current?: string | null): CodeLanguageOption[] {
  const raw = (current ?? "").trim();
  const value = normalizeLanguage(raw);
  if (codeLanguages.some((item) => item.value === value)) return [...codeLanguages];
  return [...codeLanguages, { value, label: raw || value }];
}

interface TokenRule {
  re: RegExp;
  type: HighlightTokenType;
  when?: () => boolean;
  onMatch?: (match: string) => void;
}

const sticky = (source: string, flags = ""): RegExp => new RegExp(source, `${flags}y`);

const words = (source: string): string => `\\b(?:${source.trim().split(/\s+/).join("|")})\\b`;

function mergeTokens(tokens: HighlightToken[]): HighlightToken[] {
  const merged: HighlightToken[] = [];
  for (const token of tokens) {
    if (!token.text) continue;
    const last = merged[merged.length - 1];
    if (last && last.type === token.type) last.text += token.text;
    else merged.push({ text: token.text, type: token.type });
  }
  return merged;
}

function runRules(code: string, rules: TokenRule[]): HighlightToken[] {
  const tokens: HighlightToken[] = [];
  let index = 0;
  while (index < code.length) {
    let matched = false;
    for (const rule of rules) {
      if (rule.when && !rule.when()) continue;
      rule.re.lastIndex = index;
      const result = rule.re.exec(code);
      if (!result || result[0].length === 0) continue;
      const text = result[0];
      tokens.push({ text, type: rule.type });
      rule.onMatch?.(text);
      index += text.length;
      matched = true;
      break;
    }
    if (!matched) {
      const last = tokens[tokens.length - 1];
      if (last && last.type === "plain") last.text += code[index];
      else tokens.push({ text: code[index], type: "plain" });
      index += 1;
    }
  }
  return mergeTokens(tokens);
}

const JS_KEYWORDS =
  "abstract accessor as async await break case catch class const continue debugger declare default delete do else enum export extends finally for from function get if implements import in infer instanceof interface is keyof let namespace new of override private protected public readonly return satisfies set static super switch this throw try type typeof var void while with yield";
const JS_LITERALS = "true false null undefined NaN Infinity";
const JS_BUILTINS =
  "Array Boolean BigInt Date Error Function JSON Map Math Number Object Promise Proxy Reflect RegExp Set String Symbol WeakMap WeakSet console document fetch globalThis parseInt parseFloat isNaN isFinite setTimeout setInterval clearTimeout clearInterval queueMicrotask structuredClone";

const JS_RULES: TokenRule[] = [
  { re: sticky("\\/\\/[^\\n]*"), type: "comment" },
  { re: sticky("\\/\\*[\\s\\S]*?(?:\\*\\/|$)"), type: "comment" },
  { re: sticky("`(?:\\\\[\\s\\S]|[^\\\\`])*`?"), type: "string" },
  { re: sticky('"(?:\\\\[\\s\\S]|[^"\\\\\\n])*"?'), type: "string" },
  { re: sticky("'(?:\\\\[\\s\\S]|[^'\\\\\\n])*'?"), type: "string" },
  {
    re: sticky(
      "\\b(?:0[xX][\\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\\d[\\d_]*(?:\\.[\\d_]+)?(?:[eE][+-]?\\d+)?n?)\\b",
    ),
    type: "number",
  },
  { re: sticky(words(JS_LITERALS)), type: "literal" },
  { re: sticky(words(JS_KEYWORDS)), type: "keyword" },
  { re: sticky(words(JS_BUILTINS)), type: "builtin" },
  { re: sticky("[A-Za-z_$][\\w$]*(?=\\s*\\()"), type: "function" },
  { re: sticky("=>|[+\\-*/%=!<>&|^~?:]+"), type: "operator" },
  { re: sticky("[{}()\\[\\];,.]"), type: "punctuation" },
];

const JSON_RULES: TokenRule[] = [
  { re: sticky('"(?:\\\\[\\s\\S]|[^"\\\\])*"(?=\\s*:)'), type: "property" },
  { re: sticky('"(?:\\\\[\\s\\S]|[^"\\\\])*"?'), type: "string" },
  { re: sticky("-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?"), type: "number" },
  { re: sticky("\\b(?:true|false|null)\\b"), type: "literal" },
  { re: sticky("[{}[\\],:]"), type: "punctuation" },
];

const HTML_RULES: TokenRule[] = [
  { re: sticky("<!--[\\s\\S]*?(?:-->|$)"), type: "comment" },
  { re: sticky("<![A-Za-z][^>]*>?"), type: "meta" },
  { re: sticky("<\\?[\\s\\S]*?(?:\\?>|$)"), type: "meta" },
  { re: sticky("<\\/?[A-Za-z][\\w:-]*"), type: "tag" },
  { re: sticky("[A-Za-z_:][\\w:.-]*(?=\\s*=)"), type: "attr" },
  { re: sticky('"(?:\\\\[\\s\\S]|[^"\\\\])*"?'), type: "string" },
  { re: sticky("'(?:\\\\[\\s\\S]|[^'\\\\])*'?"), type: "string" },
  { re: sticky("&(?:#\\d+|#x[\\da-fA-F]+|[A-Za-z]\\w*);"), type: "literal" },
  { re: sticky("[=<>/]"), type: "punctuation" },
];

const CSS_KEYWORDS =
  "auto none inherit initial unset revert block inline flex grid absolute relative fixed sticky bold normal pointer center left right top bottom middle transparent currentColor solid dashed dotted hidden visible nowrap wrap";

function tokenizeCss(code: string): HighlightToken[] {
  let depth = 0;
  return runRules(code, [
    { re: sticky("\\/\\*[\\s\\S]*?(?:\\*\\/|$)"), type: "comment" },
    {
      re: sticky("\"(?:\\\\[\\s\\S]|[^\"\\\\])*\"?|'(?:\\\\[\\s\\S]|[^'\\\\])*'?"),
      type: "string",
    },
    { re: sticky("@[\\w-]+"), type: "keyword" },
    {
      re: sticky("\\{"),
      type: "punctuation",
      onMatch: () => {
        depth += 1;
      },
    },
    {
      re: sticky("\\}"),
      type: "punctuation",
      onMatch: () => {
        depth = Math.max(0, depth - 1);
      },
    },
    // Selectors before the first declaration block.
    { re: sticky("#[\\w-]+|\\.[\\w-]+"), type: "attr", when: () => depth === 0 },
    { re: sticky("::?[\\w-]+"), type: "keyword", when: () => depth === 0 },
    { re: sticky("[A-Za-z][\\w-]*"), type: "tag", when: () => depth === 0 },
    { re: sticky("[>+~*]"), type: "operator", when: () => depth === 0 },
    { re: sticky("[\\[\\]()=]"), type: "punctuation", when: () => depth === 0 },
    // Declarations inside a block.
    { re: sticky("[-A-Za-z][\\w-]*(?=\\s*:)"), type: "property", when: () => depth > 0 },
    { re: sticky("#[0-9a-fA-F]{3,8}\\b"), type: "literal", when: () => depth > 0 },
    { re: sticky("!important\\b"), type: "keyword", when: () => depth > 0 },
    { re: sticky(words(CSS_KEYWORDS)), type: "keyword", when: () => depth > 0 },
    {
      re: sticky("-?\\d*\\.?\\d+(?:[a-zA-Z%]+)?"),
      type: "number",
      when: () => depth > 0,
    },
    { re: sticky("[A-Za-z-][\\w-]*(?=\\()"), type: "builtin", when: () => depth > 0 },
    { re: sticky("--[\\w-]+"), type: "variable" },
    { re: sticky("[:;(),]"), type: "punctuation", when: () => depth > 0 },
    { re: sticky("[>+~*/=]"), type: "operator", when: () => depth > 0 },
  ]);
}

const BASH_KEYWORDS =
  "if then else elif fi for in do done while until case esac function select time return exit break continue local export readonly declare unset source alias eval exec set trap shift";
const BASH_BUILTINS =
  "echo printf read cd pwd ls cp mv rm mkdir rmdir touch cat grep sed awk find chmod chown curl wget git npm pnpm node python docker kill sleep which sort uniq head tail wc xargs test";

const BASH_RULES: TokenRule[] = [
  { re: sticky("'[^'\\n]*'?"), type: "string" },
  { re: sticky('"(?:\\\\[\\s\\S]|[^"\\\\])*"?'), type: "string" },
  { re: sticky("\\$\\{[^}]*\\}|\\$[A-Za-z_]\\w*|\\$[0-9@#?$!*-]"), type: "variable" },
  { re: sticky("#[^\\n]*"), type: "comment" },
  { re: sticky("\\b\\d+\\b"), type: "number" },
  { re: sticky(words(BASH_KEYWORDS)), type: "keyword" },
  { re: sticky(words(BASH_BUILTINS)), type: "builtin" },
  { re: sticky("--?[A-Za-z][\\w-]*"), type: "attr" },
  { re: sticky("&&|\\|\\||[|&;<>]=?|="), type: "operator" },
  { re: sticky("[{}()\\[\\]]"), type: "punctuation" },
];

const PYTHON_KEYWORDS =
  "and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case";
const PYTHON_LITERALS = "True False None";
const PYTHON_BUILTINS =
  "print len range str int float bool list dict set tuple type isinstance super open enumerate zip map filter sum min max abs any all sorted reversed input repr id hash iter next object Exception ValueError TypeError KeyError IndexError";

const PYTHON_RULES: TokenRule[] = [
  { re: sticky("#[^\\n]*"), type: "comment" },
  {
    re: sticky("\"\"\"[\\s\\S]*?(?:\"\"\"|$)|'''[\\s\\S]*?(?:'''|$)"),
    type: "string",
  },
  { re: sticky("[rRbBuUfF]{1,2}(?=[\"'])"), type: "string" },
  { re: sticky('"(?:\\\\[\\s\\S]|[^"\\\\\\n])*"?'), type: "string" },
  { re: sticky("'(?:\\\\[\\s\\S]|[^'\\\\\\n])*'?"), type: "string" },
  { re: sticky("@[A-Za-z_][\\w.]*"), type: "meta" },
  {
    re: sticky(
      "\\b(?:0[xX][\\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\\d[\\d_]*(?:\\.[\\d_]+)?(?:[eE][+-]?\\d+)?j?)\\b",
    ),
    type: "number",
  },
  { re: sticky(words(PYTHON_LITERALS)), type: "literal" },
  { re: sticky(words(PYTHON_KEYWORDS)), type: "keyword" },
  { re: sticky(words(PYTHON_BUILTINS)), type: "builtin" },
  { re: sticky("[A-Za-z_]\\w*(?=\\s*\\()"), type: "function" },
  { re: sticky("//=?|\\*\\*=?|[+\\-*/%=<>!&|^~]=?|->|:=|@"), type: "operator" },
  { re: sticky("[{}()\\[\\],.:;]"), type: "punctuation" },
];

function tokenizeBuiltin(code: string, language: string): HighlightToken[] {
  switch (language) {
    case "javascript":
    case "typescript":
      return runRules(code, JS_RULES);
    case "json":
      return runRules(code, JSON_RULES);
    case "html":
      return runRules(code, HTML_RULES);
    case "css":
      return tokenizeCss(code);
    case "bash":
      return runRules(code, BASH_RULES);
    case "python":
      return runRules(code, PYTHON_RULES);
    default:
      return [{ text: code, type: "plain" }];
  }
}

/** Keep only well-formed tokens that reproduce `code` exactly. */
function normalizeCustomTokens(code: string, input: unknown): HighlightToken[] | null {
  if (!Array.isArray(input)) return null;
  const tokens: HighlightToken[] = [];
  let length = 0;
  for (const item of input) {
    if (!item || typeof item !== "object") return null;
    const text = (item as { text?: unknown }).text;
    const rawType = (item as { type?: unknown }).type;
    if (typeof text !== "string") return null;
    const type =
      typeof rawType === "string" && TOKEN_TYPE_SET.has(rawType)
        ? (rawType as HighlightTokenType)
        : "plain";
    if (!text) continue;
    length += text.length;
    tokens.push({ text, type });
  }
  if (length !== code.length) return null;
  if (tokens.map((token) => token.text).join("") !== code) return null;
  return mergeTokens(tokens);
}

/**
 * Tokenize code with the custom highlighter when given, falling back to the built-in
 * tokenizer if it throws or returns tokens that do not cover the code.
 */
export function highlightCode(
  code: string,
  language?: string | null,
  highlighter?: EditorHighlighter,
): HighlightToken[] {
  if (!code) return [];
  const normalized = normalizeLanguage(language);
  if (highlighter) {
    try {
      const custom = normalizeCustomTokens(code, highlighter(code, normalized));
      if (custom) return custom;
    } catch {
      // A broken third-party highlighter must never break editing.
    }
  }
  return tokenizeBuiltin(code, normalized);
}

/** Minimal shape of a highlight.js instance (v10/v11 `highlight` API). */
export interface HighlightJsLike {
  highlight(
    code: string,
    options: { language: string; ignoreIllegals?: boolean },
  ): { value: string };
}

const HLJS_CLASS_MAP: Record<string, HighlightTokenType> = {
  keyword: "keyword",
  built_in: "builtin",
  type: "builtin",
  class: "builtin",
  literal: "literal",
  number: "number",
  string: "string",
  regexp: "regexp",
  comment: "comment",
  title: "function",
  function: "function",
  "title.function": "function",
  "title.class": "builtin",
  "title.class.inherited": "builtin",
  params: "variable",
  attr: "attr",
  attribute: "attr",
  property: "property",
  variable: "variable",
  "variable.language": "variable",
  "variable.constant": "literal",
  tag: "tag",
  name: "tag",
  selector: "tag",
  "selector-tag": "tag",
  "selector-class": "attr",
  "selector-id": "attr",
  "selector-attr": "attr",
  "selector-pseudo": "keyword",
  meta: "meta",
  "meta.keyword": "meta",
  "meta.string": "string",
  punctuation: "punctuation",
  operator: "operator",
  symbol: "literal",
  addition: "string",
  deletion: "keyword",
  subst: "variable",
  quote: "meta",
  section: "keyword",
  doctag: "keyword",
  "template-tag": "keyword",
  "template-variable": "variable",
};

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[\da-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      return String.fromCodePoint(parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith("#")) return String.fromCodePoint(parseInt(entity.slice(1), 10));
    return HTML_ENTITY_MAP[entity] ?? match;
  });
}

function resolveHljsType(classNames: string): HighlightTokenType {
  for (const className of classNames.split(/\s+/)) {
    if (!className.startsWith("hljs-")) continue;
    const mapped = HLJS_CLASS_MAP[className.slice(5)];
    if (mapped) return mapped;
  }
  return "plain";
}

/** Convert the escaped HTML returned by `highlight.js` into flat tokens. */
export function tokensFromHighlightHtml(html: string): HighlightToken[] {
  const tokens: HighlightToken[] = [];
  const stack: HighlightTokenType[] = [];
  const pattern = /<span\b([^>]*)>|<\/span\s*>|<[^>]*>|([^<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    const chunk = match[0];
    if (chunk.startsWith("</span")) {
      stack.pop();
      continue;
    }
    if (chunk.startsWith("<span")) {
      const classMatch = /\bclass="([^"]*)"/.exec(match[1] ?? "");
      stack.push(resolveHljsType(classMatch?.[1] ?? ""));
      continue;
    }
    if (chunk.startsWith("<")) continue;
    const text = decodeHtmlEntities(match[2] ?? chunk);
    if (!text) continue;
    tokens.push({ text, type: stack[stack.length - 1] ?? "plain" });
  }
  return mergeTokens(tokens);
}

/**
 * Wrap a highlight.js instance as an `EditorHighlighter`.
 * highlight.js is not imported by this package: install it in the application and pass
 * the instance in, e.g. `highlight={fromHighlightJs(hljs)}`.
 */
export function fromHighlightJs(hljs: HighlightJsLike): EditorHighlighter {
  return (code, language) => {
    const target = !language || language === DEFAULT_CODE_LANGUAGE ? "plaintext" : language;
    const result = hljs.highlight(code, { language: target, ignoreIllegals: true });
    return tokensFromHighlightHtml(result.value);
  };
}
