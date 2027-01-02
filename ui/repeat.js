// Meetings that repeat. An invitation names the first one and a rule (RFC 5545), and the calendar shows every one of them.
const REPEAT = (() => {
  const DAY = 864e5, DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], text = t => new Date(t).toISOString().slice(0, 10), kept = new Map();
  function rule(s) {
    const r = Object.fromEntries(s.split(';').map(p => p.split('=')).filter(p => p[1]).map(([k, v]) => [k.trim().toUpperCase(), v.trim().toUpperCase()])), nums = k => (r[k] || '').split(',').filter(Boolean).map(Number);
    if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.FREQ)) return null;
    const by = (r.BYDAY || '').split(',').map(x => x.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/)).filter(Boolean).map(m => [+(m[1] || 0), DAYS.indexOf(m[2])]);
    return { freq: r.FREQ, step: Math.max(1, +r.INTERVAL || 1), count: +r.COUNT || 0, until: r.UNTIL || '', by, dates: nums('BYMONTHDAY'), months: nums('BYMONTH'), pos: nums('BYSETPOS'), first: Math.max(0, DAYS.indexOf(r.WKST || 'MO')) };
  }
  // The days ("2027-01-05") of a rule, from its first day to `end`. In an event of the person's own, `own`, every month has its day: the 31st is the last day of a short month,
  // and "every weekday" from a Saturday begins on Monday. An invitation follows the standard, where months without that day are left out and the first day always counts.
  function dates(s, start, end, own) {
    const r = rule(s), from = Date.parse(start + 'T00:00Z'), last = Date.parse(end + 'T00:00Z');
    if (!r) return [start];
    const d0 = new Date(from), week = t => Math.floor((t / DAY + 4 - r.first) / 7), month = t => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
    const period = { DAILY: t => t / DAY, WEEKLY: week, MONTHLY: month, YEARLY: t => new Date(t).getUTCFullYear() }[r.freq], zero = period(from);
    const inside = t => {
      const d = new Date(t), date = d.getUTCDate(), long = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      if (r.months.length ? !r.months.includes(d.getUTCMonth() + 1) : r.freq === 'YEARLY' && d.getUTCMonth() !== d0.getUTCMonth()) return false;
      if (r.dates.length && !r.dates.some(n => n === date || n < 0 && long + n + 1 === date)) return false;
      if (r.by.length) return r.by.some(([n, w]) => w === d.getUTCDay() && (!n || r.freq === 'DAILY' || r.freq === 'WEEKLY' || (n > 0 ? Math.ceil(date / 7) === n : Math.ceil((long - date + 1) / 7) === -n)));
      if (r.dates.length || r.freq === 'DAILY') return true;
      return r.freq === 'WEEKLY' ? d.getUTCDay() === d0.getUTCDay() : date === (own ? Math.min(d0.getUTCDate(), long) : d0.getUTCDate());
    };
    const out = own && r.by.length && !r.pos.length && !inside(from) ? [] : [start];
    const full = () => r.count && out.length >= r.count, add = t => { if (t > from && t <= last && !full()) out.push(text(t)); };
    let now = null, some = [];
    // With BYSETPOS only some days of a period count, such as the last working day of a month.
    const close = () => { if (r.pos.length) for (const t of some.filter((t, i) => r.pos.includes(i + 1) || r.pos.includes(i - some.length))) add(t); some = []; };
    let t = from;
    if (r.pos.length) while (period(t - DAY) === zero) t -= DAY;
    for (; t <= last + (r.pos.length ? 366 * DAY : 0) && !full(); t += DAY) {
      const p = period(t);
      if (p !== now) { close(); now = p; if (t > last) break; }
      if ((p - zero) % r.step || !inside(t)) continue;
      if (r.pos.length) some.push(t); else add(t);
    }
    return out;
  }
  // Every event in the time of this computer, and each repeated one as often as it takes place until `end`.
  function all(events, end) {
    return events.flatMap(e => {
      if (!e.rule) return [here(e)];
      const key = JSON.stringify([e, end]);
      if (!kept.has(key)) {
        if (kept.size > 200) kept.clear();
        const at = s => { const [start, tz] = s.split('|'); return here({ start, tz }).start; }, skip = new Set((e.skip || []).map(at)), day = e.start.slice(0, 10), time = e.start.slice(10), until = (rule(e.rule)?.until || '').match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d*(Z?))?/);
        const stop = until && (until[4] ? here({ start: `${until[1]}-${until[2]}-${until[3]}T${until[4]}:${until[5]}`, tz: until[6] ? 'UTC' : e.tz }).start : `${until[1]}-${until[2]}-${until[3]}`), long = e.end ? (Date.parse(e.end.slice(0, 10)) - Date.parse(day)) : 0;
        kept.set(key, dates(e.rule, day, end, !e.uid).map(d => here({ ...e, start: d + time, end: e.end && text(Date.parse(d) + long) + e.end.slice(10) })).filter(x => !skip.has(x.start) && !(stop && x.start.slice(0, stop.length) > stop)));
      }
      return kept.get(key);
    });
  }
  // "Every week on Tuesday"
  function said(e) {
    const r = e.rule && rule(e.rule);
    if (!r) return '';
    const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[r.freq], names = r.freq === 'WEEKLY' && r.by.length > 1 ? r.by.map(([, w]) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][w]).join(', ') : '';
    return `Every ${r.step > 1 ? `${r.step} ${unit}s` : unit}${names ? ` on ${names}` : ''}`;
  }
  return { all, dates, said };
})();
