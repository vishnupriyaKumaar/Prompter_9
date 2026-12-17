import { generateJSON } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';

// Only what a prompter can show: paragraphs, headings, lists, bold and highlight.
export const extensions = [
  StarterKit.configure({ italic: false, underline: false, strike: false, code: false, codeBlock: false, link: false, horizontalRule: false, blockquote: false }),
  Highlight,
];

/** Imported content is HTML (Word files) or already a document (text, PDF). */
export const toDoc = (content) => (typeof content === 'string' ? generateJSON(content, extensions) : content);
