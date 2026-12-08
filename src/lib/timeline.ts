import type { AgendaItem } from './types';

/** La journée affichée va de 0 h à 24 h, en minutes. */
export const DAY_MINUTES = 24 * 60;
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

/** Plage visible réglée par l'utilisateur, en minutes depuis minuit. */
export interface ViewRange {
  start: number;
  end: number;
}

/** Minute à placer en haut de la zone visible : le début de la plage, sauf si l'heure actuelle en sortirait. */
export function defaultTopMinute(nowMinute: number | null, view: ViewRange): number {
  const span = view.end - view.start;
  const margin = Math.min(NOW_MARGIN, span / 4);
  if (nowMinute === null || (nowMinute >= view.start && nowMinute <= view.end - margin)) return view.start;
  if (nowMinute < view.start) return Math.max(0, nowMinute - margin);
  return Math.min(DAY_MINUTES - span, nowMinute - span + margin);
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
