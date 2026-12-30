// Public holidays, worked out on this computer. China's days off come from the State Council notice for that year.
const HOLIDAYS = (() => {
  const day = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  // The nth given weekday of a month; n = -1 is the last one.
  const nth = (y, m, w, n) => {
    if (n < 0) { const last = new Date(y, m, 0); return day(y, m, last.getDate() - (last.getDay() - w + 7) % 7); }
    return day(y, m, 1 + (w - new Date(y, m - 1, 1).getDay() + 7) % 7 + (n - 1) * 7);
  };
  const easter = y => {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
    return new Date(y, Math.floor(n / 31) - 1, n % 31 + 1);
  };
  const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return day(x.getFullYear(), x.getMonth() + 1, x.getDate()); };
  const lunar = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  // The Gregorian day of a lunar month and day. A leap month is written "6bis" and is skipped.
  // The computed calendar can be a day off when the new moon is near midnight in Beijing (2027), so known dates come first.
  const KNOWN = { 1: { 2026: '02-17', 2027: '02-06', 2028: '01-26', 2029: '02-13', 2030: '02-03' }, 5: { 2026: '06-19', 2027: '06-09', 2028: '05-28', 2029: '06-16', 2030: '06-05' }, 8: { 2026: '09-25', 2027: '09-15', 2028: '10-03', 2029: '09-22', 2030: '09-12' } };
  const moon = (y, m, d) => {
    if (KNOWN[m][y]) return `${y}-${KNOWN[m][y]}`;
    for (let t = Date.UTC(y, 0, 15); t < Date.UTC(y + 1, 0, 1); t += 864e5) {
      const p = Object.fromEntries(lunar.formatToParts(t).map(x => [x.type, x.value]));
      if (p.month === String(m) && p.day === String(d)) return new Date(t).toISOString().slice(0, 10);
    }
  };
  // Days off that belong to a holiday, and weekend days that are worked in exchange.
  const REST = { 2027: { off: [['01-01', '01-03', "New Year"], ['02-05', '02-13', 'Spring Festival'], ['04-03', '04-05', 'Qingming'], ['05-01', '05-05', 'Labour Day'], ['06-09', '06-09', 'Dragon Boat'], ['09-15', '09-15', 'Mid-Autumn'], ['10-01', '10-07', 'National Day']], work: [['01-31', 'Spring Festival'], ['02-14', 'Spring Festival'], ['05-08', 'Labour Day'], ['09-26', 'National Day'], ['10-09', 'National Day']] } };
  const make = {
    CA: y => {
      const v = new Date(y, 4, 24);
      return [[day(y, 1, 1), "New Year's Day"], [nth(y, 2, 1, 3), 'Family Day (Ontario)'], [add(easter(y), -2), 'Good Friday'], [add(v, -((v.getDay() + 6) % 7)), 'Victoria Day'], [day(y, 7, 1), 'Canada Day'], [nth(y, 8, 1, 1), 'Civic Holiday (Ontario)'],
        [nth(y, 9, 1, 1), 'Labour Day'], [day(y, 9, 30), 'Truth and Reconciliation Day'], [nth(y, 10, 1, 2), 'Thanksgiving'], [day(y, 11, 11), 'Remembrance Day'], [day(y, 12, 25), 'Christmas Day'], [day(y, 12, 26), 'Boxing Day']];
    },
    US: y => [[day(y, 1, 1), "New Year's Day"], [nth(y, 1, 1, 3), 'Martin Luther King Jr. Day'], [nth(y, 2, 1, 3), "Presidents' Day"], [nth(y, 5, 1, -1), 'Memorial Day'], [day(y, 6, 19), 'Juneteenth'], [day(y, 7, 4), 'Independence Day'],
      [nth(y, 9, 1, 1), 'Labor Day'], [nth(y, 10, 1, 2), 'Columbus Day'], [day(y, 11, 11), 'Veterans Day'], [nth(y, 11, 4, 4), 'Thanksgiving'], [day(y, 12, 25), 'Christmas Day']],
    CN: y => {
      const c = y % 100, spring = moon(y, 1, 1);
      const list = [[day(y, 1, 1), "New Year's Day"], [spring && add(new Date(spring + 'T12:00'), -1), "Lunar New Year's Eve"], [spring, 'Spring Festival'], [day(y, 4, Math.floor(c * .2422 + 4.81) - Math.floor(c / 4)), 'Qingming Festival'], [day(y, 5, 1), 'Labour Day'],
        [moon(y, 5, 5), 'Dragon Boat Festival'], [moon(y, 8, 15), 'Mid-Autumn Festival'], [day(y, 10, 1), 'National Day']].filter(x => x[0]);
      const named = new Set(list.map(x => x[0])), r = REST[y];
      for (const [a, b, n] of r?.off || []) for (let d = `${y}-${a}`; d <= `${y}-${b}`; d = add(new Date(d + 'T12:00'), 1)) if (!named.has(d)) list.push([d, n, 'off']);
      for (const [w, n] of r?.work || []) list.push([`${y}-${w}`, 'Workday in China', 'work', n]);
      return list;
    },
  };
  const cache = {};
  return (y, country) => cache[y + country] ||= make[country](y);
})();
if (typeof module !== 'undefined') module.exports = HOLIDAYS;
