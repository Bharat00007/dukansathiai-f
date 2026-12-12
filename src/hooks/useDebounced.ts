import { useEffect, useState } from 'react';

/**
 * The value, but only after it has stopped changing for `ms` (search boxes: one request per pause, not per key).
 * Objects are compared by content, not identity: a caller that builds a fresh object every render (a bill's quote
 * input) must not set state every `ms` forever, which would re-render the whole page on a timer.
 */
export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  const key = value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `value`
  }, [key, ms]);
  return v;
}
