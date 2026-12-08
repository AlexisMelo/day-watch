import { describe, expect, it } from 'vitest';
import { dateFromKey, dayRange } from './agenda';
import { defaultTopMinute, layoutDay, minuteOfDay } from './timeline';
import type { AgendaItem } from './types';

const DAY = '2026-12-08';
const range = dayRange(dateFromKey(DAY));

const at = (hhmm: string, key = DAY) => {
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

/** « titre colonne/span/colonnes » pour chaque bloc, dans l'ordre d'affichage. */
const summary = (items: AgendaItem[], minMinutes = 0) =>
  layoutDay(items, range, minMinutes).map((b) => `${b.item.title} ${b.column}/${b.span}/${b.columns}`);

describe('position dans la journée', () => {
  it('convertit l’heure locale en minutes', () => {
    expect(minuteOfDay(at('09:30'), range)).toBe(570);
    expect(minuteOfDay(at('00:00'), range)).toBe(0);
    expect(minuteOfDay(at('23:00', '2026-12-07'), range)).toBe(0);
    expect(minuteOfDay(at('01:00', '2026-12-09'), range)).toBe(1440);
  });

  it('suit l’heure affichée le jour du passage à l’heure d’été', () => {
    const march = dayRange(dateFromKey('2026-03-29'));
    expect(minuteOfDay(at('12:00', '2026-03-29'), march)).toBe(720);
  });

  it('place un rendez-vous selon son horaire réel', () => {
    const [block] = layoutDay([item('A', '09:30', '10:45')], range);
    expect(block).toMatchObject({ top: 570, height: 75, column: 0, span: 1, columns: 1 });
  });

  it('coupe les rendez-vous qui débordent sur la veille ou le lendemain', () => {
    const night = item('Nuit', '22:00', '22:00', { start: at('22:00', '2026-12-07'), end: at('01:00') });
    const late = item('Tard', '23:00', '23:00', { end: at('02:00', '2026-12-09') });
    const blocks = layoutDay([late, night], range);
    expect(blocks.map((b) => [b.item.title, b.top, b.height])).toEqual([
      ['Nuit', 0, 60],
      ['Tard', 1380, 60],
    ]);
  });

  it('donne une hauteur minimale aux rendez-vous courts, sans sortir de la journée', () => {
    const blocks = layoutDay([item('Rappel', '14:00', '14:00'), item('Minuit', '23:55', '23:59')], range, 20);
    expect(blocks.map((b) => [b.item.title, b.top, b.height])).toEqual([
      ['Rappel', 840, 20],
      ['Minuit', 1420, 20],
    ]);
  });
});

describe('colonnes', () => {
  it('garde une seule colonne quand rien ne se chevauche', () => {
    expect(summary([item('A', '09:00', '10:00'), item('B', '10:00', '11:00')])).toEqual(['A 0/1/1', 'B 0/1/1']);
  });

  it('partage la largeur entre rendez-vous simultanés', () => {
    expect(summary([item('B', '09:30', '10:30'), item('A', '09:00', '10:00')])).toEqual(['A 0/1/2', 'B 1/1/2']);
  });

  it('réutilise une colonne libérée dans le même groupe', () => {
    const items = [item('Long', '09:00', '11:00'), item('Court', '09:00', '10:00'), item('Suite', '10:00', '11:00')];
    expect(summary(items)).toEqual(['Long 0/1/2', 'Court 1/1/2', 'Suite 1/1/2']);
  });

  it('élargit un rendez-vous quand les colonnes de droite sont libres', () => {
    const items = [
      item('A', '09:00', '12:00'),
      item('B', '09:00', '10:00'),
      item('C', '09:00', '10:00'),
      item('D', '11:00', '12:00'),
    ];
    expect(summary(items)).toEqual(['A 0/1/3', 'B 1/1/3', 'C 2/1/3', 'D 1/2/3']);
  });

  it('sépare les rendez-vous courts qui se suivent quand leur hauteur minimale les fait se recouvrir', () => {
    const items = [item('A', '09:00', '09:15'), item('B', '09:15', '09:30')];
    expect(summary(items, 15)).toEqual(['A 0/1/1', 'B 0/1/1']);
    expect(summary(items, 25)).toEqual(['A 0/1/2', 'B 1/1/2']);
  });

  it('repart sur une colonne après un groupe', () => {
    const items = [item('A', '09:00', '10:00'), item('B', '09:30', '10:30'), item('C', '14:00', '15:00')];
    expect(summary(items)).toEqual(['A 0/1/2', 'B 1/1/2', 'C 0/1/1']);
  });
});

describe('plage visible', () => {
  const view = { start: 9 * 60, end: 22 * 60 };

  it('commence au début de la plage réglée', () => {
    expect(defaultTopMinute(null, view)).toBe(540);
    expect(defaultTopMinute(14 * 60, view)).toBe(540);
    expect(defaultTopMinute(null, { start: 7 * 60, end: 20 * 60 })).toBe(420);
  });

  it('suit l’heure actuelle quand elle sort de la plage', () => {
    expect(defaultTopMinute(7 * 60 + 30, view)).toBe(7 * 60);
    expect(defaultTopMinute(23 * 60, view)).toBe(10 * 60 + 30);
    expect(defaultTopMinute(23 * 60 + 50, view)).toBe(11 * 60);
  });

  it('garde une marge raisonnable pour une plage très courte', () => {
    // Plage d'une heure : marge réduite à 15 min.
    expect(defaultTopMinute(11 * 60, { start: 9 * 60, end: 10 * 60 })).toBe(10 * 60 + 15);
  });

  it('montre toute la journée quand la plage va de 0 h à 24 h', () => {
    expect(defaultTopMinute(3 * 60, { start: 0, end: 24 * 60 })).toBe(0);
    expect(defaultTopMinute(23 * 60 + 50, { start: 0, end: 24 * 60 })).toBe(0);
  });
});
