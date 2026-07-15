import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  filterAuditEvents,
  shouldResetPagination,
  computePageAfterFilterChange,
} from '@/lib/auditFilters';
import type { AuditEvent } from '@/types/api';

// --- Generators ---

const EVENT_TYPES = ['deployment', 'uninstall', 'login', 'register', 'lifecycle'] as const;

const auditEventArb: fc.Arbitrary<AuditEvent> = fc.record({
  id: fc.uuid(),
  event_type: fc.constantFrom(...EVENT_TYPES),
  user_email: fc.emailAddress(),
  workspace_slug: fc.option(
    fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')), {
      minLength: 3,
      maxLength: 20,
    }),
    { nil: null },
  ),
  timestamp: fc.date({
    min: new Date('2024-01-01T00:00:00Z'),
    max: new Date('2025-12-31T23:59:59Z'),
  }).map((d) => d.toISOString()),
  details: fc.constant({}),
});

const auditEventListArb = fc.array(auditEventArb, { minLength: 0, maxLength: 50 });

const dateStringArb = fc.date({
  min: new Date('2024-01-01'),
  max: new Date('2025-12-31'),
}).map((d) => d.toISOString().split('T')[0]); // YYYY-MM-DD format

/**
 * Property 20: Audit event filtering
 * — filter controls narrow events by type, date range, and text search
 *
 * For any set of audit events and any combination of filter criteria:
 * - Event type filter: filtered results only contain events matching the specified type
 * - Date range filter: filtered results only contain events within the specified range
 * - Text search filter: filtered results only contain events where user_email or workspace_slug matches
 * - All criteria are AND-combined: every returned event satisfies ALL active filters
 *
 * Validates: Requirements 13.2, 13.3
 */
