// The draft board picture changes once every 24 hours, at 11 AM Central
// (before opening). The day key below matches the API's
// backend/src/site/draftBoard.js, so the browser asks for a new picture once
// a day and uses its cached copy the rest of the time.

export const REFRESH_HOUR = 11;
export const TIME_ZONE = 'America/Chicago';

export function boardDay(now = new Date(), timeZone = TIME_ZONE, refreshHour = REFRESH_HOUR) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  const day = new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
  if (get('hour') < refreshHour) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

export function formatBoardDay(day) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}
