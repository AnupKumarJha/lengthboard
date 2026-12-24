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
    await page.locator('dialog button').filter({ hasText: /1.191/ }).press('Enter');
    const range = page.locator('#tonight input[type=range]');
    await range.waitFor();
    assert.equal(await range.inputValue(), await range.getAttribute('max'));
    await page
      .locator('#tonight button')
      .filter({ hasText: /Préparer|Make.*slip/i })
      .first()
      .press('Enter');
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
    await page.goto(new URL('proof', root).href);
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
