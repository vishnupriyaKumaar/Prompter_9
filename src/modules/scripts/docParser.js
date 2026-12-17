// Reads text from legacy Word 97-2003 (.doc) files in the browser.
// Layout reference: [MS-DOC] FIB, CLX and piece table (PlcPcd).
import * as CFBModule from 'cfb';

const CFB = CFBModule.default?.read ? CFBModule.default : CFBModule;
const CP1252 = new TextDecoder('windows-1252');
const UTF16 = new TextDecoder('utf-16le');

export function parseDoc(buffer) {
  const container = CFB.read(new Uint8Array(buffer), { type: 'array' });
  const stream = (name) => {
    const entry = CFB.find(container, name);
    return entry ? Uint8Array.from(entry.content) : null;
  };
  const main = stream('WordDocument');
  if (!main) throw new Error('This .doc file has no Word text in it.');
  const fib = new DataView(main.buffer, main.byteOffset, main.byteLength);
  if (fib.getUint16(0, true) !== 0xa5ec) throw new Error('This .doc file is not a Word 97–2003 document.');
  const flags = fib.getUint16(0x0a, true);
  if (flags & 0x0100) throw new Error('This document is password-protected. Remove the password and upload it again.');
  const table = stream(flags & 0x0200 ? '1Table' : '0Table');
  if (!table) throw new Error('This .doc file is damaged.');
  const bodyLength = fib.getUint32(0x4c, true); // ccpText: main text only, no footnotes or headers
  const clxOffset = fib.getUint32(0x01a2, true);
  const clxLength = fib.getUint32(0x01a6, true);
  const view = new DataView(table.buffer, table.byteOffset, table.byteLength);

  let p = clxOffset;
  const end = clxOffset + clxLength;
  while (p < end && view.getUint8(p) === 0x01) p += 3 + view.getUint16(p + 1, true);
  if (p >= end || view.getUint8(p) !== 0x02) throw new Error('This .doc file is damaged.');
  const size = view.getUint32(p + 1, true);
  const base = p + 5;
  const count = (size - 4) / 12;

  let text = '';
  for (let i = 0; i < count; i++) {
    const from = view.getUint32(base + i * 4, true);
    const to = view.getUint32(base + (i + 1) * 4, true);
    const fc = view.getUint32(base + (count + 1) * 4 + i * 8 + 2, true);
    const compressed = (fc & 0x40000000) !== 0;
    const offset = compressed ? (fc & 0x3fffffff) >> 1 : fc & 0x3fffffff;
    const bytes = main.subarray(offset, offset + (to - from) * (compressed ? 1 : 2));
    text += (compressed ? CP1252 : UTF16).decode(bytes);
  }
  return cleanFieldCodes(text.slice(0, bodyLength));
}

function cleanFieldCodes(text) {
  return text
    .replace(/\x13[^\x13\x14\x15]*\x14/g, '') // field instructions, e.g. HYPERLINK "…"
    .replace(/\x13[^\x13\x15]*\x15/g, '')
    .replace(/\x15/g, '')
    .replace(/[\r\x07\x0c]/g, '\n')
    .replace(/\x0b/g, '\n')
    .replace(/\x1e/g, '-')
    .replace(/[\x00-\x08\x0e-\x1f]/g, '')
    .trim();
}
