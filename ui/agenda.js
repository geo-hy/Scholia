'use strict';
// The dates of a group: events from their mail and the calendar, dates the person adds, and dates that a message names.
const DATES = (() => {
  const MONTHS_ = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], WEEK_ = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const M = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?', W = '(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?';
  const RULES_ = [
    [/\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/g, m => [+m[1], +m[2], +m[3]]],
    [new RegExp(`\\b${M}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,?\\s+(20\\d\\d))?`, 'gi'), m => [+m[3] || 0, month(m[1]), +m[2]]],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${M}(?![a-z])(?:,?\\s+(20\\d\\d))?`, 'gi'), m => [+m[3] || 0, month(m[2]), +m[1]]],
    [/(?:(20\d\d)\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/g, m => [+m[1] || 0, +m[2], +m[3]]],
    // A weekday alone is often about something else, so a word such as "by" or "on" has to come before it.
    [new RegExp(`\\b(?:by|before|due|until|till|on|this|next|coming)\\s+(?:(?:this|next|coming|on)\\s+)?${W}\\b(?!,?\\s+(?:the\\s+)?(?:${M}|\\d))`, 'gi'), (m, sent, s) => /^on\b/i.test(m[0]) && !LINE.test(s) && !MEET.test(s) ? null : weekday(sent, WEEK_.indexOf(m[1].slice(0, 3).toLowerCase()), /\bnext\b/i.test(m[0]))],
    [/(下下|下|本|这)?个?(?:周|星期|礼拜)([一二三四五六日天])/g, (m, sent) => m[1] === '下下' ? null : weekday(sent, m[2] === '天' ? 0 : '日一二三四五六'.indexOf(m[2]), m[1] === '下')],
    [/\b(?:by|before|until|due)\s+(tomorrow)\b|明天/gi, (m, sent) => parts(day_after(sent, 1))],
  ];
  const month = s => MONTHS_.indexOf(s.slice(0, 3).toLowerCase()) + 1, parts = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()], day_after = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  // "Next" is in the week after this one, which starts on Monday. Without it, the first such day after the message.
  const weekday = (sent, w, next) => parts(day_after(sent, next ? 7 - (sent.getDay() + 6) % 7 + (w + 6) % 7 : ((w - sent.getDay() + 7) % 7 || 7)));
  const LINE = /\b(deadline|due|by|before|until|till|no later than|submit|submission|return)\b|截止|之前|以前|前提交|提交|截稿/i, MEET = /\b(meet(?:ing)?|call|zoom|teams|seminar|talk|workshop|conference|defen[cs]e|presentation|lunch|visit)\b|会议|开会|讨论|组会|报告|答辩/i;
  // What an answer carries along was said before.
  const own_words = s => s.split(/\bOn .{4,90}\bwrote:|-{3,} ?(?:Original|Forwarded)|\bFrom: |发件人[:：]|在.{4,60}写道/)[0];
  function find(text, at) {
    const sent = new Date(at * 1000), first = iso(sent), last = iso(day_after(sent, 400)), out = [];
    for (const s of own_words(text).split(/(?<=[!?。！？；])\s*|(?<=[a-z)\d]{2}\.)\s+(?=[A-Z])|\n+/)) for (const [re, read] of RULES_) for (const m of s.matchAll(re)) {
      const got = /\bmay\b/.test(m[0]) ? null : read(m, sent, s);
      if (!got) continue;
      let [y, mo, d] = got;
      if (!y) {
        y = sent.getFullYear();
        const gap = sent - new Date(y, mo - 1, d);
        // Without a year it is the next such day. Shortly before the message it is a day that has passed.
        if (gap > 150 * 864e5) y++;
      }
      const x = new Date(y, mo - 1, d), day = iso(x);
      if (x.getMonth() !== mo - 1 || x.getDate() !== d || day < first || day > last || out.some(o => o.day === day)) continue;
      out.push({ day, said: s.trim(), sort: LINE.test(s) ? 'Deadline' : MEET.test(s) ? 'Meeting' : 'Date' });
    }
    return out.slice(0, 3);
  }
  const bare = s => s.replace(/^((re|fwd?|aw|回复|答复|转发)\s*[:：]\s*)+/i, '').trim();

  // The name of what a message is about, without what a calendar program puts around it: "Accepted: Invitation: Lab meeting @ Fri Jan 1, 2027 10am - 11am (EST) (name)".
  const AROUND = /^((updated |new )?invitation( from [^:]{1,60})?|accept(ed)?|declined?|tentative(ly accepted)?|maybe|proposed new time|new time proposed|(event )?cancel+ed( event)?|cancel+ation|reminder|notification|updated event|re|fwd?|aw|回复|答复|转发|邀请|更新的邀请|已接受|已拒绝|暂定|已取消(的活动)?|取消|提醒)\s*[:：]\s*/i;
  function named(s) { let n = bare(s); while (AROUND.test(n)) n = n.replace(AROUND, ''); const at = n.match(/\s+@\s+(?:[A-Z][a-z]{2}\b|[^@]*\d{4}).*$/)?.[0] || ''; return { title: n.slice(0, n.length - at.length).trim() || bare(s), time: at.match(/\d{1,2}(?::\d\d)?\s?[ap]m\s*[-–]\s*\d{1,2}(?::\d\d)?\s?[ap]m(?:\s*\([A-Z]{2,5}\))?/i)?.[0] || '' }; }
  const OFF = /\bcancel+(?:ed|ation)\b|取消/i, STAYS = /\b(?:not|unless|if|until|isn['’]t|wasn['’]t)\b[^.]{0,20}\bcancel/i, off = s => OFF.test(s) && !STAYS.test(s);
  // Two entries of one day are the same thing when their names share two words, one of which says what it is about.
  const COMMON = new Set('meeting meetings call zoom teams seminar talk workshop conference presentation presentations event weekly biweekly monthly reminder reminders upcoming recap next steps notes agenda update due deadline abstract about with from this that and the for our your are will january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday'.split(' '));
  const words_ = s => new Set(s.toLowerCase().match(/[a-z][a-z\d]{2,}|[\u4e00-\u9fff]{2,}/g) || []);
  function alike(a, b) {
    if (a.title.toLowerCase() === b.title.toLowerCase()) return true;
    if ((a.sort === 'Deadline') !== (b.sort === 'Deadline')) return false;
    const x = words_(a.title), both = [...words_(b.title)].filter(w => x.has(w));
    return both.length > 1 && both.some(w => !COMMON.has(w));
  }
  // The invitation, the answers to it, the reminders and the entry in the calendar are shown once. The calendar's own entry leads, then the newest message.
  function once(list) {
    const out = [], rank = x => x.event ? 0 : 1, sent = x => x.mail?.date || 0;
    for (const x of [...list].sort((a, b) => rank(a) - rank(b) || sent(b) - sent(a))) {
      const y = out.find(y => y.day === x.day && alike(y, x) && !(x.event && y.event && x.event.start !== y.event.start));
      if (!y) { out.push({ ...x, keys: [x.key], count: x.mail ? 1 : 0, last: x.off ? sent(x) : 0, live: x.off ? 0 : sent(x) }); continue; }
      y.keys.push(x.key);
      if (x.mail && x.mail !== y.mail) y.count++;
      y.who = [...new Set([...y.who, ...x.who])];
      y.time ||= x.time;
      if (x.off && sent(x) > y.last) { y.last = sent(x); y.offMail = x.mail; }
      // Only an invitation brings a cancelled event back. An answer or a recap does not.
      if (!x.off && x.asks) y.live = Math.max(y.live, sent(x));
      if (y.sort === 'Date' && x.sort === 'Meeting') y.sort = x.sort;
    }
    for (const y of out) { y.off = y.last > 0 && (y.event || y.asks || y.live ? y.last >= y.live : true); if (y.off && y.offMail) y.mail = y.offMail; }
    return out;
  }

  // Everything with a date for a group, from the first day to the last.
  function of(g) {
    const inside = new Set(g.members.map(p => p.addr)), mail = g.mail || [], out = [], taken = new Set();
    // Of a repeated meeting the next two months are enough, or the next one.
    const now = iso(new Date()), far = iso(day_after(new Date(), 60)), ahead = new Set();
    for (const e of REPEAT.all(view.events, last_day())) {
      if (pay(e)) continue;
      if (e.rule && e.start.slice(0, 10) >= now) { if (e.start.slice(0, 10) > far && ahead.has(e.id)) continue; ahead.add(e.id); }
      const m = e.uid && mail.find(m => m.folder !== 'sent' && same(m, e)), linked = (g.dates || []).includes(e.id);
      if (!m && !linked && !(e.addr && inside.has(e.addr.toLowerCase()))) continue;
      if (m) taken.add(`${bare(m.subject)} ${e.start.slice(0, 10)}`);
      out.push({ key: e.rule ? `${e.id} ${e.start}` : e.id, day: e.start.slice(0, 10), until: (e.end || e.start).slice(0, 10), time: hours(e), title: label(e), text: e.note ? `“${e.note}”` : where_(e) && !e.title.includes(where_(e)) ? where_(e) : link_of(e) ? 'Online' : '', sort: e.kind === 'due' ? 'Deadline' : e.uid ? 'Calendar' : 'Added', mail: m || view.rows.find(r => e.uid && same(r, e)), who: m ? on_it(m) : e.addr ? [e.addr.toLowerCase()] : [], event: e, linked });
    }
    for (const m of [...mail].reverse()) for (const x of find(`${bare(m.subject)}\n${m.excerpt || ''}`, m.date)) {
      const key = `${bare(m.subject)} ${x.day}`;
      if (taken.has(key) || (g.passed || []).includes(key)) continue;
      taken.add(key);
      const n = named(m.subject);
      out.push({ key, day: x.day, until: x.day, time: n.time, title: n.title || '(no subject)', text: x.said === bare(m.subject) ? '' : x.said, sort: x.sort, off: off(m.subject) || off(x.said), asks: /^(updated |new )?invitation|^(更新的)?邀请/i.test(bare(m.subject)), mail: m, who: on_it(m), by: m.folder === 'sent' ? 'you' : nameOf(m.addr.toLowerCase()) });
    }
    return once(out).sort((a, b) => a.day.localeCompare(b.day) || (a.event?.start || a.day).localeCompare(b.event?.start || b.day));
  }
  const SPANS = { next: ['Upcoming', (x, t) => x.until >= t], week: ['7 days', (x, t, d) => x.until >= t && x.day <= d(6)], month: ['30 days', (x, t, d) => x.until >= t && x.day <= d(29)], past: ['Past', (x, t) => x.until < t] };
  const within = (list, k) => { const now = new Date(), t = iso(now), l = list.filter(x => SPANS[k][1](x, t, n => iso(day_after(now, n)))); return k === 'past' ? l.reverse() : l; };

  // A new event of the calendar that also belongs to this group.
  async function add(g, e) {
    const had = new Set(view.events.map(x => x.id));
    view = await invoke('add_event', e);
    const id = view.events.find(x => !had.has(x.id) && !x.uid)?.id;
    if (g && id) (g.dates ||= []).push(id);
    if (g) await store(g);
  }
  function row(g, x) {
    const k = el('div', 'date-row'), d = new Date(x.day + 'T12:00'), left = el('div', 'date-day'), t = el('div', 'date-what'), head = el('div', 'who'), acts = el('div', 'acts_');
    const act = (label_, go) => { const b = el('button', 'soft', label_); b.setAttribute('aria-label', `${label_}: ${x.title}`); b.onclick = async () => { b.disabled = true; try { await go(); } catch (e) { say(String(e), true); } b.disabled = false; }; acts.append(b); };
    if (x.day === iso(new Date())) left.classList.add('today');
    left.append(el('b', '', d.getDate()), el('span', '', d.toLocaleDateString(LOC(), { weekday: 'short' })));
    head.append(el('b', 'theirs', x.title), el('span', `date-sort ${x.sort.toLowerCase()}`, x.sort));
    if (x.off) { k.classList.add('off'); head.append(el('span', 'date-sort cancelled', 'Cancelled')); }
    t.append(head);
    const line_ = x.event ? [x.event.kind === 'due' ? '' : x.time, x.until > x.day ? `until ${dayName(x.until)}` : '', x.text].filter(Boolean).join(', ') : `${x.time ? `${x.time}, ` : ''}${x.text ? `“${x.text.length > 150 ? x.text.slice(0, 149).trimEnd() + '…' : x.text}” ` : ''}${x.by === 'you' ? 'You' : x.by}, ${when(x.mail.date)}`;
    t.append(el('div', 'small', x.count > 1 ? `${line_}${line_ ? '. ' : ''}${x.count} messages` : line_));
    const link = x.event && !x.off && link_of(x.event);
    if (link) act(join_name(link), () => join_(link));
    if (x.mail) act('Open message', () => read(mail_row(x.mail)));
    if (!x.event && !x.off) act('Add to calendar', async () => { (g.passed ||= []).push(...x.keys); await add(g, { title: x.title, start: x.day, end: null }); say(`${x.title} is in your calendar.`); });
    k.append(left, t, acts);
    if (g.id && (!x.event || x.linked)) {
      const b = el('button', 'gone_', '×');
      b.title = x.event ? 'Remove from the calendar' : 'Not a date of this group';
      b.setAttribute('aria-label', `Remove ${x.title}`);
      b.onclick = async () => {
        if (!x.event) { (g.passed ||= []).push(...x.keys); return store(g); }
        if (!await ask(`Remove ${x.title}?`, 'It is taken off this group and off your calendar.', 'Remove')) return;
        try { view = await invoke('drop_event', { acct: x.event.acct, id: x.event.id }); g.dates = g.dates.filter(i => i !== x.event.id); await store(g); } catch (y) { say(String(y), true); }
      };
      k.append(b);
    }
    return k;
  }
  function show(box, g, list, span, words, wait) {
    let month_ = '';
    for (const x of within(list, span).slice(0, 200)) {
      const m = new Date(x.day + 'T12:00').toLocaleDateString(LOC(), { month: 'long', year: 'numeric' });
      if (m !== month_) { month_ = m; box.append(el('h2', 'date-month', m)); }
      box.append(row(g, x));
    }
    if (!month_) box.append(el('p', 'empty', wait ? 'Looking for their mail.' : words ? 'No date with these words.' : { next: 'Nothing ahead. Invitations, trips and dates named in their mail appear here by themselves.', week: 'Nothing in the next 7 days.', month: 'Nothing in the next 30 days.', past: 'Nothing in the past.' }[span]));
  }
  return { find, of, within, show, add, SPANS };
})();
