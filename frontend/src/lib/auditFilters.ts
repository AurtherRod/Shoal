import type { AuditEvent } from '@/types/api';

export interface AuditFilterCriteria {
  eventType?: string;
  startDate?: string;
  endDate?: string;
  searchQuery?: string;
}

/**
 * Filters audit events based on the given criteria.
 * - eventType: if set, only events with matching event_type are included
 * - startDate: if set (ISO date string), only events on or after this date are included
 * - endDate: if set (ISO date string), only events on or before this date (end of day) are included
 * - searchQuery: if set, only events where user_email or workspace_slug contains the query (case-insensitive) are included
 *
 * All active criteria are applied with AND logic — events must match ALL active filters.
 */
export function filterAuditEvents(
  events: AuditEvent[],
  criteria: AuditFilterCriteria,
): AuditEvent[] {
  return events.filter((event) => {
    // Event type filter
    if (criteria.eventType && event.event_type !== criteria.eventType) {
      return false;
    }

    // Date range filters
    if (criteria.startDate) {
      const eventDate = new Date(event.timestamp);
      const start = new Date(criteria.startDate);
      start.setHours(0, 0, 0, 0);
      if (eventDate < start) {
        return false;
      }
    }

    if (criteria.endDate) {
      const eventDate = new Date(event.timestamp);
      const end = new Date(criteria.endDate);
      end.setHours(23, 59, 59, 999);
      if (eventDate > end) {
        return false;
      }
    }

    // Text search filter (matches user_email or workspace_slug)
    if (criteria.searchQuery) {
      const query = criteria.searchQuery.toLowerCase();
      const emailMatch = event.user_email.toLowerCase().includes(query);
      const slugMatch = event.workspace_slug
        ? event.workspace_slug.toLowerCase().includes(query)
        : false;
      if (!emailMatch && !slugMatch) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Determines if pagination should reset to page 1.
 * Returns true (reset needed) when the current page is > 1 and a filter has changed.
 */
export function shouldResetPagination(
  currentPage: number,
  filterChanged: boolean,
): boolean {
  return currentPage > 1 && filterChanged;
}

/**
 * Computes the page number after a filter change.
 * If a filter changed, page resets to 1 regardless of current page.
 * Otherwise, the current page is preserved.
 */
export function computePageAfterFilterChange(
  currentPage: number,
  filterChanged: boolean,
): number {
  return filterChanged ? 1 : currentPage;
}
