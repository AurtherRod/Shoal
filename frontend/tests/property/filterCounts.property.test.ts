import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { computeFilterCounts, type AppInstance } from '@/lib/utils';

/**
 * Feature: shoal-ui-overhaul, Property 6: Filter tab counts match tier distribution
 *
 * For any list of installed AppInstances with tier metadata, the filter tab counts
 * SHALL satisfy: "All" count equals total length, "Lite" count equals apps where
 * tier === 'lite', "Medium" count equals apps where tier === 'medium', and "AI Studio"
 * count equals apps where tier === 'ai-studio', and the sum of tier counts SHALL
 * equal the All count.
 *
 * Validates: Requirements 6.2
 */
describe('Feature: shoal-ui-overhaul, Property 6: Filter tab counts match tier distribution', () => {
  // Generator: arrays of AppInstance with random tiers
  const tierArb = fc.constantFrom('lite', 'medium', 'ai-studio') as fc.Arbitrary<
    'lite' | 'medium' | 'ai-studio'
  >;

  const appInstanceArb: fc.Arbitrary<AppInstance> = fc.record({
    tier: tierArb,
    name: fc.string({ minLength: 1, maxLength: 30 }),
  });

  const appListArb = fc.array(appInstanceArb, { minLength: 0, maxLength: 50 });

  it('"all" equals the input array length', () => {
    fc.assert(
      fc.property(appListArb, (apps) => {
        const counts = computeFilterCounts(apps);
        expect(counts.all).toBe(apps.length);
      }),
      { numRuns: 100 },
    );
  });

  it('"lite" equals count of apps with tier === "lite"', () => {
    fc.assert(
      fc.property(appListArb, (apps) => {
        const counts = computeFilterCounts(apps);
        const expected = apps.filter((app) => app.tier === 'lite').length;
        expect(counts.lite).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });

  it('"medium" equals count of apps with tier === "medium"', () => {
    fc.assert(
      fc.property(appListArb, (apps) => {
        const counts = computeFilterCounts(apps);
        const expected = apps.filter((app) => app.tier === 'medium').length;
        expect(counts.medium).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });

  it('"aiStudio" equals count of apps with tier === "ai-studio"', () => {
    fc.assert(
      fc.property(appListArb, (apps) => {
        const counts = computeFilterCounts(apps);
        const expected = apps.filter((app) => app.tier === 'ai-studio').length;
        expect(counts.aiStudio).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });

  it('sum of tier counts equals the "all" count (lite + medium + aiStudio === all)', () => {
    fc.assert(
      fc.property(appListArb, (apps) => {
        const counts = computeFilterCounts(apps);
        expect(counts.lite + counts.medium + counts.aiStudio).toBe(counts.all);
      }),
      { numRuns: 100 },
    );
  });
});
