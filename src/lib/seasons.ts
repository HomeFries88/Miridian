// ── The seasons ──
//
// While each season lasts, the pets wear its outfit (see OUTFITS in petArt). Each season also has a coat in its
// colors (COATS), earned by finishing something on SEASON_GOAL different days while that season is on, and only then:
// miss it, and it's a year until the next chance. Once earned, it's yours to put on any time, and so is that season's
// hat (any time of year). The same rules as the
// creatures' new looks decide what counts (see counts in lib/milestones).

import type { Assignment, Settings } from '../types';
import type { Season } from './petArt';
import { addDays, daysBetween, toISODate } from './dates';
import { counts } from './milestones';

/** Days with something finished, this season, to earn its coat. */
export const SEASON_GOAL = 10;

export interface SeasonNow {
  season: Season;
  /** Which one: the season and the year it started (winter runs into the new year). */
  key: string;
  /** Its first and last days. */
  start: string;
  end: string;
}

/** The season `day` falls in: by month (winter is December to February), turned round for the southern hemisphere. */
export function seasonOf(day: string, south = false): SeasonNow {
  const [y, m] = day.split('-').map(Number);
  const north: Season[] = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
  const flip: Record<Season, Season> = { winter: 'summer', summer: 'winter', spring: 'autumn', autumn: 'spring' };
  const season = south ? flip[north[m - 1]] : north[m - 1];
  // Seasons start in December, March, June and September, and end the day before the next one starts.
  const startMonth = m >= 3 && m <= 11 ? m - ((m - 3) % 3) : 12;
  const startYear = m <= 2 ? y - 1 : y;
  const start = `${startYear}-${String(startMonth).padStart(2, '0')}-01`;
  const next = startMonth === 12 ? `${startYear + 1}-03-01` : `${startYear}-${String(startMonth + 3).padStart(2, '0')}-01`;
  const end = addDays(next, -1);
  return { season, key: `${season}-${startYear}`, start, end };
}

/** How many days are left of it, today included. */
export const daysLeft = (now: SeasonNow, today: string) => daysBetween(today, now.end) + 1;

/** The season right now, for these settings. */
export const seasonNow = (settings: Settings, today: string) => seasonOf(today, !!settings.petSouth);

/** The seasons whose hats are yours to keep: the ones whose coats you've earned. */
export const hatsKept = (settings: Settings): Season[] => settings.petCoats ?? [];

/**
 * What the pets have on: their hat (this season's, unless you've picked one you've earned, or none) and the seasonal
 * coat you've put on them.
 */
export function outfitOf(settings: Settings, today: string): { wear?: Season; coat?: Season } {
  const kept = hatsKept(settings);
  const hat = settings.petHat;
  return {
    wear: hat === 'none' ? undefined : hat && kept.includes(hat) ? hat : seasonNow(settings, today).season,
    coat: settings.petCoat && settings.petCoats?.includes(settings.petCoat) ? settings.petCoat : undefined,
  };
}

export interface SeasonSettled {
  petSeason: NonNullable<Settings['petSeason']>;
  petCoats: Season[];
  /** The coat just earned, if it was. */
  earned?: Season;
}
/** Count this season's days. Null: nothing's changed. */
export function settleSeason(s: { assignments: Assignment[]; settings: Settings; today: string }, now: number): SeasonSettled | null {
  const cur = seasonNow(s.settings, s.today);
  const coats = s.settings.petCoats ?? [];
  if (coats.includes(cur.season)) return null; // (already earned)
  const was = s.settings.petSeason?.key === cur.key ? s.settings.petSeason.days : [];
  const days = new Set(was);
  for (const a of s.assignments) {
    if (!counts(a, now)) continue;
    const day = toISODate(new Date(Date.parse(a.completedAt!)));
    if (day >= cur.start && day <= cur.end) days.add(day);
  }
  if (days.size === was.length && s.settings.petSeason?.key === cur.key) return null;
  const list = [...days].sort();
  const earned = list.length >= SEASON_GOAL ? cur.season : undefined;
  return { petSeason: { key: cur.key, days: list }, petCoats: earned ? [...coats, earned] : coats, ...(earned && { earned }) };
}

/** Two devices' seasons together: every coat either earned, and this season's days from both. */
export function mergeSeasons(a: Settings, b: Settings, today: string): Pick<Settings, 'petSeason' | 'petCoats'> {
  const key = seasonOf(today, !!(a.petSouth ?? b.petSouth)).key;
  const coats = [...new Set([...(a.petCoats ?? []), ...(b.petCoats ?? [])])];
  const mine = [a.petSeason, b.petSeason].filter((x) => x?.key === key);
  const days = [...new Set(mine.flatMap((x) => x!.days))].sort();
  return { ...(coats.length && { petCoats: coats }), ...(mine.length && { petSeason: { key, days } }) };
}
