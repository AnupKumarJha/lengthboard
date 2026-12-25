// SPDX-License-Identifier: GPL-3.0-or-later
import type { Lang } from '../../i18n/index.ts';

/** Reads 1.6 and 1,6 alike, and 2 000 with a space. `NaN` for anything else: a number box must never drop a comma. */
export function readNumber(text: string): number {
  const s = text.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? Number(s) : Number.NaN;
}

interface NumberFieldProps {
  id: string;
  symbol: string;
  label: string;
  value: string;
  lang: Lang;
  onInput: (value: string) => void;
}

/**
 * A text box with a number keyboard. `type="number"` silently throws the comma away when the browser is English and the
 * page is French, which turned a design effect of 1,6 into 16.
 */
export function NumberField({ id, symbol, label, value, lang, onInput }: NumberFieldProps) {
  const shown = lang === 'fr' ? value.replace('.', ',') : value.replace(',', '.');
  const unread = value.trim() !== '' && Number.isNaN(readNumber(value));
  return (
    <div class="edge-row">
      <label class="edge-left" for={id}>
        {symbol}
      </label>
      <div class="edge-right">
        <div id={`${id}-label`} style={{ fontSize: '14px', color: 'var(--ink-2)' }}>
          {label}
        </div>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autocomplete="off"
          aria-describedby={`${id}-label`}
          aria-invalid={unread}
          value={shown}
          onInput={(e) => onInput(e.currentTarget.value)}
        />
      </div>
    </div>
  );
}
