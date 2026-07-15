import { CONFIG } from './constants';

export interface PaginationState {
  currentPage: number;
  totalItems: number;
  pageSize: number;
}

export interface PaginationInfo {
  totalPages: number;
  startItem: number;
  endItem: number;
  canGoPrevious: boolean;
  canGoNext: boolean;
}

/**
 * Computes pagination display info from current state.
 */
export function computePagination(state: PaginationState): PaginationInfo {
  const { currentPage, totalItems, pageSize } = state;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);
  const canGoPrevious = currentPage > 1;
  const canGoNext = currentPage < totalPages;

  return {
    totalPages,
    startItem,
    endItem,
    canGoPrevious,
    canGoNext,
  };
}

/**
 * Determines whether a search query should trigger a filter request.
 * Filter only executes when the query has at least SEARCH_MIN_CHARS characters.
 */
export function shouldApplySearchFilter(query: string): boolean {
  return query.length >= CONFIG.SEARCH_MIN_CHARS;
}
