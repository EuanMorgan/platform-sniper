export interface LondonClock {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
  hhmm: string;
}

export function londonClock(date = new Date()): LondonClock {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "00";
  const hour = pick("hour");
  const minute = pick("minute");
  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
    hour,
    minute,
    second: pick("second"),
    hhmm: `${hour}:${minute}`,
  };
}

/** Darwin staff-board timestamp: yyyyMMddTHHmmss in UK civil time. */
export function darwinTimestamp(date = new Date()): string {
  const clock = londonClock(date);
  return `${clock.year}${clock.month}${clock.day}T${clock.hour}${clock.minute}${clock.second}`;
}

export function addMinutes(hhmm: string, minutes: number): string {
  const [hourText, minuteText] = hhmm.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return hhmm;
  const total = (((hour * 60 + minute + minutes) % (24 * 60)) + 24 * 60) % (24 * 60);
  const nextHour = Math.floor(total / 60);
  const nextMinute = total % 60;
  return `${String(nextHour).padStart(2, "0")}:${String(nextMinute).padStart(2, "0")}`;
}

export function minutesUntil(hhmm: string, now = new Date()): number | null {
  const match = /^(\d{2}):(\d{2})$/u.exec(hhmm);
  if (!match) return null;
  const clock = londonClock(now);
  const nowMinutes = Number(clock.hour) * 60 + Number(clock.minute);
  const thenMinutes = Number(match[1]) * 60 + Number(match[2]);
  let delta = thenMinutes - nowMinutes;
  if (delta < -12 * 60) delta += 24 * 60;
  return delta;
}

export function departurePhrase(hhmm: string, now = new Date()): string {
  const delta = minutesUntil(hhmm, now);
  if (delta === null) return hhmm;
  if (delta <= 0) return "Due";
  if (delta < 60) return `${delta} min`;
  return hhmm;
}
