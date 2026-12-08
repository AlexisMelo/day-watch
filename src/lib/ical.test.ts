import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dateFromKey, dayRange, formatClock } from './agenda';
import { cleanDescription, occurrencesBetween, parseFeed, type ParsedFeed } from './ical';

function load(name: string): ParsedFeed {
  return parseFeed(readFileSync(new URL(`../../tests/fixtures/${name}`, import.meta.url), 'utf8'));
}

function day(feed: ParsedFeed, key: string, hideDeclined = true) {
  const { start, end } = dayRange(dateFromKey(key));
  return occurrencesBetween(feed, start, end, { hideDeclined }).sort((a, b) => a.start - b.start);
}

function labels(feed: ParsedFeed, key: string, hideDeclined = true): string[] {
  return day(feed, key, hideDeclined).map((o) => `${o.allDay ? 'journée' : formatClock(o.start)} ${o.title}`);
}

describe('flux de type Google', () => {
  const feed = load('google.ics');

  it('affiche la journée complète, dans le bon ordre', () => {
    expect(labels(feed, '2026-12-08')).toEqual([
      'journée Congés Julie',
      '08:30 Point équipe',
      '09:30 Atelier client',
      '16:00 Revue de projet (avancée)',
    ]);
  });

  it('convertit les heures de Paris en UTC', () => {
    const atelier = day(feed, '2026-12-08').find((o) => o.title === 'Atelier client');
    expect(new Date(atelier!.start).toISOString()).toBe('2026-12-08T08:30:00.000Z');
    expect(new Date(atelier!.end).toISOString()).toBe('2026-12-08T09:45:00.000Z');
  });

  it('garde 08:30 heure locale après le passage à l’heure d’été', () => {
    const point = day(feed, '2026-03-31').find((o) => o.title === 'Point équipe');
    expect(new Date(point!.start).toISOString()).toBe('2026-03-31T06:30:00.000Z');
    expect(formatClock(point!.start)).toBe('08:30');
  });

  it('respecte les dates exclues (EXDATE)', () => {
    expect(labels(feed, '2026-12-01')).not.toContain('08:30 Point équipe');
  });

  it('déplace une occurrence modifiée et la retire de son jour d’origine', () => {
    expect(labels(feed, '2026-12-10')).not.toContain('14:00 Revue de projet');
    expect(labels(feed, '2026-12-17')).toContain('14:00 Revue de projet');
  });

  it('retire une occurrence annulée seulement ce jour-là', () => {
    expect(labels(feed, '2026-12-08').some((l) => l.includes('Daily'))).toBe(false);
    expect(labels(feed, '2026-12-09')).toContain('09:00 Daily');
  });

  it('respecte la fin d’une récurrence (COUNT)', () => {
    expect(labels(feed, '2026-12-30')).toContain('09:00 Daily');
    expect(labels(feed, '2026-12-31').some((l) => l.includes('Daily'))).toBe(false);
  });

  it('masque les événements annulés et, au choix, les invitations refusées', () => {
    expect(labels(feed, '2026-12-08').join()).not.toContain('Déjeuner annulé');
    expect(labels(feed, '2026-12-08').join()).not.toContain('Invitation refusée');
    expect(labels(feed, '2026-12-08', false)).toContain('13:00 Invitation refusée');
  });

  it('borne les événements sur plusieurs jours', () => {
    expect(labels(feed, '2026-12-09')).toContain('journée Congés Julie');
    expect(labels(feed, '2026-12-10').join()).not.toContain('Congés Julie');
  });

  it('trouve le lien de visio et nettoie la description', () => {
    const atelier = day(feed, '2026-12-08').find((o) => o.title === 'Atelier client')!;
    expect(atelier.meetingUrl).toBe('https://meet.google.com/abc-defg-hij');
    expect(atelier.description).toBe('Ordre du jour :\n1. Démo\n2. Questions & réponses');
    expect(atelier.location).toBe('Salle B');
  });

  it('lit le nom de l’agenda', () => {
    expect(feed.calendarName).toBe('moi@example.com');
  });
});

describe('flux de type Outlook', () => {
  const feed = load('outlook.ics');

  it('comprend le fuseau Windows défini dans le flux', () => {
    const appel = day(feed, '2026-12-08').find((o) => o.title === 'Appel fournisseur')!;
    expect(new Date(appel.start).toISOString()).toBe('2026-12-08T10:00:00.000Z');
  });

  it('extrait le lien Teams de la description', () => {
    const appel = day(feed, '2026-12-08').find((o) => o.title === 'Appel fournisseur')!;
    expect(appel.meetingUrl).toBe(
      'https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=%7b%7d',
    );
  });

  it('affiche un événement qui passe minuit sur les deux jours', () => {
    expect(labels(feed, '2026-12-08')).toContain('22:00 Mise en production');
    expect(day(feed, '2026-12-09').map((o) => o.title)).toContain('Mise en production');
  });

  it('déplie une récurrence mensuelle (2e mardi)', () => {
    expect(labels(feed, '2026-12-08')).toContain('10:00 Réunion mensuelle');
    expect(labels(feed, '2026-12-15').join()).not.toContain('Réunion mensuelle');
  });
});

describe('flux sans définition de fuseau', () => {
  const feed = load('sans-vtimezone.ics');
  const iso = (title: string) =>
    new Date(day(feed, '2026-12-08').find((o) => o.title === title)!.start).toISOString();

  it('utilise le fuseau IANA indiqué', () => {
    expect(iso('Fuseau IANA sans définition')).toBe('2026-12-08T13:00:00.000Z');
    expect(iso('Appel New York')).toBe('2026-12-08T14:00:00.000Z');
  });

  it('traduit un nom de fuseau Windows', () => {
    expect(iso('Fuseau Windows sans définition')).toBe('2026-12-08T14:00:00.000Z');
  });

  it('gère l’UTC et l’heure flottante (heure locale)', () => {
    expect(iso('Heure UTC')).toBe('2026-12-08T17:00:00.000Z');
    expect(iso('Heure flottante')).toBe('2026-12-08T17:00:00.000Z');
  });

  it('trouve un lien Zoom dans l’URL', () => {
    const utc = day(feed, '2026-12-08').find((o) => o.title === 'Heure UTC')!;
    expect(utc.meetingUrl).toBe('https://example.zoom.us/j/123456789');
  });
});

describe('robustesse', () => {
  it('refuse un texte qui n’est pas de l’iCal', () => {
    expect(() => parseFeed('<html>Erreur</html>')).toThrow();
  });

  it('nettoie les entités HTML', () => {
    expect(cleanDescription('A&nbsp;&lt;b&gt; &#233;t&#xE9;')).toBe('A <b> été');
  });
});
