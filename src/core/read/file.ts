// SPDX-License-Identifier: GPL-3.0-or-later
import { readCsv } from './csv.ts';
import { MAX_INPUT_BYTES, ReadError, type Sheet } from './sheet.ts';
import { readXlsx } from './xlsx.ts';

const startsWith = (bytes: Uint8Array, ...start: number[]) => start.every((b, i) => bytes[i] === b);

/** Reads any file a user may drop: looks at the first bytes, not at the name. Workbooks can give several sheets. */
export function readFile(bytes: Uint8Array, name = ''): Sheet[] {
  if (bytes.length > MAX_INPUT_BYTES) throw new ReadError('too-large');
  if (bytes.length === 0) throw new ReadError('empty');
  // The old Office container: an .xls file, or a workbook with a password.
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) throw new ReadError('old-or-locked');
  if (startsWith(bytes, 0x50, 0x4b)) return readXlsx(bytes);
  if (startsWith(bytes, 0x25, 0x50, 0x44, 0x46)) throw new ReadError('not-a-table');
  return [readCsv(bytes, name)];
}
