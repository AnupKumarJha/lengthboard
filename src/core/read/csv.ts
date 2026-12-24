// SPDX-License-Identifier: GPL-3.0-or-later
/** Comma, semicolon, tab or bar separated text, in any encoding Excel writes, also pasted cells. */
import {
  MAX_GRID_CELLS,
  MAX_GRID_COLUMNS,
  MAX_GRID_ROWS,
  MAX_INPUT_BYTES,
  ReadError,
  type Sheet,
  withoutTrailingBlanks,
} from './sheet.ts';

/** In order of preference when two separators fit equally well. */
const SEPARATORS = ['\t', ';', ',', '|'] as const;
const LOOK_AT = 20;

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    // The decoder also removes a UTF-8 byte-order mark.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Splits text into rows and cells (RFC 4180): quotes may hold separators, line breaks and doubled quotes. */
function split(text: string, separator: string, mostRows = Number.POSITIVE_INFINITY): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cells = 0;
  let i = 0;
  const end = text.length;
  while (i < end && rows.length < mostRows) {
    if (rows.length >= MAX_GRID_ROWS || row.length >= MAX_GRID_COLUMNS || ++cells > MAX_GRID_CELLS)
      throw new ReadError('too-large');
    let cell = '';
    if (text[i] === '"') {
      i++;
      for (;;) {
        const close = text.indexOf('"', i);
        if (close < 0) {
          // Separator detection also tries wrong delimiters. Reject only on the final parse.
          if (!Number.isFinite(mostRows)) throw new ReadError('damaged');
          cell += text.slice(i);
          i = end;
          break;
        }
        cell += text.slice(i, close);
        i = close + 1;
        if (text[i] !== '"') break;
        cell += '"';
        i++;
      }
    }
    const from = i;
    while (i < end && text[i] !== separator && text[i] !== '\n' && text[i] !== '\r') i++;
    row.push(cell + text.slice(from, i));
    if (text[i] === separator && i < end) {
      i++;
      // A separator at the very end of the text opens one more, empty cell.
      if (i === end) row.push('');
      continue;
    }
    if (text[i] === '\r' && text[i + 1] === '\n') i++;
    i++;
    rows.push(row);
    row = [];
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

/** The separator that gives the most lines the same number of cells, two or more. */
function findSeparator(text: string): string | null {
  let best: { separator: string; lines: number; cells: number } | null = null;
  for (const separator of SEPARATORS) {
    const seen = new Map<number, number>();
    for (const row of split(text, separator, LOOK_AT))
      if (row.length >= 2) seen.set(row.length, (seen.get(row.length) ?? 0) + 1);
    for (const [cells, lines] of seen) {
      // Three columns are the least a survey can do with; two are only believed when nothing better fits.
      const better =
        !best || (cells >= 3 && best.cells < 3) || (cells >= 3 === best.cells >= 3 && lines > best.lines);
      if (better) best = { separator, lines, cells };
    }
  }
  return best?.separator ?? null;
}

export function readText(text: string, name = ''): Sheet {
  if (text.length > MAX_INPUT_BYTES) throw new ReadError('too-large');
  if (text.trim() === '') throw new ReadError('empty');
  // Control characters mean this is some other kind of file with a wrong name.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: finding them is the point
  if (/[\u0000-\u0008\u000e-\u001f]/.test(text)) throw new ReadError('not-a-table');
  const separator = findSeparator(text);
  if (separator === null) throw new ReadError('not-a-table');
  return { name, rows: withoutTrailingBlanks(split(text, separator)), firstRow: 1, merged: false };
}

export function readCsv(bytes: Uint8Array, name = ''): Sheet {
  if (bytes.length > MAX_INPUT_BYTES) throw new ReadError('too-large');
  if (bytes.length === 0) throw new ReadError('empty');
  return readText(decode(bytes), name);
}
