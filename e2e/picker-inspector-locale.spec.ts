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

    // Expand Custom mod parts (3) disclosure + inline Load mod IDs shortcut, SPT ID Lens tip, & Copy IDs
    await picker.locator('summary', { hasText: 'Custom mod parts' }).click();
    await expect(picker).toContainText('Custom mod parts (3)');
    await expect(picker.getByRole('button', { name: 'Load mod IDs…' })).toBeVisible();
    await expect(picker).toContainText('Single mod');
    await expect(picker).toContainText('All mods at once');
    await expect(picker).toContainText('Ctrl+Shift+P');
    await expect(picker).toContainText('SPT ID Lens: Export .sptids.jsonc from Mod');
    const idLensDrawerLink = picker.getByRole('link', { name: 'SPT ID Lens' });
    await expect(idLensDrawerLink).toHaveAttribute(
      'href',
      'https://github.com/TerribleTurtle/spt-id-lens#custom-ids-sptidsjsonc',
    );
    await expect(idLensDrawerLink).toHaveAttribute('target', '_blank');
    await expect(idLensDrawerLink).toHaveAttribute('rel', 'noopener noreferrer');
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

    // More -> Load mod IDs...
    const moreButton = page.getByRole('button', { name: 'More' });
    await expect(moreButton.locator('span.rounded-full')).toHaveCount(0);
    await moreButton.click();
    const [localeChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('header').getByRole('button', { name: /Load mod IDs…/u }).click(),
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

  test('supports multi-file cumulative .jsonc/.sptids/WTT overlay, updates custom stash/equipped names, and detects stripped custom weapons', async ({
    page,
  }) => {
    const CUSTOM_RIFLE_TPL = '69cc00001111222233330001';
    const CUSTOM_STRIPPED_TPL = '69cc00001111222233330002';
    const CUSTOM_MUZZLE_TPL = '69cc00001111222233330003';

    const customProfileJson = JSON.stringify({
      userbuilds: {
        weaponBuilds: [
          {
            Id: '66f0d1000000000000000099',
            Name: 'Saved Vanilla M4',
            Root: '66f0d1100000000000000099',
            Items: [
              { _id: '66f0d1100000000000000099', _tpl: '5447a9cd4bdc2dbd208b4567' },
              {
                _id: '66f0d1100000000000000098',
                _tpl: CUSTOM_MUZZLE_TPL,
                parentId: '66f0d1100000000000000099',
                slotId: 'mod_muzzle',
              },
            ],
          },
        ],
      },
      characters: {
        pmc: {
          Inventory: {
            equipment: 'equip_root',
            stash: 'stash_root',
            items: [
              { _id: 'equip_root', _tpl: '55d7217a4bdc2d86028b456d' },
              { _id: 'stash_root', _tpl: '566abbc34bdc2d92178b4576' },
              {
                _id: 'eq_custom_rifle',
                _tpl: CUSTOM_RIFLE_TPL,
                parentId: 'equip_root',
                slotId: 'FirstPrimaryWeapon',
              },
              {
                _id: 'stash_stripped_pistol',
                _tpl: CUSTOM_STRIPPED_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
            ],
          },
        },
      },
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Paste JSON' }).click();
    const dialog = page.getByRole('dialog', { name: 'Paste JSON' });
    await dialog.locator('textarea').fill(customProfileJson);
    await dialog.getByRole('button', { name: 'Load JSON' }).click();
    await expect(dialog).toBeHidden();

    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');

    // Before loading mod IDs: equipped custom weapon uses raw 24-hex name, stripped custom stash weapon is not matched
    await expect(picker.getByRole('heading', { name: /Stash & equipped \(1\)/u })).toBeVisible();
    await expect(
      picker.getByRole('button', { name: new RegExp(`${CUSTOM_RIFLE_TPL} \\(Primary\\)`, 'u') }),
    ).toBeVisible();

    // Verify locale input accepts multiple .json/.jsonc/.sptids files
    const localeInput = page.locator('input[type="file"][multiple]');
    await expect(localeInput).toHaveAttribute('accept', /\.json,\.jsonc,\.sptids/u);

    // Load 2 files together: WTT CustomItems JSONC (comments + trailing comma) + .sptids v1
    const wttJsonc = `{
      // WTT CustomItems definition with trailing commas
      "${CUSTOM_RIFLE_TPL}": {
        "itemTplToClone": "5447a9cd4bdc2dbd208b4567",
        "locales": {
          "en": {
            "name": "MK18 Mod 1 Full",
            "shortName": "MK18 Mod 1",
          },
        },
      },
    }`;
    const sptidsV1 = JSON.stringify({
      schemaVersion: 1,
      [CUSTOM_STRIPPED_TPL]: {
        name: 'Custom 2011 Tactical',
        shortName: 'Custom 2011',
        kind: 'item',
        parentId: '5447b5cf4bdc2d65278b4567',
      },
    });

    const moreButton = page.getByRole('button', { name: 'More' });
    await moreButton.click();
    const [firstChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: /Load mod IDs…/u }).click(),
    ]);
    await firstChooser.setFiles([
      { name: 'wtt-weapons.jsonc', mimeType: 'application/json', buffer: Buffer.from(wttJsonc) },
      { name: 'custom.sptids', mimeType: 'application/json', buffer: Buffer.from(sptidsV1) },
    ]);

    // Banner reports merged files, entries, and weapons; stripped weapon matches; equipped default name updates
    await expect(picker).toContainText(
      'Mod names from wtt-weapons.jsonc + custom.sptids (2 entries · 2 weapons · memory only)',
    );
    await expect(picker.getByRole('heading', { name: /Stash & equipped \(2\)/u })).toBeVisible();
    await expect(picker.getByRole('button', { name: /MK18 Mod 1 \(Primary\)/u })).toBeVisible();
    await expect(picker.getByRole('button', { name: /Custom 2011 \(Stash\)/u })).toBeVisible();

    // Selecting equipped custom weapon shows updated default name in Inspector too
    await picker.getByRole('button', { name: /MK18 Mod 1 \(Primary\)/u }).click();
    await expect(inspector.getByLabel('Preset name')).toHaveValue('MK18 Mod 1 (Primary)');

    // Cumulative merge: add a 3rd locale file via the inline Custom mod parts button without losing previous files
    const extraLocaleJson = JSON.stringify({
      [`${CUSTOM_MUZZLE_TPL} ShortName`]: 'SureFire RC2',
    });
    await picker.locator('summary', { hasText: 'Custom mod parts' }).click();
    const [secondChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      picker.getByRole('button', { name: 'Add mod IDs…' }).click(),
    ]);
    await secondChooser.setFiles([
      { name: 'extra-en.json', mimeType: 'application/json', buffer: Buffer.from(extraLocaleJson) },
    ]);

    await expect(picker).toContainText('Mod names from 3 files (3 entries · 2 weapons · memory only)');
    await expect(picker).toContainText('SureFire RC2');
    await expect(picker.getByRole('button', { name: /Custom 2011 \(Stash\)/u })).toBeVisible();

    // Clear removes overlay, reverts unedited default name, and drops stripped custom stash weapon
    await picker.getByRole('button', { name: 'Clear' }).click();
    await expect(picker).not.toContainText('memory only');
    await expect(picker.getByRole('heading', { name: /Stash & equipped \(1\)/u })).toBeVisible();
    await expect(
      picker.getByRole('button', { name: new RegExp(`${CUSTOM_RIFLE_TPL} \\(Primary\\)`, 'u') }),
    ).toBeVisible();
    await expect(picker.getByRole('button', { name: /Custom 2011 \(Stash\)/u })).toHaveCount(0);
  });

  test('recovers from partial multi-file errors, resolves reverse-ordered cross-file clones, preserves manual renames, and supports mod-first profile loading', async ({
    page,
  }) => {
    const BASE_CUSTOM_TPL = '69dd00001111222233330001';
    const VARIANT_CUSTOM_TPL = '69dd00001111222233330002';

    const mixedProfile = JSON.stringify({
      userbuilds: { weaponBuilds: [] },
      characters: {
        pmc: {
          Inventory: {
            equipment: 'equip_root',
            stash: 'stash_root',
            items: [
              { _id: 'equip_root', _tpl: '55d7217a4bdc2d86028b456d' },
              { _id: 'stash_root', _tpl: '566abbc34bdc2d92178b4576' },
              {
                _id: 'eq_base',
                _tpl: BASE_CUSTOM_TPL,
                parentId: 'equip_root',
                slotId: 'FirstPrimaryWeapon',
              },
              {
                _id: 'stash_stripped_variant',
                _tpl: VARIANT_CUSTOM_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
            ],
          },
        },
      },
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Paste JSON' }).click();
    const dialog = page.getByRole('dialog', { name: 'Paste JSON' });
    await dialog.locator('textarea').fill(mixedProfile);
    await dialog.getByRole('button', { name: 'Load JSON' }).click();
    await expect(dialog).toBeHidden();

    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');
    const output = page.locator('section[aria-labelledby="output-heading"]');

    // Manually rename the equipped custom gun before loading mod files
    await inspector.getByLabel('Preset name').fill('Operator Custom Rifle');
    await expect(picker.getByRole('button', { name: /Operator Custom Rifle/u })).toBeVisible();

    // Multi-file pick with reverse-ordered cross-file clone (variant BEFORE base) + 1 broken JSONC file
    const variantOnlyJson = JSON.stringify({
      [VARIANT_CUSTOM_TPL]: {
        itemTplToClone: BASE_CUSTOM_TPL,
      },
    });
    const brokenJsonc = `{ "${BASE_CUSTOM_TPL}": "Broken" /* unterminated`;
    const baseAndNamesJsonc = `{
      "${BASE_CUSTOM_TPL}": {
        "itemTplToClone": "5447a9cd4bdc2dbd208b4567",
        "locales": { "en": { "shortName": "MK18 Base" } },
      },
      "${VARIANT_CUSTOM_TPL} ShortName": "MK18 FDE",
    }`;

    const moreButton = page.getByRole('button', { name: 'More' });
    await moreButton.click();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: /Load mod IDs…/u }).click(),
    ]);
    await chooser.setFiles([
      { name: 'a-variant.json', mimeType: 'application/json', buffer: Buffer.from(variantOnlyJson) },
      { name: 'broken.jsonc', mimeType: 'application/json', buffer: Buffer.from(brokenJsonc) },
      {
        name: 'z-base.jsonc',
        mimeType: 'application/json',
        buffer: Buffer.from(baseAndNamesJsonc),
      },
    ]);

    // Partial failure surfaces error alert for broken.jsonc while still merging valid files & resolving reverse clone
    const alert = page.locator('main [role="alert"]').first();
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('broken.jsonc');
    await alert.getByRole('button', { name: 'Dismiss error' }).click();
    await expect(alert).toBeHidden();

    await expect(picker).toContainText(
      'Mod names from a-variant.json + z-base.jsonc (2 entries · 2 weapons · memory only)',
    );
    // Manual rename is preserved on eq_base while stripped variant is detected with overlay name
    await expect(picker.getByRole('button', { name: /Operator Custom Rifle/u })).toBeVisible();
    await expect(picker.getByRole('button', { name: /MK18 FDE \(Stash\)/u })).toBeVisible();

    // Load-order permutation: open a profile containing ONLY the stripped custom stash weapon while mod IDs are already in memory
    const strippedOnlyProfile = JSON.stringify({
      userbuilds: { weaponBuilds: [] },
      characters: {
        pmc: {
          Inventory: {
            equipment: 'equip_root',
            stash: 'stash_root',
            items: [
              { _id: 'equip_root', _tpl: '55d7217a4bdc2d86028b456d' },
              { _id: 'stash_root', _tpl: '566abbc34bdc2d92178b4576' },
              {
                _id: 'stash_only_variant',
                _tpl: VARIANT_CUSTOM_TPL,
                parentId: 'stash_root',
                slotId: 'hideout',
              },
            ],
          },
        },
      },
    });

    await moreButton.click();
    await page.getByRole('button', { name: 'Paste JSON…' }).click();
    await dialog.locator('textarea').fill(strippedOnlyProfile);
    await dialog.getByRole('button', { name: 'Replace current' }).click();
    await expect(dialog).toBeHidden();

    // Stripped-only profile loads cleanly, auto-selects, and exports overlay name in Locale JSON
    await expect(picker).toContainText('1 of 1 selected');
    await expect(picker.getByRole('button', { name: /MK18 FDE \(Stash\)/u })).toBeVisible();
    await output.getByRole('tab', { name: /Locale JSON/u }).click();
    await expect(output.locator('pre code')).toContainText('MK18 FDE (Stash)');

    // Manually rename then Clear mod IDs -> custom-only session stays intact and manual rename survives
    await inspector.getByLabel('Preset name').fill('Kept Boss Rifle');
    await picker.getByRole('button', { name: 'Clear' }).click();
    await expect(picker).not.toContainText('memory only');
    await expect(picker.getByRole('button', { name: /Kept Boss Rifle/u })).toBeVisible();
    await expect(output.locator('pre code')).toContainText('Kept Boss Rifle');
  });
});
