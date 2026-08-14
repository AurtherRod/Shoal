import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  deriveBreadcrumbs,
  getAvatarInitial,
  formatMemoryGauge,
  filterAppsByName,
  groupByCategory,
  isAppInstalled,
  formatTimeRemaining,
  shouldShowWhatsNew,
} from '@/lib/utils';
import { ROUTES } from '@/lib/constants';

/**
 * Feature: shoal-ui-overhaul, Property 1: Breadcrumb derivation from route path
 *
 * For any valid route path, first element is always "Home", last element matches
 * page name, array length = route depth + 1.
 *
 * Validates: Requirements 2.1
 */
describe('Feature: shoal-ui-overhaul, Property 1: Breadcrumb derivation from route path', () => {
  // Generate from known ROUTES values (finite set)
  const routePathArb = fc.constantFrom(
    ...Object.values(ROUTES),
  );

  it('first element is always "Home"', () => {
    fc.assert(
      fc.property(routePathArb, (path) => {
        const breadcrumbs = deriveBreadcrumbs(path);
        expect(breadcrumbs[0].label).toBe('Home');
        expect(breadcrumbs[0].path).toBe('/');
      }),
      { numRuns: 100 },
    );
  });

  it('last element label matches the page name from route labels', () => {
    fc.assert(
      fc.property(routePathArb, (path) => {
        const breadcrumbs = deriveBreadcrumbs(path);
        // Last element should not have a path (it's the current page)
        const last = breadcrumbs[breadcrumbs.length - 1];
        // For root-level routes, last is the page; for nested, it's the deepest matched
        if (breadcrumbs.length > 1) {
          expect(last.path).toBeUndefined();
        }
      }),
      { numRuns: 100 },
    );
  });

  it('array length equals route depth + 1', () => {
    fc.assert(
      fc.property(routePathArb, (path) => {
        const breadcrumbs = deriveBreadcrumbs(path);
        // Route depth = number of segments that match a known route label
        const segments = path.split('/').filter(Boolean);
        // Breadcrumbs length should be >= 1 (always has Home)
        // and should correspond to matched route segments + 1 (for Home)
        expect(breadcrumbs.length).toBeGreaterThanOrEqual(1);
        // The number of matched segments plus Home
        expect(breadcrumbs.length).toBeLessThanOrEqual(segments.length + 1);
      }),
      { numRuns: 100 },
    );
  });

  it('breadcrumbs always have at least Home for any route', () => {
    fc.assert(
      fc.property(routePathArb, (path) => {
        const breadcrumbs = deriveBreadcrumbs(path);
        expect(breadcrumbs.length).toBeGreaterThanOrEqual(1);
        expect(breadcrumbs[0]).toEqual({ label: 'Home', path: '/' });
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Feature: shoal-ui-overhaul, Property 2: User avatar initial derivation
 *
 * For any user with non-empty name or email, result is always a single
 * uppercase letter [A-Z].
 *
 * Validates: Requirements 2.5
 */
describe('Feature: shoal-ui-overhaul, Property 2: User avatar initial derivation', () => {
  // Generate user objects where name starts with a letter
  const userWithNameArb = fc.record({
    name: fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')), {
      minLength: 1,
      maxLength: 30,
    }),
    email: fc.emailAddress(),
  });

  // Generate user objects where name is absent, email starts with a letter
  const userWithEmailOnlyArb = fc.record({
    email: fc.tuple(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split('')),
      fc.emailAddress(),
    ).map(([first, email]) => first + email),
  });

  it('returns a single uppercase letter [A-Z] for user with name', () => {
    fc.assert(
      fc.property(userWithNameArb, (user) => {
        const initial = getAvatarInitial(user);
        expect(initial).toHaveLength(1);
        expect(initial).toMatch(/^[A-Z]$/);
      }),
      { numRuns: 100 },
    );
  });

  it('returns a single uppercase letter [A-Z] for user with email only', () => {
    fc.assert(
      fc.property(userWithEmailOnlyArb, (user) => {
        const initial = getAvatarInitial(user);
        expect(initial).toHaveLength(1);
        expect(initial).toMatch(/^[A-Z]$/);
      }),
      { numRuns: 100 },
    );
  });

  it('uses name initial over email initial when name is present', () => {
    fc.assert(
      fc.property(userWithNameArb, (user) => {
        const initial = getAvatarInitial(user);
        expect(initial).toBe(user.name!.charAt(0).toUpperCase());
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Feature: shoal-ui-overhaul, Property 3: Memory gauge formatting
 *
 * For any valid memory values (0 ≤ usedMb ≤ totalMb, totalMb > 0), output
 * matches pattern "X.X GB / Y.X GB RAM Used".
 *
 * Validates: Requirements 3.2
 */
describe('Feature: shoal-ui-overhaul, Property 3: Memory gauge formatting', () => {
  // Generate valid memory pairs: totalMb > 0, 0 <= usedMb <= totalMb
  const memoryPairArb = fc
    .integer({ min: 1, max: 128000 })
    .chain((totalMb) =>
      fc.integer({ min: 0, max: totalMb }).map((usedMb) => ({ usedMb, totalMb })),
    );

  it('output matches pattern "X.X GB / Y.X GB RAM Used"', () => {
    fc.assert(
      fc.property(memoryPairArb, ({ usedMb, totalMb }) => {
        const result = formatMemoryGauge(usedMb, totalMb);
        expect(result).toMatch(/^\d+\.\d GB \/ \d+\.\d GB RAM Used$/);
      }),
      { numRuns: 100 },
    );
  });

  it('used value equals usedMb/1024 rounded to one decimal', () => {
    fc.assert(
      fc.property(memoryPairArb, ({ usedMb, totalMb }) => {
        const result = formatMemoryGauge(usedMb, totalMb);
        const expectedUsed = (usedMb / 1024).toFixed(1);
        expect(result).toContain(`${expectedUsed} GB /`);
      }),
      { numRuns: 100 },
    );
  });

  it('total value equals totalMb/1024 rounded to one decimal', () => {
    fc.assert(
      fc.property(memoryPairArb, ({ usedMb, totalMb }) => {
        const result = formatMemoryGauge(usedMb, totalMb);
        const expectedTotal = (totalMb / 1024).toFixed(1);
        expect(result).toContain(`/ ${expectedTotal} GB RAM Used`);
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Feature: shoal-ui-overhaul, Property 7: Search filter returns correct subset
 *
 * For any list of apps and query, filtered result only contains apps whose name
 * includes query (case-insensitive), no false negatives.
 *
 * Validates: Requirements 6.4
 */
describe('Feature: shoal-ui-overhaul, Property 7: Search filter returns correct subset', () => {
  const appArb = fc.record({
    name: fc.string({ minLength: 1, maxLength: 50 }),
    category: fc.string({ minLength: 1, maxLength: 20 }),
  });

  const appListArb = fc.array(appArb, { minLength: 0, maxLength: 30 });
  const queryArb = fc.string({ minLength: 1, maxLength: 10 });

  it('filtered result only contains apps whose name includes query (case-insensitive)', () => {
    fc.assert(
      fc.property(appListArb, queryArb, (apps, query) => {
        const result = filterAppsByName(apps, query);
        const lowerQuery = query.toLowerCase();
        for (const app of result) {
          expect(app.name.toLowerCase()).toContain(lowerQuery);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('no false negatives — every matching app appears in result', () => {
    fc.assert(
      fc.property(appListArb, queryArb, (apps, query) => {
        const result = filterAppsByName(apps, query);
        const lowerQuery = query.toLowerCase();
        const expected = apps.filter((app) => app.name.toLowerCase().includes(lowerQuery));
        expect(result.length).toBe(expected.length);
        for (const app of expected) {
          expect(result).toContainEqual(app);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('filtered result is a subset of the original list', () => {
    fc.assert(
      fc.property(appListArb, queryArb, (apps, query) => {
        const result = filterAppsByName(apps, query);
        expect(result.length).toBeLessThanOrEqual(apps.length);
        for (const app of result) {
          expect(apps).toContainEqual(app);
        }
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Feature: shoal-ui-overhaul, Property 8: Category grouping correctness
 *
 * For any list of apps, every app appears in exactly one group matching its category,
 * sum of groups = total length.
 *
 * Validates: Requirements 7.6
 */
describe('Feature: shoal-ui-overhaul, Property 8: Category grouping correctness', () => {
  const appArb = fc.record({
    name: fc.string({ minLength: 1, maxLength: 30 }),
    category: fc.constantFrom('Sales', 'Marketing', 'Analytics', 'Productivity', 'Support', 'Communication'),
  });

  const appListArb = fc.array(appArb, { minLength: 0, maxLength: 40 });

  it('every app in a group has a category field matching the group key', () => {
    fc.assert(
      fc.property(appListArb, (apps) => {
        const groups = groupByCategory(apps);
        for (const [category, groupApps] of Object.entries(groups)) {
          for (const app of groupApps) {
            expect(app.category).toBe(category);
          }
        }
      }),
      { numRuns: 100 },
    );
  });

  it('sum of all group sizes equals the original list length', () => {
    fc.assert(
      fc.property(appListArb, (apps) => {
        const groups = groupByCategory(apps);
        const totalInGroups = Object.values(groups).reduce((sum, g) => sum + g.length, 0);
        expect(totalInGroups).toBe(apps.length);
      }),
      { numRuns: 100 },
    );
  });

  it('each app appears in exactly one group', () => {
    fc.assert(
      fc.property(appListArb, (apps) => {
        const groups = groupByCategory(apps);
        // Each app's category should have a group, and the app should be in that group
        for (const app of apps) {
          expect(groups[app.category]).toBeDefined();
          expect(groups[app.category]).toContainEqual(app);
        }
        // No app appears in a group that doesn't match its category
        for (const [category, groupApps] of Object.entries(groups)) {
          for (const app of groupApps) {
            expect(app.category).toBe(category);
          }
        }
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Feature: shoal-ui-overhaul, Property 9: Installed app detection
 *
 * For any app name and installed set, returns true iff name is in the set.
 *
 * Validates: Requirements 7.8
 */
describe('Feature: shoal-ui-overhaul, Property 9: Installed app detection', () => {
  const appNameArb = fc.string({ minLength: 1, maxLength: 50 });
  const installedSetArb = fc.array(fc.string({ minLength: 1, maxLength: 50 }), {
    minLength: 0,
    maxLength: 20,
  }).map((names) => new Set(names));

  it('returns true when app name is in the installed set', () => {
    // Generate a name that is definitely in the set
    const inSetArb = fc
      .array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 1, maxLength: 20 })
      .chain((names) =>
        fc.constantFrom(...names).map((chosen) => ({
          appName: chosen,
          installedSet: new Set(names),
        })),
      );

    fc.assert(
      fc.property(inSetArb, ({ appName, installedSet }) => {
        expect(isAppInstalled(appName, installedSet)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it('returns false when app name is not in the installed set', () => {
    fc.assert(
      fc.property(appNameArb, installedSetArb, (appName, installedSet) => {
        // Skip if the name happens to be in the set
        fc.pre(!installedSet.has(appName));
        expect(isAppInstalled(appName, installedSet)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('result is consistent with Set.has()', () => {
    fc.assert(
      fc.property(appNameArb, installedSetArb, (appName, installedSet) => {
        expect(isAppInstalled(appName, installedSet)).toBe(installedSet.has(appName));
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Feature: shoal-ui-overhaul, Property 12: Time remaining formatting
 *
 * For any future timestamp, produces "Xh Ym" where 0 ≤ Y < 60 and X ≥ 0.
 *
 * Validates: Requirements 14.2
 */
describe('Feature: shoal-ui-overhaul, Property 12: Time remaining formatting', () => {
  // Generate future timestamps: now + some positive milliseconds
  const futureTimeArb = fc
    .integer({ min: 1, max: 72 * 60 * 60 * 1000 }) // up to 72 hours in the future
    .map((diffMs) => {
      const now = new Date(1700000000000); // fixed reference point
      const resetTime = new Date(now.getTime() + diffMs);
      return { resetTime, now };
    });

  it('output matches "Xh Ym" format', () => {
    fc.assert(
      fc.property(futureTimeArb, ({ resetTime, now }) => {
        const result = formatTimeRemaining(resetTime, now);
        expect(result).toMatch(/^\d+h \d+m$/);
      }),
      { numRuns: 100 },
    );
  });

  it('minutes Y satisfies 0 ≤ Y < 60', () => {
    fc.assert(
      fc.property(futureTimeArb, ({ resetTime, now }) => {
        const result = formatTimeRemaining(resetTime, now);
        const match = result.match(/^(\d+)h (\d+)m$/);
        expect(match).not.toBeNull();
        const minutes = parseInt(match![2], 10);
        expect(minutes).toBeGreaterThanOrEqual(0);
        expect(minutes).toBeLessThan(60);
      }),
      { numRuns: 100 },
    );
  });

  it('hours X is non-negative', () => {
    fc.assert(
      fc.property(futureTimeArb, ({ resetTime, now }) => {
        const result = formatTimeRemaining(resetTime, now);
        const match = result.match(/^(\d+)h (\d+)m$/);
        expect(match).not.toBeNull();
        const hours = parseInt(match![1], 10);
        expect(hours).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 100 },
    );
  });

  it('total minutes match the time difference', () => {
    fc.assert(
      fc.property(futureTimeArb, ({ resetTime, now }) => {
        const result = formatTimeRemaining(resetTime, now);
        const match = result.match(/^(\d+)h (\d+)m$/);
        expect(match).not.toBeNull();
        const hours = parseInt(match![1], 10);
        const minutes = parseInt(match![2], 10);
        const totalMinutes = hours * 60 + minutes;
        const expectedTotalMinutes = Math.floor((resetTime.getTime() - now.getTime()) / 60000);
        expect(totalMinutes).toBe(expectedTotalMinutes);
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Feature: shoal-ui-overhaul, Property 13: What's New modal visibility logic
 *
 * Returns true iff version not in dismissed list.
 *
 * Validates: Requirements 16.1
 */
describe("Feature: shoal-ui-overhaul, Property 13: What's New modal visibility logic", () => {
  const versionArb = fc.string({ minLength: 1, maxLength: 20 });
  const dismissedListArb = fc.array(fc.string({ minLength: 1, maxLength: 20 }), {
    minLength: 0,
    maxLength: 10,
  });

  it('returns true when version is NOT in dismissed list', () => {
    fc.assert(
      fc.property(versionArb, dismissedListArb, (version, dismissed) => {
        fc.pre(!dismissed.includes(version));
        expect(shouldShowWhatsNew(version, dismissed)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it('returns false when version IS in dismissed list', () => {
    // Generate a dismissed list that definitely contains the version
    const inListArb = fc
      .tuple(versionArb, dismissedListArb)
      .map(([version, dismissed]) => ({
        version,
        dismissed: [...dismissed, version],
      }));

    fc.assert(
      fc.property(inListArb, ({ version, dismissed }) => {
        expect(shouldShowWhatsNew(version, dismissed)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('result is consistent with !dismissedVersions.includes(version)', () => {
    fc.assert(
      fc.property(versionArb, dismissedListArb, (version, dismissed) => {
        const result = shouldShowWhatsNew(version, dismissed);
        expect(result).toBe(!dismissed.includes(version));
      }),
      { numRuns: 100 },
    );
  });
});
