import { expect, test } from './fixtures/test';

test.describe('Phase 1 harness smoke', () => {
  test('serves dist/ under strict CSP with zero violations', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    expect(response?.headers()['content-security-policy']).toContain("script-src 'self'");
    await expect(
      page.getByRole('heading', { name: 'Load your SPT profile to get started' }),
    ).toBeVisible();
  });

  test.describe('active CSP listener verification', () => {
    test.use({ allowCspViolationTest: true });

    test('captures securitypolicyviolation under connect-src none', async ({ page }) => {
      await page.goto('/');

      const result = await page.evaluate(async () => {
        const events: { effectiveDirective: string; blockedURI: string }[] = [];
        const onViolation = (event: SecurityPolicyViolationEvent) => {
          events.push({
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
        return { rejected, events };
      });

      expect(result.rejected).toBe(true);
      expect(result.events.some((ev) => ev.effectiveDirective === 'connect-src')).toBe(true);
    });
  });
});
