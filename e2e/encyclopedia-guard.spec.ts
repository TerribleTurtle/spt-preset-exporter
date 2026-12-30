import { expect, test } from './fixtures/test';
import { asJsonRecord, parseJsonUnknown } from './helpers/dom';

test.describe('_encyclopedia crash guard and duplicate weapon conflict detection', () => {
  test('omits _encyclopedia by default, guards single/duplicate toggles, warns across WTT Assort cross-bundle, and clears when skipped', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try a sample' }).click();

    const formatBar = page.locator('section[aria-label="Output format"]');
    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');
    const output = page.locator('section[aria-labelledby="output-heading"]');

    // Default state: _encyclopedia omitted in JSON and Export options & IDs closed
    const initialPreview = await output.locator('pre code').innerText();
    expect(initialPreview).not.toContain('"_encyclopedia"');
    const optionsDetails = inspector.locator('details', { hasText: 'Export options & IDs' });
    await expect(optionsDetails).not.toHaveAttribute('open');

    // Toggle _encyclopedia on 1st M4A1 build
    await optionsDetails.locator('summary').click();
    await inspector.getByLabel(/Set as default preset/u).check();

    await expect(optionsDetails.getByRole('alert')).toContainText(
      'Heads up: this can crash SPT on startup',
    );
    await expect(optionsDetails.getByRole('alert')).toContainText(
      'Vanilla guns already have a default preset.',
    );
    await expect(optionsDetails.locator('summary')).toContainText('Crash warning');

    const firstM4Row = picker.locator('li', { hasText: 'M4A1 Recce Block II' });
    await expect(firstM4Row).toContainText('_encyclopedia');

    const withOneEnc = asJsonRecord(
      parseJsonUnknown(await output.locator('pre code').innerText()),
      'presets with one _encyclopedia',
    );
    expect(
      Object.values(withOneEnc).some(
        (preset) => asJsonRecord(preset)['_encyclopedia'] === '5447a9cd4bdc2dbd208b4567',
      ),
    ).toBe(true);

    // Switch to AK-74N (closed) and back to M4A1 -> Export options & IDs stays auto-opened
    await picker.getByRole('button', { name: /AK-74N Night Scout/u }).click();
    await expect(optionsDetails).not.toHaveAttribute('open');

    await picker.getByRole('button', { name: /M4A1 Recce Block II/u }).click();
    await expect(optionsDetails).toHaveAttribute('open');

    // Toggle _encyclopedia on 2nd M4A1 build (Custom Modded Carbine uses base M4A1 _tpl)
    await picker.getByRole('button', { name: /Custom Modded Carbine/u }).click();
    await optionsDetails.locator('summary').click();
    await inspector.getByLabel(/Set as default preset/u).check();

    // Inspector alert updates to duplicate-weapon copy
    await expect(optionsDetails.getByRole('alert')).toContainText(
      'You already have more than one preset for this gun with _encyclopedia turned on.',
    );

    // ExportPreview conflict alert + row warning icons + red .zip conflict warning (button remains enabled)
    await expect(output.getByRole('alert')).toContainText(
      'More than one preset for M4A1 (5447a9cd4bdc2dbd208b4567) has _encyclopedia turned on',
    );
    const secondM4Row = picker.locator('li', { hasText: 'Custom Modded Carbine' });
    await expect(firstM4Row.locator('button svg.text-\\[var\\(--danger-text\\)\\]')).toHaveCount(1);
    await expect(secondM4Row.locator('button svg.text-\\[var\\(--danger-text\\)\\]')).toHaveCount(1);

    await expect(output).toContainText(
      'Fix the _encyclopedia conflict above before installing this .zip.',
    );
    await expect(output.getByRole('button', { name: 'Download .zip' })).toBeEnabled();

    // Assort WTT cross-bundle conflict banner
    await formatBar.getByText('Trader Assort', { exact: true }).click();
    const bundleDetails = output.locator('details', {
      hasText: 'File name & bundle options',
    });
    await bundleDetails.locator('summary').click();
    await bundleDetails.getByLabel(/Also include Presets \+ en\.json in \.zip/u).check();
    await expect(output.getByRole('alert')).toContainText(
      'More than one bundled preset for M4A1 (5447a9cd4bdc2dbd208b4567) has _encyclopedia turned on',
    );

    // Skip 1 of the 2 conflicting M4A1 builds -> conflict banner clears in Assort & Presets
    await secondM4Row.getByRole('checkbox').uncheck();
    await expect(output.getByRole('alert')).toHaveCount(0);

    await formatBar.getByText('Weapon Presets', { exact: true }).click();
    await expect(output.getByRole('alert')).toHaveCount(0);
    await expect(output).toContainText('Ready-to-drop WTT pack');
  });
});
