import type { Backend } from './backend';
import { cleanTodoText } from './todos';
import type { AppConfig, FeedResult, TodoItem } from './types';

/**
 * Données fictives pour voir l'interface dans un navigateur (`npm run dev`), sans Tauri.
 * Aucun lien réel : les agendas sont générés autour de la date du jour.
 */

const pad = (n: number) => String(n).padStart(2, '0');

function stamp(date: Date, hhmm?: string): string {
  const base = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  if (!hhmm) return base;
  return `${base}T${hhmm.replace(':', '')}00`;
}

function shift(days: number): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

function calendar(name: string, events: string[]): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Day watch//Demo//FR', `X-WR-CALNAME:${name}`, ...events, 'END:VCALENDAR'].join('\r\n');
}

function event(uid: string, day: Date, from: string, to: string, summary: string, extra: string[] = []): string {
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTART:${stamp(day, from)}`,
    `DTEND:${stamp(day, to)}`,
    `SUMMARY:${summary}`,
    ...extra,
    'END:VEVENT',
  ].join('\r\n');
}

function demoBodies(): Record<string, string> {
  const today = shift(0);
  const tomorrow = shift(1);
  return {
    'demo-pro': calendar('Outlook pro', [
      event('pro-1', today, '08:30', '09:00', 'Point équipe', ['RRULE:FREQ=WEEKLY;COUNT=10']),
      event('pro-2', today, '11:00', '11:30', 'Appel fournisseur', [
        'DESCRIPTION:Réunion Microsoft Teams\\nRejoindre : https://teams.microsoft.com/l/meetup-join/demo',
      ]),
      event('pro-3', tomorrow, '10:00', '11:00', 'Comité de pilotage', ['LOCATION:Salle A']),
      event('pro-4', today, '10:00', '10:30', 'Point budget trimestriel avec la direction financière'),
      event('pro-5', today, '14:30', '14:45', 'Appel rapide avec le support informatique'),
      // Rendez-vous avec horaire sur plusieurs jours : affiché dans la rangée du haut.
      ['BEGIN:VEVENT', 'UID:pro-6', `DTSTART:${stamp(shift(-1), '19:00')}`, `DTEND:${stamp(tomorrow, '23:00')}`, 'SUMMARY:Salon professionnel', 'LOCATION:Paris Expo', 'END:VEVENT'].join('\r\n'),
    ]),
    'demo-gmail': calendar('Gmail', [
      event('gm-1', today, '09:30', '10:45', 'Atelier client Dupont', [
        'LOCATION:Bureaux Dupont, Lyon',
        'DESCRIPTION:Ordre du jour :<br>1. Démo<br>2. Questions &amp; réponses',
        'X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij',
      ]),
      ['BEGIN:VEVENT', 'UID:gm-2', `DTSTART;VALUE=DATE:${stamp(today)}`, `DTEND;VALUE=DATE:${stamp(shift(2))}`, 'SUMMARY:Congés Julie (partagé)', 'END:VEVENT'].join('\r\n'),
    ]),
    'demo-hotmail': calendar('Hotmail', [event('hm-1', today, '14:00', '15:00', 'Revue de projet', ['LOCATION:Salle B'])]),
    'demo-perso': calendar('Gmail perso', [
      event('pe-1', today, '12:30', '13:30', 'Déjeuner avec Sam'),
      event('pe-2', today, '17:30', '18:00', 'Rendez-vous médecin'),
      event('pe-3', today, '07:00', '07:45', 'Footing'),
    ]),
  };
}

const DEMO_CONFIG: AppConfig = {
  feeds: [
    { id: 'demo-pro', name: 'Outlook pro', url: 'https://exemple.test/pro.ics', color: '#1D9E75', enabled: true },
    { id: 'demo-gmail', name: 'Gmail', url: 'https://exemple.test/gmail.ics', color: '#7F77DD', enabled: true },
    { id: 'demo-hotmail', name: 'Hotmail', url: 'https://exemple.test/hotmail.ics', color: '#D4537E', enabled: true },
    { id: 'demo-perso', name: 'Gmail perso', url: 'https://exemple.test/perso.ics', color: '#BA7517', enabled: true },
  ],
  refreshMinutes: 15,
  opacity: 0.96,
  alwaysOnTop: true,
  autostart: true,
  hideDeclined: true,
  dayStartHour: 9,
  dayEndHour: 22,
};

const DEMO_TODOS: TodoItem[] = [
  { id: 'todo-1', text: 'Réserver le restaurant pour samedi', createdAt: 0 },
  { id: 'todo-2', text: 'Renvoyer le formulaire de la mutuelle', createdAt: 0 },
  { id: 'todo-3', text: 'Acheter un cadeau pour Sam', createdAt: 0 },
];

export function createDemoBackend(): Backend {
  let config: AppConfig = structuredClone(DEMO_CONFIG);
  let todos: TodoItem[] = structuredClone(DEMO_TODOS);
  const listeners = new Set<(config: AppConfig) => void>();
  const emit = () => listeners.forEach((listener) => listener(structuredClone(config)));

  return {
    demo: true,
    getConfig: async () => structuredClone(config),
    async saveConfig(next) {
      config = structuredClone(next);
      emit();
      return structuredClone(config);
    },
    async setAlwaysOnTop(value) {
      config = { ...config, alwaysOnTop: value };
      emit();
      return structuredClone(config);
    },
    async syncFeed(id): Promise<FeedResult> {
      const body = demoBodies()[id] ?? null;
      const now = Date.now();
      if (id === 'demo-perso') {
        // Montre l'affichage d'un agenda en erreur, servi depuis la copie locale.
        return { body, fetchedAt: now - 3 * 3_600_000, fromCache: true, error: 'Accès refusé (403) : le lien a peut-être été réinitialisé' };
      }
      if (!body) return { body: null, fetchedAt: null, fromCache: false, error: 'Mode démo : aucun téléchargement' };
      return { body, fetchedAt: now, fromCache: false, error: null };
    },
    testFeed: async () => {
      throw 'Indisponible en mode démo';
    },
    openSettings: async () => {
      window.open('/settings.html', '_blank', 'width=560,height=720');
    },
    getTodos: async () => structuredClone(todos),
    async saveTodos(items) {
      // Gardée en mémoire seulement : la liste revient à l'exemple quand on recharge la page.
      todos = items.map((item) => ({ ...item, text: cleanTodoText(item.text) })).filter((item) => item.text);
      return structuredClone(todos);
    },
    openUrl: async (url) => {
      window.open(url, '_blank', 'noopener');
    },
    closeWindow: async () => window.close(),
    onConfigChanged: async (handler) => {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
    onRefreshRequested: async () => () => {},
    startDragging: () => {},
    startResizing: () => {},
    // Dans le navigateur, le widget prend simplement la hauteur voulue dans la page.
    fitHeight: async (height) => height,
    rememberGeometry: async () => () => {},
  };
}
