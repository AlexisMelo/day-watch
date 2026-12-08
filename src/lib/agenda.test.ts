import { describe, expect, it } from 'vitest';
import {
  dateFromKey,
  dayKey,
  dayRange,
  formatDayTitle,
  formatDuration,
  formatSince,
  formatTimeRange,
  nextUpcoming,
  nowLineIndex,
  splitDay,
  statusAt,
} from './agenda';
import type { AgendaItem } from './types';

const at = (hhmm: string, key = '2026-12-08') => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = dateFromKey(key);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};

function item(title: string, from: string, to: string, extra: Partial<AgendaItem> = {}): AgendaItem {
  return {
    key: title,
    title,
    location: '',
    description: '',
    start: at(from),
    end: at(to),
    allDay: false,
    meetingUrl: null,
    feedId: 'f',
    feedName: 'Agenda',
    color: '#000000',
    ...extra,
  };
}

describe('journée', () => {
  it('a 23 h le jour du passage à l’heure d’été', () => {
    const { start, end } = dayRange(dateFromKey('2026-03-29'));
    expect((end - start) / 3_600_000).toBe(23);
  });

  it('calcule des clés de jour locales', () => {
    expect(dayKey(dateFromKey('2026-12-31', 1))).toBe('2027-01-01');
  });

  it('formate le titre du jour en français', () => {
    expect(formatDayTitle(dateFromKey('2026-12-08'))).toBe('Mardi 8 décembre');
  });
});

describe('statuts et barre « maintenant »', () => {
  const timed = splitDay([
    item('B', '11:00', '11:30'),
    item('A', '09:30', '10:45'),
    item('A', '09:30', '10:45'),
    item('C', '14:00', '15:00'),
  ]).timed;

  it('trie et dédoublonne', () => {
    expect(timed.map((i) => i.title)).toEqual(['A', 'B', 'C']);
  });

  it('place la barre après l’événement en cours', () => {
    expect(nowLineIndex(timed, at('10:20'))).toBe(1);
    expect(nowLineIndex(timed, at('08:00'))).toBe(0);
    expect(nowLineIndex(timed, at('20:00'))).toBe(3);
  });

  it('donne le statut de chaque événement', () => {
    expect(timed.map((i) => statusAt(i, at('10:20')))).toEqual(['current', 'upcoming', 'upcoming']);
    expect(statusAt(timed[0], at('10:45'))).toBe('past');
  });

  it('trouve le prochain rendez-vous', () => {
    expect(nextUpcoming(timed, at('10:20'))?.title).toBe('B');
    expect(nextUpcoming(timed, at('16:00'))).toBeNull();
  });
});

describe('textes', () => {
  it('formate les durées', () => {
    expect(formatDuration(25 * 60_000)).toBe('25 min');
    expect(formatDuration(24 * 60_000 + 1)).toBe('25 min');
    expect(formatDuration(60 * 60_000)).toBe('1 h');
    expect(formatDuration(65 * 60_000)).toBe('1 h 05');
  });

  it('formate les plages, avec débordement', () => {
    const range = dayRange(dateFromKey('2026-12-08'));
    expect(formatTimeRange(item('X', '09:30', '10:45'), range)).toBe('09:30 – 10:45');
    expect(formatTimeRange(item('Y', '22:00', '22:00', { end: at('01:00', '2026-12-09') }), range)).toBe('22:00 – …');
  });

  it('formate l’ancienneté de la synchro', () => {
    expect(formatSince(at('10:00'), at('10:00'))).toBe("à l'instant");
    expect(formatSince(at('10:00'), at('10:04'))).toBe('il y a 4 min');
    expect(formatSince(at('08:00'), at('10:30'))).toBe('il y a 2 h');
  });
});
