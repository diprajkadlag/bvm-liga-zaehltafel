import { useEffect, useState } from 'react';
import { getBerlinDateKey } from '../../domain/timezone';

/** The date of today. It also changes when the app stays open over night. */
export function useTodayKey(): string {
  const [todayKey, setTodayKey] = useState(() => getBerlinDateKey(new Date()));

  useEffect(() => {
    const update = () => setTodayKey(getBerlinDateKey(new Date()));
    const timer = window.setInterval(update, 60_000);
    // The timer rests while the phone is locked
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  return todayKey;
}
