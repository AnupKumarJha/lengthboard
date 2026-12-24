// SPDX-License-Identifier: GPL-3.0-or-later
// npm invokes the CLI through a symlink with the package name.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = mkdtempSync('bin/test-');
try {
  const command = resolve(dir, 'lengthboard');
  symlinkSync(resolve('bin/cli.js'), command, 'file');
  const out = execFileSync(process.execPath, [command, '--help'], { encoding: 'utf8' });
  if (!out.includes('lengthboard check')) throw new Error('Missing installed CLI help');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
