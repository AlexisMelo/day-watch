export interface FeedConfig {
  id: string;
  name: string;
  url: string;
  color: string;
  enabled: boolean;
}

export interface AppConfig {
  feeds: FeedConfig[];
  refreshMinutes: number;
  opacity: number;
  alwaysOnTop: boolean;
  autostart: boolean;
  hideDeclined: boolean;
  /** Plage visible du widget, en heures : de `dayStartHour` (0 à 23) à `dayEndHour` (1 à 24). */
  dayStartHour: number;
  dayEndHour: number;
}

/** Réponse de la commande native `sync_feed`. */
export interface FeedResult {
  body: string | null;
  fetchedAt: number | null;
  fromCache: boolean;
  error: string | null;
}

/** Une occurrence d'événement, bornes en millisecondes depuis 1970. */
export interface Occurrence {
  key: string;
  title: string;
  location: string;
  description: string;
  start: number;
  end: number;
  allDay: boolean;
  meetingUrl: string | null;
}

/** Occurrence enrichie de son agenda d'origine, prête à afficher. */
export interface AgendaItem extends Occurrence {
  feedId: string;
  feedName: string;
  color: string;
}

export type EventStatus = 'past' | 'current' | 'upcoming';

/** Un élément de la liste « À faire », sans date : juste une chose à ne pas oublier. */
export interface TodoItem {
  id: string;
  text: string;
  /** Date d'ajout, en millisecondes depuis 1970. */
  createdAt: number;
}
