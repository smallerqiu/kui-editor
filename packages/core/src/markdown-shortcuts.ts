import { Extension, markInputRule } from "@tiptap/core";

/**
 * Matches `++text++` at the end of the current text block.
 * The inner text must not start or end with whitespace (so `a ++ b ++` stays literal),
 * and must not contain another `++`.
 */
export const UNDERLINE_INPUT_REGEX = /(?:^|\s)\+\+([^\s+](?:[^+]*[^\s+])?)\+\+$/;

/**
 * Markdown-style shortcut for underline.
 *
 * StarterKit's Underline mark ships without input rules, while every other toolbar mark
 * already has one (`**bold**`, `*italic*`, `~~strike~~`, `` `code` ``). Typing `++text++`
 * turns the inner text into underline. `++` is not original Markdown syntax; it is an
 * editor convenience (like `~~` before GFM) and is disabled together with `markdownShortcuts`.
 */
export const MarkdownUnderline = Extension.create({
  name: "markdownUnderline",

  addInputRules() {
    const type = this.editor.schema.marks.underline;
    if (!type) return [];
    return [markInputRule({ find: UNDERLINE_INPUT_REGEX, type })];
  },
});
