// File -> editor content. Each parser is loaded only when a file of that type arrives.
import { textToDoc } from './text.js';

export const ACCEPT = '.pdf,.doc,.docx,.txt';
// Control and private-use characters appear where a PDF's font has no usable letter map.
const BROKEN = /[\u0000-\u0008\u000b-\u001f\ufffd\ue000-\uf8ff]/g;
const MAX_BYTES = 50 * 1024 * 1024;
export const extensionOf = (name) => (name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
export const isSupported = (name) => ACCEPT.split(',').includes(`.${extensionOf(name)}`) && !/^[.~]/.test(name);

/** @returns {Promise<{content: object|string, title: string, warning?: string}>} content is TipTap JSON or HTML */
export async function importFile(file) {
  if (file.size > MAX_BYTES) throw new Error('This file is over 50 MB. Split it and upload the parts.');
  const ext = extensionOf(file.name);
  const title = file.name.replace(/\.[^.]+$/, '');
  const buffer = await file.arrayBuffer();
  if (ext === 'txt') return { title, content: textToDoc(decodeText(buffer)) };
  if (ext === 'docx') return { title, content: await fromDocx(buffer) };
  if (ext === 'doc') return { title, content: await fromDoc(buffer) };
  if (ext === 'pdf') {
    const text = await fromPdf(buffer);
    const broken = (text.match(BROKEN) || []).length;
    const warning = broken > 2 ? 'Some letters in this PDF could not be read, which is common with Tamil and other Indian-language PDFs. Check the text, or upload the Word file instead.' : undefined;
    return { title, warning, content: textToDoc(text.replace(BROKEN, '')) };
  }
  throw new Error(`.${ext || '?'} files can't be read. Use PDF, DOC, DOCX or TXT.`);
}

function decodeText(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

async function fromDocx(arrayBuffer) {
  const mod = await import('mammoth/mammoth.browser.js');
  const { value } = await (mod.default || mod).convertToHtml({ arrayBuffer }, { styleMap: ['highlight => mark'] });
  const clean = value.replace(/<img[^>]*>/g, '');
  if (!clean.replace(/<[^>]+>/g, '').trim()) throw new Error('No text was found in this Word file.');
  return clean;
}

async function fromDoc(buffer) {
  const head = new Uint8Array(buffer, 0, 4);
  if (head[0] === 0x50 && head[1] === 0x4b) return fromDocx(buffer); // a .docx saved with a .doc name
  const { parseDoc } = await import('./docParser.js');
  const text = parseDoc(buffer);
  if (!text) throw new Error('No text was found in this Word file.');
  return textToDoc(text);
}

async function fromPdf(buffer) {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: buffer }).promise;
  } catch (e) {
    throw new Error(e?.name === 'PasswordException' ? 'This PDF is password-protected. Remove the password and upload it again.' : 'This PDF could not be opened. It may be damaged.');
  }
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    pages.push(linesOf((await page.getTextContent()).items));
    page.cleanup();
  }
  await pdf.loadingTask.destroy();
  const text = joinParagraphs(pages);
  if (!text.trim()) throw new Error('This PDF holds scanned pictures, not text. Run it through OCR first, or paste the text.');
  return text;
}

export function linesOf(items) {
  const lines = [];
  for (const it of items) {
    if (!('str' in it)) continue;
    const y = it.transform[5];
    const size = Math.hypot(it.transform[2], it.transform[3]) || 10;
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - y) < size * 0.5) {
      const gap = it.transform[4] - last.right;
      if (it.str && gap > size * 0.15 && !/\s$/.test(last.text) && !/^\s/.test(it.str)) last.text += ' ';
      last.text += it.str;
      if (it.str) last.right = it.transform[4] + it.width;
    } else if (it.str.trim()) {
      lines.push({ y, size, text: it.str, left: it.transform[4], right: it.transform[4] + it.width });
    }
  }
  return lines;
}

/** PDF has no paragraphs, so infer them from the gaps between lines and from short last lines. */
export function joinParagraphs(pages) {
  const all = pages.flat();
  if (!all.length) return '';
  const gaps = [];
  for (const lines of pages) for (let i = 1; i < lines.length; i++) if (lines[i - 1].y > lines[i].y) gaps.push((lines[i - 1].y - lines[i].y) / lines[i].size);
  gaps.sort((a, b) => a - b);
  const normal = gaps[Math.floor(gaps.length * 0.3)] || 1.2;
  const rightEdge = Math.max(...all.map((l) => l.right));
  const out = [];
  let prev = null;
  for (const lines of pages) {
    lines.forEach((line, i) => {
      const text = line.text.replace(/\s+/g, ' ').trim();
      if (!text) return;
      const gap = i ? (prev.y - line.y) / line.size : normal;
      const shortEnd = prev && prev.right < rightEdge * 0.8 && /[.!?:।]["”’)]*$/.test(prev.text.trim());
      const newPara = !prev || gap > normal * 1.35 || gap < 0 || Math.abs(prev.size - line.size) > 1.5 || shortEnd;
      if (newPara) out.push(text);
      else if (/\p{Ll}-$/u.test(out[out.length - 1])) out[out.length - 1] = out[out.length - 1].slice(0, -1) + text;
      else out[out.length - 1] += ` ${text}`;
      prev = line;
    });
  }
  return out.join('\n');
}

/** Files from a drop, walking into folders. @returns {Promise<{file: File, path: string}[]>} */
export async function filesFromDrop(dataTransfer) {
  const entries = [...dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...dataTransfer.files].map((file) => ({ file, path: '' }));
  const out = [];
  const walk = async (entry, path) => {
    if (entry.isFile) {
      out.push({ file: await new Promise((ok, no) => entry.file(ok, no)), path });
    } else {
      const reader = entry.createReader();
      const here = path ? `${path}/${entry.name}` : entry.name;
      for (;;) {
        const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
        if (!batch.length) break;
        for (const child of batch) await walk(child, here);
      }
    }
  };
  for (const e of entries) await walk(e, '');
  return out;
}

export const filesFromInput = (list) =>
  [...list].map((file) => ({ file, path: (file.webkitRelativePath || '').split('/').slice(0, -1).join('/') }));
