// A model that reads new mail and suggests dates for the calendar and messages to set aside. It is off until the person switches it on, and it changes nothing by itself.
const Assist = (() => {
  let now_ = null, reading = false, trouble = '', last_ = 0;
  const WEB_ = !!window.SCHOLIA_WEB;
  const money = n => `$${n < 10 ? n.toFixed(2) : Math.round(n)}`;
  const dates = () => (now_?.found || []).filter(f => f.sort === 'date').sort((a, b) => a.start < b.start ? -1 : 1);
  const asides = () => (now_?.found || []).filter(f => f.sort === 'aside');
  const SORTS = { deadline: 'Deadline', meeting: 'Meeting', bill: 'Bill', trip: 'Trip' };

  async function begin() {
    if (WEB_ || BESIDE_ID || now_) return;
    try { now_ = await invoke('assist'); } catch { return; }
    if (now_.on && !busy) look();
    draw();
  }
  // Reads what came in, a few messages at a time. Without the switch nothing leaves this computer.
  async function look() {
    if (WEB_ || BESIDE_ID || !now_?.on || reading) return;
    reading = true;
    trouble = '';
    last_ = Date.now();
    try {
      for (let i = 0; i < 12; i++) {
        const r = await invoke('assist_read');
        now_ = r.view;
        if (r.low) warn();
        if (r.unpriced) trouble = 'Enter the price of this model first. Without it your monthly amount cannot be kept, so no mail is read.';
        if (r.over) trouble = 'This month’s amount is used up. Reading goes on next month, or when you raise it.';
        fresh();
        if (!r.more) break;
      }
    } catch (e) { trouble = String(e); }
    reading = false;
    fresh();
  }
  function fresh() {
    if ($('sug').open) list();
    if (page === 'inbox' || page === 'calendar' || page === 'accounts' && !$('ai-mail')?.contains(document.activeElement)) draw();
  }
  function warn() { say(`Less than 10% of this month’s AI amount is left: about ${money(Math.max(0, now_.budget - now_.spent))} of ${money(now_.budget)}.`, true); }

  // ---- The line above the inbox and the button in the calendar
  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  function words() { return [dates().length && many(dates().length, 'date for your calendar', 'dates for your calendar'), asides().length && many(asides().length, 'message to set aside', 'messages to set aside')].filter(Boolean); }
  function note() {
    const out = [], l = words();
    if (now_?.on && l.length) {
      const n = el('div', 'note stray hint_'), b = el('button', 'soft', 'Look at them'), r = el('div', 'links');
      b.onclick = show;
      r.append(b);
      n.append(el('span', '', `AI suggests ${l.join(' and ')}.`), r);
      out.push(n);
    }
    return out;
  }
  function button() {
    const b = $('c-ai'), n = dates().length;
    b.hidden = !now_?.on || !n;
    b.textContent = many(n, 'suggestion', 'suggestions');
  }

  // ---- The suggestions
  async function take(ids, yes) {
    try {
      const r = await invoke('assist_take', { ids, yes });
      now_ = r.assist; view = r.view;
      draw();
      if (now_.found.length) list(); else $('sug').close();
      return true;
    } catch (e) { say(String(e), true); }
  }
  const when_ = f => { const day = s => new Date(s.length > 10 ? s : s + 'T12:00').toLocaleDateString(LOC(), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); return [day(f.start), f.start.slice(11), f.end ? `– ${f.end.slice(0, 10) === f.start.slice(0, 10) ? f.end.slice(11) : day(f.end)}` : ''].filter(Boolean).join(' '); };
  function part(title, l, yes, all, said) {
    const box = el('section'), h = el('header'), b = el('button', 'soft', all);
    b.type = 'button';
    b.onclick = async () => { if (await take(l.map(f => f.id), true)) say(said(l.length)); };
    h.append(el('h2', '', title), ...(l.length > 1 ? [b] : []));
    box.append(h);
    for (const f of l) {
      const r = el('div', 'sug_'), t = el('div'), go = el('button', 'soft', yes), no = el('button', 'plain', 'No'), from = el('button', 'plain from_', `${f.name || f.acct}: ${f.subject}`);
      go.type = no.type = from.type = 'button';
      go.onclick = async () => { if (await take([f.id], true)) say(said(1)); };
      no.onclick = () => take([f.id], false);
      from.title = 'Open the message';
      from.onclick = () => { const m = view.rows.find(m => m.acct === f.acct && m.uid === f.uid); if (m) { $('sug').close(); go_read(m); } };
      if (f.sort === 'date') t.append(el('b', '', f.title), el('span', '', [Tongue.say(SORTS[f.kind]), when_(f), f.place].filter(Boolean).join(' · ')), el('q', '', f.quote), from);
      else t.append(from, el('span', '', f.why));
      const acts = el('div', 'links');
      acts.append(go, no);
      r.append(t, acts);
      box.append(r);
    }
    return box;
  }
  async function go_read(m) { if (await go('inbox') !== false) read(m); }
  function list() {
    const at = $('s-list').scrollTop, d = dates(), a = asides();
    $('s-list').replaceChildren(
      ...(d.length ? [part('For your calendar', d, 'Add', 'Add all', n => n === 1 ? 'Added to your calendar.' : `${n} dates were added to your calendar.`)] : []),
      ...(a.length ? [part('To set aside', a, 'Move aside', 'Set all aside', n => n === 1 ? 'The message was set aside. It is under Recently removed.' : `${n} messages were set aside. They are under Recently removed.`)] : []));
    $('s-list').scrollTop = at;
  }
  function show() { list(); $('sug').showModal(); }

  // ---- Settings
  async function set(x) { try { now_ = await invoke('set_assist', x); draw(); return true; } catch (e) { say(String(e), true); draw(); } }
  function settings() {
    const box = el('div'), f = el('form', 'manner');
    box.id = 'ai-mail';
    f.onsubmit = e => e.preventDefault();
    box.append(el('h2', '', 'AI for your mail'), f);
    if (!now_) return box;
    const tick = (on, title, text, run, off) => { const l = el('label', 'switch_'), i = el('input'), t = el('span'); i.type = 'checkbox'; i.checked = on; i.disabled = !!off; i.onchange = () => run(i.checked, i); t.append(el('b', '', title), ...(text ? [el('span', 'small', text)] : [])); l.append(i, t); return l; };
    const open_ = () => view.accounts.map(a => a.user).filter(u => !now_.skip.includes(u));
    const firm = prefs.helpers?.[prefs.helper] ? prefs.helper === 'other' ? host_(prefs.helpers.other.base) : SERVICES[prefs.helper][1] : '';
    f.append(tick(now_.on, 'Let AI read new mail', now_.ready ? 'It suggests dates for your calendar and messages to set aside. Nothing happens until you agree.' : 'Connect a model above first.', async (on, i) => {
      if (on && !await ask('Let AI read new mail?', `From ${open_().join(', ')}: the text of new messages, and of those from the last 14 days, is sent to ${firm} with your own key and on your own credit, together with the sender’s name. Sign-in codes, security mail and what is already set aside are never sent. With a free key the service may use the text to improve its products, so a paid key is better for mail.`, 'Switch on')) { i.checked = false; return; }
      if (await set({ on }) && on) look();
    }, !now_.on && (!now_.ready || !open_().length)));
    if ((now_.on || now_.ready) && view.accounts.length > 1) {
      const d = el('div', 'label boxes_');
      d.append('Mailboxes that it may read', ...view.accounts.map(a => tick(!now_.skip.includes(a.user), a.user, '', async on => { if (await set({ skip: on ? now_.skip.filter(x => x !== a.user) : [...now_.skip, a.user] }) && on) look(); })));
      // The mailboxes are chosen first, and then it is switched on.
      f.prepend(d);
    }
    if (now_.ready) {
      const l = el('label', '', 'Amount for a month, in US dollars'), i = el('input');
      i.type = 'number'; i.min = 0; i.step = 'any'; i.id = 'ai-amount';
      i.placeholder = 'No limit';
      i.value = now_.budget || '';
      i.onchange = () => set({ budget: +i.value || 0 });
      l.append(i);
      f.append(l);
      const used = el('div', 'label'), gone = now_.budget ? Math.min(1, now_.spent / now_.budget) : 0;
      if (now_.price) {
        if (now_.budget) { const bar = el('div', 'used_' + (gone >= .9 ? ' low' : '')), fill = el('i'); fill.style.width = `${gone * 100}%`; bar.append(fill); used.append(bar); }
        used.append(el('span', 'small', now_.budget ? `About ${money(now_.spent)} of ${money(now_.budget)} used this month. Scholia works this out from its own use, AI refine included. At 10% left it tells you, and at 0 it stops reading mail.` : `About ${money(now_.spent)} used this month. With an amount, Scholia tells you when 10% is left.`));
        f.append(used);
      }
      if (!now_.listed) {
        const p = el('div', 'label'), r = el('div', 'pair two'), put = [0, 1].map(k => { const l = el('label', '', k ? 'Text written' : 'Text read'), i = el('input'); i.type = 'number'; i.min = 0; i.step = 'any'; i.value = now_.price?.[k] ?? ''; l.append(i); return [l, i]; });
        for (const [, i] of put) i.onchange = () => { if (put.every(([, i]) => i.value !== '')) set({ price: put.map(([, i]) => +i.value) }).then(ok => ok && look()); };
        r.append(...put.map(x => x[0]));
        p.append(`Price of ${now_.model} for a million tokens, in US dollars`, r, el('span', 'small', 'It is on the price list of the service. Without it the use cannot be worked out.'));
        f.append(p);
      }
    }
    if (trouble) f.append(el('p', 'small', trouble));
    else if (reading) f.append(el('p', 'small', 'Reading new mail…'));
    return box;
  }
  $('s-no').onclick = () => $('sug').close();
  $('c-ai').onclick = show;
  // Another model, or none, changes what can be done here.
  async function renew() { if (!WEB_ && !BESIDE_ID) try { now_ = await invoke('assist'); draw(); } catch {} }
  return { on: () => !!now_?.on, begin, look: () => { if (Date.now() - last_ > 60e3) look(); }, note, button, settings, renew };
})();
