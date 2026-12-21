import { test, expect, navigate, returningData, storedData } from './fixtures';
import type { Locator } from '@playwright/test';
const editable = 'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"]):not([type="color"]):not([type="hidden"]),select,textarea';
async function checkFields(scope: Locator, width: number) {
  for (const field of await scope.locator(editable).filter({ visible: true }).all()) {
    await field.scrollIntoViewIfNeeded();
    expect(await field.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
    const box = await field.boundingBox(); expect(box).toBeTruthy();
    expect(box!.x).toBeGreaterThanOrEqual(-1); expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
  }
}
for (const theme of ['light', 'dark'] as const) test(`touch fields use readable text without shrinking money fields in ${theme}`, async ({ page, isolatedApp }, info) => {
  await page.clock.setFixedTime(new Date(2026, 10, 28, 12));
  const data = returningData(); data.settings = { ...data.settings, theme, targetFund: 10000, goalName: 'Test goal' };
  data.library.bills = [{ id: 'font-bill', name: 'Internet', amount: 100, dueDay: '30', startMonth: 'November 2026', type: 'Bill', wallet: 'main' }];
  await isolatedApp(data); const before = await storedData(page);
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches || innerWidth < 640);
  const width = page.viewportSize()!.width;
  await navigate(page, 'Expenses'); await page.getByRole('button', { name: /^Manual/ }).click();
  const expense = page.getByRole('dialog', { name: 'Log Expense', exact: true });
  if (touch) await checkFields(expense, width);
  expect(await expense.getByLabel('Amount (₱)', { exact: true }).evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(24);
  await expense.getByLabel('Merchant / Name', { exact: true }).fill('Draft only');
  await page.screenshot({ path: info.outputPath(`expense-font-${theme}.png`) });
  await expense.getByRole('button', { name: 'Cancel', exact: true }).click();
  await navigate(page, 'Bills & Income');
  const search = page.getByRole('textbox', { name: 'Search commitments', exact: true });
  const font = await search.evaluate(element => parseFloat(getComputedStyle(element).fontSize));
  if (touch) expect(font).toBeGreaterThanOrEqual(16); else expect(font).toBeLessThan(16);
  await page.locator('[data-commitment-id="font-bill"]').filter({ visible: true }).getByRole('button', { name: 'Edit', exact: true }).click();
  const bill = page.getByRole('dialog', { name: 'Edit Commitment', exact: true }); if (touch) await checkFields(bill, width);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Inflows', exact: true }).click(); await page.getByRole('button', { name: 'Add New Inflow', exact: true }).click();
  const inflow = page.getByRole('dialog', { name: 'Add New Inflow', exact: true }); if (touch) await checkFields(inflow, width); await page.keyboard.press('Escape');
  await navigate(page, 'Wallets');
  await page.getByRole('region', { name: 'Wallet cards', exact: true }).locator('article').first().getByRole('button', { name: /Total balance/ }).click();
  const balance = page.getByRole('dialog', { name: 'Edit Balance', exact: true });
  expect(await balance.getByRole('spinbutton', { name: 'Balance', exact: true }).evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(30);
  await balance.getByRole('button', { name: 'Close balance editor', exact: true }).click();
  await navigate(page, 'Dashboard'); await page.getByRole('button', { name: 'Configure savings goal', exact: true }).click();
  await page.getByRole('dialog', { name: 'All Goals Modal', exact: true }).getByRole('button', { name: /^Edit goal / }).first().click();
  const goal = page.getByRole('dialog', { name: 'Goal Configuration Modal', exact: true }); if (touch) await checkFields(goal, width); await goal.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: /^Budget Plan/ }).click();
  const overview = page.getByRole('dialog', { name: 'Budget Plan', exact: true }); await overview.getByRole('button', { name: 'Build my budget', exact: true }).click();
  const budget = page.getByRole('dialog', { name: 'Budget setup', exact: true });
  for (let step = 0; step < 6; step++) { if (touch) await checkFields(budget, width); if (step === 2) await budget.getByLabel('Usual daily essentials (₱)', { exact: true }).fill('0'); if (step < 5) await budget.getByRole('button', { name: 'Continue', exact: true }).click(); }
  await budget.getByRole('button', { name: 'Close budget setup', exact: true }).click(); await overview.getByRole('button', { name: 'Close budget plan', exact: true }).click();
  await navigate(page, 'Account'); await page.getByRole('button', { name: 'View Full History', exact: true }).click();
  const history = page.getByRole('dialog', { name: 'Transaction History', exact: true }); await history.getByText('Date range', { exact: true }).click(); if (touch) await checkFields(history, width);
  await page.screenshot({ path: info.outputPath(`history-font-${theme}.png`) });
  expect(await page.locator('meta[name="viewport"]').getAttribute('content')).not.toMatch(/user-scalable\s*=\s*no|maximum-scale\s*=\s*1/);
  expect(await storedData(page)).toEqual(before);
});
