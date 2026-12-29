import { Coordinates, CalculationMethod, PrayerTimes, Madhab } from 'adhan';
export const NAMES = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
export const key = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

export function windows(date, { lat, lng, hanafi }) {
  const c = new Coordinates(lat, lng), p = CalculationMethod.Karachi();
  p.madhab = hanafi ? Madhab.Hanafi : Madhab.Shafi;
  const t = new PrayerTimes(c, addDays(date, 0), p), next = new PrayerTimes(c, addDays(date, 1), p);
  const s = [t.fajr, t.dhuhr, t.asr, t.maghrib, t.isha];
  const e = [t.sunrise, t.asr, t.maghrib, t.isha, next.fajr];
  return NAMES.map((name, i) => ({ name, start: s[i], end: e[i] }));
}

// Missed = time ended since install and not marked as prayed or made up
export function missed(state, now) {
  const today = addDays(now, 0);
  const from = { week: addDays(today, -((today.getDay() + 6) % 7)), month: new Date(now.getFullYear(), now.getMonth(), 1), year: new Date(now.getFullYear(), 0, 1), total: new Date(0) };
  const out = { week: 0, month: 0, year: 0, total: 0 };
  for (let d = addDays(new Date(state.since), -1); d <= today; d = addDays(d, 1))
    for (const w of windows(d, state)) {
      if (w.end > now || w.end.getTime() < state.since || state.log[key(d)]?.[w.name]) continue;
      for (const k in out) if (d >= from[k]) out[k]++;
    }
  return out;
}
