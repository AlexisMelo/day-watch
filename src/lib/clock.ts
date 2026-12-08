/**
 * Appelle `callback` à chaque multiple exact de `periodMs` (ex. 10:00, 10:05, 10:10 pour 5 min).
 * Un minuteur unique est reprogrammé à chaque fois : pas de dérive, pas de travail entre deux appels.
 */
export function startAlignedTicker(periodMs: number, callback: (now: number) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const schedule = () => {
    const delay = periodMs - (Date.now() % periodMs) + 50;
    timer = setTimeout(() => {
      if (stopped) return;
      callback(Date.now());
      schedule();
    }, delay);
  };
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
