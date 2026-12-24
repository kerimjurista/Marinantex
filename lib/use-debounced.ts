import { useEffect, useState } from 'react';

/** Değeri, yazma durduktan sonra döndürür; her harfte sunucuya istek gitmesini önler. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
