import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  validateEmail,
  validatePassword,
  validateWorkspaceSlug,
  validateAgentPrompt,
  validateCatalogEntry,
  CatalogEntryInput,
} from '@/lib/validators';

/**
 * Property 4: Email and password validation
 * — email accepts iff exactly one @ with non-empty local/domain;
 *   password accepts iff 8-128 chars
 *
 * Validates: Requirements 2.7
 */
describe('Property 4: Email and password validation', () => {
  describe('Email validation', () => {
    it('accepts strings with exactly one @ and non-empty local/domain parts', () => {
      // Generate valid-ish emails: non-empty local, @, non-empty domain (no @ in either part)
      const validEmailArb = fc
        .tuple(
          fc.stringOf(fc.char().filter((c) => c !== '@' && c.length > 0), { minLength: 1, maxLength: 20 }),
          fc.stringOf(fc.char().filter((c) => c !== '@' && c.length > 0), { minLength: 1, maxLength: 20 }),
        )
        .map(([local, domain]) => `${local}@${domain}`);

      fc.assert(
        fc.property(validEmailArb, (email) => {
          const result = validateEmail(email);
          expect(result.valid).toBe(true);
        }),
        { numRuns: 200 },
      );
    });

    it('rejects strings with no @ symbol', () => {
      const noAtArb = fc.stringOf(fc.char().filter((c) => c !== '@'), { minLength: 0, maxLength: 50 });

      fc.assert(
        fc.property(noAtArb, (input) => {
          const result = validateEmail(input);
          expect(result.valid).toBe(false);
        }),
        { numRuns: 200 },
      );
    });

    it('rejects strings with multiple @ symbols', () => {
      const multiAtArb = fc
        .tuple(
          fc.stringOf(fc.char().filter((c) => c !== '@'), { minLength: 1, maxLength: 10 }),
          fc.stringOf(fc.char().filter((c) => c !== '@'), { minLength: 1, maxLength: 10 }),
          fc.stringOf(fc.char().filter((c) => c !== '@'), { minLength: 1, maxLength: 10 }),
        )
        .map(([a, b, c]) => `${a}@${b}@${c}`);

      fc.assert(
        fc.property(multiAtArb, (input) => {
          const result = validateEmail(input);
          expect(result.valid).toBe(false);
        }),
        { numRuns: 200 },
      );
    });

    it('rejects strings with empty local part', () => {
      const emptyLocalArb = fc
        .stringOf(fc.char().filter((c) => c !== '@'), { minLength: 1, maxLength: 20 })
        .map((domain) => `@${domain}`);

      fc.assert(
        fc.property(emptyLocalArb, (input) => {
          const result = validateEmail(input);
          expect(result.valid).toBe(false);
        }),
        { numRuns: 100 },
      );
    });

    it('rejects strings with empty domain part', () => {
      const emptyDomainArb = fc
        .stringOf(fc.char().filter((c) => c !== '@'), { minLength: 1, maxLength: 20 })
        .map((local) => `${local}@`);

      fc.assert(
        fc.property(emptyDomainArb, (input) => {
          const result = validateEmail(input);
          expect(result.valid).toBe(false);
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('Password validation', () => {
    it('accepts passwords with length 8-128', () => {
      const validPasswordArb = fc.string({ minLength: 8, maxLength: 128 });

      fc.assert(
        fc.property(validPasswordArb, (password) => {
          const result = validatePassword(password);
          expect(result.valid).toBe(true);
        }),
        { numRuns: 200 },
      );
    });

    it('rejects passwords shorter than 8 characters', () => {
      const shortPasswordArb = fc.string({ minLength: 0, maxLength: 7 });

      fc.assert(
        fc.property(shortPasswordArb, (password) => {
          const result = validatePassword(password);
          expect(result.valid).toBe(false);
        }),
        { numRuns: 200 },
      );
    });

    it('rejects passwords longer than 128 characters', () => {
      const longPasswordArb = fc.string({ minLength: 129, maxLength: 300 });

      fc.assert(
        fc.property(longPasswordArb, (password) => {
          const result = validatePassword(password);
          expect(result.valid).toBe(false);
        }),
        { numRuns: 200 },
      );
    });
  });
});

/**
 * Property 7: Workspace slug validation
 * — accepts iff 3-63 chars, lowercase alphanumeric + hyphens, no leading/trailing hyphen
 *
 * Validates: Requirements 3.3
 */
describe('Property 7: Workspace slug validation', () => {
  // Arbitrary for valid slugs: 3-63 chars, [a-z0-9-], no leading/trailing hyphen
  const validSlugArb = fc
    .tuple(
      fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), {
        minLength: 1,
        maxLength: 1,
      }),
      fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')), {
        minLength: 1,
        maxLength: 61,
      }),
      fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), {
        minLength: 1,
        maxLength: 1,
      }),
    )
    .map(([first, middle, last]) => `${first}${middle}${last}`)
    .filter((s) => s.length >= 3 && s.length <= 63);

  it('accepts valid slugs (3-63 chars, lowercase alphanumeric + hyphens, no leading/trailing hyphen)', () => {
    fc.assert(
      fc.property(validSlugArb, (slug) => {
        const result = validateWorkspaceSlug(slug);
        expect(result.valid).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it('rejects slugs shorter than 3 characters', () => {
    const shortSlugArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 0, maxLength: 2 },
    );

    fc.assert(
      fc.property(shortSlugArb, (slug) => {
        const result = validateWorkspaceSlug(slug);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('rejects slugs longer than 63 characters', () => {
    const longSlugArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
      { minLength: 64, maxLength: 100 },
    );

    fc.assert(
      fc.property(longSlugArb, (slug) => {
        const result = validateWorkspaceSlug(slug);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('rejects slugs with uppercase characters', () => {
    const uppercaseSlugArb = fc
      .tuple(
        fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), {
          minLength: 1,
          maxLength: 10,
        }),
        fc.stringOf(fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')), {
          minLength: 1,
          maxLength: 5,
        }),
        fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), {
          minLength: 1,
          maxLength: 10,
        }),
      )
      .map(([a, b, c]) => `${a}${b}${c}`)
      .filter((s) => s.length >= 3 && s.length <= 63);

    fc.assert(
      fc.property(uppercaseSlugArb, (slug) => {
        const result = validateWorkspaceSlug(slug);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  it('rejects slugs with special characters (not in [a-z0-9-])', () => {
    const specialCharSlugArb = fc
      .tuple(
        fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), {
          minLength: 1,
          maxLength: 10,
        }),
        fc.constantFrom('!', '_', '.', '/', ' ', '+', '=', '&', '*'),
        fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), {
          minLength: 1,
          maxLength: 10,
        }),
      )
      .map(([a, special, b]) => `${a}${special}${b}`)
      .filter((s) => s.length >= 3 && s.length <= 63);

    fc.assert(
      fc.property(specialCharSlugArb, (slug) => {
        const result = validateWorkspaceSlug(slug);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  it('rejects slugs starting with a hyphen', () => {
    const leadingHyphenArb = fc
      .stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), {
        minLength: 2,
        maxLength: 62,
      })
      .map((rest) => `-${rest}`);

    fc.assert(
      fc.property(leadingHyphenArb, (slug) => {
        const result = validateWorkspaceSlug(slug);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('rejects slugs ending with a hyphen', () => {
    const trailingHyphenArb = fc
      .stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), {
        minLength: 2,
        maxLength: 62,
      })
      .map((start) => `${start}-`);

    fc.assert(
      fc.property(trailingHyphenArb, (slug) => {
        const result = validateWorkspaceSlug(slug);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Property 14: Agent prompt input validation
 * — accepts iff non-empty after trim and at most 2000 chars
 *
 * Validates: Requirements 8.2
 */
describe('Property 14: Agent prompt input validation', () => {
  it('accepts non-empty trimmed strings of at most 2000 characters', () => {
    const validPromptArb = fc
      .string({ minLength: 1, maxLength: 2000 })
      .filter((s) => s.trim().length > 0 && s.trim().length <= 2000);

    fc.assert(
      fc.property(validPromptArb, (prompt) => {
        const result = validateAgentPrompt(prompt);
        expect(result.valid).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it('rejects empty strings', () => {
    const result = validateAgentPrompt('');
    expect(result.valid).toBe(false);
  });

  it('rejects whitespace-only strings', () => {
    const whitespaceArb = fc.stringOf(fc.constantFrom(' ', '\t', '\n', '\r'), {
      minLength: 1,
      maxLength: 50,
    });

    fc.assert(
      fc.property(whitespaceArb, (prompt) => {
        const result = validateAgentPrompt(prompt);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('rejects strings whose trimmed length exceeds 2000 characters', () => {
    const longPromptArb = fc
      .stringOf(fc.char().filter((c) => c.trim().length > 0), { minLength: 2001, maxLength: 3000 })
      .filter((s) => s.trim().length > 2000);

    fc.assert(
      fc.property(longPromptArb, (prompt) => {
        const result = validateAgentPrompt(prompt);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Property 18: Catalog form validation rules
 * — validates all field length/type constraints
 *
 * Validates: Requirements 11.2, 11.3
 */
describe('Property 18: Catalog form validation rules', () => {
  // Arbitrary for a fully valid catalog entry
  const validEntryArb: fc.Arbitrary<CatalogEntryInput> = fc.record({
    app_name: fc.string({ minLength: 1, maxLength: 100 }),
    description: fc.string({ minLength: 1, maxLength: 200 }),
    memory_mb: fc.integer({ min: 1, max: 100000 }),
    docker_image: fc.string({ minLength: 1, maxLength: 255 }),
    image_tag: fc.string({ minLength: 1, maxLength: 100 }),
  });

  it('accepts entries where all fields satisfy constraints', () => {
    fc.assert(
      fc.property(validEntryArb, (entry) => {
        const result = validateCatalogEntry(entry);
        expect(result.valid).toBe(true);
        expect(Object.keys(result.errors)).toHaveLength(0);
      }),
      { numRuns: 300 },
    );
  });

  it('rejects entries with empty app_name', () => {
    fc.assert(
      fc.property(validEntryArb, (entry) => {
        const invalid = { ...entry, app_name: '' };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('app_name');
      }),
      { numRuns: 50 },
    );
  });

  it('rejects entries with app_name exceeding 100 characters', () => {
    const longNameArb = fc.string({ minLength: 101, maxLength: 200 });

    fc.assert(
      fc.property(fc.tuple(validEntryArb, longNameArb), ([entry, longName]) => {
        const invalid = { ...entry, app_name: longName };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('app_name');
      }),
      { numRuns: 100 },
    );
  });

  it('rejects entries with empty description', () => {
    fc.assert(
      fc.property(validEntryArb, (entry) => {
        const invalid = { ...entry, description: '' };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('description');
      }),
      { numRuns: 50 },
    );
  });

  it('rejects entries with description exceeding 200 characters', () => {
    const longDescArb = fc.string({ minLength: 201, maxLength: 400 });

    fc.assert(
      fc.property(fc.tuple(validEntryArb, longDescArb), ([entry, longDesc]) => {
        const invalid = { ...entry, description: longDesc };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('description');
      }),
      { numRuns: 100 },
    );
  });

  it('rejects entries with non-positive memory_mb', () => {
    const nonPositiveArb = fc.integer({ min: -1000, max: 0 });

    fc.assert(
      fc.property(fc.tuple(validEntryArb, nonPositiveArb), ([entry, badMemory]) => {
        const invalid = { ...entry, memory_mb: badMemory };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('memory_mb');
      }),
      { numRuns: 100 },
    );
  });

  it('rejects entries with non-integer memory_mb', () => {
    const nonIntArb = fc.double({ min: 0.01, max: 1000, noNaN: true }).filter((n) => !Number.isInteger(n));

    fc.assert(
      fc.property(fc.tuple(validEntryArb, nonIntArb), ([entry, badMemory]) => {
        const invalid = { ...entry, memory_mb: badMemory };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('memory_mb');
      }),
      { numRuns: 100 },
    );
  });

  it('rejects entries with empty docker_image', () => {
    fc.assert(
      fc.property(validEntryArb, (entry) => {
        const invalid = { ...entry, docker_image: '' };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('docker_image');
      }),
      { numRuns: 50 },
    );
  });

  it('rejects entries with docker_image exceeding 255 characters', () => {
    const longImageArb = fc.string({ minLength: 256, maxLength: 400 });

    fc.assert(
      fc.property(fc.tuple(validEntryArb, longImageArb), ([entry, longImage]) => {
        const invalid = { ...entry, docker_image: longImage };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('docker_image');
      }),
      { numRuns: 100 },
    );
  });

  it('rejects entries with empty image_tag', () => {
    fc.assert(
      fc.property(validEntryArb, (entry) => {
        const invalid = { ...entry, image_tag: '' };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('image_tag');
      }),
      { numRuns: 50 },
    );
  });

  it('rejects entries with image_tag exceeding 100 characters', () => {
    const longTagArb = fc.string({ minLength: 101, maxLength: 200 });

    fc.assert(
      fc.property(fc.tuple(validEntryArb, longTagArb), ([entry, longTag]) => {
        const invalid = { ...entry, image_tag: longTag };
        const result = validateCatalogEntry(invalid);
        expect(result.valid).toBe(false);
        expect(result.errors).toHaveProperty('image_tag');
      }),
      { numRuns: 100 },
    );
  });
});
