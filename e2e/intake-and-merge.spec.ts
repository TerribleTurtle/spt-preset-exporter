import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures/test';
import { dispatchDragEventWithFile } from './helpers/dom';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');
const MIXED_PROFILE_PATH = path.join(FIXTURES_DIR, 'mixed-profile.json');
const MERGE_PRESETS_PATH = path.join(FIXTURES_DIR, 'merge-item-presets.json');
const MIXED_PROFILE_JSON = readFileSync(MIXED_PROFILE_PATH, 'utf8');
const MERGE_PRESETS_JSON = readFileSync(MERGE_PRESETS_PATH, 'utf8');

test.describe('Intake, paste dialog, drag-drop, and multi-file merge', () => {
  test('supports sample intake, file chooser, dragover/drop replace, and invalid JSON error dismiss', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Try a sample
    await page.getByRole('button', { name: 'Try a sample' }).click();
    await expect(page.locator('header')).toContainText('sample-spt-profile.json');
    await expect(page.locator('header')).toContainText('3 builds');

    // Return to landing via More -> Close file
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Close file' }).click();
    await expect(
      page.getByRole('heading', { name: 'Load your SPT profile to get started' }),
    ).toBeVisible();

    // 2. Choose a file with mixed-profile.json
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Choose a file' }).click(),
    ]);
    await fileChooser.setFiles(MIXED_PROFILE_PATH);

    await expect(page.locator('header')).toContainText('mixed-profile.json');
    await expect(page.locator('header')).toContainText('4 builds');

    // 3. Synthetic DataTransfer dragover banner + drop replace
    await dispatchDragEventWithFile(page, 'dragover', {
      name: 'merge-item-presets.json',
      content: MERGE_PRESETS_JSON,
    });
    await expect(
      page.getByText('Drop a JSON file to open it (replaces your current builds).'),
    ).toBeVisible();

    await dispatchDragEventWithFile(page, 'drop', {
      name: 'merge-item-presets.json',
      content: MERGE_PRESETS_JSON,
    });
    await expect(
      page.getByText('Drop a JSON file to open it (replaces your current builds).'),
    ).toBeHidden();
    await expect(page.locator('header')).toContainText('merge-item-presets.json');
    await expect(page.locator('header')).toContainText('1 build');

    // 4. Invalid JSON file drop -> error alert banner + dismiss
    await dispatchDragEventWithFile(page, 'drop', {
      name: 'broken.json',
      content: '{not-valid-json',
    });
    const alert = page.locator('main [role="alert"]');
    await expect(alert).toBeVisible();
    const alertIssueLink = alert.getByRole('link', { name: 'Report an issue on GitHub' });
    await expect(alertIssueLink).toHaveAttribute(
      'href',
      'https://github.com/TerribleTurtle/spt-preset-exporter/issues',
    );
    await expect(alertIssueLink).toHaveAttribute('target', '_blank');
    await expect(alertIssueLink).toHaveAttribute('rel', 'noopener noreferrer');
    await alert.getByRole('button', { name: 'Dismiss error' }).click();
    await expect(alert).toBeHidden();
  });

  test('supports Paste JSON dialog validation, Load JSON, Add / Merge with preserved _id, Replace, 3-file merge, and Close file', async ({
    page,
  }) => {
    await page.goto('/');

    // Open Paste JSON from landing
    await page.getByRole('button', { name: 'Paste JSON' }).click();
    const dialog = page.getByRole('dialog', { name: 'Paste JSON' });
    await expect(dialog).toBeVisible();

    const textarea = dialog.locator('textarea');
    await expect(textarea).toBeFocused();

    // Invalid JSON stays open with role="alert" and keeps textarea focus
    await textarea.fill('{broken json');
    await dialog.getByRole('button', { name: 'Load JSON' }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(textarea).toBeFocused();

    // Valid Load JSON from landing
    await textarea.fill(MIXED_PROFILE_JSON);
    await dialog.getByRole('button', { name: 'Load JSON' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('header')).toContainText('pasted JSON');
    await expect(page.locator('header')).toContainText('4 builds');

    // Replace with file via Open file so header label shows A + B cleanly on merge
    const [openChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Open file' }).click(),
    ]);
    await openChooser.setFiles(MIXED_PROFILE_PATH);
    await expect(page.locator('header')).toContainText('mixed-profile.json');

    // More -> Paste JSON... -> Add / Merge preserves ItemPresets _id and updates header to A + B
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Paste JSON…' }).click();
    await expect(dialog).toBeVisible();

    await textarea.fill(MERGE_PRESETS_JSON);
    await dialog.getByRole('button', { name: 'Add / Merge' }).click();
    await expect(dialog).toBeHidden();

    await expect(page.locator('header')).toContainText('mixed-profile.json + pasted JSON');
    await expect(page.locator('header')).toContainText('5 builds');

    // Verify preserved preset _id from merge-item-presets.json
    await page.getByRole('button', { name: /Merged M4 Preset/u }).click();
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');
    await inspector.locator('summary', { hasText: 'Export options & IDs' }).click();
    await expect(inspector.getByLabel('Preset ID')).toHaveValue('66f0f0000000000000000099');

    // More -> Add / merge another file... transitions header to "3 files merged"
    await page.getByRole('button', { name: 'More' }).click();
    const [mergeChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Add / merge another file…' }).click(),
    ]);
    await mergeChooser.setFiles(MERGE_PRESETS_PATH);
    await expect(page.locator('header')).toContainText('3 files merged');
    await expect(page.locator('header')).toContainText('6 builds');

    // More -> Paste JSON... -> Replace current replaces all merged builds
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Paste JSON…' }).click();
    await expect(dialog).toBeVisible();
    await textarea.fill(MERGE_PRESETS_JSON);
    await dialog.getByRole('button', { name: 'Replace current' }).click();
    await expect(dialog).toBeHidden();

    await expect(page.locator('header')).toContainText('pasted JSON');
    await expect(page.locator('header')).toContainText('1 build');

    // More -> Close file returns cleanly to landing
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Close file' }).click();
    await expect(
      page.getByRole('heading', { name: 'Load your SPT profile to get started' }),
    ).toBeVisible();
  });
});
