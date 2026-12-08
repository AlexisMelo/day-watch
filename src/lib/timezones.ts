import ICAL from 'ical.js';

type IcalTime = InstanceType<typeof ICAL.Time>;

/**
 * Noms de fuseaux Windows (utilisés par Outlook) vers leur équivalent IANA.
 * Ne sert que si le flux ne fournit pas lui-même la définition du fuseau (VTIMEZONE).
 */
const WINDOWS_TO_IANA: Record<string, string> = {
  'Romance Standard Time': 'Europe/Paris',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'E. Europe Standard Time': 'Europe/Chisinau',
  'FLE Standard Time': 'Europe/Kyiv',
  'GTB Standard Time': 'Europe/Bucharest',
  'Morocco Standard Time': 'Africa/Casablanca',
  'W. Central Africa Standard Time': 'Africa/Lagos',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles',
  'Atlantic Standard Time': 'America/Halifax',
  'SA Western Standard Time': 'America/La_Paz',
  'SA Eastern Standard Time': 'America/Cayenne',
  'Mauritius Standard Time': 'Indian/Mauritius',
  'Arabian Standard Time': 'Asia/Dubai',
  'UTC': 'UTC',
  'Coordinated Universal Time': 'UTC',
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

function isValidZone(zone: string): boolean {
  if (!zone) return false;
  try {
    formatterFor(zone);
    return true;
  } catch {
    return false;
  }
}

/** Convertit un identifiant de fuseau iCal (IANA, Windows ou préfixé) en nom IANA. */
export function resolveIana(tzid: string | null | undefined): string | null {
  if (!tzid) return null;
  const id = tzid.trim().replace(/^"|"$/g, '');
  if (WINDOWS_TO_IANA[id]) return WINDOWS_TO_IANA[id];
  const parts = id.split('/').filter(Boolean);
  for (const candidate of [id, parts.slice(-2).join('/'), parts.slice(-3).join('/')]) {
    if (isValidZone(candidate)) return candidate;
  }
  return null;
}

function offsetMs(utcMs: number, timeZone: string): number {
  const parts = formatterFor(timeZone).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Heure « murale » dans un fuseau IANA -> instant UTC (gère les changements d'heure). */
export function wallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  const first = offsetMs(guess, timeZone);
  let result = guess - first;
  const second_ = offsetMs(result, timeZone);
  if (second_ !== first) result = guess - second_;
  return result;
}

/**
 * Instant (ms depuis 1970) d'une date iCal.
 * - Journée entière : minuit local.
 * - Fuseau connu (UTC ou VTIMEZONE du flux) : conversion par ical.js.
 * - Fuseau inconnu : on tente le TZID d'origine via Intl, sinon heure locale.
 */
export function toMillis(time: IcalTime, tzid: string | null): number {
  if (time.isDate) {
    return new Date(time.year, time.month - 1, time.day).getTime();
  }
  const zone = time.zone;
  const floating = !zone || zone === ICAL.Timezone.localTimezone || zone.tzid === 'floating';
  if (!floating) {
    return time.toUnixTime() * 1000;
  }
  const iana = resolveIana(tzid);
  if (iana) {
    return wallClockToUtc(time.year, time.month, time.day, time.hour, time.minute, time.second, iana);
  }
  return new Date(time.year, time.month - 1, time.day, time.hour, time.minute, time.second).getTime();
}
