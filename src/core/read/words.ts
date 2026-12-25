// SPDX-License-Identifier: GPL-3.0-or-later
/** Text and digits from any keyboard, brought to one form before anything is compared. */

/** Lower-case, accents stripped, punctuation turned into single spaces. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Converts Arabic-Indic, Extended Arabic-Indic and Devanagari digits to ASCII 0-9. */
export function normalizeDigits(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x0660 && code <= 0x0669) out += String(code - 0x0660);
    else if (code >= 0x06f0 && code <= 0x06f9) out += String(code - 0x06f0);
    else if (code >= 0x0966 && code <= 0x096f) out += String(code - 0x0966);
    else if (code === 0x066b) out += '.';
    else out += text[i];
  }
  return out;
}
