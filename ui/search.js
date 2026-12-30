// Search by words in the text, the subject, the names, the addresses and the file names.
let wanted = '', hunting = 0, answers_from = new Map(), hunt = 0;
const words_of = q => q.toLowerCase().split(/\s+/).filter(Boolean);
const has_words = (m, w) => { const t = [m.name, m.addr, m.subject, m.excerpt, ...(m.with || []).flatMap(a => [a, nameOf(a)]), ...(m.files || []).map(f => f.name)].join(' ').toLowerCase(); return w.every(x => t.includes(x)); };
$('find').oninput = () => {
  const q = $('find').value.trim();
  if (q === wanted) return;
  wanted = q;
  answers_from = new Map();
  clearTimeout(hunt);
  hunting = 0;
  if (!q) { if (page === 'search') go('inbox'); return; }
  if (page !== 'search' || open || note || Papers.doc) go('search').then(() => $('find').focus()); else draw();
  // What is on this computer shows at once. The mailboxes are asked when the typing stops.
  if (q.length > 1 || /\p{Script=Han}/u.test(q)) hunt = setTimeout(ask_mailboxes, 600);
};
$('find').onkeydown = e => {
  if (e.key === 'Enter' && wanted) { clearTimeout(hunt); if (page !== 'search') go('search'); ask_mailboxes(); }
  if (e.key === 'Escape') { e.stopPropagation(); $('find').value = ''; $('find').oninput(); }
};
addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || (e.key === 'f' && !Papers.doc))) { e.preventDefault(); $('find').focus(); $('find').select(); } });
async function ask_mailboxes() {
  const q = wanted;
  hunting = view.accounts.length;
  draw();
  await Promise.all(view.accounts.map(async a => {
    let got;
    try { got = await invoke('search', { acct: a.user, words: words_of(q) }); } catch (e) { got = String(e); }
    if (q !== wanted) return;
    answers_from.set(a.user, got);
    hunting--;
    if (page === 'search' && !open && !note) draw();
  }));
}
function results() {
  const w = words_of(wanted), here = view.rows.filter(m => mine(m) && has_words(m, w)), out = here.slice(), key = m => `${m.acct} ${m.folder === 'sent' ? 'sent' : 'inbox'} ${m.uid}`, seen = new Map(here.map((m, i) => [key(m), i]));
  for (const got of answers_from.values()) if (Array.isArray(got)) for (const m of got) {
    if (!mine(m)) continue;
    const i = seen.get(key(m)), row = view.rows.find(r => m.folder !== 'sent' && r.acct === m.acct && r.uid === m.uid);
    // The passage with the word is more useful than the first lines.
    if (i !== undefined) { out[i] = { ...out[i], excerpt: m.excerpt }; continue; }
    seen.set(key(m), out.length);
    out.push(row ? { ...row, excerpt: m.excerpt } : { ...m, folder: m.folder === 'sent' ? 'sent' : 'inbox', name: m.folder === 'sent' ? `You to ${m.with.map(nameOf).slice(0, 3).join(', ')}` : m.name, addr: m.folder === 'sent' ? m.acct : m.addr, unread: false });
  }
  return out.sort((a, b) => b.date - a.date);
}
function searched(box) {
  if (!wanted) return box.append(el('p', 'empty', 'Type words from the text, a subject, or a name.'));
  const who = lookup(wanted).filter(p => !own(p.addr)), teams = groups.filter(g => words_of(wanted).every(x => g.title.toLowerCase().includes(x))), list = results();
  if (who.length || teams.length) {
    const s = el('div', 'strip');
    for (const g of teams) { const b = el('button', 'one'); b.append(faces(g), g.title); b.onclick = () => enter(g); s.append(b); }
    for (const p of who) { const b = el('button', 'one'); b.append(emblem(p.addr), p.name); b.title = p.addr; b.onclick = () => person(b, p.addr, p.name); s.append(b); }
    box.append(el('h2', 'team-head', 'People and groups'), s);
  }
  if (list.length) box.append(el('h2', 'team-head', 'Mail'), ...list.slice(0, 200).map(m => line(m)));
  else if (!hunting) box.append(el('p', 'empty', `No mail with “${wanted}” in the inbox or in Sent.`));
  for (const [a, got] of answers_from) if (typeof got === 'string') box.append(el('p', 'empty', `${short(a)} could not be searched just now: ${got}`));
  light_up(box);
}
// Marks the words in the list, where the system can do it.
function light_up(box) {
  if (!window.Highlight || !CSS.highlights) return;
  const w = words_of(wanted), found = [], walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { const t = n.data.toLowerCase(); if (t.length === n.data.length) for (const x of w) for (let i = t.indexOf(x); i >= 0; i = t.indexOf(x, i + x.length)) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + x.length); found.push(r); } }
  CSS.highlights.set('found', new Highlight(...found));
}
