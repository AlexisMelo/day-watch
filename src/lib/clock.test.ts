import { afterEach, describe, expect, it, vi } from 'vitest';
import { startAlignedTicker } from './clock';

describe('minuteries alignées', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('heure chaque minute, barre « maintenant » toutes les 5 minutes, alignées sur l’horloge', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T09:02:30Z'));
    const minuteTicks: number[] = [];
    const layoutTicks: number[] = [];
    const stopMinute = startAlignedTicker(60_000, (now) => minuteTicks.push(now));
    const stopLayout = startAlignedTicker(5 * 60_000, (now) => layoutTicks.push(now));

    vi.advanceTimersByTime(60 * 60_000);

    expect(minuteTicks).toHaveLength(60);
    expect(layoutTicks).toHaveLength(12);
    // Premier recalage de la barre à 09:05 pile (à 50 ms près), jamais entre deux.
    expect(new Date(layoutTicks[0]).toISOString()).toBe('2026-12-08T09:05:00.050Z');
    const gaps = layoutTicks.slice(1).map((t, i) => t - layoutTicks[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5 * 60_000);

    stopMinute();
    stopLayout();
    vi.advanceTimersByTime(10 * 60_000);
    expect(minuteTicks).toHaveLength(60);
  });
});
