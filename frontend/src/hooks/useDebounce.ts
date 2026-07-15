import { useState, useEffect } from 'react';

/**
 * Custom hook that debounces a value.
 * Returns the debounced value after the specified delay has elapsed
 * since the last change to the input value.
 *
 * Useful for search inputs where you want to wait until the user stops typing
 * before triggering an API call or filter operation.
 *
 * @param value - The value to debounce
 * @param delayMs - Delay in milliseconds before the value is updated
 * @returns The debounced value
 */
export function useDebounce<T>(value: T, delayMs: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delayMs);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delayMs]);

  return debouncedValue;
}
