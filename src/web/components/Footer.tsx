// SPDX-License-Identifier: GPL-3.0-or-later
import { VERSION } from '../../core/index.ts';
import { dicts, type Lang } from '../../i18n/index.ts';
import { LINKS } from '../sources.ts';

/** The links open beside the page, because leaving it would close a survey that is open. */
export function Footer({ lang }: { lang: Lang }) {
  const t = dicts[lang].footer;
  return (
    <footer class="site-footer no-print">
      <p>{t.independent}</p>
      <p>
        Lengthboard {VERSION} · {t.licence}
      </p>
      {t.translationNote && <p>{t.translationNote}</p>}
      <ul class="footer-links" aria-label={t.linksLabel}>
        {(['source', 'licence', 'provenance', 'limits', 'wrongResult'] as const).map((k) => (
          <li key={k}>
            <a class="footer-link" href={LINKS[k]} target="_blank" rel="noopener noreferrer">
              {t.links[k]}
            </a>
          </li>
        ))}
      </ul>
    </footer>
  );
}
