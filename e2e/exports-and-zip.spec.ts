import { parseStoreZip } from '../tests/helpers/parseStoreZip';
import { expect, test } from './fixtures/test';
import {
  asJsonArray,
  asJsonRecord,
  getBooleanField,
  getNumberField,
  parseJsonUnknown,
  readDownloadBytes,
  readDownloadText,
} from './helpers/dom';

test.describe('All 4 export formats and WTT .zip bundle integrity', () => {
  test('exports Weapon Presets & Locale JSON with keyboard tabs, Copy, and .json downloads', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try a sample' }).click();

    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');
    const output = page.locator('section[aria-labelledby="output-heading"]');

    const presetsTab = output.getByRole('tab', { name: /Presets JSON/u });
    const localesTab = output.getByRole('tab', { name: /Locale JSON/u });

    await expect(presetsTab).toHaveAttribute('aria-selected', 'true');
    await expect(localesTab).toContainText('Needed');

    // Keyboard tab navigation: ArrowRight, ArrowLeft, End, Home
    await presetsTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(localesTab).toBeFocused();
    await expect(localesTab).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('ArrowLeft');
    await expect(presetsTab).toBeFocused();
    await expect(presetsTab).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('End');
    await expect(localesTab).toBeFocused();
    await expect(localesTab).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('Home');
    await expect(presetsTab).toBeFocused();
    await expect(presetsTab).toHaveAttribute('aria-selected', 'true');

    // Copy verifies clipboard JSON matches preview
    await output.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(output.getByRole('button', { name: 'Copied' })).toBeVisible();
    const copiedText = await page.evaluate(() => navigator.clipboard.readText());
    const copiedPresets = asJsonRecord(parseJsonUnknown(copiedText), 'copied presets');
    expect(Object.keys(copiedPresets)).toHaveLength(3);

    // Download .json (Presets)
    const [presetsDownload] = await Promise.all([
      page.waitForEvent('download'),
      output.getByRole('button', { name: 'Download .json' }).click(),
    ]);
    expect(presetsDownload.suggestedFilename()).toBe('custom-weapon-presets.json');
    const downloadedPresets = asJsonRecord(
      parseJsonUnknown(await readDownloadText(presetsDownload)),
      'downloaded presets',
    );
    expect(Object.keys(downloadedPresets)).toHaveLength(3);

    // Download en.json (Locale)
    await localesTab.click();
    const [localeDownload] = await Promise.all([
      page.waitForEvent('download'),
      output.getByRole('button', { name: 'Download en.json' }).click(),
    ]);
    expect(localeDownload.suggestedFilename()).toBe('en.json');
    const downloadedLocales = asJsonRecord(
      parseJsonUnknown(await readDownloadText(localeDownload)),
      'downloaded locales',
    );
    expect(Object.keys(downloadedLocales)).toHaveLength(3);

    // Unchecking "Show this name in-game" on the only selected build clears Needed badge & shows empty state
    await picker.getByRole('checkbox', { name: 'Select all' }).uncheck();
    await picker.getByRole('checkbox', { name: /Include M4A1 Recce Block II/u }).check();
    await inspector.getByLabel(/Show this name in-game/u).uncheck();

    await expect(localesTab).not.toContainText('Needed');
    await expect(output).toContainText('None of your selected builds use custom names.');
    await expect(output.getByRole('button', { name: 'Download en.json' })).toBeDisabled();
  });

  test('exports Trader Assort (WTT Scheme & Raw), validates trader ID/pricing, and applies per-build overrides', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try a sample' }).click();

    const formatBar = page.locator('section[aria-label="Output format"]');
    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');
    const output = page.locator('section[aria-labelledby="output-heading"]');

    await formatBar.getByText('Trader Assort', { exact: true }).click();
    await expect(output).toContainText('db/CustomAssortSchemes/');
    await expect(output.getByRole('button', { name: 'Download .zip' })).toBeVisible();

    const initialAssort = asJsonRecord(
      parseJsonUnknown(await output.locator('pre code').innerText()),
      'WTT assort JSON',
    );
    expect('mechanic' in initialAssort).toBe(true);

    // Switch to Raw assort.json -> unwrapped top-level assort keys, no .zip button
    await output.getByText('Raw assort.json', { exact: true }).click();
    await expect(output).toContainText('assort.json');
    await expect(output.getByRole('button', { name: 'Download .zip' })).toHaveCount(0);
    const rawAssort = asJsonRecord(
      parseJsonUnknown(await output.locator('pre code').innerText()),
      'raw assort JSON',
    );
    expect(Array.isArray(rawAssort['items'])).toBe(true);
    expect('barter_scheme' in rawAssort).toBe(true);
    expect('loyal_level_items' in rawAssort).toBe(true);

    // Switch back to WTT Scheme -> change trader alias + custom 24-hex trader ID validation
    await output.getByText('WTT Scheme', { exact: true }).click();
    const traderSelect = output.getByLabel('Trader');
    await traderSelect.selectOption('prapor');
    const praporAssort = asJsonRecord(
      parseJsonUnknown(await output.locator('pre code').innerText()),
      'prapor assort JSON',
    );
    expect('prapor' in praporAssort).toBe(true);

    await traderSelect.selectOption('__custom__');
    const customTraderInput = output.getByLabel('Custom trader ID');
    await customTraderInput.fill('invalid-trader');
    await expect(output.getByText('Enter a 24-character hex trader ID (0–9, a–f).')).toBeVisible();
    await expect(output.getByRole('button', { name: 'Download .zip' })).toBeDisabled();

    const validCustomTrader = '5a7c2eca46aef81a7ca2145d';
    await customTraderInput.fill(validCustomTrader);
    const customTraderAssort = asJsonRecord(
      parseJsonUnknown(await output.locator('pre code').innerText()),
      'custom trader assort JSON',
    );
    expect(validCustomTrader in customTraderAssort).toBe(true);

    // Default pricing invalid price shows Check pricing badge and auto-opens disclosure on remount
    const defaultPricingDetails = output.locator('details', {
      hasText: 'Default pricing (all guns)',
    });
    await defaultPricingDetails.locator('summary').click();
    const defaultPriceInput = defaultPricingDetails.getByLabel(/Price \(RUB\)/u);
    await defaultPriceInput.fill('0');
    await expect(defaultPricingDetails.locator('summary')).toContainText('Check pricing');
    await expect(defaultPricingDetails.getByRole('alert')).toContainText('Enter a positive number.');

    // Collapse disclosure, close & reload sample so ExportPreview remounts with invalid defaults -> auto-opens
    await defaultPricingDetails.locator('summary').click();
    await expect(defaultPricingDetails).not.toHaveAttribute('open');
    await expect(defaultPricingDetails.locator('summary')).toContainText('Check pricing');

    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Close file' }).click();
    await page.getByRole('button', { name: 'Try a sample' }).click();

    await expect(defaultPricingDetails).toHaveAttribute('open');
    await expect(defaultPricingDetails.getByRole('alert')).toContainText('Enter a positive number.');

    await defaultPricingDetails.getByLabel(/Price \(RUB\)/u).fill('125000');
    await expect(defaultPricingDetails.locator('summary')).toContainText('125,000 RUB');

    // Per-build Customize / Reset to defaults + Custom offer badge
    await inspector.getByRole('button', { name: 'Customize' }).click();
    await expect(picker.getByText('Custom offer')).toBeVisible();
    await inspector.getByLabel(/Price \(RUB\)/u).fill('77777');
    await inspector.getByText('LL3', { exact: true }).click();

    const overriddenAssort = asJsonRecord(
      parseJsonUnknown(await output.locator('pre code').innerText()),
      'overridden assort JSON',
    );
    const traderScheme = asJsonRecord(overriddenAssort[validCustomTrader], 'trader scheme');
    const barterScheme = asJsonRecord(traderScheme['barter_scheme'], 'barter_scheme');
    const loyaltyItems = asJsonRecord(traderScheme['loyal_level_items'], 'loyal_level_items');
    expect(JSON.stringify(barterScheme)).toContain('77777');
    expect(Object.values(loyaltyItems)).toContain(3);

    await inspector.getByRole('button', { name: 'Reset to defaults' }).click();
    await expect(picker.getByText('Custom offer')).toHaveCount(0);
    const resetAssortText = await output.locator('pre code').innerText();
    expect(resetAssortText).not.toContain('77777');
  });

  test('exports Quest Rewards and standalone Weapon Builds cleanly', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try a sample' }).click();

    const formatBar = page.locator('section[aria-label="Output format"]');
    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    const output = page.locator('section[aria-labelledby="output-heading"]');

    // Quest Rewards
    await formatBar.getByText('Quest Rewards', { exact: true }).click();
    await expect(output).toContainText('Paste into');
    await expect(output).toContainText('rewards');

    const successJson = asJsonRecord(
      parseJsonUnknown(await output.locator('pre code').innerText()),
      'Success rewards JSON',
    );
    expect(asJsonArray(successJson['Success'], 'Success')).toHaveLength(3);

    // Switch stage to Started, validate starting index, toggle findInRaid
    await output.getByText('Started', { exact: true }).click();
    const startIndexInput = output.getByLabel(/Starting index/u);
    await startIndexInput.fill('-1');
    await expect(output.getByText('Enter a whole number (0 or more).')).toBeVisible();

    await startIndexInput.fill('4');
    const findInRaidCheckbox = output.getByLabel(/Mark as Found in Raid/u);
    await findInRaidCheckbox.uncheck();

    const startedJson = asJsonRecord(
      parseJsonUnknown(await output.locator('pre code').innerText()),
      'Started rewards JSON',
    );
    const startedRewards = asJsonArray(startedJson['Started'], 'Started');
    expect(startedRewards).toHaveLength(3);
    const firstReward = asJsonRecord(startedRewards[0], 'first reward');
    expect(getNumberField(firstReward, 'index')).toBe(4);
    expect(getBooleanField(firstReward, 'findInRaid')).toBe(false);

    // Weapon Builds: multi-build array vs single object vs wrapped single array, no "type": "weapon"
    await formatBar.getByText('Weapon Builds', { exact: true }).click();
    const multiBuildsRaw = await output.locator('pre code').innerText();
    expect(multiBuildsRaw).not.toContain('"type"');
    const multiBuilds = asJsonArray(parseJsonUnknown(multiBuildsRaw), 'multi weapon builds');
    expect(multiBuilds).toHaveLength(3);

    // Select only 1 build -> single JSON object
    await picker.getByRole('checkbox', { name: 'Select all' }).uncheck();
    await picker.getByRole('checkbox', { name: /Include M4A1 Recce Block II/u }).check();
    const singleBuildRaw = await output.locator('pre code').innerText();
    expect(singleBuildRaw).not.toContain('"type"');
    const singleBuild = parseJsonUnknown(singleBuildRaw);
    expect(Array.isArray(singleBuild)).toBe(false);
    expect(asJsonRecord(singleBuild, 'single weapon build')['Name']).toBe('M4A1 Recce Block II');

    // Wrap single build in JSON array
    await output.getByLabel(/Wrap single build in JSON array/u).check();
    const wrappedSingle = asJsonArray(
      parseJsonUnknown(await output.locator('pre code').innerText()),
      'wrapped single weapon build',
    );
    expect(wrappedSingle).toHaveLength(1);
  });

  test('verifies WTT .zip sanitization, store-ZIP integrity, cross-bundle blocking error, and partial-pack copy', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try a sample' }).click();

    const formatBar = page.locator('section[aria-label="Output format"]');
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');
    const output = page.locator('section[aria-labelledby="output-heading"]');

    // Filename sanitization round-trip + Reset
    const bundleDetails = output.locator('details', {
      hasText: 'File name & bundle options',
    });
    await bundleDetails.locator('summary').click();

    const filenameInput = output.getByLabel('Base file name');
    await filenameInput.fill('My Pack.json');
    await expect(bundleDetails).toContainText('→ My-Pack');

    await bundleDetails.getByRole('button', { name: 'Reset file name' }).click();
    await expect(filenameInput).toHaveValue('');
    await expect(bundleDetails.locator('summary')).toContainText('custom-weapon-presets.zip');

    // Set sanitized name and download Presets-only .zip
    await filenameInput.fill('My Pack.json');
    const [presetsZipDownload] = await Promise.all([
      page.waitForEvent('download'),
      output.getByRole('button', { name: 'Download .zip' }).click(),
    ]);
    expect(presetsZipDownload.suggestedFilename()).toBe('My-Pack.zip');

    const presetsEntries = parseStoreZip(await readDownloadBytes(presetsZipDownload));
    expect(presetsEntries.map((entry) => entry.path)).toEqual([
      'db/CustomWeaponPresets/My-Pack.json',
      'db/CustomLocales/en.json',
    ]);
    for (const entry of presetsEntries) {
      expect(entry.compressionMethod).toBe(0);
      expect(Object.keys(asJsonRecord(parseJsonUnknown(entry.content), entry.path))).toHaveLength(3);
    }

    // Cross-bundled .zip (Presets + Locales + Trader Assort)
    await bundleDetails.getByLabel(/Also include Trader Assort in \.zip/u).check();
    const [crossZipDownload] = await Promise.all([
      page.waitForEvent('download'),
      output.getByRole('button', { name: 'Download .zip' }).click(),
    ]);
    const crossEntries = parseStoreZip(await readDownloadBytes(crossZipDownload));
    expect(crossEntries.map((entry) => entry.path)).toEqual([
      'db/CustomWeaponPresets/My-Pack.json',
      'db/CustomLocales/en.json',
      'db/CustomAssortSchemes/My-Pack.json',
    ]);
    for (const entry of crossEntries) {
      expect(entry.compressionMethod).toBe(0);
      expect(Object.keys(asJsonRecord(parseJsonUnknown(entry.content), entry.path)).length).toBeGreaterThan(
        0,
      );
    }

    // Collapse bundle options, introduce Assort error, return to Presets -> Download .zip disabled & bundle options auto-opened
    await bundleDetails.locator('summary').click();
    await expect(bundleDetails).not.toHaveAttribute('open');

    await formatBar.getByText('Trader Assort', { exact: true }).click();
    const defaultPricingDetails = output.locator('details', {
      hasText: 'Default pricing (all guns)',
    });
    await defaultPricingDetails.locator('summary').click();
    await defaultPricingDetails.getByLabel(/Price \(RUB\)/u).fill('0');

    await formatBar.getByText('Weapon Presets', { exact: true }).click();
    await expect(output.getByRole('button', { name: 'Download .zip' })).toBeDisabled();
    await expect(bundleDetails).toHaveAttribute('open');
    await expect(output.getByRole('alert').first()).toContainText('Fix the Trader Assort error first');

    // Uncheck cross-bundle to unblock .zip, then trigger partial-pack copy with 1 invalid Preset ID
    await bundleDetails.getByLabel(/Also include Trader Assort in \.zip/u).uncheck();
    await expect(output.getByRole('button', { name: 'Download .zip' })).toBeEnabled();

    await inspector.locator('summary', { hasText: 'Export options & IDs' }).click();
    await inspector.getByLabel('Preset ID').fill('bad-preset-id');
    await expect(output).toContainText(
      'Partial pack (2 files) — fix preset ID errors above to include every selected build.',
    );
    await expect(output.getByRole('button', { name: 'Download .zip' })).toBeEnabled();
  });
});
