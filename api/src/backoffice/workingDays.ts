const DAY_MS = 24 * 60 * 60 * 1000;

function toDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

function toDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Gregorian Easter Sunday (the anonymous Gregorian algorithm), as YYYY-MM-DD. */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toDay(new Date(Date.UTC(year, month - 1, day)));
}

// Polish public holidays that can fall on a weekday. Easter Sunday and Pentecost are always Sundays.
// 24 December is a public holiday from 2025 on, by the 2024 amendment to the holidays act.
const FIXED = ["01-01", "01-06", "05-01", "05-03", "08-15", "11-01", "11-11", "12-24", "12-25", "12-26"];

export function polishHolidays(year: number): Set<string> {
  const easter = toDate(easterSunday(year)).getTime();
  const fromEaster = (days: number) => toDay(new Date(easter + days * DAY_MS));
  const fixed = FIXED.filter((date) => year >= 2025 || date !== "12-24").map((date) => `${year}-${date}`);
  return new Set([...fixed, fromEaster(1), fromEaster(60)]);
}

export function isWorkingDay(day: string): boolean {
  const weekday = toDate(day).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !polishHolidays(Number(day.slice(0, 4))).has(day);
}

/** The day itself when it is a working day, otherwise the next one. */
export function nextWorkingDay(day: string): string {
  const date = toDate(day);
  while (!isWorkingDay(toDay(date))) date.setUTCDate(date.getUTCDate() + 1);
  return toDay(date);
}

export function addWorkingDays(day: string, days: number): string {
  const date = toDate(day);
  for (let left = days; left > 0; ) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (isWorkingDay(toDay(date))) left -= 1;
  }
  return toDay(date);
}
