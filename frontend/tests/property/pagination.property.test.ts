import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { computePagination, shouldApplySearchFilter } from '@/lib/pagination';
import { CONFIG } from '@/lib/constants';

/**
 * Property 16: Pagination correctness
 * — paginated views show correct page ranges and navigation
 *
 * For any total item count (N) and page size (P=20):
 * - Total pages = Math.ceil(N / P)
 * - Page 1 shows items 1..min(P, N)
 * - Last page shows items ((totalPages-1)*P + 1)..N
 * - Navigation: can't go before page 1 or after last page
 *
 * Validates: Requirements 10.1
 */
describe('Property 16: Pagination correctness', () => {
  const pageSize = CONFIG.ADMIN_PAGE_SIZE; // 20

  it('totalPages equals Math.ceil(totalItems / pageSize) for any positive item count', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10000 }),
        (totalItems) => {
          const result = computePagination({ currentPage: 1, totalItems, pageSize });
          expect(result.totalPages).toBe(Math.ceil(totalItems / pageSize));
        },
      ),
      { numRuns: 500 },
    );
  });

  it('totalPages is at least 1 even when totalItems is 0', () => {
    const result = computePagination({ currentPage: 1, totalItems: 0, pageSize });
    expect(result.totalPages).toBe(1);
  });

  it('page 1 shows items 1 through min(pageSize, totalItems)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10000 }),
        (totalItems) => {
          const result = computePagination({ currentPage: 1, totalItems, pageSize });
          expect(result.startItem).toBe(1);
          expect(result.endItem).toBe(Math.min(pageSize, totalItems));
        },
      ),
      { numRuns: 500 },
    );
  });

  it('last page shows items from ((totalPages-1)*pageSize + 1) through totalItems', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10000 }),
        (totalItems) => {
          const totalPages = Math.ceil(totalItems / pageSize);
          const result = computePagination({ currentPage: totalPages, totalItems, pageSize });
          const expectedStart = (totalPages - 1) * pageSize + 1;
          expect(result.startItem).toBe(expectedStart);
          expect(result.endItem).toBe(totalItems);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('cannot navigate before page 1', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10000 }),
        (totalItems) => {
          const result = computePagination({ currentPage: 1, totalItems, pageSize });
          expect(result.canGoPrevious).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('cannot navigate past the last page', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10000 }),
        (totalItems) => {
          const totalPages = Math.ceil(totalItems / pageSize);
          const result = computePagination({ currentPage: totalPages, totalItems, pageSize });
          expect(result.canGoNext).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('can navigate forward on any page before the last', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 10000 }).chain((totalItems) => {
          const totalPages = Math.ceil(totalItems / pageSize);
          if (totalPages < 2) return fc.constant({ currentPage: 1, totalItems });
          return fc.integer({ min: 1, max: totalPages - 1 }).map((currentPage) => ({
            currentPage,
            totalItems,
          }));
        }),
        ({ currentPage, totalItems }) => {
          const totalPages = Math.ceil(totalItems / pageSize);
          if (totalPages < 2) return; // skip trivial case
          const result = computePagination({ currentPage, totalItems, pageSize });
          expect(result.canGoNext).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('can navigate backward on any page after page 1', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 10000 }).chain((totalItems) => {
          const totalPages = Math.ceil(totalItems / pageSize);
          if (totalPages < 2) return fc.constant({ currentPage: 1, totalItems });
          return fc.integer({ min: 2, max: totalPages }).map((currentPage) => ({
            currentPage,
            totalItems,
          }));
        }),
        ({ currentPage, totalItems }) => {
          const totalPages = Math.ceil(totalItems / pageSize);
          if (totalPages < 2) return; // skip trivial case
          const result = computePagination({ currentPage, totalItems, pageSize });
          expect(result.canGoPrevious).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('startItem and endItem define a valid range (startItem <= endItem) for any valid page', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10000 }).chain((totalItems) => {
          const totalPages = Math.ceil(totalItems / pageSize);
          return fc.integer({ min: 1, max: totalPages }).map((currentPage) => ({
            currentPage,
            totalItems,
          }));
        }),
        ({ currentPage, totalItems }) => {
          const result = computePagination({ currentPage, totalItems, pageSize });
          expect(result.startItem).toBeLessThanOrEqual(result.endItem);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('each page shows at most pageSize items', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10000 }).chain((totalItems) => {
          const totalPages = Math.ceil(totalItems / pageSize);
          return fc.integer({ min: 1, max: totalPages }).map((currentPage) => ({
            currentPage,
            totalItems,
          }));
        }),
        ({ currentPage, totalItems }) => {
          const result = computePagination({ currentPage, totalItems, pageSize });
          const itemCount = result.endItem - result.startItem + 1;
          expect(itemCount).toBeLessThanOrEqual(pageSize);
          expect(itemCount).toBeGreaterThan(0);
        },
      ),
      { numRuns: 500 },
    );
  });
});

/**
 * Property 17: Search filter minimum character threshold
 * — filter only executes after 3+ characters entered
 *
 * For any search string of length < 3: filter should NOT be applied
 * For any search string of length >= 3: filter SHOULD be applied
 *
 * Validates: Requirements 10.4
 */
describe('Property 17: Search filter minimum character threshold', () => {
  const minChars = CONFIG.SEARCH_MIN_CHARS; // 3

  it('filter is NOT applied for any string shorter than SEARCH_MIN_CHARS', () => {
    const shortQueryArb = fc.string({ minLength: 0, maxLength: minChars - 1 });

    fc.assert(
      fc.property(shortQueryArb, (query) => {
        expect(shouldApplySearchFilter(query)).toBe(false);
      }),
      { numRuns: 500 },
    );
  });

  it('filter IS applied for any string of at least SEARCH_MIN_CHARS characters', () => {
    const longQueryArb = fc.string({ minLength: minChars, maxLength: 200 });

    fc.assert(
      fc.property(longQueryArb, (query) => {
        expect(shouldApplySearchFilter(query)).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it('the threshold is exactly SEARCH_MIN_CHARS (boundary test)', () => {
    // String of exactly minChars - 1 length should NOT trigger
    const belowThresholdArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
      { minLength: minChars - 1, maxLength: minChars - 1 },
    );

    fc.assert(
      fc.property(belowThresholdArb, (query) => {
        expect(shouldApplySearchFilter(query)).toBe(false);
      }),
      { numRuns: 100 },
    );

    // String of exactly minChars length should trigger
    const atThresholdArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
      { minLength: minChars, maxLength: minChars },
    );

    fc.assert(
      fc.property(atThresholdArb, (query) => {
        expect(shouldApplySearchFilter(query)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it('empty string never triggers filter', () => {
    expect(shouldApplySearchFilter('')).toBe(false);
  });

  it('single character never triggers filter', () => {
    const singleCharArb = fc.string({ minLength: 1, maxLength: 1 });

    fc.assert(
      fc.property(singleCharArb, (query) => {
        expect(shouldApplySearchFilter(query)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('two characters never trigger filter', () => {
    const twoCharArb = fc.string({ minLength: 2, maxLength: 2 });

    fc.assert(
      fc.property(twoCharArb, (query) => {
        expect(shouldApplySearchFilter(query)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});