describe('Property 20: Audit event filtering', () => {
  it('event type filter returns only events of the specified type', () => {
    fc.assert(
      fc.property(
        auditEventListArb,
        fc.constantFrom(...EVENT_TYPES),
        (events, filterType) => {
          const result = filterAuditEvents(events, { eventType: filterType });
          // Every result must have the filtered event type
          for (const event of result) {
            expect(event.event_type).toBe(filterType);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('event type filter includes ALL events of that type from the original set', () => {
    fc.assert(
      fc.property(
        auditEventListArb,
        fc.constantFrom(...EVENT_TYPES),
        (events, filterType) => {
          const result = filterAuditEvents(events, { eventType: filterType });
          const expected = events.filter((e) => e.event_type === filterType);
          expect(result.length).toBe(expected.length);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('no filter returns all events unchanged', () => {
    fc.assert(
      fc.property(auditEventListArb, (events) => {
        const result = filterAuditEvents(events, {});
        expect(result).toEqual(events);
      }),
      { numRuns: 200 },
    );
  });

  it('start date filter excludes events before the start date', () => {
    fc.assert(
      fc.property(
        auditEventListArb,
        dateStringArb,
        (events, startDate) => {
          const result = filterAuditEvents(events, { startDate });
          const startOfDay = new Date(startDate);
          startOfDay.setHours(0, 0, 0, 0);
          for (const event of result) {
            const eventDate = new Date(event.timestamp);
            expect(eventDate.getTime()).toBeGreaterThanOrEqual(startOfDay.getTime());
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('end date filter excludes events after the end date', () => {
    fc.assert(
      fc.property(
        auditEventListArb,
        dateStringArb,
        (events, endDate) => {
          const result = filterAuditEvents(events, { endDate });
          const endOfDay = new Date(endDate);
          endOfDay.setHours(23, 59, 59, 999);
          for (const event of result) {
            const eventDate = new Date(event.timestamp);
            expect(eventDate.getTime()).toBeLessThanOrEqual(endOfDay.getTime());
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('date range filter (start + end) includes only events within the range', () => {
    fc.assert(
      fc.property(
        auditEventListArb,
        dateStringArb,
        dateStringArb,
        (events, date1, date2) => {
          // Ensure startDate <= endDate
          const [startDate, endDate] = [date1, date2].sort();
          const result = filterAuditEvents(events, { startDate, endDate });
          const startOfDay = new Date(startDate);
          startOfDay.setHours(0, 0, 0, 0);
          const endOfDay = new Date(endDate);
          endOfDay.setHours(23, 59, 59, 999);
          for (const event of result) {
            const eventDate = new Date(event.timestamp);
            expect(eventDate.getTime()).toBeGreaterThanOrEqual(startOfDay.getTime());
            expect(eventDate.getTime()).toBeLessThanOrEqual(endOfDay.getTime());
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('text search matches user_email case-insensitively', () => {
    fc.assert(
      fc.property(
        auditEventListArb.filter((events) => events.length > 0),
        (events) => {
          // Pick a substring from a random event's email as search query
          const targetEvent = events[0];
          const query = targetEvent.user_email.slice(0, 3);
          if (query.length === 0) return;

          const result = filterAuditEvents(events, { searchQuery: query });
          for (const event of result) {
            const emailMatch = event.user_email.toLowerCase().includes(query.toLowerCase());
            const slugMatch = event.workspace_slug
              ? event.workspace_slug.toLowerCase().includes(query.toLowerCase())
              : false;
            expect(emailMatch || slugMatch).toBe(true);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('text search matches workspace_slug case-insensitively', () => {
    fc.assert(
      fc.property(
        fc.array(auditEventArb.map((e) => ({
          ...e,
          workspace_slug: 'my-workspace-slug',
        })), { minLength: 1, maxLength: 20 }),
        (events) => {
          const query = 'my-work';
          const result = filterAuditEvents(events, { searchQuery: query });
          // All events should match since all have workspace_slug containing 'my-work'
          expect(result.length).toBe(events.length);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('combined filters are AND-combined: results satisfy ALL criteria', () => {
    fc.assert(
      fc.property(
        auditEventListArb,
        fc.constantFrom(...EVENT_TYPES),
        dateStringArb,
        (events, eventType, startDate) => {
          const result = filterAuditEvents(events, { eventType, startDate });
          const startOfDay = new Date(startDate);
          startOfDay.setHours(0, 0, 0, 0);
          for (const event of result) {
            // Must match event type
            expect(event.event_type).toBe(eventType);
            // Must be on or after start date
            const eventDate = new Date(event.timestamp);
            expect(eventDate.getTime()).toBeGreaterThanOrEqual(startOfDay.getTime());
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('filtering is monotonic: adding more criteria never increases result count', () => {
    fc.assert(
      fc.property(
        auditEventListArb,
        fc.constantFrom(...EVENT_TYPES),
        dateStringArb,
        (events, eventType, startDate) => {
          const withType = filterAuditEvents(events, { eventType });
          const withTypeAndDate = filterAuditEvents(events, { eventType, startDate });
          expect(withTypeAndDate.length).toBeLessThanOrEqual(withType.length);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('filtered results are always a subset of the original events', () => {
    fc.assert(
      fc.property(
        auditEventListArb,
        fc.constantFrom(...EVENT_TYPES),
        dateStringArb,
        fc.string({ minLength: 1, maxLength: 10 }),
        (events, eventType, startDate, searchQuery) => {
          const result = filterAuditEvents(events, { eventType, startDate, searchQuery });
          for (const event of result) {
            expect(events).toContainEqual(event);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

/**
 * Property 16: Pagination correctness (filter resets to page 1)
 * — when any filter changes, pagination resets to page 1
 *
 * For any paginated view currently on page N > 1:
 * - When any filter criterion changes, the page SHALL reset to 1
 * - When no filter has changed, the page SHALL remain at N
 *
 * Validates: Requirements 13.4
 */
describe('Property 16: Pagination correctness (filter resets to page 1)', () => {
  it('when filter changes, page always resets to 1 regardless of current page', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 1000 }),
        (currentPage) => {
          const newPage = computePageAfterFilterChange(currentPage, true);
          expect(newPage).toBe(1);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('when filter does not change, current page is preserved', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1000 }),
        (currentPage) => {
          const newPage = computePageAfterFilterChange(currentPage, false);
          expect(newPage).toBe(currentPage);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('shouldResetPagination returns true only when on page > 1 and filter changed', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1000 }),
        fc.boolean(),
        (currentPage, filterChanged) => {
          const shouldReset = shouldResetPagination(currentPage, filterChanged);
          const expected = currentPage > 1 && filterChanged;
          expect(shouldReset).toBe(expected);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('page 1 is never affected by filter changes (already at 1)', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        (filterChanged) => {
          const newPage = computePageAfterFilterChange(1, filterChanged);
          expect(newPage).toBe(1);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('any filter type change (event type, date, search) triggers reset', () => {
    // Simulate different filter change scenarios: all result in page reset
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 100 }),
        fc.constantFrom('eventType', 'startDate', 'endDate', 'searchQuery'),
        (currentPage, _filterField) => {
          // Regardless of which filter field changed, page resets to 1
          const newPage = computePageAfterFilterChange(currentPage, true);
          expect(newPage).toBe(1);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('after reset, page is always exactly 1 (never 0, never negative)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10000 }),
        (currentPage) => {
          const newPage = computePageAfterFilterChange(currentPage, true);
          expect(newPage).toBe(1);
          expect(newPage).toBeGreaterThan(0);
        },
      ),
      { numRuns: 200 },
    );
  });
});
