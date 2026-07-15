import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { getErrorMessage } from '@/lib/errorMessages';

/**
 * Property 5: API error display shows only message field
 *
 * For any API error response containing { error: { code, message, details } },
 * the frontend SHALL display only the message field and SHALL NOT render
 * code or details in any user-visible UI element.
 *
 * **Validates: Requirements 2.8**
 */
describe('Property 5: Error response message isolation', () => {
  // Arbitrary for API error responses matching the ApiError interface
  const apiErrorArb = fc.record({
    error: fc.record({
      code: fc.string({ minLength: 1, maxLength: 30 }),
      message: fc.string({ minLength: 1, maxLength: 200 }),
      details: fc.dictionary(
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.string({ minLength: 1, maxLength: 50 })
      ),
    }),
  });

  it('getErrorMessage returns only the message field from API errors', () => {
    fc.assert(
      fc.property(apiErrorArb, (error) => {
        const result = getErrorMessage(error);
        expect(result).toBe(error.error.message);
      }),
      { numRuns: 200 }
    );
  });

  it('result does not contain the code field value when code differs from message', () => {
    // Generate errors where code is guaranteed to differ from message
    const distinctErrorArb = fc.record({
      error: fc.record({
        code: fc.constantFrom('ERR_AUTH', 'ERR_VALIDATION', 'ERR_NOT_FOUND', 'ERR_CONFLICT', 'ERR_SERVER'),
        message: fc.string({ minLength: 1, maxLength: 200 }),
        details: fc.dictionary(
          fc.string({ minLength: 1, maxLength: 20 }),
          fc.string({ minLength: 1, maxLength: 50 })
        ),
      }),
    }).filter((e) => e.error.code !== e.error.message);

    fc.assert(
      fc.property(distinctErrorArb, (error) => {
        const result = getErrorMessage(error);
        // The result should be the message, not the code
        expect(result).not.toBe(error.error.code);
      }),
      { numRuns: 200 }
    );
  });

  it('result does not contain stringified details content', () => {
    // Generate errors with identifiable details content
    const detailedErrorArb = fc.record({
      error: fc.record({
        code: fc.string({ minLength: 1, maxLength: 30 }),
        message: fc.string({ minLength: 1, maxLength: 50 }),
        details: fc.record({
          field: fc.constantFrom('email', 'password', 'slug', 'memory'),
          reason: fc.string({ minLength: 5, maxLength: 50 }),
          stack: fc.string({ minLength: 10, maxLength: 100 }),
        }),
      }),
    }).filter((e) => {
      // Ensure the details values are not substrings of the message
      const details = e.error.details as Record<string, string>;
      return !Object.values(details).some((v) => e.error.message.includes(v));
    });

    fc.assert(
      fc.property(detailedErrorArb, (error) => {
        const result = getErrorMessage(error);
        const details = error.error.details as Record<string, string>;
        // Result should not contain any of the details values
        for (const value of Object.values(details)) {
          expect(result).not.toContain(value);
        }
      }),
      { numRuns: 200 }
    );
  });

  it('falls back to generic message for non-API error shapes', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.integer(),
          fc.constant(null),
          fc.constant(undefined),
          fc.constant({}),
          fc.record({ someField: fc.string() })
        ),
        (error) => {
          const result = getErrorMessage(error);
          expect(typeof result).toBe('string');
          expect(result.length).toBeGreaterThan(0);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('uses Error.message for standard Error instances', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 100 }),
        (msg) => {
          const error = new Error(msg);
          const result = getErrorMessage(error);
          expect(result).toBe(msg);
        }
      ),
      { numRuns: 100 }
    );
  });
});
