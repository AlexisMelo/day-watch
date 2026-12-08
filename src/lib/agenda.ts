import type { AgendaItem, EventStatus } from './types';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Clé de jour local « AAAA-MM-JJ ». */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Date locale (minuit) correspondant à une clé, décalée de `offset` jours. */
export function dateFromKey(key: string, offset = 0): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d + offset);
}

/** Bornes d'une journée locale : de minuit à minuit (23 h ou 25 h les jours de changement d'heure). */
export function dayRange(day: Date): { start: number; end: number } {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  return { start: start.getTime(), end: end.getTime() };
}

/** Identifiant d'une occurrence, unique dans la journée affichée. */
export function itemId(item: AgendaItem): string {
  return `${item.feedId}|${item.key}`;
}

/**
 * Rendez-vous affiché dans la rangée du haut plutôt que sur la journée : « journée entière »,
 * ou rendez-vous avec horaire qui dure 24 h ou plus, ou qui couvre toute la journée affichée.
 */
export function isWholeDay(item: AgendaItem, range: { start: number; end: number }): boolean {
  if (item.allDay) return true;
  return item.end - item.start >= DAY || (item.start <= range.start && item.end >= range.end);
}

/** Sépare et trie les rendez-vous de la rangée du haut et ceux placés sur la journée. Supprime les doublons. */
export function splitDay(
  items: AgendaItem[],
  range: { start: number; end: number },
): { allDay: AgendaItem[]; timed: AgendaItem[] } {
  const seen = new Set<string>();
  const allDay: AgendaItem[] = [];
  const timed: AgendaItem[] = [];
  for (const item of items) {
    const id = itemId(item);
    if (seen.has(id)) continue;
    seen.add(id);
    (isWholeDay(item, range) ? allDay : timed).push(item);
  }
  allDay.sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  timed.sort((a, b) => a.start - b.start || a.end - b.end || a.title.localeCompare(b.title, 'fr'));
  return { allDay, timed };
}

export function statusAt(item: AgendaItem, now: number): EventStatus {
  if (item.end <= now && item.end !== item.start) return 'past';
  if (item.start <= now && now < item.end) return 'current';
  if (item.start < now) return 'past';
  return 'upcoming';
}

export function nextUpcoming(timed: AgendaItem[], now: number): AgendaItem | null {
  return timed.find((item) => item.start > now) ?? null;
}

/** « 12 min », « 1 h », « 1 h 05 », « 2 j ». Arrondi à la minute supérieure. */
export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
  }
  return `${Math.round(minutes / (24 * 60))} j`;
}

const clockFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDayFormat = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

export function formatClock(time: number | Date): string {
  return clockFormat.format(time);
}

export function formatDayTitle(day: Date): string {
  const label = dayFormat.format(day);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** « 09:30 – 10:45 » ; « … » quand l'événement déborde sur la veille ou le lendemain. */
export function formatTimeRange(item: AgendaItem, range: { start: number; end: number }): string {
  const from = item.start < range.start ? '…' : formatClock(item.start);
  if (item.end === item.start) return from;
  const to = item.end > range.end ? '…' : formatClock(item.end);
  return `${from} – ${to}`;
}

/**
 * Horaire complet pour le panneau de détails : « 09:30 – 10:45 », « Journée entière »,
 * ou les deux bornes avec leur date quand le rendez-vous s'étale sur plusieurs jours.
 */
export function formatWhen(item: AgendaItem, range: { start: number; end: number }): string {
  // Fin exclue : un rendez-vous qui finit à minuit appartient encore à la veille.
  const lastInstant = Math.max(item.start, item.end - 1);
  const sameDay = dayKey(new Date(item.start)) === dayKey(new Date(lastInstant));
  if (item.allDay) {
    return sameDay ? 'Journée entière' : `Du ${shortDayFormat.format(item.start)} au ${shortDayFormat.format(lastInstant)}`;
  }
  if (sameDay) return formatTimeRange(item, range);
  const from = `${shortDayFormat.format(item.start)} ${formatClock(item.start)}`;
  const to = `${shortDayFormat.format(item.end)} ${formatClock(item.end)}`;
  return `Du ${from} au ${to}`;
}

/** « à l'instant », « il y a 4 min », « il y a 2 h ». */
export function formatSince(then: number, now: number): string {
  const minutes = Math.floor((now - then) / MINUTE);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}
