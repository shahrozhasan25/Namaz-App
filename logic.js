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

export function status(s, d, w, now) {
  const v = s.log[key(d)]?.[w.name];
  if (v) return v === 'qaza' ? 'qaza' : 'prayed';
  return w.end <= now && w.end >= s.since ? 'missed' : '';
}
export function record(s, now, period) {
  const today = addDays(now, 0);
  const from = period === 'Week' ? addDays(today, -((today.getDay() + 6) % 7)) : new Date(now.getFullYear(), period === 'Month' ? now.getMonth() : 0, 1, 12);
  const days = [], sum = Object.fromEntries(NAMES.map(n => [n, { prayed: 0, missed: 0, qaza: 0 }]));
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const list = windows(d, s).map(w => { const v = status(s, d, w, now); if (v) sum[w.name][v]++; return v; });
    days.push({ d, list });
  }
  return { days, sum };
}
