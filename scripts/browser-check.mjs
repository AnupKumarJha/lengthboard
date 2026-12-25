// SPDX-License-Identifier: GPL-3.0-or-later
// Run on a local production build. Supply the Playwright module path if installed outside the project.
import assert from 'node:assert/strict';

const [, , root, modulePath = 'playwright-core'] = process.argv;
const { chromium } = await import(modulePath);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const width of [1280, 360]) {
    const ctx = await browser.newContext({ viewport: { width, height: 780 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(root);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('#rates');
    // The licence travels with the site, and every page leads to the source code.
    assert.match(
      await page.evaluate(() => fetch('./licence.txt').then((r) => r.text())),
      /GNU GENERAL PUBLIC/,
    );
    const toSource = '.site-footer a[href="https://github.com/AnupKumarJha/lengthboard"]';
    assert(await page.locator(toSource).isVisible());
    if (width === 360) await page.getByText('FR', { exact: true }).press('Enter');
    if (width === 1280) {
      await page.locator('.folded-board button').nth(0).focus();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      assert.match(
        await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''),
        /^2:/,
      );
      assert.match(await page.locator('.digit-detail').innerText(), /\.2\b/);
      await page.locator('a[href="#tonight"]').press('Enter');
      await page.waitForFunction(() => location.hash === '#tonight');
      const title = await page.locator('#tonight h2').boundingBox();
      const nav = await page.locator('.section-bar').boundingBox();
      assert(title && nav && title.y >= nav.y + nav.height && title.y < 780);
    }
    const open = async () => {
      await page.locator('.header-actions button:last-child').press('Enter');
      await page.waitForSelector('dialog[open]');
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Tab');
        assert(
          await page.evaluate(
            () => document.activeElement === document.body || !!document.activeElement.closest('dialog'),
          ),
        );
      }
    };
    await open();
    await page
      .locator('#paste-area')
      .fill(
        'Sexe\tÂge\tPoids\tTaille\tPB\nG\t18\t9500\t0,80\t135\nF\t24\t10900\t83\t114\nG\t30\t12100\t0,88\t140',
      );
    await page.locator('textarea + div button').press('Enter');
    for (let i = 0; i < 2; i++) await page.locator('#guards-stop-box button').first().press('Enter');
    await page.locator('.sheet-foot button').press('Enter');
    await page.waitForSelector('#tonight [role=alert]');
    assert(!(await page.locator('#report article').innerText()).includes('%'));
    // A user's file lives only in this tab: the other pages must not replace it.
    assert.deepEqual(await page.locator('.top-nav a').evaluateAll((all) => all.map((a) => a.target)), [
      '',
      '_blank',
      '_blank',
      '_blank',
    ]);
    await page.locator('#report-title-input').fill('Title on page one');
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('.summary-sheet h1').innerText(), 'Title on page one');
    await page.emulateMedia({ media: 'screen' });
    assert(
      await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('lengthboard.map.'))),
    );
    await open();
    await page
      .locator('dialog button')
      .filter({ hasText: /Forget|oublier/i })
      .press('Enter');
    assert(
      await page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('lengthboard.map.'))),
    );
    // District G, team 10 has fewer 0 and 5 than chance: the card may not call that rounding to 0 and 5.
    await page
      .locator('dialog button')
      .filter({ hasText: /District G/ })
      .first()
      .press('Enter');
    const ten = page.locator('#tonight .edge-row').filter({ hasText: /(Team|Équipe) 10/ });
    await ten.waitFor();
    assert.match(await ten.innerText(), /not rounding to 0 or 5|pas un arrondi à 0 ou 5/);
    // With a user's own file open, the marks on the experiment ruler still say whose they are.
    const marks = page.locator('.marks-source');
    assert.match(await marks.innerText(), /not your teams|pas les vôtres/);
    assert.equal(await marks.locator('a').getAttribute('href'), 'https://doi.org/10.1093/cdn/nzaa139');
    // On paper narrower than the window, every count of the digit ruler stays on the page.
    await page.emulateMedia({ media: 'print' });
    await page.setViewportSize({ width: 500, height: 1000 });
    const outside = await page.evaluate(() => {
      const paper = document.documentElement.clientWidth;
      return [...document.querySelectorAll('.folded-board text')]
        .filter((t) => t.getBoundingClientRect().right > paper)
        .map((t) => t.textContent);
    });
    assert.deepEqual(outside, []);
    await page.setViewportSize({ width, height: 780 });
    await page.emulateMedia({ media: 'screen' });
    await open();
    await page
      .locator('dialog button')
      .filter({ hasText: /District G/ })
      .press('Enter');
    // Team 1 measured 23 children on the first day and nobody on 10 December: the sentence names the second date.
    const evening = page.locator('#tonight input[type=range]');
    await evening.waitFor();
    for (let day = Number(await evening.getAttribute('max')); day > 0; day--) {
      await evening.fill(String(day));
      if (/10 Dec 2023|10\/12\/2023/.test((await evening.getAttribute('aria-valuetext')) ?? '')) break;
    }
    const one = page.locator('#tonight .edge-row').filter({ has: page.getByText(/^(Team|Équipe) 1$/) });
    assert.match(
      await one.first().innerText(),
      /measured nobody on 10 Dec 2023|n'a mesuré personne le 10\/12\/2023/,
    );
    await open();
    await page.locator('dialog button').filter({ hasText: /1.191/ }).press('Enter');
    const range = page.locator('#tonight input[type=range]');
    await range.waitFor();
    assert.equal(await range.inputValue(), await range.getAttribute('max'));
    await page
      .locator('#tonight button')
      .filter({ hasText: /Préparer|Make.*slip/i })
      .first()
      .press('Enter');
    // Only the clusters visited on the chosen evening are offered.
    const offered = await page.locator('.slip-clusters input').count();
    assert(offered > 0 && offered < 20, `${offered} clusters offered`);
    await page.evaluate(() => {
      window.print = () => {};
    });
    await page.locator('.blind-slip button').first().press('Enter');
    await page.emulateMedia({ media: 'print' });
    assert(await page.locator('.blind-slip .print-page-break').isVisible());
    assert(await page.locator('#report').isHidden());
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    assert(await page.locator('#tonight').isHidden());
    assert(await page.locator('#report article').isVisible());
    await page.emulateMedia({ media: 'screen' });
    await page.goto(new URL('planner', root).href);
    await page.locator('#p-rate').fill('12.5');
    assert.match(await page.locator('main').innerText(), /0[.,]125/);
    // A comma typed key by key must stay a decimal sign, whatever language the browser itself speaks.
    await page.locator('#p-rate').fill('12');
    await page.locator('#p-deff').fill('');
    await page.locator('#p-deff').pressSequentially('1,6');
    assert.match(await page.locator('main').innerText(), /\b785\b/);
    await page.locator('#p-deff').fill('16');
    assert.match(await page.locator('main').innerText(), /1[.,]6\s?\?/);
    await page.goto(new URL('method', root).href);
    assert(await page.locator('main a[href="https://doi.org/10.1093/cdn/nzaa139"]').isVisible());
    // The 404 page is not kept for offline use.
    await ctx.setOffline(false);
    for (const at of ['404', 'planner', 'method', 'proof']) {
      await page.goto(new URL(at, root).href);
      assert(await page.locator(toSource).isVisible(), `no link to the source code on ${at}`);
    }
    await page.waitForFunction(() => !!document.documentElement.dataset.proof);
    const summary = await page.evaluate(() => JSON.parse(document.documentElement.dataset.proof));
    assert.equal(summary.fail, 0);
    assert.equal(summary.differs, 1);
    assert.deepEqual(errors, []);
    console.log(width, summary);
    await ctx.close();
  }
} finally {
  await browser.close();
}
