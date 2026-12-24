// SPDX-License-Identifier: GPL-3.0-or-later
// Downloads non-commercial and non-open reference files into data/fetched/ (gitignored) and verifies SHA-256 hashes.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve(import.meta.dirname, '../../data/fetched');
mkdirSync(OUT, { recursive: true });
mkdirSync(resolve(OUT, 'who-tables'), { recursive: true });

const IGROWUP =
  'https://raw.githubusercontent.com/unicef-drp/igrowup_update/caf8f1e0e74687a2d3a0e127bc22364b2f145cc1';
const MWANA =
  'https://raw.githubusercontent.com/mphimo/mwana/c909067631f643e98c72a692f470ceaa508e7008/data';
const WHO =
  'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators';

export const FILES = [
  {
    name: 'survey.dta',
    url: `${IGROWUP}/survey.dta`,
    sha256: '931983e69620622d8af18d9f23a2b8dc0082713bd3d2510d9794425ccc9d95ab',
  },
  {
    name: 'mysurvey_z_st.dta',
    url: `${IGROWUP}/mysurvey_z_st.dta`,
    sha256: 'dbab11f24de6877630c4ba342123bced1aa54c1d8d4c13250c6cd734e340977d',
  },
  {
    name: 'mysurvey_prev_st.csv',
    url: `${IGROWUP}/mysurvey_prev_st.csv`,
    sha256: 'cc0b0e62b08382643e5787e4b314f5e50ca96edaa91518bd8b10c04511b88ffa',
  },
  {
    name: 'anthro.02.rda',
    url: `${MWANA}/anthro.02.rda`,
    sha256: 'becd3b576fff7f4d327c0a65db5a37da04c41ee802bf34d173f7c6b46ea3f53d',
  },
  {
    name: 'who-tables/wfh-boys-2-5-zscores.pdf',
    url: `${WHO}/weight-for-length-height/wfh-boys-2-5-zscores.pdf?sfvrsn=66c3e6fe_9`,
    sha256: 'dffa03787192cbf7acf3fa47998d28746fbb02662c5a0d4c7a7e201bf7f2647f',
  },
  {
    name: 'who-tables/wfh-girls-2-5-zscores.pdf',
    url: `${WHO}/weight-for-length-height/wfh-girls-2-5-zscores.pdf?sfvrsn=3dc8f085_9`,
    sha256: '6d836ebf5b36fdb3fddb62a1c19bc08a6e40fc4189304c3370d1ed734387b663',
  },
  {
    name: 'who-tables/wfl-boys-0-2-zscores.pdf',
    url: `${WHO}/weight-for-length-height/wfl-boys-0-2-zscores.pdf?sfvrsn=f8e6ec4f_9`,
    sha256: 'a78023c64f3aa929590fd57c2d1c0b82f80d3ac2edfa5927508c7eea9189e36f',
  },
  {
    name: 'who-tables/wfl-girls-0-2-zscores.pdf',
    url: `${WHO}/weight-for-length-height/wfl-girls-0-2-zscores.pdf?sfvrsn=9d1afef2_9`,
    sha256: '0834a5734e9744b552a37afba0467fa89620ca972feebd20c9a4552eaf5b3318',
  },
  {
    name: 'who-tables/hfa_boys_2_5_zscoresba2ba0820f064f4abf5915abac01e894.pdf',
    url: `${WHO}/length-height-for-age/hfa_boys_2_5_zscoresba2ba0820f064f4abf5915abac01e894.pdf?sfvrsn=4d77e340_9`,
    sha256: 'a8b1093776be24ea0d9d985c7b7a19ab1eb0dfc9122ef5b038f702025061b21f',
  },
  {
    name: 'who-tables/hfa_girls_2_5_zscores.pdf',
    url: `${WHO}/length-height-for-age/hfa_girls_2_5_zscores.pdf?sfvrsn=c028a2d5_9`,
    sha256: 'c6ff83bc671ac6f034baf7b434734690eddd861b7487fb1adf539bfe5c98a128',
  },
  {
    name: 'who-tables/lfa_boys_0_2_zscores.pdf',
    url: `${WHO}/length-height-for-age/lfa_boys_0_2_zscores.pdf?sfvrsn=64b135f5_11`,
    sha256: 'a3cee0ae2f50a7bc84d4de023f1ba0c29389522110f1a4bc858b6b011a4a3ea4',
  },
  {
    name: 'who-tables/lfa_girls_0_2_zscores.pdf',
    url: `${WHO}/length-height-for-age/lfa_girls_0_2_zscores.pdf?sfvrsn=af7d2671_11`,
    sha256: 'a5895dcfacfc6de97515860e89456a01680ccd6e626f371dc8c59c23f0a96446',
  },
  {
    name: 'who-tables/wfa-boys-0-5-zscores.pdf',
    url: `${WHO}/weight-for-age/wfa-boys-0-5-zscores.pdf?sfvrsn=be07c977_11`,
    sha256: 'ca6437e29134dee2951736f25905b8d60a07255c987b28fce7a6a639fca24ab8',
  },
  {
    name: 'who-tables/wfa-girls-0-5-zscores.pdf',
    url: `${WHO}/weight-for-age/wfa-girls-0-5-zscores.pdf?sfvrsn=10b22357_11`,
    sha256: '2ecadc34b59b330930cb228cb0ce46f243c400ca702dcf618ac010249cbf1df9',
  },
  {
    name: 'who-tables/acfa_boys_3_5_zscores.pdf',
    url: `${WHO}/arm-circumference-for-age/acfa_boys_3_5_zscores.pdf?sfvrsn=5fd475b0_10`,
    sha256: '2e5cf56f5ed80ea64d93fe7b5a119cb48e398b89f13a26ed543fced28889b7ea',
  },
  {
    name: 'who-tables/acfa_girls_3_5_zscores.pdf',
    url: `${WHO}/arm-circumference-for-age/acfa_girls_3_5_zscores.pdf?sfvrsn=42dfdbfe_10`,
    sha256: '6740a0da96616b4d7e0d60a3e691a83ad0ee5a79c7f3489a795903260119ca00',
  },
];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function verifyOrFetch() {
  for (const item of FILES) {
    const dest = resolve(OUT, item.name);
    let bytes;
    if (existsSync(dest)) {
      bytes = readFileSync(dest);
    } else {
      console.log(`fetching ${item.name} ...`);
      const res = await fetch(item.url);
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${item.url}`);
      bytes = new Uint8Array(await res.arrayBuffer());
      writeFileSync(dest, bytes);
    }
    const got = sha256(bytes);
    if (got !== item.sha256) {
      throw new Error(`SHA-256 mismatch for ${item.name}: expected ${item.sha256}, got ${got}`);
    }
  }
  console.log(`Verified ${FILES.length} fetched reference files.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await verifyOrFetch();
}
