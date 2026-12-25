// SPDX-License-Identifier: GPL-3.0-or-later
// Runs after the site is built. Writes dist/notices.txt, the licences of the packages and typefaces the site contains,
// and points every page at it. Contact addresses are left out; names and terms are kept.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const { dependencies = {}, devDependencies = {} } = JSON.parse(readFileSync('package.json', 'utf8'));
// Typefaces and preact end up in the pages whichever list names them. esbuild is a tool of the command line, not part of a page.
const packages = [
  ...Object.keys(dependencies).filter((name) => name !== 'esbuild'),
  ...Object.keys(devDependencies).filter((name) => name === 'preact' || name.startsWith('@fontsource')),
];
const texts = (folder, wanted) =>
  existsSync(folder)
    ? readdirSync(folder)
        .filter((file) => wanted.test(file) && statSync(join(folder, file)).isFile())
        .sort()
        .map((file) => ({ file, text: readFileSync(join(folder, file), 'utf8').trim() }))
    : [];

const parts = [];
for (const name of [...new Set(packages)].sort()) {
  const found = texts(join('node_modules', name), /^(licen[cs]e|notice|copying)/i);
  if (found.length === 0) throw new Error(`${name} has no licence file to pass on.`);
  for (const { file, text } of found) parts.push(`${name} (${file})\n\n${text}`);
}
for (const { file, text } of texts('.', /^notice/i)) parts.push(`${file} of this project\n\n${text}`);
for (const { file, text } of texts('data/licences', /\.txt$/i)) parts.push(`${file}\n\n${text}`);

const line = `\n\n${'='.repeat(80)}\n\n`;
const intro = 'Licences of the packages and typefaces this site contains.';
writeFileSync(
  'dist/notices.txt',
  `${[intro, ...parts].join(line).replace(/\s*[<(][^\s<>()]+@[^\s<>()]+[>)]/g, '')}\n`,
);

const walk = (d) =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const page of walk('dist').filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(page, 'utf8');
  const to = relative(dirname(page), 'dist/notices.txt').split('\\').join('/');
  const tag = `<link rel="license" href="${to}" title="Licences of the parts of this site">`;
  if (!html.includes('rel="license"')) writeFileSync(page, html.replace('</head>', `${tag}</head>`));
}
console.log(`notices: ${parts.length} texts, ${packages.length} packages`);
