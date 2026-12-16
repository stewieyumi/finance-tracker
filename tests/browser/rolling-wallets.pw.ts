import { test, expect, navigate, returningData, storedData } from './fixtures';
for (const theme of ['light', 'dark'] as const) test(`wallet deck keeps the front card whole, previous peeking left and next peeking right in ${theme}`, async ({ page, isolatedApp, browserName }, info) => {
  const data = returningData(); data.settings!.theme = theme;
  data.settings!.customWallets = Array.from({ length: 6 }, (_, index) => ({ id: index ? `bank-${index}` : 'main', label: index ? `Savings bank ${index}` : 'Everyday bank with a longer name' }));
  data.wallets = Object.fromEntries(data.settings!.customWallets.map(wallet => [wallet.id, 1000]));
  data.settings!.savingsWalletIds = data.settings!.customWallets.map(wallet => wallet.id);
  data.settings!.walletSavings = Object.fromEntries(data.settings!.customWallets.map(wallet => [wallet.id, 200]));
  data.library.expenses = [{ id: 'existing', merchant: 'Lunch', amount: 50, category: 'Other', wallet: 'main', date: '2026-11-28' }];
  await isolatedApp(data); await navigate(page, 'Wallets'); const before = await storedData(page);
  const stack = page.getByRole('region', { name: 'Wallet cards', exact: true });
  const summary = page.getByRole('region', { name: 'Total Wallet Balance', exact: true });
  await expect(summary).toBeVisible();
  expect(await summary.evaluate(element => Boolean(element.compareDocumentPosition(document.querySelector('[aria-label="Wallet cards"]')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  const cards = stack.locator('article');
  const mobile = page.viewportSize()!.width < 640;
  const checkFrame = async (cardIndex: number) => {
    await expect.poll(() => stack.evaluate((element, index) => {
      const frame = element.getBoundingClientRect();
      const card = element.querySelectorAll('article')[index];
      const box = card.getBoundingClientRect();
      return box.left >= frame.left && box.right <= frame.right && box.top >= frame.top && box.bottom <= frame.bottom;
    }, cardIndex)).toBe(true);
  };
  let selected = cards.first();
  if (mobile) {
    await expect(stack).toHaveAttribute('data-rolling-stack', 'true');
    await stack.scrollIntoViewIfNeeded();
    await expect.poll(() => stack.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
    expect(await stack.evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
    const step = await stack.evaluate(element => parseFloat(getComputedStyle(element).getPropertyValue('--wallet-card-width')) + parseFloat(getComputedStyle(element).columnGap || '0'));
    expect(step).toBeGreaterThan(200);
    for (let index = 0; index < 6; index++) {
      await stack.evaluate((element, target) => { element.scrollLeft = target; }, index * step);
      selected = cards.nth(index);
      await expect(selected).toHaveAttribute('aria-hidden', 'false');
      await expect(selected).toHaveAttribute('data-deck-pos', 'active');
      await expect(selected).toHaveCSS('opacity', '1');
      expect(await selected.evaluate(element => element.hasAttribute("inert"))).toBe(false);
      await checkFrame(index);
      if (index > 0 && index < 5) {
        const frame = (await stack.boundingBox())!;
        const front = (await selected.boundingBox())!;
        const prev = (await cards.nth(index - 1).boundingBox())!;
        const next = (await cards.nth(index + 1).boundingBox())!;
        expect(prev.x).toBeLessThan(front.x);
        expect(prev.x + prev.width).toBeGreaterThan(Math.max(frame.x, front.x));
        expect(next.x + next.width).toBeGreaterThan(front.x + front.width);
        expect(next.x).toBeLessThan(Math.min(frame.x + frame.width, front.x + front.width));
        expect(await cards.nth(index + 1).evaluate(element => element.hasAttribute("inert"))).toBe(true);
        expect(await cards.nth(index - 1).evaluate(element => parseFloat(getComputedStyle(element).opacity))).toBeLessThan(1);
      }
    }
    await stack.evaluate((element, target) => { element.scrollLeft = target; }, step);
    await expect(cards.nth(1)).toHaveAttribute('aria-hidden', 'false');
    const wheelBox = (await stack.boundingBox())!;
    await page.mouse.move(wheelBox.x + wheelBox.width / 2, wheelBox.y + Math.min(wheelBox.height / 2, 180));
    // Playwright cannot send wheel input to mobile WebKit; use the real browse control there.
    if (browserName === 'webkit') await page.getByRole('button', { name: 'Next wallet', exact: true }).click();
    else await page.mouse.wheel(step, 0);
    await expect(cards.nth(2)).toHaveAttribute('aria-hidden', 'false');
    await expect.poll(() => cards.nth(1).evaluate(element => parseFloat(getComputedStyle(element).opacity))).toBeLessThan(0.75);
    await expect.poll(() => cards.nth(1).evaluate(element => getComputedStyle(element).transform)).toContain('matrix3d');
    await checkFrame(2);
    await page.screenshot({ path: info.outputPath(`wallet-deck-motion-${theme}.png`) });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(cards.nth(1)).toHaveCSS('transform', 'none');
    await page.getByRole('button', { name: 'Next wallet', exact: true }).click();
    selected = cards.nth(3);
    await expect(selected).toHaveAttribute('aria-hidden', 'false');
    await expect(selected).toHaveCSS('opacity', '1');
    await checkFrame(3);
    await page.screenshot({ path: info.outputPath(`wallet-deck-${theme}.png`) });
    await page.getByRole('button', { name: 'Previous wallet', exact: true }).click();
    selected = cards.nth(2);
    await expect(selected).toHaveAttribute('aria-hidden', 'false');
  } else {
    await expect(stack).not.toHaveAttribute('data-rolling-stack', 'true');
    for (const card of await cards.all()) {
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
  }
  await selected.getByRole('button', { name: /Total balance/ }).click();
  await expect(page.getByRole('dialog', { name: 'Edit Balance', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close balance editor', exact: true }).click();
  if (mobile) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(stack).not.toHaveAttribute('data-rolling-stack', 'true');
    await expect(cards.locator('[inert]')).toHaveCount(0);
    await expect(stack.getByRole('button', { name: /Total balance/ })).toHaveCount(6);
  }
  await summary.scrollIntoViewIfNeeded();
  await expect(summary).toContainText('₱6,000.00');
  expect(await page.getByRole('heading', { name: 'Account Management', exact: true }).evaluate(element => element.closest('div.rounded-2xl')!.textContent)).toContain('₱1,000.00');
  await page.screenshot({ path: info.outputPath(`wallet-total-${theme}.png`) });
  expect(await storedData(page)).toEqual(before);
});
