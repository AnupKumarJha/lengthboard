// SPDX-License-Identifier: GPL-3.0-or-later
/** Method and limits page (/method): what the tool must not be used for, then formulas, guards and Tonight's hit rate. */
import './styles/fonts.ts';
import './styles/board.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { dicts, type Lang, loadLang, saveLang } from '../i18n/index.ts';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { MethodEn } from './method-en.tsx';
import { MethodFr } from './method-fr.tsx';

function MethodPage() {
  const [lang, setLang] = useState<Lang>(loadLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = dicts[lang].docTitle.method;
    saveLang(lang);
  }, [lang]);

  return (
    <div>
      <Header lang={lang} current="method" onToggleLang={() => setLang((l) => (l === 'en' ? 'fr' : 'en'))} />
      <main class="page-shell">{lang === 'fr' ? <MethodFr /> : <MethodEn />}</main>
      <Footer lang={lang} />
    </div>
  );
}

const root = document.getElementById('app');
if (root) render(<MethodPage />, root);
