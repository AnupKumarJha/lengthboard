// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Full-height sheet for opening a CSV/XLSX file, pasting cells, loading examples,
 * mapping columns, resolving guards (G01-G18), and previewing the first child in words.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  ALL_FIELDS,
  applyRepair,
  detectSexCodes,
  type Field,
  type GuardHit,
  guessMapping,
  MAX_INPUT_BYTES,
  type Mapping,
  openSheet,
  ReadError,
  readFile,
  readText,
  type Sheet,
  sha256Hex,
} from '../../core/index.ts';
import { dicts, fmt, fmtNum, type Lang } from '../../i18n/index.ts';

export interface LoadedSurvey {
  name: string;
  fingerprint: string;
  sheet: Sheet;
  mapping: Mapping;
  isKabulDefault?: boolean;
  repairsLog: string[];
}

interface OpenSurveySheetProps {
  lang: Lang;
  initialFile?: { name: string; bytes: Uint8Array } | null;
  onLoad: (loaded: LoadedSurvey) => void;
  onLoadExample: (which: 'kabul' | 'districtG' | 'twoDistricts') => void;
  onClose: () => void;
}

const STORAGE_PREFIX = 'lengthboard.map.';

function headerHash(headers: readonly string[]): string {
  return sha256Hex(new TextEncoder().encode(headers.map((h) => h.trim().toLowerCase()).join('\u001f'))).slice(
    0,
    16,
  );
}

function loadSavedMapping(headers: readonly string[]): Partial<Mapping> | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + headerHash(headers));
    return raw ? (JSON.parse(raw) as Partial<Mapping>) : null;
  } catch {
    return null;
  }
}

function saveMapping(mapping: Mapping): void {
  try {
    localStorage.setItem(
      STORAGE_PREFIX + headerHash(mapping.headers),
      JSON.stringify({
        columns: mapping.columns,
      }),
    );
  } catch {
    // ignore storage errors
  }
}

function forgetSavedMappings(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    // ignore
  }
}

export function guardText(g: GuardHit, lang: Lang): string {
  const m = dicts[lang].mapping.guards;
  const formattedFacts: Record<string, string | number> = { ...g.facts, count: g.count };
  for (const k of ['median', 'medianKg', 'medianCm', 'medianMonths', 'percent']) {
    const v = g.facts[k];
    if (typeof v === 'number') formattedFacts[k] = fmtNum(v, lang, Number.isInteger(v) ? 0 : 1);
  }
  if (g.id === 'G05a' && Number(g.facts.codes) > 2)
    return lang === 'fr'
      ? 'Plus de deux codes pour le sexe. Vérifiez la colonne et corrigez les codes dans le fichier.'
      : 'More than two sex codes. Check the column and correct the codes in the file.';
  if (g.id === 'G05a' && g.facts.codes === 1)
    return lang === 'fr'
      ? `Que signifie le code « ${g.facts.a} » ?`
      : `What does the code “${g.facts.a}” mean?`;
  if (g.facts.reason === 'no-eligible')
    return lang === 'fr'
      ? 'Aucun enfant admissible. Vérifiez les âges et les colonnes.'
      : 'No eligible children. Check ages and column choices.';
  if (g.facts.reason === 'oedema-code')
    return lang === 'fr'
      ? 'Codes d’œdème inconnus. Utilisez oui ou non.'
      : 'Unknown oedema codes. Use yes or no.';
  if (g.id === 'G04' && g.level === 'note')
    return fmt(
      lang === 'fr'
        ? 'Périmètre brachial lu en {unit} et affiché en mm.'
        : 'Arm circumference read in {unit} and reported in mm.',
      formattedFacts,
    );
  if (g.facts.kind === 'single-age-gaps')
    return fmt(
      lang === 'fr'
        ? 'Écart de plus d’un mois pour {count} lignes.'
        : 'Dates and ages differ by more than a month in {count} rows.',
      formattedFacts,
    );
  if (g.facts.reason === 'incomplete-design')
    return lang === 'fr'
      ? 'Identifiant de grappe ou de strate manquant. Vérifiez les lignes indiquées.'
      : 'Missing cluster or stratum. Check the listed rows.';
  if (g.id === 'G02') {
    if (g.facts.kind === 'metres') return fmt(m.G02metres, formattedFacts);
    if (g.facts.kind === 'millimetres') return fmt(m.G02mm, formattedFacts);
    return fmt(m.G02mixed, formattedFacts);
  }
  if (g.id === 'G03') {
    return g.facts.kind === 'grams' ? fmt(m.G03grams, formattedFacts) : fmt(m.G03swapped, formattedFacts);
  }
  if (g.id === 'G06') {
    return g.facts.kind === 'years' ? fmt(m.G06years, formattedFacts) : fmt(m.G06days, formattedFacts);
  }
  if (g.id === 'G07') {
    if (g.facts.kind === 'mixed-formats') return m.G07mixed;
    if (g.facts.kind === 'ambiguous') return fmt(m.G07ambig, formattedFacts);
    if (g.facts.kind === 'serials') return m.G07serial;
    return fmt(m.G07gap, formattedFacts);
  }
  if (g.id === 'G18') {
    return g.facts.reason === 'too-many-rows'
      ? fmt(m.G18rows, formattedFacts)
      : fmt(m.G18weight, formattedFacts);
  }
  const key = g.id as keyof typeof m;
  const tpl = m[key];
  return tpl ? fmt(tpl, formattedFacts) : g.id;
}

