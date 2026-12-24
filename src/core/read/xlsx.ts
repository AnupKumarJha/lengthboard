// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Excel workbooks (.xlsx, .xlsm). Reads only what a survey needs: sheet names, text, numbers and dates. The parts of the
 * format used here are described in ECMA-376, part 1, chapter 18.
 */
import { strFromU8, unzipSync } from 'fflate';
import {
  MAX_GRID_CELLS,
  MAX_GRID_COLUMNS,
  MAX_GRID_ROWS,
  MAX_INPUT_BYTES,
  ReadError,
  type Sheet,
  withoutTrailingBlanks,
} from './sheet.ts';

/** A workbook that unpacks to more than this would freeze a phone. */
const LARGEST = 64 * 1024 * 1024;
/** The last row and column Excel allows. A file that claims more is damaged. */
const MOST_ROWS = 1_048_576;
const MOST_COLUMNS = 16_384;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) => {
      if (code[0] !== '#') return ENTITIES[code] ?? whole;
      const point =
        code[1] === 'x' || code[1] === 'X' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .replace(/_x([0-9A-F]{4})_/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

/** Some programs write `<x:row>` instead of `<row>`. Removing the prefix leaves one form to read. */
const withoutPrefixes = (xml: string): string => xml.replace(/<(\/?)\w+:/g, '<$1');

const attribute = (tag: string, name: string): string | null => {
  const found = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return found ? decodeEntities(found[1] ?? found[2] ?? '') : null;
};

/** The text of a cell or shared string: all `<t>` parts, without the reading aids Japanese files carry in `<rPh>`. */
function textOf(xml: string): string {
  let out = '';
  for (const m of xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g))
    out += m[1];
  return decodeEntities(out);
}

/** Built-in number formats that show a date. Times of day alone (18 to 21, 45 to 47) are left out. */
const isBuiltInDate = (id: number) =>
  (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58);

function isDateFormat(code: string): boolean {
  const bare = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '').toLowerCase();
  return /[dy]/.test(bare) || /mmm/.test(bare);
}

/** For each cell style, whether it shows a date. */
function dateStyles(xml: string | null): boolean[] {
  if (xml === null) return [];
  const custom = new Map<number, boolean>();
  for (const m of xml.matchAll(/<numFmt\s([^>]*)>/g))
    custom.set(
      Number(attribute(m[1] as string, 'numFmtId')),
      isDateFormat(attribute(m[1] as string, 'formatCode') ?? ''),
    );
  const formats = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? '';
  return [...formats.matchAll(/<xf\s([^>]*)>/g)].map((m) => {
    const id = Number(attribute(m[1] as string, 'numFmtId') ?? 0);
    return custom.get(id) ?? isBuiltInDate(id);
  });
}

/** An Excel day number as YYYY-MM-DD. Day 60 is the 29 February 1900 that never was, kept by Excel on purpose. */
export function serialToDate(serial: number, from1904 = false): string | null {
  const day = Math.floor(serial) + (from1904 ? 1462 : 0);
  if (!(day >= 1 && day < 2_958_466) || day === 60) return null;
  const date = new Date(Date.UTC(1899, 11, day < 60 ? 31 : 30) + day * 86_400_000);
  return date.toISOString().slice(0, 10);
}

/** "BC12" to column 54, row 12. */
function position(ref: string): { column: number; row: number } | null {
  const found = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref);
  if (!found) return null;
  let column = 0;
  for (const letter of found[1] as string) column = column * 26 + letter.charCodeAt(0) - 64;
  const row = Number(found[2]);
  return column <= MOST_COLUMNS && row >= 1 && row <= MOST_ROWS ? { column: column - 1, row } : null;
}

interface Book {
  budget: number;
  strings: string[];
  dates: boolean[];
  from1904: boolean;
}

function cellText(attributes: string, body: string, book: Book): string {
  const type = attribute(attributes, 't') ?? 'n';
  if (type === 'inlineStr') return textOf(body);
  const value = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body)?.[1];
  if (value === undefined || type === 'e') return '';
  if (type === 's') return book.strings[Number(value)] ?? '';
  if (type === 'b') return value.trim() === '1' ? 'TRUE' : 'FALSE';
  if (type === 'str') return decodeEntities(value);
  // A date written as text by the program that made the file.
  if (type === 'd') return value.slice(0, 10);
  const number = Number(value);
  if (!Number.isFinite(number) || value.trim() === '') return '';
  const style = Number(attribute(attributes, 's') ?? -1);
  if (book.dates[style] && number >= 1) return serialToDate(number, book.from1904) ?? '';
  // 7.2999999999999998 in the file is the 7.3 somebody typed; the shortest text for the same double says so.
  return String(number);
}

