// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Method and limits page (/method): formulas, guards, Tonight detection table, offline note, and limits.
 */
import './styles/fonts.ts';
import './styles/board.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { type Lang, loadLang, saveLang } from './i18n/index.ts';

function MethodPage() {
  const [lang, setLang] = useState<Lang>(loadLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    saveLang(lang);
  }, [lang]);

  return (
    <div>
      <Header lang={lang} current="method" onToggleLang={() => setLang((l) => (l === 'en' ? 'fr' : 'en'))} />
      <main class="page-shell">
        <h1>{lang === 'fr' ? 'Méthode et limites' : 'Method and limits'}</h1>

        {lang === 'fr' && (
          <div class="notice-bar">
            <strong>Résumé en français</strong>
            <span>
              Lengthboard calcule les z-scores selon les normes OMS 2006 (méthode LMS restreinte), les dix
              contrôles de plausibilité SMART aux côtés de la vue sans score du groupe OMS/UNICEF, le suivi du
              soir par équipe avec ajustement de Holm, la prévalence ajustée aux grappes par linéarisation de
              Taylor (intervalles logit par défaut) et les tailles d&apos;échantillon du manuel ENA. Le texte
              détaillé ci-dessous est en anglais pour citer exactement les références et pages publiées. Une
              première visite en ligne est nécessaire pour que la copie hors ligne fonctionne ensuite sans
              réseau.
            </span>
          </div>
        )}

        <h2>1. Units, age and WHO 2006 z-scores</h2>
        <p>
          Internal units are kg, cm and whole days (arm circumference is stored in mm and converted to cm only
          for arm-circumference-for-age). Ages in months convert to days with{' '}
          <code class="num">floor(months × 30.4375 + 0.5)</code>, matching WHO&apos;s <code>anthro</code> R
          package. Children aged 60.0 months or older receive no indices.
        </p>
        <p>
          Standing children under 731 days (and at least 9 months) have 0.7 cm added; lying children aged 731
          days or more have 0.7 cm subtracted. Scores use restricted LMS (
          <code class="num">z = ((y/M)^L − 1) / (S × L)</code>), with linear tail extension beyond ±3 SD for
          weight-for-age, weight-for-height, BMI-for-age and arm circumference (never for height-for-age).
          Scores round to two decimals with ties to even. Weight-for-height table rules (<code>age</code>,{' '}
          <code>recorded</code>, <code>87 cm</code>, <code>85 cm</code>) are selectable and compared on one
          sensitivity line.
        </p>

        <h2>2. Two sets of limits and the severe-wasting blind spot</h2>
        <p>
          <strong>Fixed limits (WHO rule):</strong> HAZ ±6, WAZ −6 to +5, WHZ ±5, BMI ±5.{' '}
          <strong>Survey-average limits (SMART rule):</strong> plain mean ± 3.0 SD (one pass, before
          exclusions). When <code class="num">mean − width</code> is −3 or higher, survey-average limits
          remove every child below −3, forcing severe wasting to 0% by construction. Lengthboard detects this
          automatically and displays the fixed-limit count and rate beside the zero.
        </p>

        <h2>3. Plausibility checks with and without points</h2>
        <p>
          The ten checks follow the SMART Plausibility Check guide (October 2015, summary table p. 6; total
          0–9 excellent, 10–14 good, 15–24 acceptable, 25 or more problematic; hidden under 100 children).
          Because the WHO/UNICEF working group advises against judging a survey by a score (WHO Anthro Survey
          Analyser quick guide annex, pp. 63–64), the seven-item view without points stands beside it and no
          survey is ever labelled acceptable/unacceptable as a binary verdict.
        </p>

        <h2>4. Tonight per-team monitoring and what it misses</h2>
        <p>
          Each team or cluster with at least 20 children is screened with six tests (excess flags, wide SD
          &gt; 1.1, narrow SD &lt; 0.9, and digit preference scores &gt; 12 for weight, height and arm
          circumference), adjusted together with Holm&apos;s method. In simulation across 6 teams, one
          defective team is flagged as &ldquo;Look here first&rdquo; on:
        </p>
        <div
          class="table-scroll"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable table must be keyboard-focusable
          tabIndex={0}
        >
          <table class="data-table">
            <thead>
              <tr>
                <th>Defect in one team (6 teams total)</th>
                <th class="num-cell">20 children</th>
                <th class="num-cell">40 children</th>
                <th class="num-cell">80 children</th>
                <th class="num-cell">150 children</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Rounds 30% of heights to 0 or 5</td>
                <td class="num-cell num">7%</td>
                <td class="num-cell num">32%</td>
                <td class="num-cell num">78%</td>
                <td class="num-cell num">99%</td>
              </tr>
              <tr>
                <td>Rounds 50% of heights to 0 or 5</td>
                <td class="num-cell num">46%</td>
                <td class="num-cell num">89%</td>
                <td class="num-cell num">100%</td>
                <td class="num-cell num">100%</td>
              </tr>
              <tr>
                <td>Rounds all heights to 0 or 5</td>
                <td class="num-cell num">100%</td>
                <td class="num-cell num">100%</td>
                <td class="num-cell num">100%</td>
                <td class="num-cell num">100%</td>
              </tr>
              <tr>
                <td>Careless measuring (+1 z extra spread, no rounding)</td>
                <td class="num-cell num">2%</td>
                <td class="num-cell num">5%</td>
                <td class="num-cell num">14%</td>
                <td class="num-cell num">38%</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          Because careless measuring without digit heaping is mostly missed, Lengthboard generates a seeded
          blind re-measurement slip mixing every flagged child with at least 10% random children per cluster
          (following DHS Qualitative Research Studies 25, pp. 14–15).
        </p>

        <h2>5. Cluster-adjusted prevalence</h2>
        <p>
          Prevalence uses Taylor linearisation for stratified cluster ratio estimates (matching R{' '}
          <code>survey</code> with <code>lonely.psu = &quot;adjust&quot;</code>). Default 95% intervals use
          the logit transform so they cannot go below 0% or above 100%; the older linear interval is available
          on request and labelled clearly. Public-health severity words follow de Onis et al. 2019, Table 1.
          Arm circumference cut-offs (115 mm and 125 mm) follow the 2009 WHO/UNICEF joint statement; national
          protocols differ.
        </p>

        <h2>6. Offline use, privacy and misuse limits</h2>
        <p>
          One online visit stores every page, font and growth table in your browser&apos;s service worker
          cache; after that, the tool works with the network switched off. No file or child row leaves your
          device.
        </p>
        <div class="notice-bar">
          <strong>Must not be used for</strong>
          <span>
            Diagnosing or treating an individual child, assessing children aged 60 months or older or adults,
            deciding enumerator pay or dismissal, or replacing a survey manager. No nutrition epidemiologist
            has reviewed this tool yet. See the <a href="./proof">Proof page</a> for all 114 live checks.
          </span>
        </div>
      </main>
      <Footer lang={lang} />
    </div>
  );
}

const root = document.getElementById('app');
if (root) render(<MethodPage />, root);
