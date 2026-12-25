// SPDX-License-Identifier: GPL-3.0-or-later
import { dicts, type Lang } from '../../i18n/index.ts';

interface HeaderProps {
  lang: Lang;
  onToggleLang: () => void;
  current: 'tool' | 'planner' | 'method' | 'proof' | '404';
  onOpenSurvey?: () => void;
  /** A user's own file is open: other pages go to a new tab, so that the file is not lost. */
  keepTab?: boolean;
}

function NewTab({ label }: { label: string }) {
  return (
    <>
      <svg class="new-tab" width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
        <path d="M1 3v7h7M4 1h6v6M10 1 5 6" fill="none" stroke="currentColor" stroke-width="1.4" />
      </svg>
      <span class="sr-only"> ({label})</span>
    </>
  );
}

export function Header({ lang, onToggleLang, current, onOpenSurvey, keepTab = false }: HeaderProps) {
  const t = dicts[lang];
  const elsewhere = keepTab ? { target: '_blank', rel: 'noopener', title: t.newTab } : {};
  const home = keepTab ? '#ruler' : './';
  return (
    <header class="site-header no-print">
      <div class="brand-group">
        <a href={home} class="wordmark">
          <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
            <rect
              x="1"
              y="1"
              width="30"
              height="30"
              rx="2"
              fill="#FFFFFF"
              stroke="#16181A"
              stroke-width="2"
            />
            <rect x="4" y="5" width="16" height="22" fill="#F3F4F5" />
            <line x1="20" y1="5" x2="20" y2="27" stroke="#16181A" stroke-width="2" />
            <line x1="7" y1="8" x2="20" y2="8" stroke="#16181A" stroke-width="2.4" />
            <line x1="12" y1="12" x2="20" y2="12" stroke="#16181A" stroke-width="1.6" />
            <line x1="10" y1="16" x2="20" y2="16" stroke="#16181A" stroke-width="2" />
            <line x1="12" y1="20" x2="20" y2="20" stroke="#16181A" stroke-width="1.6" />
            <line x1="7" y1="24" x2="20" y2="24" stroke="#16181A" stroke-width="2.4" />
            <rect x="20" y="9" width="8" height="14" rx="1" fill="#B9782F" />
          </svg>
          <span>{t.brand}</span>
        </a>
        <nav class="top-nav" aria-label="Pages">
          <a href={home} aria-current={current === 'tool' ? 'page' : undefined}>
            {t.pages.tool}
          </a>
          <a href="./planner" {...elsewhere} aria-current={current === 'planner' ? 'page' : undefined}>
            {t.pages.planner}
            {keepTab && <NewTab label={t.newTab} />}
          </a>
          <a href="./method" {...elsewhere} aria-current={current === 'method' ? 'page' : undefined}>
            {t.pages.method}
            {keepTab && <NewTab label={t.newTab} />}
          </a>
          <a href="./proof" {...elsewhere} aria-current={current === 'proof' ? 'page' : undefined}>
            {t.pages.proof}
            {keepTab && <NewTab label={t.newTab} />}
          </a>
        </nav>
      </div>
      <div class="header-actions">
        <button type="button" class="btn btn-ghost" onClick={onToggleLang} aria-label={t.switchLangLabel}>
          {t.switchLang}
        </button>
        {onOpenSurvey && (
          <button type="button" class="btn" onClick={onOpenSurvey}>
            {t.openSurvey}
          </button>
        )}
      </div>
    </header>
  );
}