function readSheet(xml: string, name: string, book: Book): Sheet {
  const rows: string[][] = [];
  const cell = (row: number, column: number, text: string) => {
    if (row > MAX_GRID_ROWS || column >= MAX_GRID_COLUMNS) throw new ReadError('too-large');
    while (rows.length < row) rows.push([]);
    const cells = rows[row - 1] as string[];
    book.budget -= Math.max(1, column + 1 - cells.length);
    if (book.budget < 0) throw new ReadError('too-large');
    while (cells.length <= column) cells.push('');
    cells[column] = text;
  };
  let row = 0;
  for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const last = row;
    row = Number(attribute(r[1] as string, 'r') ?? row + 1);
    if (!Number.isInteger(row) || row <= last || row > MOST_ROWS) throw new ReadError('damaged');
    let column = -1;
    for (const c of (r[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attributes = c[1] as string;
      const ref = attribute(attributes, 'r');
      const pos = ref === null ? null : position(ref);
      if (ref !== null && (!pos || pos.row !== row || pos.column <= column)) throw new ReadError('damaged');
      column = pos?.column ?? column + 1;
      const text = cellText(attributes, c[2] ?? '', book);
      if (text !== '') cell(row, column, text);
    }
  }
  let merged = false;
  for (const m of xml.matchAll(/<mergeCell\s([^>]*)>/g)) {
    const [from, to] = (attribute(m[1] as string, 'ref') ?? '').split(':').map(position);
    if (!from || !to || from.row > rows.length) continue;
    merged = true;
    const text = rows[from.row - 1]?.[from.column] ?? '';
    if (text === '') continue;
    if ((Math.min(to.row, rows.length) - from.row + 1) * (to.column - from.column + 1) > book.budget)
      throw new ReadError('too-large');
    // Never beyond the rows that exist, so that a merge over a whole column does not invent rows.
    for (let y = from.row; y <= Math.min(to.row, rows.length); y++)
      for (let x = from.column; x <= to.column; x++) cell(y, x, text);
  }
  return { name, rows: withoutTrailingBlanks(rows), firstRow: 1, merged };
}

/** Follows a path in a relationship file, which may start at the package root or at the folder of the part. */
const resolve = (target: string): string => (target.startsWith('/') ? target.slice(1) : `xl/${target}`);

/** All sheets that hold anything: visible ones first, in the order of the workbook. */
export function readXlsx(bytes: Uint8Array): Sheet[] {
  if (bytes.length > MAX_INPUT_BYTES) throw new ReadError('too-large');
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (
          !/^\/?xl\/(workbook|styles|sharedStrings|worksheets\/|_rels\/workbook).*\.(xml|rels)$/i.test(name)
        )
          return false;
        if (!Number.isSafeInteger(originalSize) || originalSize < 0) throw new ReadError('damaged');
        size += originalSize;
        if (size > LARGEST) throw new ReadError('too-large');
        return true;
      },
    });
  } catch (e) {
    throw e instanceof ReadError ? e : new ReadError('damaged');
  }
  const part = (path: string): string | null => {
    const found = files[path] ?? files[`/${path}`];
    try {
      return found ? withoutPrefixes(strFromU8(found)) : null;
    } catch {
      throw new ReadError('damaged');
    }
  };
  const workbook = part('xl/workbook.xml');
  if (workbook === null) throw new ReadError('not-a-table');

  const targets = new Map<string, string>();
  for (const m of (part('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<Relationship\s([^>]*)>/g))
    targets.set(attribute(m[1] as string, 'Id') ?? '', resolve(attribute(m[1] as string, 'Target') ?? ''));
  const book: Book = {
    budget: MAX_GRID_CELLS,
    strings: [
      ...(part('xl/sharedStrings.xml') ?? '').matchAll(/<si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/si>)/g),
    ].map((m) => textOf(m[1] ?? '')),
    dates: dateStyles(part('xl/styles.xml')),
    from1904: /^(1|true)$/.test(
      attribute(/<workbookPr\s([^>]*)>/.exec(workbook)?.[1] ?? '', 'date1904') ?? '',
    ),
  };

  const sheets: Sheet[] = [];
  const loaded = new Set<string>();
  [...workbook.matchAll(/<sheet\s([^>]*)>/g)].forEach((m, i) => {
    const attributes = m[1] as string;
    const path = targets.get(attribute(attributes, 'id') ?? '') ?? 'xl/worksheets/sheet' + (i + 1) + '.xml';
    if (loaded.has(path)) throw new ReadError('damaged');
    loaded.add(path);
    const xml = part(path);
    if (xml === null || !/<\/worksheet\s*>/.test(xml)) throw new ReadError('damaged');
    const sheet = readSheet(xml, attribute(attributes, 'name') ?? `${i + 1}`, book);
    if (sheet.rows.length > 0)
      sheets.push({ ...sheet, hidden: (attribute(attributes, 'state') ?? 'visible') !== 'visible' });
  });
  if (sheets.length === 0) throw new ReadError('empty');
  return sheets.sort((a, b) => Number(a.hidden) - Number(b.hidden));
}
