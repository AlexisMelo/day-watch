import type { AgendaItem } from './types';

/** La journée affichée va de 0 h à 24 h, en minutes. */
export const DAY_MINUTES = 24 * 60;
/** Plage visible par défaut : de 9 h à 22 h. */
export const VIEW_START = 9 * 60;
export const VIEW_END = 22 * 60;
/** Marge gardée autour de la barre « maintenant » quand elle sort de la plage par défaut. */
const NOW_MARGIN = 30;

/** Un rendez-vous placé sur la journée : position et hauteur en minutes, colonne parmi `columns`. */
export interface TimelineBlock {
  item: AgendaItem;
  top: number;
  height: number;
  column: number;
  /** Nombre de colonnes occupées, quand les voisines de droite sont libres. */
  span: number;
  columns: number;
}

/**
 * Minute de la journée affichée (0 à 1440) pour un instant, d'après l'heure locale.
 * Avant minuit : 0 ; après la fin de la journée : 1440.
 */
export function minuteOfDay(time: number, range: { start: number; end: number }): number {
  if (time <= range.start) return 0;
  if (time >= range.end) return DAY_MINUTES;
  const date = new Date(time);
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

/** Minute à placer en haut de la zone visible : 9 h, sauf si l'heure actuelle tomberait hors de la plage. */
export function defaultTopMinute(nowMinute: number | null): number {
  const span = VIEW_END - VIEW_START;
  if (nowMinute === null || (nowMinute >= VIEW_START && nowMinute <= VIEW_END - NOW_MARGIN)) return VIEW_START;
  if (nowMinute < VIEW_START) return Math.max(0, nowMinute - NOW_MARGIN);
  return Math.min(DAY_MINUTES - span, nowMinute - span + NOW_MARGIN);
}

const overlaps = (a: TimelineBlock, b: TimelineBlock) => a.top < b.top + b.height && b.top < a.top + a.height;

/**
 * Place les rendez-vous selon leur horaire réel. Ceux qui se chevauchent sont répartis en colonnes
 * pour que chaque titre reste lisible. `minMinutes` est la durée minimale affichée : un rendez-vous
 * plus court est dessiné avec cette hauteur, et compte comme chevauchant ce qu'il recouvre.
 */
export function layoutDay(
  items: AgendaItem[],
  range: { start: number; end: number },
  minMinutes = 0,
): TimelineBlock[] {
  const blocks = items
    .map((item): TimelineBlock => {
      const start = minuteOfDay(item.start, range);
      const end = Math.max(start, minuteOfDay(item.end, range));
      const height = Math.min(DAY_MINUTES, Math.max(end - start, minMinutes));
      const top = Math.min(start, DAY_MINUTES - height);
      return { item, top, height, column: 0, span: 1, columns: 1 };
    })
    .sort((a, b) => a.top - b.top || b.height - a.height || a.item.title.localeCompare(b.item.title, 'fr'));

  // Les rendez-vous qui se chevauchent, même de proche en proche, forment un groupe qui partage ses colonnes.
  let group: TimelineBlock[] = [];
  let columnEnds: number[] = [];
  let groupEnd = -Infinity;

  const closeGroup = () => {
    const columns = columnEnds.length;
    for (const block of group) {
      block.columns = columns;
      let span = 1;
      for (let column = block.column + 1; column < columns; column++) {
        if (group.some((other) => other.column === column && overlaps(other, block))) break;
        span++;
      }
      block.span = span;
    }
    group = [];
    columnEnds = [];
    groupEnd = -Infinity;
  };

  for (const block of blocks) {
    if (group.length && block.top >= groupEnd) closeGroup();
    let column = columnEnds.findIndex((end) => end <= block.top);
    if (column === -1) column = columnEnds.push(0) - 1;
    columnEnds[column] = block.top + block.height;
    block.column = column;
    group.push(block);
    groupEnd = Math.max(groupEnd, block.top + block.height);
  }
  closeGroup();
  return blocks;
}
