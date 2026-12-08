import { describe, expect, it } from 'vitest';
import {
  dateFromKey,
  dayKey,
  dayRange,
  formatDayTitle,
  formatDuration,
  formatSince,
  formatTimeRange,
  formatWhen,
  nextUpcoming,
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

describe('statuts et prochain rendez-vous', () => {
  const timed = splitDay([
    item('B', '11:00', '11:30'),
    item('A', '09:30', '10:45'),
    item('A', '09:30', '10:45'),
    item('C', '14:00', '15:00'),
  ], dayRange(dateFromKey('2026-12-08'))).timed;

  it('trie et dédoublonne', () => {
    expect(timed.map((i) => i.title)).toEqual(['A', 'B', 'C']);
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

describe('rangée du haut', () => {
  const day = (key: string) => dayRange(dateFromKey(key));
  const split = (items: AgendaItem[], key = '2026-12-25') => {
    const view = splitDay(items, day(key));
    return { haut: view.allDay.map((i) => i.title), journee: view.timed.map((i) => i.title) };
  };
  // Du 24 décembre 19:00 au 27 décembre 23:00.
  const marathon = item('Marathon', '19:00', '23:00', { start: at('19:00', '2026-12-24'), end: at('23:00', '2026-12-27') });

  it('met en haut les rendez-vous « journée entière »', () => {
    const conges = item('Congés', '00:00', '00:00', { allDay: true, end: at('00:00', '2026-12-10') });
    expect(split([conges], '2026-12-08')).toEqual({ haut: ['Congés'], journee: [] });
  });

  it('met en haut un rendez-vous de plusieurs jours, du premier au dernier jour', () => {
    for (const key of ['2026-12-24', '2026-12-25', '2026-12-27']) {
      expect(split([marathon], key)).toEqual({ haut: ['Marathon'], journee: [] });
    }
  });

  it('laisse sur la journée un rendez-vous de nuit plus court que 24 h', () => {
    const soiree = item('Soirée', '22:00', '22:00', { end: at('02:00', '2026-12-09') });
    expect(split([soiree], '2026-12-08')).toEqual({ haut: [], journee: ['Soirée'] });
  });

  it('met en haut un rendez-vous qui couvre une journée de 23 h', () => {
    const garde = item('Garde', '00:00', '00:00', { start: at('00:00', '2026-03-29'), end: at('00:00', '2026-03-30') });
    expect(split([garde], '2026-03-29')).toEqual({ haut: ['Garde'], journee: [] });
  });

  it('donne les dates d’un rendez-vous de plusieurs jours', () => {
    const range = day('2026-12-25');
    expect(formatWhen(marathon, range)).toBe('Du jeu. 24 déc. 19:00 au dim. 27 déc. 23:00');
    const guy = item('Guy', '00:00', '00:00', { allDay: true, start: at('00:00', '2026-12-04'), end: at('00:00', '2026-12-07') });
    expect(formatWhen(guy, day('2026-12-05'))).toBe('Du ven. 4 déc. au dim. 6 déc.');
    const conges = item('Congés', '00:00', '00:00', { allDay: true, end: at('00:00', '2026-12-09') });
    expect(formatWhen(conges, day('2026-12-08'))).toBe('Journée entière');
    expect(formatWhen(item('X', '09:30', '10:45'), day('2026-12-08'))).toBe('09:30 – 10:45');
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
