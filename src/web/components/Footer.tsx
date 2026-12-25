// SPDX-License-Identifier: GPL-3.0-or-later
import { VERSION } from '../../core/index.ts';
import { dicts, type Lang } from '../../i18n/index.ts';

export function Footer({ lang }: { lang: Lang }) {
  const t = dicts[lang];
  return (
    <footer class="site-footer no-print">
      <p>{t.footer.independent}</p>
      <p>
        Lengthboard {VERSION} · {t.footer.licence}
      </p>
      {t.footer.translationNote && <p>{t.footer.translationNote}</p>}
    </footer>
  );
}
