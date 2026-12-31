import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const HEADERS_FILE = path.join(REPO_ROOT, 'public', '_headers');
const MIXED_PROFILE_PATH = path.join(__dirname, 'fixtures', 'mixed-profile.json');
const MERGE_PRESETS_JSON = readFileSync(
  path.join(__dirname, 'fixtures', 'merge-item-presets.json'),
  'utf8',
);

function parseExpectedHeaders(): Readonly<Record<string, string>> {
  const raw = readFileSync(HEADERS_FILE, 'utf8');
  const expected: Record<string, string> = {};
  let inGlobal = false;
  for (const line of raw.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    if (!line.startsWith(' ') && !line.startsWith('\t')) {
      inGlobal = trimmed === '/*';
      continue;
    }
    if (!inGlobal) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx > 0) {
      const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
      const value = trimmed.slice(colonIdx + 1).trim();
      expected[key] = value;
    }
  }
  return expected;
}

async function expectNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected (${contextLabel}): scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

test.describe('Responsive mobile layout, accessibility, focus restoration, and CSP invariants', () => {
  for (const viewport of [
    { width: 320, height: 568, label: '320x568' },
    { width: 390, height: 844, label: '390x844' },
  ]) {
    test(`maintains zero horizontal overflow at ${viewport.label} across landing, all sections, all 4 formats, popover, and dialog`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/');

      await expectNoHorizontalOverflow(page, `${viewport.label} landing`);

      // Load sample profile to enter workbench
      await page.getByRole('button', { name: 'Try a sample' }).click();
      await expectNoHorizontalOverflow(page, `${viewport.label} 1. Builds`);

      const mobileNav = page.locator('nav[aria-label="Workbench sections"]');
      const formatBar = page.locator('section[aria-label="Output format"]');

      // Check 2. Customize and 3. Export across all 4 formats
      for (const formatLabel of [
        'Weapon Presets',
        'Trader Assort',
        'Quest Rewards',
        'Weapon Builds',
      ]) {
        await formatBar.getByText(formatLabel, { exact: true }).click();
        await mobileNav.getByRole('button', { name: /2\. Customize/u }).click();
        await expectNoHorizontalOverflow(page, `${viewport.label} Customize (${formatLabel})`);

        await mobileNav.getByRole('button', { name: /3\. Export/u }).click();
        await expectNoHorizontalOverflow(page, `${viewport.label} Export (${formatLabel})`);
      }

      // Open More popover
      await page.getByRole('button', { name: 'More' }).click();
      await expectNoHorizontalOverflow(page, `${viewport.label} More popover`);

      // Load 2 mod files to verify multi-file olive banner + updated More popover do not overflow
      const [localeChooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('button', { name: /Load mod IDs…/u }).click(),
      ]);
      await localeChooser.setFiles([
        {
          name: 'wtt-custom-weapons.jsonc',
          mimeType: 'application/json',
          buffer: Buffer.from(
            '{"69ee00001111222233330001": {"itemTplToClone": "5447a9cd4bdc2dbd208b4567", "locales": {"en": {"shortName": "MK18"}}}}',
          ),
        },
        {
          name: 'extra-parts.sptids',
          mimeType: 'application/json',
          buffer: Buffer.from('{"schemaVersion": 1, "69ee00001111222233330002": "Rail"}'),
        },
      ]);
      await mobileNav.getByRole('button', { name: /1\. Builds/u }).click();
      await expectNoHorizontalOverflow(page, `${viewport.label} multi-file mod banner`);

      await page.getByRole('button', { name: 'More' }).click();
      await expectNoHorizontalOverflow(page, `${viewport.label} More popover (overlay active)`);

      // Open Paste JSON dialog
      await page.getByRole('button', { name: 'Paste JSON…' }).click();
      await expect(page.getByRole('dialog', { name: 'Paste JSON' })).toBeVisible();
      await expectNoHorizontalOverflow(page, `${viewport.label} Paste JSON dialog`);
      await page.keyboard.press('Escape');
    });
  }

  test('mobile switcher updates aria-current, resets scroll, restores heading focus, and desktop does not steal focus', async ({
    page,
  }) => {
    // 1. Mobile (320x568) navigation, scroll reset, and heading focus
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Choose a file' }).click(),
    ]);
    await fileChooser.setFiles(MIXED_PROFILE_PATH);

    const mobileNav = page.locator('nav[aria-label="Workbench sections"]');
    const buildsTab = mobileNav.getByRole('button', { name: /1\. Builds/u });
    const customizeTab = mobileNav.getByRole('button', { name: /2\. Customize/u });
    const exportTab = mobileNav.getByRole('button', { name: /3\. Export/u });

    await expect(buildsTab).toHaveAttribute('aria-current', 'step');

    // Scroll down so the bottom-most stash build is already inside the viewport (no Playwright pre-click scroll)
    const picker = page.locator('section[aria-labelledby="picker-heading"]');
    await picker.locator('summary', { hasText: 'Custom mod parts' }).click();
    await expectNoHorizontalOverflow(page, '320x568 Custom mod parts disclosure');
    await picker.locator('summary', { hasText: 'Custom mod parts' }).click();

    const lastBuildButton = picker.locator('ul button').last();
    await lastBuildButton.scrollIntoViewIfNeeded();
    const preClickState = await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const navRect = document
        .querySelector('nav[aria-label="Workbench sections"]')
        ?.getBoundingClientRect();
      return {
        scrollY: window.scrollY,
        navTop: navRect?.top ?? -1,
      };
    });
    expect(preClickState.scrollY).toBeGreaterThan(100);

    const lastButtonBox = await lastBuildButton.boundingBox();
    expect(lastButtonBox).not.toBeNull();
    if (lastButtonBox !== null) {
      expect(lastButtonBox.y).toBeGreaterThanOrEqual(0);
      expect(lastButtonBox.y + lastButtonBox.height).toBeLessThanOrEqual(568);
    }

    // Click already-visible build row -> switches to 2. Customize, resets scroll via scrollIntoView, focuses #inspector-heading
    await lastBuildButton.click();

    await expect(customizeTab).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('#inspector-heading')).toBeFocused();
    const afterSwitchY = await page.evaluate(() => window.scrollY);
    expect(afterSwitchY).toBeLessThan(preClickState.scrollY);

    // All builds -> 1. Builds + #picker-heading focus
    await page.getByRole('button', { name: 'All builds' }).click();
    await expect(buildsTab).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('#picker-heading')).toBeFocused();

    // Continue to Export -> 3. Export + #output-heading focus
    await page.getByRole('button', { name: /Continue to Export/u }).click();
    await expect(exportTab).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('#output-heading')).toBeFocused();

    // 2. Desktop (1280x800) negative check: clicking a build row does NOT steal focus to #inspector-heading
    await page.setViewportSize({ width: 1280, height: 800 });
    const m4RowButton = picker.getByRole('button', { name: /M4A1 Loaded Custom/u });
    await m4RowButton.click();
    await expect(page.locator('#inspector-heading')).not.toBeFocused();
    await expect(m4RowButton).toBeFocused();
  });

  test('mobile error dots scope correctly for default pricing, per-build overrides, and _encyclopedia conflicts', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Try a sample' }).click();

    const formatBar = page.locator('section[aria-label="Output format"]');
    const mobileNav = page.locator('nav[aria-label="Workbench sections"]');
    const customizeTab = mobileNav.getByRole('button', { name: /2\. Customize/u });
    const exportTab = mobileNav.getByRole('button', { name: /3\. Export/u });
    const inspector = page.locator('section[aria-labelledby="inspector-heading"]');
    const output = page.locator('section[aria-labelledby="output-heading"]');

    // 1. Invalid default assort pricing flags 3. Export only (not 2. Customize)
    await formatBar.getByText('Trader Assort', { exact: true }).click();
    await exportTab.click();
    const defaultPricingDetails = output.locator('details', {
      hasText: 'Default pricing (all guns)',
    });
    await defaultPricingDetails.locator('summary').click();
    await defaultPricingDetails.getByLabel(/Price \(RUB\)/u).fill('0');

    await expect(exportTab).toContainText('(has errors)');
    await expect(customizeTab).not.toContainText('(needs attention)');

    // Restore valid default pricing -> clears dot
    await defaultPricingDetails.getByLabel(/Price \(RUB\)/u).fill('100000');
    await expect(exportTab).not.toContainText('(has errors)');

    // 2. Invalid per-build override flags BOTH 2. Customize and 3. Export
    await customizeTab.click();
    await inspector.getByRole('button', { name: 'Customize' }).click();
    await inspector.getByLabel(/Price \(RUB\)/u).fill('0');

    await expect(customizeTab).toContainText('(needs attention)');
    await expect(exportTab).toContainText('(has errors)');

    await inspector.getByRole('button', { name: 'Reset to defaults' }).click();
    await expect(customizeTab).not.toContainText('(needs attention)');
    await expect(exportTab).not.toContainText('(has errors)');

    // 3. _encyclopedia conflict flags 2. Customize and 3. Export, clears when one build is skipped
    await formatBar.getByText('Weapon Presets', { exact: true }).click();
    await inspector.locator('summary', { hasText: 'Export options & IDs' }).click();
    await inspector.getByLabel(/Set as default preset/u).check();

    await page.getByRole('button', { name: 'All builds' }).click();
    await page
      .locator('section[aria-labelledby="picker-heading"]')
      .getByRole('button', { name: /Custom Modded Carbine/u })
      .click();
    await inspector.locator('summary', { hasText: 'Export options & IDs' }).click();
    await inspector.getByLabel(/Set as default preset/u).check();

    await expect(customizeTab).toContainText('(needs attention)');
    await expect(exportTab).toContainText('(has errors)');

    // Skip this build -> conflict dots clear on both tabs
    await inspector.getByRole('button', { name: 'Included' }).click();
    await expect(customizeTab).not.toContainText('(needs attention)');
    await expect(exportTab).not.toContainText('(has errors)');
  });

  test('More popover and Paste JSON dialog manage aria-expanded, focusout, outside clicks, and focus return', async ({
    page,
  }) => {
    await page.goto('/');

    // Landing Paste JSON -> Escape and Cancel restore focus to landing Paste JSON button
    const landingPasteButton = page.getByRole('button', { name: 'Paste JSON' });
    const dialog = page.getByRole('dialog', { name: 'Paste JSON' });

    await landingPasteButton.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(landingPasteButton).toBeFocused();

    await landingPasteButton.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(landingPasteButton).toBeFocused();

    // Enter workbench
    await page.getByRole('button', { name: 'Try a sample' }).click();

    const moreButton = page.getByRole('button', { name: 'More' });
    await expect(moreButton).toHaveAttribute('aria-expanded', 'false');

    // Open More, Tab inside keeps menu open, Tab past Close file closes via focusout
    await moreButton.click();
    await expect(moreButton).toHaveAttribute('aria-expanded', 'true');

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Add / merge another file…' })).toBeFocused();
    await expect(moreButton).toHaveAttribute('aria-expanded', 'true');

    // Focus Close file (last item in More menu), then Tab past it -> focusout closes menu
    const closeFileButton = page.getByRole('button', { name: 'Close file' });
    await closeFileButton.focus();
    await expect(moreButton).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(moreButton).toHaveAttribute('aria-expanded', 'false');

    // Outside pointerdown closes More menu
    await moreButton.click();
    await expect(moreButton).toHaveAttribute('aria-expanded', 'true');
    await page.locator('h1').click();
    await expect(moreButton).toHaveAttribute('aria-expanded', 'false');

    // Escape closes More menu and restores focus to More button
    await moreButton.click();
    await expect(moreButton).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(moreButton).toHaveAttribute('aria-expanded', 'false');
    await expect(moreButton).toBeFocused();

    // More -> Generate new IDs for all closes menu and restores focus to More button
    await moreButton.click();
    await page.getByRole('button', { name: 'Generate new IDs for all' }).click();
    await expect(moreButton).toHaveAttribute('aria-expanded', 'false');
    await expect(moreButton).toBeFocused();

    // More -> Paste JSON... closed via Escape restores focus to More
    await moreButton.click();
    await page.getByRole('button', { name: 'Paste JSON…' }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(moreButton).toBeFocused();

    // More -> Paste JSON... closed via Cancel restores focus to More
    await moreButton.click();
    await page.getByRole('button', { name: 'Paste JSON…' }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(moreButton).toBeFocused();

    // More -> Paste JSON... closed via backdrop click at (5, 5) restores focus to More
    await moreButton.click();
    await page.getByRole('button', { name: 'Paste JSON…' }).click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(dialog).toBeHidden();
    await expect(moreButton).toBeFocused();

    // More -> Paste JSON... closed via successful paste submit restores focus to More
    await moreButton.click();
    await page.getByRole('button', { name: 'Paste JSON…' }).click();
    await expect(dialog).toBeVisible();
    await dialog.locator('textarea').fill(MERGE_PRESETS_JSON);
    await dialog.getByRole('button', { name: 'Replace current' }).click();
    await expect(dialog).toBeHidden();
    await expect(moreButton).toBeFocused();
  });

  test('verifies skip link, polite live-region announcements, footer links, response headers, and self-hosted fonts', async ({
    page,
    request,
  }) => {
    const response = await page.goto('/');
    expect(response).not.toBeNull();
    expect(response?.status()).toBe(200);

    // Verify all 6 security headers from public/_headers match verbatim
    const expectedHeaders = parseExpectedHeaders();
    expect(Object.keys(expectedHeaders)).toHaveLength(6);
    const actualHeaders = response?.headers() ?? {};
    for (const [headerName, headerValue] of Object.entries(expectedHeaders)) {
      expect(actualHeaders[headerName], `Header mismatch for ${headerName}`).toBe(headerValue);
    }

    // Verify static server returns 404 for missing /assets/* with CSP intact
    const missingAssetResponse = await request.get('/assets/does-not-exist.js');
    expect(missingAssetResponse.status()).toBe(404);
    expect(missingAssetResponse.headers()['content-security-policy']).toBe(
      expectedHeaders['content-security-policy'],
    );

    // Skip link points to #main-workbench
    const skipLink = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skipLink).toHaveAttribute('href', '#main-workbench');
    await expect(page.locator('#main-workbench')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(skipLink).toBeFocused();

    // Landing header and intake card expose clear open-source links to GitHub
    const headerSourceLink = page.locator('header').getByRole('link', { name: 'Open source' });
    await expect(headerSourceLink).toHaveAttribute(
      'href',
      'https://github.com/TerribleTurtle/spt-preset-exporter',
    );
    await expect(headerSourceLink).toHaveAttribute('target', '_blank');
    await expect(headerSourceLink).toHaveAttribute('rel', 'noopener noreferrer');

    const landingCard = page.locator('section[aria-labelledby="intake-heading"]');
    const landingSourceLink = landingCard.getByRole('link', {
      name: 'view the source on GitHub',
    });
    await expect(landingSourceLink).toHaveAttribute(
      'href',
      'https://github.com/TerribleTurtle/spt-preset-exporter',
    );
    await expect(landingSourceLink).toHaveAttribute('target', '_blank');
    await expect(landingSourceLink).toHaveAttribute('rel', 'noopener noreferrer');

    const landingIssuesLink = landingCard.getByRole('link', {
      name: 'report an issue or request a feature',
    });
    await expect(landingIssuesLink).toHaveAttribute(
      'href',
      'https://github.com/TerribleTurtle/spt-preset-exporter/issues',
    );
    await expect(landingIssuesLink).toHaveAttribute('target', '_blank');
    await expect(landingIssuesLink).toHaveAttribute('rel', 'noopener noreferrer');

    // Polite live region announces sample load
    await page.getByRole('button', { name: 'Try a sample' }).click();
    const liveRegion = page.locator('[role="status"][aria-live="polite"]');
    await expect(liveRegion).toContainText(
      'Loaded 3 weapon builds from sample-spt-profile.json.',
    );

    // Desktop workbench header keeps a subtle Source link, and More menu links to Issues
    const workbenchHeaderSourceLink = page.locator('header').getByRole('link', { name: 'Source' });
    await expect(workbenchHeaderSourceLink).toHaveAttribute(
      'href',
      'https://github.com/TerribleTurtle/spt-preset-exporter',
    );
    await expect(workbenchHeaderSourceLink).toHaveAttribute('target', '_blank');
    await expect(workbenchHeaderSourceLink).toHaveAttribute('rel', 'noopener noreferrer');

    const moreBtn = page.getByRole('button', { name: 'More' });
    await moreBtn.click();
    const moreIssuesLink = page.getByRole('link', { name: 'Report issue / request feature' });
    await expect(moreIssuesLink).toHaveAttribute(
      'href',
      'https://github.com/TerribleTurtle/spt-preset-exporter/issues',
    );
    await expect(moreIssuesLink).toHaveAttribute('target', '_blank');
    await expect(moreIssuesLink).toHaveAttribute('rel', 'noopener noreferrer');
    await page.keyboard.press('Escape');

    // Footer links have exact href, target="_blank", and rel="noopener noreferrer"
    const footerNav = page.locator('footer nav[aria-label="Project links"]');
    const expectedFooterLinks = [
      { name: 'SPT ID Lens', href: 'https://github.com/TerribleTurtle/spt-id-lens' },
      { name: 'SPT Data Diff', href: 'https://github.com/TerribleTurtle/spt-data-diff' },
      { name: 'terribleturtles.dev', href: 'https://terribleturtles.dev' },
      { name: 'Open source (MIT)', href: 'https://github.com/TerribleTurtle/spt-preset-exporter' },
      {
        name: 'Report an issue',
        href: 'https://github.com/TerribleTurtle/spt-preset-exporter/issues',
      },
      { name: 'Ko-fi', href: 'https://ko-fi.com/terribleturtles' },
    ];
    for (const linkInfo of expectedFooterLinks) {
      const link = footerNav.getByRole('link', { name: linkInfo.name });
      await expect(link).toHaveAttribute('href', linkInfo.href);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }

    // Export panel companion links for SPT ID Lens & SPT Data Diff
    const output = page.locator('section[aria-labelledby="output-heading"]');
    for (const linkInfo of expectedFooterLinks.slice(0, 2)) {
      const link = output.getByRole('link', { name: linkInfo.name });
      await expect(link).toHaveAttribute('href', linkInfo.href);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }

    // Self-hosted fonts load via document.fonts with zero external/data requests (enforced by fixture)
    const loadedFontFamilies = await page.evaluate(async () => {
      await document.fonts.ready;
      const families = new Set<string>();
      for (const face of document.fonts) {
        if (face.status === 'loaded') {
          families.add(face.family.replace(/^["']|["']$/gu, ''));
        }
      }
      return Array.from(families);
    });
    expect(loadedFontFamilies.some((family) => family.includes('IBM Plex Sans'))).toBe(true);
    expect(loadedFontFamilies.some((family) => family.includes('JetBrains Mono'))).toBe(true);
  });

  test.describe('active connect-src none enforcement', () => {
    test.use({ allowCspViolationTest: true });

    test('rejects outbound fetch and fires securitypolicyviolation with connect-src', async ({
      page,
      cspViolations,
    }) => {
      await page.goto('/');

      const result = await page.evaluate(async () => {
        const violations: { effectiveDirective: string; blockedURI: string }[] = [];
        const onViolation = (event: SecurityPolicyViolationEvent) => {
          violations.push({
            effectiveDirective: event.effectiveDirective,
            blockedURI: event.blockedURI,
          });
        };
        window.addEventListener('securitypolicyviolation', onViolation);

        let rejected = false;
        try {
          await fetch('https://example.invalid/');
        } catch {
          rejected = true;
        }

        await new Promise((resolve) => {
          window.setTimeout(resolve, 50);
        });
        window.removeEventListener('securitypolicyviolation', onViolation);
        return { rejected, violations };
      });

      expect(result.rejected).toBe(true);
      expect(result.violations.some((v) => v.effectiveDirective === 'connect-src')).toBe(true);
      // Verify the shared fixture's exposeFunction bridge also captured the violation
      await expect
        .poll(() => cspViolations.some((v) => v.effectiveDirective === 'connect-src'))
        .toBe(true);
    });
  });
});
