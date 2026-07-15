import type { ApiError } from '@/types/api';

/**
 * Extract only the message field from API error responses.
 * Never exposes code or details to the user.
 */
export function getErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const apiError = error as ApiError;
    if (apiError.error?.message) {
      return apiError.error.message;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'An unexpected error occurred. Please try again.';
}

// Fallback messages for common scenarios (used when no message from API)
export const ERROR_MESSAGES = {
  NETWORK_ERROR: 'Unable to connect to the server. Please check your connection.',
  TIMEOUT: 'Request timed out. Please try again.',
  UNAUTHORIZED: 'Session expired. Please log in again.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  NOT_FOUND: 'The requested resource was not found.',
  CONFLICT_EMAIL: 'This email address is already registered.',
  CONFLICT_SLUG: 'This workspace slug is already in use.',
  INSUFFICIENT_MEMORY: 'Insufficient memory available for this deployment.',
  ALREADY_DEPLOYED: 'This application is already deployed in your workspace.',
  CREDIT_EXHAUSTED: 'Daily AI credit limit has been reached. Try again tomorrow.',
  GENERIC: 'An unexpected error occurred. Please try again.',
} as const;
