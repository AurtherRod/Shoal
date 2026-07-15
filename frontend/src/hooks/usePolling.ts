import { useEffect, useRef } from 'react';

/**
 * Custom hook for periodic polling with configurable interval.
 * Calls the callback immediately on mount, then at regular intervals.
 * Stops polling when the component unmounts or when `enabled` is false.
 *
 * @param callback - Function to invoke on each poll cycle
 * @param intervalMs - Interval in milliseconds between polls (e.g., 30_000 for Admin Overview)
 * @param enabled - Whether polling is active (defaults to true)
 */
export function usePolling(callback: () => void, intervalMs: number, enabled = true) {
  const savedCallback = useRef(callback);

  // Keep the ref current so the interval always invokes the latest callback
  useEffect(() => {
    savedCallback.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;

    // Call immediately on mount / when enabled
    savedCallback.current();

    const id = setInterval(() => {
      savedCallback.current();
    }, intervalMs);

    return () => clearInterval(id);
  }, [intervalMs, enabled]);
}
