import ICAL from 'ical.js';
import { toMillis } from './timezones';
import type { Occurrence } from './types';

type IcalEvent = InstanceType<typeof ICAL.Event>;
type IcalComponent = InstanceType<typeof ICAL.Component>;

/** Garde-fou contre les règles de récurrence infinies ou très anciennes. */
const MAX_ITERATIONS = 100_000;

interface ParsedItem {
  uid: string;
  event: IcalEvent;
  tzid: string | null;
  recurring: boolean;
  cancelled: boolean;
  declined: boolean;
  allDay: boolean;
  /** Pour les événements non récurrents : bornes précalculées. */
  start: number;
  end: number;
  title: string;
  location: string;
  description: string;
  meetingUrl: string | null;
}

export interface ParsedFeed {
  calendarName: string | null;
  items: ParsedItem[];
  /** Occurrences remplacées par une exception (UID -> instants d'origine). */
  exceptionKeys: Map<string, Set<number>>;
}

const MEETING_URL =
  /https:\/\/(?:[a-z0-9-]+\.)*(?:meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|zoom\.us|zoom\.com|webex\.com|whereby\.com|gotomeeting\.com|meet\.jit\.si)\/[^\s<>"'\])]*/i;

function text(component: IcalComponent, name: string): string {
  const value = component.getFirstPropertyValue(name);
  return typeof value === 'string' ? value : '';
}

function findMeetingUrl(component: IcalComponent): string | null {
  for (const name of ['x-google-conference', 'x-microsoft-skypeteamsmeetingurl', 'x-microsoft-onlinemeetingconflink']) {
    const value = text(component, name).trim();
    if (/^https:\/\//i.test(value)) return value;
  }
  for (const name of ['url', 'location', 'description']) {
    const match = text(component, name).match(MEETING_URL);
    if (match) return match[0].replace(/[.,;:]+$/, '');
  }
  return null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Description lisible : retire le HTML (Google) et compacte les lignes vides. */
export function cleanDescription(raw: string): string {
  if (!raw) return '';
  let value = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
      if (code[0] === '#') {
        const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : entity;
      }
      return ENTITIES[code.toLowerCase()] ?? entity;
    });
  value = value.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return value.length > 2000 ? `${value.slice(0, 2000)}…` : value;
}

function isDeclined(component: IcalComponent, ownerEmail: string | null): boolean {
  if (!ownerEmail) return false;
  for (const attendee of component.getAllProperties('attendee')) {
    const address = String(attendee.getFirstValue() ?? '')
      .toLowerCase()
      .replace(/^mailto:/, '');
    if (address === ownerEmail) {
      return String(attendee.getParameter('partstat') ?? '').toUpperCase() === 'DECLINED';
    }
  }
  return false;
}

function tzidOf(component: IcalComponent, property: string): string | null {
  const tzid = component.getFirstProperty(property)?.getParameter('tzid');
  return typeof tzid === 'string' ? tzid : null;
}

/** Lit un agenda iCal complet. Lève une erreur si le texte n'est pas de l'iCal. */
export function parseFeed(source: string): ParsedFeed {
  const jcal = ICAL.parse(source);
  // Un fichier peut contenir plusieurs VCALENDAR : on les lit tous.
  const roots = (Array.isArray(jcal[0]) ? jcal : [jcal]) as unknown[];
  const result: ParsedFeed = { calendarName: null, items: [], exceptionKeys: new Map() };

  for (const data of roots) {
    const root = new ICAL.Component(data as ConstructorParameters<typeof ICAL.Component>[0]);
    const calendarName = text(root, 'x-wr-calname').trim() || null;
    result.calendarName ??= calendarName;
    // Google met l'adresse du propriétaire comme nom de l'agenda principal.
    const ownerEmail =
      calendarName && /^[^\s@]+@[^\s@]+$/.test(calendarName) ? calendarName.toLowerCase() : null;

    for (const component of root.getAllSubcomponents('vevent')) {
      if (!component.hasProperty('dtstart')) continue;
      let event: IcalEvent;
      try {
        event = new ICAL.Event(component);
      } catch {
        continue;
      }
      const uid = event.uid || `sans-uid-${result.items.length}`;
      const tzid = tzidOf(component, 'dtstart');
      const isException = component.hasProperty('recurrence-id');

      if (isException) {
        const key = toMillis(event.recurrenceId, tzidOf(component, 'recurrence-id') ?? tzid);
        let keys = result.exceptionKeys.get(uid);
        if (!keys) result.exceptionKeys.set(uid, (keys = new Set()));
        keys.add(key);
      }

      const recurring = !isException && event.isRecurring();
      let start = 0;
      let end = 0;
      if (!recurring) {
        start = toMillis(event.startDate, tzid);
        end = Math.max(start, toMillis(event.endDate, tzidOf(component, 'dtend') ?? tzid));
      }

      result.items.push({
        uid,
        event,
        tzid,
        recurring,
        cancelled: text(component, 'status').toUpperCase() === 'CANCELLED',
        declined: isDeclined(component, ownerEmail),
        allDay: event.startDate.isDate,
        start,
        end,
        title: (event.summary || '').trim() || '(Sans titre)',
        location: (event.location || '').trim(),
        description: cleanDescription(event.description || ''),
        meetingUrl: findMeetingUrl(component),
      });
    }
  }
  return result;
}

function overlaps(start: number, end: number, rangeStart: number, rangeEnd: number): boolean {
  if (start >= rangeEnd) return false;
  return end > rangeStart || (end === start && start >= rangeStart);
}

function occurrence(item: ParsedItem, start: number, end: number): Occurrence {
  return {
    key: `${item.uid}|${start}`,
    title: item.title,
    location: item.location,
    description: item.description,
    start,
    end,
    allDay: item.allDay,
    meetingUrl: item.meetingUrl,
  };
}

/** Occurrences qui chevauchent [rangeStart, rangeEnd[, récurrences dépliées. */
export function occurrencesBetween(
  feed: ParsedFeed,
  rangeStart: number,
  rangeEnd: number,
  options: { hideDeclined: boolean },
): Occurrence[] {
  const out: Occurrence[] = [];
  for (const item of feed.items) {
    if (item.cancelled) continue;
    if (options.hideDeclined && item.declined) continue;

    if (!item.recurring) {
      if (overlaps(item.start, item.end, rangeStart, rangeEnd)) {
        out.push(occurrence(item, item.start, item.end));
      }
      continue;
    }

    const replaced = feed.exceptionKeys.get(item.uid);
    const duration = item.event.duration;
    const iterator = item.event.iterator();
    let guard = 0;
    for (let next = iterator.next(); next && guard < MAX_ITERATIONS; next = iterator.next(), guard++) {
      const start = toMillis(next, item.tzid);
      if (start >= rangeEnd) break;
      if (replaced?.has(start)) continue;
      const endTime = next.clone();
      endTime.addDuration(duration);
      const end = Math.max(start, toMillis(endTime, item.tzid));
      if (overlaps(start, end, rangeStart, rangeEnd)) {
        out.push(occurrence(item, start, end));
      }
    }
  }
  return out;
}
