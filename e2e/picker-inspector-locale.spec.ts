import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures/test';
import { asJsonArray, asJsonRecord, getStringField, parseJsonUnknown } from './helpers/dom';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');
const MIXED_PROFILE_PATH = path.join(FIXTURES_DIR, 'mixed-profile.json');
const MOD_LOCALE_PATH = path.join(FIXTURES_DIR, 'mod-locale-en.json');

test.describe('Picker groups, inspector options, attachment tree, and mod locale overlay', () => {
  test('supports two-group selection, indeterminate select-all, search filter, and Included/Skipped toggle', async ({
    page,
  }) => {
    await page.goto('/');
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Choose a file' }).click(),
    ]);
    await fileChooser.setFiles(MIXED_PROFILE_PATH);

    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');

    await expect(picker.getByRole('heading', { name: /Saved builds \(2\)/u })).toBeVisible();
    await expect(picker.getByRole('heading', { name: /Stash & equipped \(2\)/u })).toBeVisible();

    // Saved builds start selected while Stash & equipped start unselected -> Select all is indeterminate
    const selectAll = picker.getByRole('checkbox', { name: 'Select all' });
    await expect(picker).toContainText('2 of 4 selected');
    await expect(selectAll).not.toBeChecked();
    expect(
      await selectAll.evaluate((el) => (el instanceof HTMLInputElement ? el.indeterminate : false)),
    ).toBe(true);

    // Select Stash & equipped group -> Select all becomes fully checked
    await expect(picker.getByRole('button', { name: 'Skip group' })).toHaveCount(1);
    await expect(picker.getByRole('button', { name: 'Select group' })).toHaveCount(1);
    await picker.getByRole('button', { name: 'Select group' }).click();

    await expect(picker).toContainText('4 of 4 selected');
    await expect(selectAll).toBeChecked();
    expect(
      await selectAll.evaluate((el) => (el instanceof HTMLInputElement ? el.indeterminate : false)),
    ).toBe(false);

    // Skip Stash & equipped group -> Select all returns to indeterminate
    const skipGroupButtons = picker.getByRole('button', { name: 'Skip group' });
    await expect(skipGroupButtons).toHaveCount(2);
    await skipGroupButtons.nth(1).click();
    await expect(picker).toContainText('2 of 4 selected');
    expect(
      await selectAll.evaluate((el) => (el instanceof HTMLInputElement ? el.indeterminate : false)),
    ).toBe(true);

    // Re-select group to test Included/Skipped from 4 of 4
    await picker.getByRole('button', { name: 'Select group' }).click();
    await expect(picker).toContainText('4 of 4 selected');

    // Search filter (>3 builds activates search) + empty filter state
    const filterInput = picker.getByLabel('Filter weapon builds');
    await expect(filterInput).toBeVisible();

    await filterInput.fill('AK-74N Folded Custom');
    await expect(picker.getByRole('button', { name: /AK-74N Folded Custom/u })).toBeVisible();
    await expect(picker.getByRole('button', { name: /M4A1 Loaded Custom/u })).toHaveCount(0);

    await filterInput.fill('does-not-exist-weapon');
    await expect(picker.getByText('No builds match “does-not-exist-weapon”.')).toBeVisible();

    await filterInput.fill('');
    await expect(picker.getByRole('button', { name: /M4A1 Loaded Custom/u })).toBeVisible();

    // Included / Skipped inspector toggle
    await inspector.getByRole('button', { name: 'Included' }).click();
    await expect(inspector.getByRole('button', { name: 'Skipped' })).toBeVisible();
    await expect(
      inspector.getByText(
        'Skipped for now — your edits are saved, but this build won’t export until included.',
      ),
    ).toBeVisible();
    await expect(picker).toContainText('3 of 4 selected');

    await inspector.getByRole('button', { name: 'Skipped' }).click();
    await expect(inspector.getByRole('button', { name: 'Included' })).toBeVisible();
    await expect(picker).toContainText('4 of 4 selected');
  });

  test('renders attachment tree, copies custom mod parts, and applies/clears mod en.json overlay', async ({
    page,
  }) => {
    await page.goto('/');
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Choose a file' }).click(),
    ]);
    await fileChooser.setFiles(MIXED_PROFILE_PATH);

    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');

    // Expand Parts list on M4A1 Loaded Custom
    await inspector.locator('summary', { hasText: 'Parts list' }).click();
    await expect(inspector).toContainText('Pistol Grip');
    await expect(inspector).toContainText('mod_pistol_grip');
    await expect(inspector).toContainText('Handguard');
    await expect(inspector).toContainText('mod_handguard');
    await expect(inspector.getByText('Custom part')).toBeVisible();
    await expect(inspector).toContainText('69ee0000aaaa111122220001');

    // Expand Custom mod parts (3) disclosure + Copy IDs
    await picker.locator('summary', { hasText: 'Custom mod parts' }).click();
    await expect(picker).toContainText('Custom mod parts (3)');
    await picker.getByRole('button', { name: 'Copy IDs' }).click();
    await expect(picker.getByRole('button', { name: 'Copied IDs' })).toBeVisible();

    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toContain('69ee0000aaaa111122220001');
    expect(clipboardText).toContain('69ee0000aaaa111122220002');
    expect(clipboardText).toContain('69ee0000aaaa111122220003');

    // Select AK-74N Folded Custom (custom base weapon + custom muzzle)
    await picker.getByRole('button', { name: /AK-74N Folded Custom/u }).click();
    await expect(picker).toContainText('69ee0000aaaa111122220003');
    await expect(inspector).toContainText('69ee0000aaaa111122220003');
    await inspector.locator('summary', { hasText: 'Parts list' }).click();
    await expect(inspector).toContainText('69ee0000aaaa111122220002');

    // More -> Load mod en.json...
    const moreButton = page.getByRole('button', { name: 'More' });
    await expect(moreButton.locator('span.rounded-full')).toHaveCount(0);
    await moreButton.click();
    const [localeChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: /Load mod en\.json…/u }).click(),
    ]);
    await localeChooser.setFiles(MOD_LOCALE_PATH);

    // Olive indicator dot on More button + memory only banner
    await expect(moreButton.locator('span.rounded-full')).toHaveCount(1);
    await expect(picker).toContainText('Mod names from mod-locale-en.json (3 entries · memory only)');

    // Resolved names appear in picker, inspector header, attachment tree, and custom mod deps
    await expect(picker.getByRole('button', { name: /AK-74N Folded Custom/u })).toContainText(
      'Custom AK-74N',
    );
    await expect(inspector).toContainText('Custom AK-74N');
    await expect(inspector).toContainText('Vortex Brake');
    await expect(picker).toContainText('Mk16 Rail');
    await expect(picker).toContainText('Vortex Brake');

    // Clear reverts to raw 24-hex IDs
    await picker.getByRole('button', { name: 'Clear' }).click();
    await expect(moreButton.locator('span.rounded-full')).toHaveCount(0);
    await expect(picker).not.toContainText('memory only');
    await expect(picker.getByRole('button', { name: /AK-74N Folded Custom/u })).toContainText(
      '69ee0000aaaa111122220003',
    );
    await expect(inspector).toContainText('69ee0000aaaa111122220003');
  });

  test('toggles ammo stripping, weapon state, validates Preset ID errors, and regenerates IDs', async ({
    page,
  }) => {
    await page.goto('/');
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Choose a file' }).click(),
    ]);
    await fileChooser.setFiles(MIXED_PROFILE_PATH);

    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');
    const output = page.locator('section[aria-labelledby="output-heading"]');

    const optionsDetails = inspector.locator('details', { hasText: 'Export options & IDs' });
    await optionsDetails.locator('summary').click();

    // Strip loaded ammo: badge + summary label + live JSON update
    await expect(optionsDetails).toContainText('2 ammo items');
    await expect(optionsDetails.locator('summary')).toContainText('Stripping 2 ammo');

    const getFirstPreset = async () => {
      const jsonText = await output.locator('pre code').innerText();
      const parsed = asJsonRecord(parseJsonUnknown(jsonText), 'presets JSON');
      const presetId = await inspector.getByLabel('Preset ID').inputValue();
      return asJsonRecord(parsed[presetId], 'first preset');
    };

    const strippedItems = asJsonArray((await getFirstPreset())['_items'], '_items');
    expect(
      strippedItems.some(
        (item) => getStringField(asJsonRecord(item), '_tpl') === '54527a984bdc2d4e668b4567',
      ),
    ).toBe(false);

    const stripAmmoCheckbox = inspector.getByLabel(/Strip loaded ammo/u);
    await stripAmmoCheckbox.uncheck();
    await expect(optionsDetails.locator('summary')).toContainText('Keeping ammo');

    const keptAmmoItems = asJsonArray((await getFirstPreset())['_items'], '_items');
    expect(
      keptAmmoItems.some(
        (item) => getStringField(asJsonRecord(item), '_tpl') === '54527a984bdc2d4e668b4567',
      ),
    ).toBe(true);

    // Keep fire mode & folded stock state toggle
    await stripAmmoCheckbox.check();
    const keepStateCheckbox = inspector.getByLabel(/Keep fire mode & folded stock state/u);
    await keepStateCheckbox.check();
    await expect(optionsDetails.locator('summary')).toContainText('Keeping state');

    const stateItems = asJsonArray((await getFirstPreset())['_items'], '_items');
    const rootItem = asJsonRecord(stateItems[0], 'root item');
    const rootUpd = asJsonRecord(rootItem['upd'], 'root upd');
    expect(asJsonRecord(rootUpd['FireMode'], 'FireMode')['FireMode']).toBe('fullauto');

    // Preset ID invalid error auto-opens Export options & IDs when switching back
    const presetIdInput = inspector.getByLabel('Preset ID');
    await presetIdInput.fill('not-a-hex-id');
    await expect(optionsDetails.getByRole('alert')).toContainText('24-character hex ID');
    await expect(optionsDetails.locator('summary')).toContainText('Check ID');

    // Switch to 2nd build and capture its Preset ID, then return to 1st build
    await picker.getByRole('button', { name: /AK-74N Folded Custom/u }).click();
    const secondOptionsDetails = inspector.locator('details', { hasText: 'Export options & IDs' });
    await expect(secondOptionsDetails).not.toHaveAttribute('open');
    await secondOptionsDetails.locator('summary').click();
    const secondPresetId = await inspector.getByLabel('Preset ID').inputValue();

    await picker.getByRole('button', { name: /M4A1 Loaded Custom/u }).click();
    await expect(optionsDetails).toHaveAttribute('open');

    // Duplicate Preset ID error
    await inspector.getByLabel('Preset ID').fill(secondPresetId);
    await expect(optionsDetails.getByRole('alert')).toContainText(
      'Another selected build already uses this ID',
    );

    // Per-build New IDs clears duplicate and changes only this build
    await inspector.getByRole('button', { name: 'New IDs' }).click();
    const regeneratedFirstId = await inspector.getByLabel('Preset ID').inputValue();
    expect(regeneratedFirstId).not.toBe(secondPresetId);
    await expect(optionsDetails.getByRole('alert')).toHaveCount(0);

    await picker.getByRole('button', { name: /AK-74N Folded Custom/u }).click();
    await inspector.locator('summary', { hasText: 'Export options & IDs' }).click();
    await expect(inspector.getByLabel('Preset ID')).toHaveValue(secondPresetId);

    // More -> Generate new IDs for all rotates both builds
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Generate new IDs for all' }).click();
    const rotatedSecondId = await inspector.getByLabel('Preset ID').inputValue();
    expect(rotatedSecondId).not.toBe(secondPresetId);

    await picker.getByRole('button', { name: /M4A1 Loaded Custom/u }).click();
    await inspector.locator('summary', { hasText: 'Export options & IDs' }).click();
    const rotatedFirstId = await inspector.getByLabel('Preset ID').inputValue();
    expect(rotatedFirstId).not.toBe(regeneratedFirstId);
  });
});
