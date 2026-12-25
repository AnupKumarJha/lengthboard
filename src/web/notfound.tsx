// SPDX-License-Identifier: GPL-3.0-or-later
import './styles/fonts.ts';
import './styles/board.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { dicts, type Lang, loadLang, saveLang } from '../i18n/index.ts';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';

function NotFoundPage() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const t = dicts[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = dicts[lang].docTitle.notFound;
    saveLang(lang);
  }, [lang]);

  const marks = [400, 401, 402, 403, null, 405, 406];

  return (
    <div>
      <Header lang={lang} current="404" onToggleLang={() => setLang((l) => (l === 'en' ? 'fr' : 'en'))} />
      <main class="page-shell">
        <svg
          viewBox="0 0 360 120"
          style={{ display: 'block', width: '100%', maxWidth: '360px', height: 'auto', marginBlock: '24px' }}
          role="img"
          aria-label="Measuring board ruler with a missing graduation at 404"
        >
          <rect x={0} y={24} width={360} height={64} fill="var(--panel)" />
          <rect x={0} y={88} width={360} height={4} fill="var(--wood)" />
          {marks.map((m, i) => {
            const x = 30 + i * 50;
            if (m === null) {
              return (
                <text
                  key="gap"
                  x={x}
                  y={64}
                  text-anchor="middle"
                  font-size={26}
                  font-weight={600}
                  fill="var(--wood-dark)"
                  class="num"
                >
                  404
                </text>
              );
            }
            return (
              <g key={m}>
                <line x1={x} x2={x} y1={52} y2={88} stroke="var(--ink)" stroke-width={2} />
                <text
                  x={x}
                  y={44}
                  text-anchor="middle"
                  font-size={16}
                  font-weight={600}
                  fill="var(--ink)"
                  class="num"
                >
                  {m}
                </text>
              </g>
            );
          })}
        </svg>
        <h1>{t.notFound.title}</h1>
        <p style={{ marginBlockStart: '18px' }}>
          <a href="./" class="btn">
            {t.notFound.back}
          </a>
        </p>
      </main>
      <Footer lang={lang} />
    </div>
  );
}

const root = document.getElementById('app');
if (root) render(<NotFoundPage />, root);
