import type { AgendaItem, EventStatus } from './types';

const MINUTE = 60_000;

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

/** Sépare et trie les événements « journée entière » et ceux avec horaire. Supprime les doublons. */
export function splitDay(items: AgendaItem[]): { allDay: AgendaItem[]; timed: AgendaItem[] } {
  const seen = new Set<string>();
  const allDay: AgendaItem[] = [];
  const timed: AgendaItem[] = [];
  for (const item of items) {
    const id = `${item.feedId}|${item.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    (item.allDay ? allDay : timed).push(item);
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

/** Position de la barre « maintenant » : avant le premier événement qui commence après `now`. */
export function nowLineIndex(timed: AgendaItem[], now: number): number {
  const index = timed.findIndex((item) => item.start > now);
  return index === -1 ? timed.length : index;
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

/** « à l'instant », « il y a 4 min », « il y a 2 h ». */
export function formatSince(then: number, now: number): string {
  const minutes = Math.floor((now - then) / MINUTE);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}
