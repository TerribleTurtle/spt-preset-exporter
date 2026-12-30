import { expect, test as base } from '@playwright/test';

export interface CspViolationRecord {
  readonly blockedURI: string;
  readonly effectiveDirective: string;
  readonly violatedDirective: string;
}

interface StrictTestOptions {
  readonly allowCspViolationTest: boolean;
}

const ALLOWED_ORIGIN = 'http://127.0.0.1:4179';
const ALLOWED_HTTP_PREFIX = `${ALLOWED_ORIGIN}/`;
const ALLOWED_BLOB_PREFIX = `blob:${ALLOWED_ORIGIN}/`;

function isAllowedRequestUrl(url: string): boolean {
  return (
    url === ALLOWED_ORIGIN ||
    url.startsWith(ALLOWED_HTTP_PREFIX) ||
    url.startsWith(ALLOWED_BLOB_PREFIX)
  );
}

export const test = base.extend<StrictTestOptions>({
  allowCspViolationTest: [false, { option: true }],

  page: async ({ page, allowCspViolationTest }, use) => {
    const unexpectedRequests: string[] = [];
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const cspViolations: CspViolationRecord[] = [];

    await page.exposeFunction(
      '__e2eReportCspViolation',
      (violation: CspViolationRecord) => {
        cspViolations.push(violation);
      },
    );

    await page.addInitScript(() => {
      const report = (event: SecurityPolicyViolationEvent) => {
        const reporter: unknown = Reflect.get(globalThis, '__e2eReportCspViolation');
        if (typeof reporter === 'function') {
          void Reflect.apply(reporter, globalThis, [
            {
              blockedURI: event.blockedURI,
              effectiveDirective: event.effectiveDirective,
              violatedDirective: event.violatedDirective,
            },
          ]);
        }
      };

      window.addEventListener('securitypolicyviolation', report);
    });

    page.on('request', (request) => {
      const url = request.url();
      if (!isAllowedRequestUrl(url)) {
        unexpectedRequests.push(`${request.method()} ${url}`);
      }
    });

    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });

    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });

    await use(page);

    expect(pageErrors, `Unexpected pageerror(s): ${pageErrors.join(' | ')}`).toEqual([]);

    if (!allowCspViolationTest) {
      expect(
        unexpectedRequests,
        `Unexpected external or disallowed request(s): ${unexpectedRequests.join(' | ')}`,
      ).toEqual([]);
      expect(
        consoleErrors,
        `Unexpected console error(s): ${consoleErrors.join(' | ')}`,
      ).toEqual([]);
      expect(
        cspViolations,
        `Unexpected CSP violation(s): ${JSON.stringify(cspViolations)}`,
      ).toEqual([]);
    }
  },
});

export { expect };
