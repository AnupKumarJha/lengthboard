// SPDX-License-Identifier: GPL-3.0-or-later
import type { ComponentChildren, VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { dicts, fmtNum } from '../src/i18n/index.ts';
import { Footer } from '../src/web/components/Footer.tsx';
import { MethodEn } from '../src/web/method-en.tsx';
import { MethodFr } from '../src/web/method-fr.tsx';
import { LINKS, TRAINING_STUDY } from '../src/web/sources.ts';

/** The words and the link targets of a tree of elements, without a browser. */
function read(node: ComponentChildren): { text: string; hrefs: string[] } {
  if (Array.isArray(node)) {
    const parts = node.map(read);
    return { text: parts.map((p) => p.text).join(''), hrefs: parts.flatMap((p) => p.hrefs) };
  }
  if (typeof node === 'string' || typeof node === 'number') return { text: String(node), hrefs: [] };
  if (!node || typeof node !== 'object') return { text: '', hrefs: [] };
  const { props } = node as VNode<{ href?: string; children?: ComponentChildren }>;
  const inner = read(props.children);
  return { text: inner.text, hrefs: props.href ? [props.href, ...inner.hrefs] : inner.hrefs };
}

describe('the marks on the experiment ruler', () => {
  it('are the smallest, mean and largest length/height error of the 21 teams in Moss et al. 2020, Table 2', () => {
    const table2 = [
      0.4, 0.33, 0.26, 1.04, 0.14, 0.49, 0.38, 0.37, 0.56, 0.64, 0.11, 0.06, 0.27, 0.37, 0.64, 2.98, 0.75,
      0.75, 0.37, 1.19, 0.23,
    ];
    expect(table2).toHaveLength(21);
    expect(TRAINING_STUDY.least).toBe(Math.min(...table2));
    expect(TRAINING_STUDY.most).toBe(Math.max(...table2));
    expect(TRAINING_STUDY.mean).toBeCloseTo(table2.reduce((a, b) => a + b, 0) / 21, 2);
  });

  it('say that they belong to a study, with its name, in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      const { marksBest, marksAvg, marksWorst, marksNote, marksSource } = dicts[lang].exp;
      const marks = [
        [marksBest, TRAINING_STUDY.least],
        [marksAvg, TRAINING_STUDY.mean],
        [marksWorst, TRAINING_STUDY.most],
      ] as const;
      for (const [label, cm] of marks) {
        expect(label).toContain(`${fmtNum(cm, lang, 2)} cm`);
        expect(label).toMatch(/study|étude/);
      }
      expect(marksNote).toMatch(/not from this survey|pas de cette enquête/);
      expect(marksSource).toMatch(/^Moss et al\. 2020/);
    }
  });

  it('are explained on the Method page, with the link', () => {
    for (const [lang, page] of [
      ['en', read(MethodEn())],
      ['fr', read(MethodFr())],
    ] as const) {
      expect(page.hrefs).toContain(TRAINING_STUDY.url);
      for (const cm of [TRAINING_STUDY.least, TRAINING_STUDY.mean, TRAINING_STUDY.most])
        expect(page.text).toContain(fmtNum(cm, lang, 2));
    }
  });
});

describe('the way to the source code', () => {
  it('is in the footer of every page, beside the licence, the limits and a place to report a wrong result', () => {
    for (const lang of ['en', 'fr'] as const) {
      const { text, hrefs } = read(Footer({ lang }));
      expect(hrefs).toEqual(Object.values(LINKS));
      expect(hrefs).toContain('https://github.com/AnupKumarJha/lengthboard');
      expect(text).toMatch(/Source code|Code source/);
    }
  });
});
