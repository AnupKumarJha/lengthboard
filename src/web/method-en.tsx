// SPDX-License-Identifier: GPL-3.0-or-later
import { SimulationTable } from './components/SimulationTable.tsx';
import { LINKS, TRAINING_STUDY } from './sources.ts';

/** Same sections and same numbers as method-fr.tsx. Change both together. */
export function MethodEn() {
  return (
    <>
      <h1>Method and limits</h1>

      <h2>1. What this tool must not be used for</h2>
      <div class="notice-bar">
        <strong>Must not be used for</strong>
        <ul>
          <li>Diagnosing or treating an individual child.</li>
          <li>Children aged 60 months or older, or adults.</li>
          <li>Deciding the pay or dismissal of enumerators.</li>
          <li>Replacing a survey manager, or accepting or refusing a survey by its score.</li>
        </ul>
      </div>
      <p>
        No nutrition epidemiologist has reviewed this tool yet, and no field survey has used it. The referral
        reminder covers only arm circumference below 115 mm and recorded oedema among the rows that could be
        read. It cannot diagnose a child, and its silence does not mean a child is well. The{' '}
        <a href="./proof">Proof page</a> runs all 114 checks in your own browser.
      </p>

      <h2>2. What happens to values that cannot be used</h2>
      <p>
        A weight outside 0.5–60 kg, a height outside 35–150 cm, an arm reading outside 50–350 mm, a code such
        as 999 and anything that is not a number or a date count as missing. Each is listed with its row and
        what the cell said. When more than 5% of a column drops out this way (and at least three values), no
        result appears until you have looked. A column that mixes metres and centimetres, grams and kilograms,
        or millimetres and centimetres stops too, and only the rows concerned are converted. These limits are
        ours.
      </p>
      <p>
        When age is missing, a child is kept if it is 65–110 cm tall, as a stand-in for 6–59 months. Without
        an oedema column the tool says that children with oedema are not counted.
      </p>

      <h2>3. Units, age and WHO 2006 z-scores</h2>
      <p>
        Internal units are kg, cm and whole days (arm circumference is stored in mm and converted to cm only
        for arm-circumference-for-age). Ages in months convert to days with{' '}
        <code class="num">floor(months × 30.4375 + 0.5)</code>, as in WHO&apos;s <code>anthro</code> R
        package. Children aged 60.0 months or older receive no indices.
      </p>
      <p>
        Standing children under 731 days (and at least 9 months) have 0.7 cm added; lying children aged 731
        days or more have 0.7 cm subtracted. Scores use restricted LMS (
        <code class="num">z = ((y/M)^L − 1) / (S × L)</code>), with linear tails beyond ±3 SD for
        weight-for-age, weight-for-height, BMI-for-age and arm circumference (never for height-for-age).
        Scores round to two decimals with ties to even. The weight-for-height table can be chosen by age, by
        recorded position, at 87 cm or at 85 cm, and all choices are compared on one line.
      </p>

      <h2>4. Two sets of limits, and the severe cases one of them hides</h2>
      <p>
        <strong>Fixed limits (WHO rule):</strong> HAZ ±6, WAZ −6 to +5, WHZ ±5, BMI ±5.{' '}
        <strong>Survey-average limits (SMART rule):</strong> plain mean ± 3.0 z units, taken once before
        anything is left out. When the mean minus 3 is −3 or higher, the survey-average limits exclude every
        WHZ below −3. Oedema still counts as severe. Compare the counts under the fixed limits and look at the
        rows that were left out.
      </p>

      <h2>5. Plausibility checks with and without points</h2>
      <p>
        The ten checks follow the SMART Plausibility Check guide (October 2015, summary table p. 6; total 0–9
        excellent, 10–14 good, 15–24 acceptable, 25 or more problematic; hidden under 100 children). The
        WHO/UNICEF working group advises against judging a survey by a score (WHO Anthro Survey Analyser quick
        guide, annex, pp. 63–64). So the seven views without points stand beside it, and no survey is ever
        called acceptable or unacceptable as a yes or no.
      </p>

      <h2>6. Tonight, team by team, and what it misses</h2>
      <p>
        Up to six tests run for each team or cluster with at least 20 usable readings: too many children
        beyond the limits, spread too wide or too narrow, and uneven last digits in weight, height and arm
        circumference. Holm’s adjustment covers all tests of the evening. The count runs from the first day;
        beside it stands that evening alone, so that a team that has improved can be seen. Under 20 children
        you get the plain number of readings that end in 0 or 5, and no verdict.
      </p>
      <p>
        The table counts how often the affected team was marked first per 1,000 simulated evenings, with six
        teams and independent invented scores. Run <code>npm run simulate</code> to print it again.
      </p>
      <SimulationTable
        lang="en"
        words={{
          defect: 'Defect in one team (6 teams in all)',
          children: 'children',
          rows: [
            'Rounds 30% of heights to 0 or 5',
            'Rounds 50% of heights to 0 or 5',
            'Rounds all heights to 0 or 5',
            'Random error without rounding (SD 1 added to WHZ)',
          ],
        }}
      />
      <p>
        Without any added error, at least one team was marked first on 27 to 38 evenings per 1,000. Random
        scatter is mostly missed. That is what the blind slip is for: it mixes the children beyond the limits
        with a random tenth of the others, at least one per cluster where possible. Keep the key away from the
        team.
      </p>

      <h2>7. Rates and their ranges</h2>
      <p>
        Rates use Taylor linearisation for stratified cluster samples, as R <code>survey</code> does with{' '}
        <code>lonely.psu = &quot;adjust&quot;</code>. The 95% range uses the logit transform, so it cannot go
        below 0% or above 100%; the older linear range is available and labelled. Public-health levels follow
        de Onis et al. 2019, Table 1. The arm circumference limits of 115 mm and 125 mm apply at 6–59 months.
        Check the age and your national protocol.
      </p>

      <h2>8. The measuring-error experiment and its three marks</h2>
      <p>
        Moving the foot-piece adds invented random error to the heights and works out wasting again. The
        recorded survey is never changed. The number on the ruler is the standard deviation of that error.
      </p>
      <p>
        The marks at 0.06, 0.59 and 2.98 cm show what teams have done elsewhere. They are the smallest, the
        average and the largest error between observers (technical error of measurement, length or height)
        among 21 teams of trainees in Ethiopia, each measuring 16 children:{' '}
        <a href={TRAINING_STUDY.url} target="_blank" rel="noopener noreferrer">
          Moss et al. 2020, Table 2
        </a>
        . They say nothing about your teams. Only a repeat measurement can show the error of a team.
      </p>

      <h2>9. Offline use and privacy</h2>
      <p>
        Your file is read in this tab and nowhere else. No child leaves your device, and nothing is stored but
        your language and your choice of columns. That is also why closing the tab closes the survey. Before
        fieldwork, open the site once with a connection, switch the connection off and reload. Clearing the
        browser&apos;s storage removes the offline copy.
      </p>

      <h2>10. Source code and licence</h2>
      <p>
        Everything that runs here can be read, changed and passed on under GPL version 3:{' '}
        <a href={LINKS.source} target="_blank" rel="noopener noreferrer">
          source code
        </a>{' '}
        and{' '}
        <a href={LINKS.licence} target="_blank" rel="noopener noreferrer">
          licence text
        </a>
        .
      </p>
    </>
  );
}