export function OpenSurveySheet({ lang, initialFile, onLoad, onLoadExample, onClose }: OpenSurveySheetProps) {
  const t = dicts[lang];
  const [paste, setPaste] = useState('');
  const [readErr, setReadErr] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [fingerprint, setFingerprint] = useState('');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [activeSheet, setActiveSheet] = useState<Sheet | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [guessedCols, setGuessedCols] = useState<Partial<Record<Field, number>>>({});
  const [repairsLog, setRepairsLog] = useState<string[]>([]);
  const [forgotMsg, setForgotMsg] = useState(false);

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  useEffect(() => {
    if (activeSheet) {
      dialog.current?.querySelector('button')?.focus();
      dialog.current?.scrollTo(0, 0);
    }
  }, [activeSheet]);

  const pickSheet = (sheet: Sheet) => {
    setActiveSheet(sheet);
    const guessed = guessMapping(sheet);
    setGuessedCols({ ...guessed.columns });
    const saved = loadSavedMapping(guessed.headers);
    // Recheck units and codes on every file. Mixed-unit repairs apply to specific rows only.
    const columns = { ...(saved?.columns ?? guessed.columns) };
    delete columns.weighting;
    setMapping({
      ...guessed,
      columns,
      sexCodes: columns.sex === guessed.columns.sex ? guessed.sexCodes : {},
    });
    setRepairsLog([]);
  };

  const ingestBytes = (name: string, bytes: Uint8Array) => {
    setReadErr(null);
    setSheets([]);
    setActiveSheet(null);
    setMapping(null);
    try {
      const list = readFile(bytes, name);
      setFileName(name);
      setFingerprint(sha256Hex(bytes));
      setSheets(list);
      if (list.length === 1 && list[0]) pickSheet(list[0]);
      else setActiveSheet(null);
    } catch (e) {
      if (e instanceof ReadError) setReadErr(t.mapping.readErrors[e.problem]);
      else setReadErr(t.mapping.readErrors['not-a-table']);
    }
  };

  useEffect(() => {
    if (initialFile) ingestBytes(initialFile.name, initialFile.bytes);
  }, [initialFile]);

  const opened = useMemo(() => {
    if (!activeSheet || !mapping) return null;
    return openSheet(activeSheet, mapping);
  }, [activeSheet, mapping]);

  const stops = opened?.guards.filter((g) => g.level === 'stop') ?? [];
  const notes = opened?.guards.filter((g) => g.level === 'note') ?? [];

  const handleFieldChange = (colIndex: number, newField: Field | '') => {
    if (!mapping) return;
    const nextCols: Partial<Record<Field, number>> = { ...mapping.columns };
    for (const f of ALL_FIELDS) {
      if (nextCols[f] === colIndex) delete nextCols[f];
    }
    if (newField !== '') nextCols[newField] = colIndex;
    setMapping({
      ...mapping,
      columns: nextCols,
      scale: {},
      scaleRows: undefined,
      coarseAges: false,
      confirmed: [],
      leaveOutRows: [],
      sexCodes:
        nextCols.sex === mapping.columns.sex
          ? mapping.sexCodes
          : activeSheet
            ? detectSexCodes(activeSheet, mapping.dataStartRow, nextCols.sex)
            : {},
      dateOrder: null,
    });
    setRepairsLog([]);
  };

  const doRepair = (g: GuardHit, answer?: string, label?: string) => {
    if (!mapping || !g.repair) return;
    setMapping(applyRepair(mapping, g.repair, answer));
    setRepairsLog((prev) => [...prev, `${g.id}: ${label ?? answer ?? g.repair?.kind ?? 'repaired'}`]);
  };

  const confirmGuard = (id: 'G05b' | 'G13' | 'G17', label: string) => {
    if (!mapping) return;
    setMapping(applyRepair(mapping, { kind: 'confirm', id }));
    setRepairsLog((prev) => [
      ...prev,
      `${id}: ${lang === 'fr' ? 'confirmation' : 'user confirmed'} (${label})`,
    ]);
  };

  const firstChildLine = useMemo(() => {
    const c = opened?.children[0];
    if (!c) return null;
    return fmt(t.mapping.firstChild, {
      r: c.row,
      sex: c.sex === 'boy' ? t.mapping.boy : t.mapping.girl,
      age: c.months !== null ? fmt(t.mapping.months, { m: fmtNum(c.months, lang, 1) }) : t.mapping.unknownAge,
      kg: c.kg !== null ? `${fmtNum(c.kg, lang, 1)} kg` : '—',
      cm: c.cm !== null ? `${fmtNum(c.cm, lang, 1)} cm` : '—',
      muac: c.muacMm !== null ? `, ${lang === 'fr' ? 'PB' : 'arm'} ${Math.round(c.muacMm)} mm` : '',
    });
  }, [opened, t, lang]);

  return (
    <dialog ref={dialog} class="sheet-backdrop" onCancel={onClose} aria-label={t.openSheet.title}>
      <div class="sheet-inner">
        <div class="sheet-head">
          <h1 style={{ fontFamily: 'var(--font-ruler)', fontSize: '28px', margin: 0 }}>
            {activeSheet ? t.mapping.title : t.openSheet.title}
          </h1>
          <button type="button" class="btn btn-secondary" onClick={onClose}>
            {t.close}
          </button>
        </div>

        <p style={{ color: 'var(--ink-2)', marginBlockStart: 0 }}>{t.openSheet.stay}</p>

        {readErr && (
          <div class="notice-bar" role="alert">
            <strong>! {readErr}</strong>
          </div>
        )}

        {!activeSheet && sheets.length > 1 && (
          <div style={{ marginBlock: '16px' }}>
            <p>
              <strong>{t.openSheet.sheetsTitle}</strong>
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {sheets.map((s) => (
                <button key={s.name} type="button" class="btn btn-secondary" onClick={() => pickSheet(s)}>
                  {s.name} ({s.rows.length})
                </button>
              ))}
            </div>
          </div>
        )}

        {!activeSheet && (
          <div>
            <div style={{ marginBlock: '18px' }}>
              <label class="btn" style={{ display: 'inline-flex', cursor: 'pointer' }}>
                <span>{t.openSheet.choose}</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.xlsx,.xlsm"
                  class="sr-only"
                  onChange={async (e) => {
                    const file = (e.currentTarget as HTMLInputElement).files?.[0];
                    if (!file) return;
                    e.currentTarget.value = '';
                    try {
                      ingestBytes(
                        file.name,
                        new Uint8Array(await file.slice(0, MAX_INPUT_BYTES + 1).arrayBuffer()),
                      );
                    } catch {
                      setReadErr(t.mapping.readErrors.damaged);
                    }
                  }}
                />
              </label>
            </div>

            <div style={{ marginBlock: '18px' }}>
              <label for="paste-area" style={{ display: 'block', fontWeight: 600, marginBlockEnd: '6px' }}>
                {t.openSheet.pasteLabel}
              </label>
              <textarea
                id="paste-area"
                rows={5}
                style={{ width: '100%' }}
                placeholder={t.openSheet.pastePlaceholder}
                value={paste}
                onInput={(e) => setPaste((e.currentTarget as HTMLTextAreaElement).value)}
              />
              <div style={{ marginBlockStart: '8px' }}>
                <button
                  type="button"
                  class="btn btn-secondary"
                  disabled={!paste.trim()}
                  onClick={() => {
                    setReadErr(null);
                    try {
                      const s = readText(paste, 'pasted.tsv');
                      setFileName('pasted.tsv');
                      setFingerprint(sha256Hex(new TextEncoder().encode(paste)));
                      setSheets([s]);
                      pickSheet(s);
                    } catch (e) {
                      if (e instanceof ReadError) setReadErr(t.mapping.readErrors[e.problem]);
                      else setReadErr(t.mapping.readErrors['not-a-table']);
                    }
                  }}
                >
                  {t.openSheet.pasteAction}
                </button>
              </div>
            </div>

            <div style={{ marginBlock: '24px' }}>
              <h2 style={{ fontFamily: 'var(--font-ruler)', fontSize: '21px', marginBlock: '0 10px' }}>
                {t.openSheet.examples}
              </h2>
              <div
                style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'flex-start' }}
              >
                <button
                  type="button"
                  class="btn btn-secondary"
                  onClick={() => {
                    onLoadExample('kabul');
                    onClose();
                  }}
                >
                  {t.openSheet.exKabul}
                </button>
                <button
                  type="button"
                  class="btn btn-secondary"
                  onClick={() => {
                    onLoadExample('districtG');
                    onClose();
                  }}
                >
                  {t.openSheet.exDistrictG}
                </button>
                <button
                  type="button"
                  class="btn btn-secondary"
                  onClick={() => {
                    onLoadExample('twoDistricts');
                    onClose();
                  }}
                >
                  {t.openSheet.exTwoDistricts}
                </button>
              </div>
            </div>

            <p style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlockStart: '24px' }}>
              {t.openSheet.remembered}{' '}
              <button
                type="button"
                class="btn btn-ghost btn-small"
                onClick={() => {
                  forgetSavedMappings();
                  setForgotMsg(true);
                }}
              >
                {t.openSheet.forget}
              </button>
              {forgotMsg && <span> — OK</span>}
            </p>
          </div>
        )}

        {activeSheet && mapping && opened && (
          <div>
            {stops.length > 0 && (
              <section id="guards-stop-box" aria-live="polite" style={{ marginBlockEnd: '18px' }}>
                <h2 style={{ fontFamily: 'var(--font-ruler)', fontSize: '22px', marginBlock: '0 8px' }}>
                  {stops.length === 1
                    ? lang === 'fr'
                      ? '1 point à régler avant tout résultat'
                      : '1 thing to settle before any result'
                    : fmt(t.mapping.stopTitle, { n: stops.length })}
                </h2>
                {stops.map((g, idx) => (
                  <div key={`${g.id}-${idx}`} class="notice-bar" role="alert">
                    <strong>
                      ! {g.id} — {guardText(g, lang)}
                    </strong>
                    {g.rows.length > 0 && (
                      <div style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlock: '4px' }}>
                        {fmt(t.tonight.illRows, { rows: g.rows.slice(0, 12).join(', ') })}
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBlockStart: '8px' }}>
                      {g.id === 'G01' && mapping.headerRow < 0 && (
                        <button
                          type="button"
                          class="btn btn-small"
                          onClick={() =>
                            setMapping({
                              ...mapping,
                              headerRow: 0,
                              dataStartRow: 1,
                              sexCodes: detectSexCodes(activeSheet, 1, mapping.columns.sex),
                            })
                          }
                        >
                          {lang === 'fr'
                            ? 'La première ligne contient les noms des colonnes'
                            : 'Use the first row as column names'}
                        </button>
                      )}
                      {g.id === 'G02' && g.repair?.kind === 'scale' && (
                        <button
                          type="button"
                          class="btn btn-small"
                          onClick={() =>
                            doRepair(
                              g,
                              undefined,
                              g.facts.kind === 'metres'
                                ? t.mapping.repairs.scaleCm100
                                : g.facts.kind === 'millimetres'
                                  ? t.mapping.repairs.scaleCm01
                                  : fmt(t.mapping.repairs.scaleCmMixed, { n: g.count }),
                            )
                          }
                        >
                          {g.facts.kind === 'metres'
                            ? t.mapping.repairs.scaleCm100
                            : g.facts.kind === 'millimetres'
                              ? t.mapping.repairs.scaleCm01
                              : fmt(t.mapping.repairs.scaleCmMixed, { n: g.count })}
                        </button>
                      )}
                      {g.id === 'G03' && g.repair && (
                        <button
                          type="button"
                          class="btn btn-small"
                          onClick={() =>
                            doRepair(
                              g,
                              undefined,
                              g.facts.kind === 'grams'
                                ? t.mapping.repairs.scaleKg001
                                : t.mapping.repairs.swapKgCm,
                            )
                          }
                        >
                          {g.facts.kind === 'grams'
                            ? t.mapping.repairs.scaleKg001
                            : t.mapping.repairs.swapKgCm}
                        </button>
                      )}
                      {g.id === 'G04' && (
                        <>
                          <button
                            type="button"
                            class="btn btn-small"
                            onClick={() => doRepair(g, 'mm', t.mapping.repairs.muacMm)}
                          >
                            {t.mapping.repairs.muacMm}
                          </button>
                          <button
                            type="button"
                            class="btn btn-secondary btn-small"
                            onClick={() => doRepair(g, 'cm', t.mapping.repairs.muacCm)}
                          >
                            {t.mapping.repairs.muacCm}
                          </button>
                        </>
                      )}
                      {g.id === 'G05a' &&
                        g.repair?.kind === 'sexBoy' &&
                        g.repair.codes.map((code) => (
                          <button
                            key={code}
                            type="button"
                            class="btn btn-small"
                            onClick={() => doRepair(g, code, fmt(t.mapping.repairs.boyIs, { code }))}
                          >
                            {fmt(t.mapping.repairs.boyIs, { code })}
                          </button>
                        ))}
                      {g.id === 'G05a' && g.facts.codes === 1 && (
                        <button
                          type="button"
                          class="btn btn-small"
                          onClick={() => doRepair(g, '', t.mapping.girl)}
                        >
                          {t.mapping.girl}
                        </button>
                      )}
                      {g.id === 'G05b' && (
                        <>
                          <button
                            type="button"
                            class="btn btn-small"
                            onClick={() => doRepair(g, undefined, t.mapping.repairs.swapSex)}
                          >
                            {t.mapping.repairs.swapSex}
                          </button>
                          <button
                            type="button"
                            class="btn btn-secondary btn-small"
                            onClick={() => confirmGuard('G05b', t.mapping.repairs.confirmRight)}
                          >
                            {t.mapping.repairs.confirmRight}
                          </button>
                        </>
                      )}
                      {g.id === 'G06' && g.repair && (
                        <button
                          type="button"
                          class="btn btn-small"
                          onClick={() =>
                            doRepair(
                              g,
                              undefined,
                              g.facts.kind === 'years'
                                ? t.mapping.repairs.scaleYears
                                : t.mapping.repairs.scaleDays,
                            )
                          }
                        >
                          {g.facts.kind === 'years'
                            ? t.mapping.repairs.scaleYears
                            : t.mapping.repairs.scaleDays}
                        </button>
                      )}
                      {g.id === 'G07' && g.repair?.kind === 'dateOrder' && (
                        <>
                          {g.repair.choices.includes('dmy') && (
                            <button
                              type="button"
                              class="btn btn-small"
                              onClick={() => doRepair(g, 'dmy', t.mapping.repairs.dmy)}
                            >
                              {t.mapping.repairs.dmy}
                            </button>
                          )}
                          {g.repair.choices.includes('mdy') && (
                            <button
                              type="button"
                              class="btn btn-secondary btn-small"
                              onClick={() => doRepair(g, 'mdy', t.mapping.repairs.mdy)}
                            >
                              {t.mapping.repairs.mdy}
                            </button>
                          )}
                          {g.repair.choices.includes('serial') && (
                            <button
                              type="button"
                              class="btn btn-small"
                              onClick={() => doRepair(g, 'serial', t.mapping.repairs.serial)}
                            >
                              {t.mapping.repairs.serial}
                            </button>
                          )}
                        </>
                      )}
                      {g.id === 'G10' && (
                        <>
                          <button
                            type="button"
                            class="btn btn-small"
                            onClick={() => doRepair(g, 'decimal', t.mapping.repairs.decimal)}
                          >
                            {t.mapping.repairs.decimal}
                          </button>
                          <button
                            type="button"
                            class="btn btn-secondary btn-small"
                            onClick={() => doRepair(g, 'thousands', t.mapping.repairs.thousands)}
                          >
                            {t.mapping.repairs.thousands}
                          </button>
                        </>
                      )}
                      {g.id === 'G13' && (
                        <>
                          <button
                            type="button"
                            class="btn btn-small"
                            onClick={() =>
                              doRepair(g, undefined, fmt(t.mapping.repairs.leaveOutDup, { n: g.count }))
                            }
                          >
                            {fmt(t.mapping.repairs.leaveOutDup, { n: g.count })}
                          </button>
                          <button
                            type="button"
                            class="btn btn-secondary btn-small"
                            onClick={() => confirmGuard('G13', t.mapping.repairs.keepDup)}
                          >
                            {t.mapping.repairs.keepDup}
                          </button>
                        </>
                      )}
                      {g.id === 'G17' && (
                        <button
                          type="button"
                          class="btn btn-secondary btn-small"
                          onClick={() => confirmGuard('G17', t.mapping.repairs.confirmG17)}
                        >
                          {t.mapping.repairs.confirmG17}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {mapping.proposedWeighting !== null && (
              <label class="check-opt" style={{ marginBlockEnd: '10px' }}>
                <input
                  type="checkbox"
                  checked={mapping.columns.weighting === mapping.proposedWeighting}
                  onChange={(e) => {
                    const on = (e.currentTarget as HTMLInputElement).checked;
                    if (mapping.proposedWeighting !== null)
                      handleFieldChange(mapping.proposedWeighting, on ? 'weighting' : '');
                  }}
                />
                <span>
                  {fmt(t.mapping.weightingHint, {
                    col: mapping.headers[mapping.proposedWeighting] ?? '',
                  })}
                </span>
              </label>
            )}

            <div class="col-map-grid">
              {mapping.headers.map((headerName, colIdx) => {
                const assigned = ALL_FIELDS.find((f) => mapping.columns[f] === colIdx) ?? '';
                const wasGuessed = assigned !== '' && guessedCols[assigned] === colIdx;
                const samples = activeSheet.rows
                  .slice(mapping.dataStartRow, mapping.dataStartRow + 3)
                  .map((r) => (r[colIdx] ?? '').trim())
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <div key={`${headerName}-${colIdx}`} class="col-map-row">
                    <div>
                      <strong>{headerName}</strong>
                      {wasGuessed && (
                        <span style={{ fontSize: '13px', color: 'var(--ink-2)', marginInlineStart: '8px' }}>
                          ({t.mapping.guessed})
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '14px', color: 'var(--ink-2)' }} class="num">
                      {samples || '—'}
                    </div>
                    <div>
                      <label class="sr-only" for={`col-sel-${colIdx}`}>
                        {t.mapping.colIs} {headerName}
                      </label>
                      <select
                        id={`col-sel-${colIdx}`}
                        value={assigned}
                        style={{ width: '100%' }}
                        onChange={(e) =>
                          handleFieldChange(
                            colIdx,
                            (e.currentTarget as HTMLSelectElement).value as Field | '',
                          )
                        }
                      >
                        <option value="">{t.mapping.ignore}</option>
                        {ALL_FIELDS.map((f) => (
                          <option key={f} value={f}>
                            {t.mapping.fields[f]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            {mapping.columns.oedema !== undefined && (
              <p>
                {lang === 'fr'
                  ? 'Œdèmes bilatéraux prenant le godet : oui, yes, y, true, + ou 1 indiquent leur présence (o avec n/non). Non, n, no, false, -, 2, 0 ou une case vide indiquent leur absence.'
                  : 'Bilateral pitting oedema counts as present for yes, y, oui, true, + or 1 (o with n/non). No, n, non, false, -, 2, 0 or blanks count as absent.'}
              </p>
            )}
            {firstChildLine && (
              <p class="notice-bar" style={{ borderInlineStartColor: 'var(--wood)' }}>
                {firstChildLine}
              </p>
            )}

            {notes.length > 0 && (
              <div style={{ marginBlockStart: '16px' }}>
                <h3 style={{ fontFamily: 'var(--font-ruler)', fontSize: '18px', margin: '0 0 6px' }}>
                  {t.mapping.notesTitle}
                </h3>
                <ul
                  style={{ margin: 0, paddingInlineStart: '20px', fontSize: '15px', color: 'var(--ink-2)' }}
                >
                  {notes.map((n, i) => (
                    <li key={`${n.id}-${i}`}>
                      {n.id}: {guardText(n, lang)}
                      {n.id === 'G12' && n.repair && (
                        <button
                          type="button"
                          class="btn btn-ghost btn-small"
                          style={{ marginInlineStart: '8px' }}
                          onClick={() =>
                            doRepair(n, undefined, fmt(t.mapping.repairs.leaveOutDup, { n: n.count }))
                          }
                        >
                          {fmt(t.mapping.repairs.leaveOutDup, { n: n.count })}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {activeSheet && mapping && opened && (
        <div class="sheet-foot">
          {stops.length > 0 ? (
            <button
              type="button"
              class="btn"
              onClick={() => {
                document.getElementById('guards-stop-box')?.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              {stops.length === 1
                ? lang === 'fr'
                  ? "Réglez d'abord 1 point"
                  : 'Settle 1 thing first'
                : fmt(t.mapping.settleFirst, { n: stops.length })}
            </button>
          ) : (
            <button
              type="button"
              class="btn"
              onClick={() => {
                saveMapping(mapping);
                onLoad({ name: fileName, fingerprint, sheet: activeSheet, mapping, repairsLog });
                onClose();
              }}
            >
              {t.mapping.showResults}
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}
