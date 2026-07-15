import { useState, useEffect, useCallback, FormEvent } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { EmptyState } from "@/components/feedback/EmptyState";
import { apiClient } from "@/lib/apiClient";
import { CONFIG } from "@/lib/constants";
import type { AuditEvent } from "@/types/api";

interface AuditEventsResponse {
  events: AuditEvent[];
  total: number;
  page: number;
  limit: number;
}

const EVENT_TYPES = [
  { value: "", label: "All Events" },
  { value: "deployment", label: "Deployment" },
  { value: "uninstall", label: "Uninstall" },
  { value: "login", label: "Login" },
  { value: "register", label: "Register" },
  { value: "lifecycle", label: "Lifecycle" },
] as const;

const EVENT_TYPE_BADGE_CONFIG: Record<
  string,
  { classes: string; label: string }
> = {
  deployment: {
    classes: "bg-status-info/10 text-status-info",
    label: "Deployment",
  },
  uninstall: {
    classes: "bg-status-error/10 text-status-error",
    label: "Uninstall",
  },
  login: {
    classes: "bg-status-success/10 text-status-success",
    label: "Login",
  },
  register: {
    classes: "bg-accent/10 text-accent",
    label: "Register",
  },
  lifecycle: {
    classes: "bg-status-warning/10 text-status-warning",
    label: "Lifecycle",
  },
};

export default function AuditPage() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [eventTypeFilter, setEventTypeFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const pageSize = CONFIG.AUDIT_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const fetchEvents = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
      });
      if (eventTypeFilter) {
        params.set("event_type", eventTypeFilter);
      }
      if (startDate) {
        params.set("start_date", startDate);
      }
      if (endDate) {
        params.set("end_date", endDate);
      }
      if (searchQuery) {
        params.set("search", searchQuery);
      }
      const data = await apiClient.get<AuditEventsResponse>(
        `/api/admin/audit?${params.toString()}`,
      );
      setEvents(data.events);
      setTotal(data.total);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load audit events",
      );
    } finally {
      setIsLoading(false);
    }
  }, [page, pageSize, eventTypeFilter, startDate, endDate, searchQuery]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  // Reset page to 1 when any filter changes
  const handleEventTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setEventTypeFilter(e.target.value);
    setPage(1);
  };

  const handleStartDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setStartDate(e.target.value);
    setPage(1);
  };

  const handleEndDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEndDate(e.target.value);
    setPage(1);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSearchQuery(searchInput);
    setPage(1);
  };

  const formatTimestamp = (timestamp: string) => {
    return new Date(timestamp).toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  };

  const formatDetails = (details: Record<string, unknown>): string => {
    if (!details || Object.keys(details).length === 0) return "—";
    return Object.entries(details)
      .map(([key, value]) => `${key}: ${String(value)}`)
      .join(", ");
  };

  const hasActiveFilters =
    eventTypeFilter || startDate || endDate || searchQuery;

  return (
    <div className="space-y-6">
      <h1 className="text-heading-1 text-content-primary">
        Logs &amp; Audit Trail
      </h1>

      {/* Filter controls */}
      <Card>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Event type dropdown */}
            <div>
              <label
                htmlFor="event-type-filter"
                className="block text-xs font-medium text-content-secondary mb-1"
              >
                Event Type
              </label>
              <select
                id="event-type-filter"
                value={eventTypeFilter}
                onChange={handleEventTypeChange}
                className="w-full rounded-input border border-border bg-surface px-3 py-2 text-sm text-content-primary focus:outline-none focus:ring-2 focus:ring-border-focus"
                aria-label="Filter by event type"
              >
                {EVENT_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Start date */}
            <div>
              <label
                htmlFor="start-date-filter"
                className="block text-xs font-medium text-content-secondary mb-1"
              >
                Start Date
              </label>
              <input
                id="start-date-filter"
                type="date"
                value={startDate}
                onChange={handleStartDateChange}
                className="w-full rounded-input border border-border bg-surface px-3 py-2 text-sm text-content-primary focus:outline-none focus:ring-2 focus:ring-border-focus"
                aria-label="Filter by start date"
              />
            </div>

            {/* End date */}
            <div>
              <label
                htmlFor="end-date-filter"
                className="block text-xs font-medium text-content-secondary mb-1"
              >
                End Date
              </label>
              <input
                id="end-date-filter"
                type="date"
                value={endDate}
                onChange={handleEndDateChange}
                className="w-full rounded-input border border-border bg-surface px-3 py-2 text-sm text-content-primary focus:outline-none focus:ring-2 focus:ring-border-focus"
                aria-label="Filter by end date"
              />
            </div>

            {/* Text search */}
            <div>
              <label
                htmlFor="audit-search"
                className="block text-xs font-medium text-content-secondary mb-1"
              >
                Search
              </label>
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <Input
                  id="audit-search"
                  placeholder="Email or workspace slug..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  aria-label="Search by email or workspace slug"
                />
                <Button type="submit" variant="secondary" size="sm">
                  Search
                </Button>
              </form>
            </div>
          </div>
        </div>
      </Card>

      {/* Loading */}
      {isLoading && <LoadingState variant="spinner" />}

      {/* Error */}
      {!isLoading && error && (
        <ErrorState message={error} onRetry={fetchEvents} />
      )}

      {/* Empty state */}
      {!isLoading && !error && events.length === 0 && (
        <EmptyState
          title="No audit events"
          description={
            hasActiveFilters
              ? "No events match the current filters. Try adjusting your criteria."
              : "Audit events will appear here as platform activity occurs."
          }
        />
      )}

      {/* Events list */}
      {!isLoading && !error && events.length > 0 && (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" role="table">
              <thead>
                <tr className="border-b border-border bg-surface-elevated/50">
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Event Type
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    User Email
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Workspace
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Timestamp
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr
                    key={event.id}
                    className="border-b border-border last:border-0 hover:bg-surface-elevated/30 transition-colors"
                    role="row"
                  >
                    <td className="px-6 py-4">
                      <EventTypeBadge eventType={event.event_type} />
                    </td>
                    <td className="px-6 py-4 text-content-primary">
                      {event.user_email}
                    </td>
                    <td className="px-6 py-4 text-content-secondary">
                      {event.workspace_slug || "—"}
                    </td>
                    <td className="px-6 py-4 text-content-secondary whitespace-nowrap">
                      {formatTimestamp(event.timestamp)}
                    </td>
                    <td className="px-6 py-4 text-content-secondary max-w-xs truncate">
                      {formatDetails(event.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-border">
            <p className="text-sm text-content-secondary">
              Showing {(page - 1) * pageSize + 1}–
              {Math.min(page * pageSize, total)} of {total} events
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                aria-label="Previous page"
              >
                Previous
              </Button>
              <span className="text-sm text-content-secondary px-2">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

// --- EventTypeBadge sub-component ---

function EventTypeBadge({ eventType }: { eventType: string }) {
  const config = EVENT_TYPE_BADGE_CONFIG[eventType] || {
    classes: "bg-content-muted/10 text-content-muted",
    label: eventType,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${config.classes}`}
    >
      <span
        className="w-1.5 h-1.5 rounded-full bg-current"
        aria-hidden="true"
      />
      {config.label}
    </span>
  );
}
