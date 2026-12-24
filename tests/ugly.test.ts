// SPDX-License-Identifier: GPL-3.0-or-later
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  analyse,
  applyRepair,
  BlockedError,
  guessMapping,
  openSheet,
  ReadError,
  readCsv,
  readFile,
  readText,
  readXlsx,
} from '../src/core/index.ts';

const enc = (s: string) => new TextEncoder().encode(s);

function must<T>(v: T | null | undefined): T {
  if (v === null || v === undefined) throw new Error('Expected value');
  return v;
}

/** Builds a minimal real .xlsx buffer in memory for testing merged headers, formulas, and 1904 dates. */
function makeXlsx(opts: { sheetXml: string; date1904?: boolean; stylesXml?: string }): Uint8Array {
  const workbook = `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <workbookPr date1904="${opts.date1904 ? '1' : '0'}"/>
  <sheets><sheet name="Survey" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;
  const styles =
    opts.stylesXml ??
    `<?xml version="1.0" encoding="UTF-8"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs>
</styleSheet>`;
  return zipSync({
    'xl/workbook.xml': strToU8(workbook),
    'xl/_rels/workbook.xml.rels': strToU8(rels),
    'xl/styles.xml': strToU8(styles),
    'xl/worksheets/sheet1.xml': strToU8(opts.sheetXml),
  });
}

function makeRows(n: number, fn: (i: number) => string[]): string {
  const head = 'cluster,sex,age,weight,height,muac,oedema';
  return [head, ...Array.from({ length: n }, (_, i) => fn(i).join(','))].join('\n');
}

describe('ugly inputs and guards G01-G18', () => {
  it('G02: catches heights in metres, millimetres, and mixed metres/cm, and repairs cleanly', () => {
    const metres = makeRows(12, (i) => [
      '1',
      i % 2 ? '1' : '2',
      String(12 + i * 3),
      (10.5 + i * 0.3).toFixed(1),
      (0.76 + i * 0.02).toFixed(2),
      '145',
      '2',
    ]);
    const s1 = readText(metres);
    const m1 = guessMapping(s1);
    const o1 = openSheet(s1, m1);
    expect(o1.blocked).toBe(true);
    const g2 = o1.guards.find((g) => g.id === 'G02');
    expect(g2?.facts.kind).toBe('metres');
    const fixed1 = openSheet(s1, applyRepair(m1, must(must(g2).repair)));
    expect(fixed1.blocked).toBe(false);
    expect(fixed1.children[0]?.cm).toBeCloseTo(76, 5);

    const mm = makeRows(12, (i) => [
      '1',
      i % 2 ? '1' : '2',
      String(12 + i * 3),
      (10.5 + i * 0.3).toFixed(1),
      String(760 + i * 20),
      '145',
      '2',
    ]);
    const s2 = readText(mm);
    const o2 = openSheet(s2, guessMapping(s2));
    expect(o2.guards.find((g) => g.id === 'G02')?.facts.kind).toBe('millimetres');

    const mixed = makeRows(12, (i) => [
      '1',
      i % 2 ? '1' : '2',
      String(12 + i * 3),
      (10.5 + i * 0.3).toFixed(1),
      i < 2 ? (0.76 + i * 0.02).toFixed(2) : (76 + i * 2).toFixed(1),
      '145',
      '2',
    ]);
    const s3 = readText(mixed);
    const m3 = guessMapping(s3);
    const o3 = openSheet(s3, m3);
    const gMixed = o3.guards.find((g) => g.id === 'G02');
    expect(gMixed?.facts.kind).toBe('mixed');
    const fixed3 = openSheet(s3, applyRepair(m3, must(must(gMixed).repair)));
    expect(fixed3.blocked).toBe(false);
    expect(fixed3.children[0]?.cm).toBeCloseTo(76, 5);
  });

  it('G03: catches weights in grams and swapped weight/height columns', () => {
    const grams = makeRows(12, (i) => [
      '1',
      i % 2 ? '1' : '2',
      String(12 + i * 3),
      String(10500 + i * 300),
      (76 + i * 2).toFixed(1),
      '145',
      '2',
    ]);
    const o1 = openSheet(readText(grams), guessMapping(readText(grams)));
    expect(o1.guards.find((g) => g.id === 'G03')?.facts.kind).toBe('grams');

    const swapped = makeRows(12, (i) => [
      '1',
      i % 2 ? '1' : '2',
      String(12 + i * 3),
      (76 + i * 2).toFixed(1),
      (10.5 + i * 0.3).toFixed(1),
      '145',
      '2',
    ]);
    const s2 = readText(swapped);
    const m2 = guessMapping(s2);
    const o2 = openSheet(s2, m2);
    const gSwap = o2.guards.find((g) => g.id === 'G03');
    expect(gSwap?.facts.kind).toBe('swapped');
    const fixed = openSheet(s2, applyRepair(m2, must(must(gSwap).repair)));
    expect(fixed.blocked).toBe(false);
    expect(fixed.children[0]?.kg).toBe(10.5);
    expect(fixed.children[0]?.cm).toBe(76.0);
  });

  it('G17: catches weights in pounds (>20% beyond fixed limits) and stops analysis', () => {
    const pounds = makeRows(30, (i) => [
      '1',
      i % 2 ? '1' : '2',
      String(10 + i),
      (24.0 + i * 0.3).toFixed(1),
      (74 + i * 0.9).toFixed(1),
      '145',
      '2',
    ]);
    const s = readText(pounds);
    const o = openSheet(s, guessMapping(s));
    expect(o.blocked).toBe(true);
    expect(o.guards.some((g) => g.id === 'G17')).toBe(true);
    expect(() => analyse(o)).toThrow(BlockedError);
  });

  it('G05a & G05b: handles sex 0/1 stop, g/f vs b/g auto-detection, and swapped sexes', () => {
    const zeroOne = makeRows(12, (i) => [
      '1',
      i % 2 ? '0' : '1',
      String(12 + i * 3),
      (10.5 + i * 0.3).toFixed(1),
      (76 + i * 2).toFixed(1),
      '145',
      '2',
    ]);
    const s0 = readText(zeroOne);
    const m0 = guessMapping(s0);
    const o0 = openSheet(s0, m0);
    expect(o0.guards.some((g) => g.id === 'G05a')).toBe(true);
    const rep = must(must(o0.guards.find((g) => g.id === 'G05a')).repair);
    const fixed0 = openSheet(s0, applyRepair(m0, rep, '1'));
    expect(fixed0.blocked).toBe(false);

    const gf = makeRows(10, (i) => [
      '1',
      i % 2 ? 'g' : 'f',
      String(12 + i * 3),
      (10.5 + i * 0.3).toFixed(1),
      (76 + i * 2).toFixed(1),
      '145',
      '2',
    ]);
    const ogf = openSheet(readText(gf), guessMapping(readText(gf)));
    expect(ogf.children.filter((c) => c.sex === 'boy').length).toBe(5);

    const bg = makeRows(10, (i) => [
      '1',
      i % 2 ? 'b' : 'g',
      String(12 + i * 3),
      (10.5 + i * 0.3).toFixed(1),
      (76 + i * 2).toFixed(1),
      '145',
      '2',
    ]);
    const obg = openSheet(readText(bg), guessMapping(readText(bg)));
    expect(obg.children.filter((c) => c.sex === 'girl').length).toBe(5);

    const swappedSex = makeRows(160, (i) => {
      const actuallyBoy = i % 2 === 0;
      const coded = actuallyBoy ? '2' : '1';
      const age = (6 + (i % 18) + (i % 5) * 0.1).toFixed(1);
      const jitter = (i % 7) * 0.05;
      return [
        '1',
        coded,
        age,
        ((actuallyBoy ? 9.6 : 8.9) + jitter).toFixed(2),
        ((actuallyBoy ? 75.7 : 74.0) + jitter * 4).toFixed(1),
        '145',
        '2',
      ];
    });
    const sSw = readText(swappedSex);
    const mSw = guessMapping(sSw);
    const oSw = openSheet(sSw, mSw);
    expect(oSw.guards.some((g) => g.id === 'G05b')).toBe(true);
    const repaired = openSheet(sSw, applyRepair(mSw, { kind: 'swapSex' }));
    expect(repaired.guards.some((g) => g.id === 'G05b')).toBe(false);
  });

  it('G06: catches ages in years (turning off HAZ/WAZ after repair) and ages in days', () => {
    const years = makeRows(25, (i) => [
      '1',
      i % 2 ? '1' : '2',
      String(1 + (i % 4)),
      (9.5 + i * 0.3).toFixed(1),
      (74 + i * 1.2).toFixed(1),
      '145',
      '2',
    ]);
    const s1 = readText(years);
    const m1 = guessMapping(s1);
    const o1 = openSheet(s1, m1);
    const gYears = o1.guards.find((g) => g.id === 'G06');
    expect(gYears?.facts.kind).toBe('years');
    const fixed1 = openSheet(s1, applyRepair(m1, must(must(gYears).repair)));
    expect(fixed1.blocked).toBe(false);
    expect(fixed1.children[0]?.ageDays).toBeNull();
    const analysed = analyse(fixed1);
    expect(analysed.scored[0]?.z.haz).toBeNull();
    expect(analysed.scored[0]?.z.whz).not.toBeNull();

    const days = makeRows(25, (i) => [
      '1',
      i % 2 ? '1' : '2',
      String(365 + i * 20),
      (9.5 + i * 0.3).toFixed(1),
      (74 + i * 1.2).toFixed(1),
      '145',
      '2',
    ]);
    const o2 = openSheet(readText(days), guessMapping(readText(days)));
    expect(o2.guards.find((g) => g.id === 'G06')?.facts.kind).toBe('days');
  });

  it('G07: catches mixed date formats, ambiguous dates, and Excel serials in CSV', () => {
    const mixed = [
      'cluster,sex,dos,dob,weight,height',
      '1,1,15/06/2024,10/01/2022,11.5,86.0',
      '1,2,06/20/2024,01/10/2022,11.2,85.0',
    ].join('\n');
    expect(
      openSheet(readText(mixed), guessMapping(readText(mixed))).guards.find((g) => g.id === 'G07')?.facts
        .kind,
    ).toBe('mixed-formats');

    const ambig = [
      'cluster,sex,dos,dob,weight,height',
      '1,1,05/06/2024,04/03/2022,11.5,86.0',
      '1,2,07/08/2024,02/05/2022,11.2,85.0',
    ].join('\n');
    expect(
      openSheet(readText(ambig), guessMapping(readText(ambig))).guards.find((g) => g.id === 'G07')?.facts
        .kind,
    ).toBe('ambiguous');

    const serials = ['cluster,sex,dos,dob,weight,height', '1,1,45450,44720,11.5,86.0'].join('\n');
    expect(
      openSheet(readText(serials), guessMapping(readText(serials))).guards.find((g) => g.id === 'G07')?.facts
        .kind,
    ).toBe('serials');
  });

  it('G09, G10, encodings (UTF-8 BOM, UTF-16LE, Windows-1252, CRLF), and non-ASCII digits', () => {
    // French CSV with BOM, CRLF, semicolons, decimal commas
    const frText =
      '\ufeffgrappe;sexe;age;poids;taille;oedeme\r\n1;g;24;11,5;86,2;n\r\n1;f;30;12,1;89,4;o\r\n';
    const oFr = openSheet(readCsv(enc(frText)), guessMapping(readCsv(enc(frText))));
    expect(oFr.blocked).toBe(false);
    expect(oFr.guards.some((g) => g.id === 'G09')).toBe(true);
    expect(oFr.children[1]?.oedema).toBe(true);

    // G10: 1,234 ambiguous comma
    const g10 = 'cluster,sex,age,weight,height\n1,1,24,"1,234",86.0\n';
    expect(openSheet(readText(g10), guessMapping(readText(g10))).guards.some((g) => g.id === 'G10')).toBe(
      true,
    );

    // UTF-16LE
    const plain = 'cluster,sex,age,weight,height\n1,1,24,11.5,86.0\n';
    const u16 = new Uint8Array(2 + plain.length * 2);
    u16[0] = 0xff;
    u16[1] = 0xfe;
    for (let i = 0; i < plain.length; i++) u16[2 + i * 2] = plain.charCodeAt(i);
    expect(openSheet(readCsv(u16), guessMapping(readCsv(u16))).children.length).toBe(1);

    // Windows-1252 accents ("équipe", "âge", "œdème")
    const win = new Uint8Array([
      ...enc('grappe;'),
      0xe9, // é
      ...enc('quipe;sexe;'),
      0xe2, // â
      ...enc('ge;poids;taille\n1;1;1;24;11,5;86,0\n'),
    ]);
    const sWin = readCsv(win);
    expect(guessMapping(sWin).columns.team).toBe(1);

    // Arabic-Indic and Devanagari digits + text in numbers ("12.5 kg", "abs")
    const intl = ['cluster,sex,age,weight,height', '١,١,٢٤,12.5 kg,٨٦.٠', '१,२,३०,abs,९०.५ cm'].join('\n');
    const oIntl = openSheet(readText(intl), guessMapping(readText(intl)));
    expect(oIntl.children[0]?.kg).toBe(12.5);
    expect(oIntl.children[0]?.cm).toBe(86.0);
    expect(oIntl.children[1]?.kg).toBeNull();
    expect(oIntl.children[1]?.cm).toBe(90.5);
  });

  it('G08, G11, G13, G14 (99.9 stays for height!), G16, G18, edge surveys', () => {
    // Title row, units row, blank row in middle, missing code 999 vs real 99.9 cm
    const messy = [
      'District Nutrition Survey 2026,,,,,',
      'cluster,sex,age,weight,height,muac',
      ',,months,kg,cm,mm',
      '1,1,36,14.2,99.9,150',
      ',,,,,',
      '1,2,36,99.9,999,150',
    ].join('\n');
    const sm = readText(messy);
    const om = openSheet(sm, guessMapping(sm));
    expect(om.guards.some((g) => g.id === 'G08')).toBe(true);
    expect(om.guards.some((g) => g.id === 'G11')).toBe(true);
    expect(om.guards.some((g) => g.id === 'G14')).toBe(true);
    expect(om.children[0]?.cm).toBe(99.9);
    expect(om.children[1]?.kg).toBeNull();
    expect(om.children[1]?.cm).toBeNull();

    // Pasted twice (> 5% duplicates) -> G13 stop
    const dup = makeRows(20, (i) => ['1', '1', String(10 + (i % 10)), '11.5', '86.0', '145', '2']);
    expect(openSheet(readText(dup), guessMapping(readText(dup))).guards.some((g) => g.id === 'G13')).toBe(
      true,
    );

    // Same cluster in two strata -> G16 note
    const strata = [
      'stratum,cluster,sex,age,weight,height',
      'North,1,1,24,11.5,86.0',
      'South,1,2,24,11.2,85.0',
    ].join('\n');
    expect(
      openSheet(readText(strata), guessMapping(readText(strata))).guards.some((g) => g.id === 'G16'),
    ).toBe(true);

    // Only girls, one cluster, zero cases, all cases, no children 6-59
    const onlyGirls = makeRows(10, (i) => [
      '1',
      '2',
      String(12 + i * 3),
      (10.5 + i * 0.3).toFixed(1),
      (76 + i * 2).toFixed(1),
      '145',
      '2',
    ]);
    const og = openSheet(readText(onlyGirls), guessMapping(readText(onlyGirls)));
    expect(og.blocked).toBe(false);
    expect(analyse(og).scored.length).toBe(10);

    const tooOld = makeRows(5, () => ['1', '1', '72', '20.0', '115.0', '170', '2']);
    expect(openSheet(readText(tooOld), guessMapping(readText(tooOld))).children.length).toBe(0);

    // > 50,000 rows -> G18 stop
    const hugeRows = [
      ['cluster', 'sex', 'age', 'weight', 'height'],
      ...Array.from({ length: 50_001 }, () => ['1', '1', '24', '11', '86']),
    ];
    const oHuge = openSheet(
      { name: 'big', firstRow: 1, merged: false, rows: hugeRows },
      {
        columns: { cluster: 0, sex: 1, months: 2, kg: 3, cm: 4 },
        headerRow: 0,
        dataStartRow: 1,
        headers: ['cluster', 'sex', 'age', 'weight', 'height'],
        headerNotes: [],
        proposedWeighting: null,
        sexCodes: { '1': 'boy', '2': 'girl' },
        dateOrder: null,
        commaMode: null,
        scale: {},
        leaveOutRows: [],
        confirmed: [],
      },
    );
    expect(oHuge.guards.some((g) => g.id === 'G18')).toBe(true);
  });

  it('XLSX: reads 1904 dates, merged title/two-row header, formula cached values, and refuses .xls and PDF', () => {
    const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>Survey Report</t></is></c></row>
    <row r="2">
      <c r="A2" t="inlineStr"><is><t>cluster</t></is></c>
      <c r="B2" t="inlineStr"><is><t>sex</t></is></c>
      <c r="C2" t="inlineStr"><is><t>dos</t></is></c>
      <c r="D2" t="inlineStr"><is><t>age</t></is></c>
      <c r="E2" t="inlineStr"><is><t>weight</t></is></c>
      <c r="F2" t="inlineStr"><is><t>height</t></is></c>
    </row>
    <row r="3">
      <c r="A3"><v>1</v></c>
      <c r="B3"><v>1</v></c>
      <c r="C3" s="1"><v>43830</v></c>
      <c r="D3"><v>24</v></c>
      <c r="E3"><f>10+1.5</f><v>11.5</v></c>
      <c r="F3"><v>86.2</v></c>
    </row>
  </sheetData>
  <mergeCells count="1"><mergeCell ref="A1:F1"/></mergeCells>
</worksheet>`;
    const xlsx = makeXlsx({ sheetXml, date1904: true });
    const sheets = readXlsx(xlsx);
    expect(sheets.length).toBe(1);
    const firstSheet = must(sheets[0]);
    const opened = openSheet(firstSheet, guessMapping(firstSheet));
    expect(opened.blocked).toBe(false);
    expect(opened.children[0]?.measured).toBe('2024-01-01');
    expect(opened.children[0]?.kg).toBe(11.5);

    // .xls magic bytes -> old-or-locked
    expect(() => readFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0x00, 0x00]))).toThrow(ReadError);
    try {
      readFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]));
    } catch (e) {
      expect((e as ReadError).problem).toBe('old-or-locked');
    }

    // PDF renamed to .csv -> not-a-table
    expect(() => readFile(enc('%PDF-1.7\n1 0 obj\n'), 'survey.csv')).toThrow(ReadError);
    // Empty file -> empty
    expect(() => readFile(new Uint8Array([]), 'empty.csv')).toThrow(ReadError);
    // Header only -> 0 children, not crashing
    const headOnly = readText('cluster,sex,age,weight,height\n');
    expect(openSheet(headOnly, guessMapping(headOnly)).children.length).toBe(0);
  });
});
