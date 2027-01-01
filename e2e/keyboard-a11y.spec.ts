import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Dropdown & Modal Keyboard Accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockTierboardApi(page);
    await page.goto('/board');
    await page.evaluate(() => {
      localStorage.setItem('tierboard:userVotes', '3');
    });
    await page.reload();
    await expect(page.locator('.lb-tbody a.lb-row').first()).toBeVisible();
  });

  test('SectorDropdown supports ARIA listbox semantics, keyboard navigation, typeahead, and focus restoration', async ({ page }) => {
    const trigger = page.locator('button[aria-haspopup="listbox"]');
    await expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toContainText('All sectors');

    // Focus trigger and open with ArrowDown
    await trigger.focus();
    await page.keyboard.press('ArrowDown');

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const controlsId = await trigger.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();

    const listbox = page.locator(`#${controlsId}`);
    await expect(listbox).toHaveAttribute('role', 'listbox');

    const options = listbox.getByRole('option');
    const count = await options.count();
    expect(count).toBeGreaterThan(5);
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    await expect(options.first()).toBeFocused();

    // Navigate down twice and capture screenshot showing keyboard focus state
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(2)).toBeFocused();

    await page.screenshot({
      path: 'tmp-pr-a11y-screenshots/pr10-sector-keyboard-focus.png',
      fullPage: false,
    });

    // End / Home navigation
    await page.keyboard.press('End');
    await expect(options.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(options.first()).toBeFocused();

    // ArrowUp wraps to last
    await page.keyboard.press('ArrowUp');
    await expect(options.last()).toBeFocused();

    // Typeahead jump ('d' -> Defense or Data)
    await page.keyboard.press('d');
    const focusedText = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    expect(focusedText.toLowerCase().startsWith('d')).toBe(true);

    // Escape closes and restores focus to trigger
    await page.keyboard.press('Escape');
    await expect(listbox).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();

    // Re-open with Space, move to AI Lab, select with Enter
    await page.keyboard.press('Space');
    await expect(listbox).toBeVisible();
    await page.keyboard.press('ArrowDown');
    const selectedLabel = (await page.evaluate(() => document.activeElement?.querySelector('span')?.textContent?.trim() ?? ''));
    expect(selectedLabel.length).toBeGreaterThan(0);
    await page.keyboard.press('Enter');

    await expect(listbox).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toContainText(selectedLabel);
  });

  test('CohortPicker supports ARIA menu semantics, Arrow navigation, and Escape focus restoration', async ({ page }) => {
    const trigger = page.locator('button.cohort-btn');
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await trigger.focus();
    await page.keyboard.press('ArrowDown');

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const controlsId = await trigger.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();

    const menu = page.locator(`#${controlsId}`);
    await expect(menu).toHaveAttribute('role', 'menu');

    const items = menu.getByRole('menuitemradio');
    const count = await items.count();
    expect(count).toBeGreaterThan(1);
    await expect(items.first()).toHaveAttribute('aria-disabled', 'true');
    await expect(items.first()).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(items.first()).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
  });

  test('SuggestModal supports dialog ARIA, label bindings, aria-pressed chips, focus trap, and focus restoration', async ({ page }) => {
    const trigger = page.getByRole('button', { name: '+ Missing a company?' });
    await trigger.focus();
    await trigger.click();

    const dialog = page.getByRole('dialog', { name: 'Suggest a company' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    const labelledBy = await dialog.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    await expect(dialog.locator(`#${labelledBy}`)).toHaveText('Suggest a company');

    // Label bindings via htmlFor/id
    const nameInput = dialog.getByLabel('Company name');
    const taglineInput = dialog.getByLabel(/Tagline/i);
    await expect(nameInput).toBeFocused();
    await nameInput.fill('Palantir');
    await taglineInput.fill('Data & AI platforms');

    // Sector chips expose aria-pressed
    const aiChip = dialog.locator('.modal-sector-chip', { hasText: 'AI Lab' });
    const defenseChip = dialog.locator('.modal-sector-chip', { hasText: 'Defense' });
    await expect(aiChip).toHaveAttribute('aria-pressed', 'false');
    await aiChip.click();
    await expect(aiChip).toHaveAttribute('aria-pressed', 'true');
    await defenseChip.focus();
    await page.keyboard.press('Enter');
    await expect(defenseChip).toHaveAttribute('aria-pressed', 'true');

    await page.screenshot({
      path: 'tmp-pr-a11y-screenshots/pr10-suggest-modal-focus.png',
      fullPage: false,
    });

    // Focus trap: Shift+Tab from first focusable wraps to last focusable inside dialog
    const closeBtn = dialog.getByRole('button', { name: 'Close' });
    const submitBtn = dialog.getByRole('button', { name: 'Submit suggestion' });
    await closeBtn.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(submitBtn).toBeFocused();

    // Tab from last focusable wraps back to first focusable inside dialog
    await page.keyboard.press('Tab');
    await expect(closeBtn).toBeFocused();

    // Escape closes and restores focus to trigger
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    // Close button also restores focus to trigger
    await trigger.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
});
