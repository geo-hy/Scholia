// People and the groups the person works in: who they are, their mail, and the newest version of every shared file.
let groups = [], group = null, member = null, tab = 'mail', joint = false, loading = new Set();
const told = new Map(); // Names of people by address.
const nameOf = a => told.get(a) || calling('', a);
function learn() {
  for (const [a, n] of Object.entries(view.names || {})) told.set(a, calling(n, a));
  for (const [a, p] of Object.entries(view.people || {})) if (p.name) told.set(a, p.name);
  for (const m of view.rows) if (m.name && m.name !== m.addr) told.set(m.addr.toLowerCase(), m.name);
  for (const [a, x] of Object.entries(book.people)) if (x.name) told.set(a, x.name);
  for (const g of groups) for (const a in g.names || {}) if (!told.has(a)) told.set(a, g.names[a]);
  for (const g of groups) for (const p of g.members) if (p.name && p.name !== p.addr) told.set(p.addr, p.name);
}

// ---- Two letters for each person, in a color that comes from the address, so that it is always the same one.
const HUES = ['slate', 'clay', 'sage', 'ochre', 'plum', 'stone', 'mist', 'moss'];
const FILLS = { slate: ['#DFE5E7', '#2B3E45'], clay: ['#EFE1DC', '#6E3324'], sage: ['#E0E7DF', '#2F4530'], ochre: ['#EFE8D8', '#5C451C'], plum: ['#E8E1EA', '#4A3652'], stone: ['#E6E2DC', '#3D3A35'], mist: ['#DFE4EC', '#2E3F57'], moss: ['#E5E7DA', '#3D4727'] };
const tone = addr => { let h = 2166136261; for (const c of (addr || '').toLowerCase()) h = Math.imul(h ^ c.codePointAt(0), 16777619); h ^= h >>> 15; return HUES[(h >>> 0) % 8]; };
function initials(addr, name) {
  const n = (name || nameOf((addr || '').toLowerCase()) || addr || '?').replace(/\(.*?\)|@.*/g, ' ').trim(), han = n.match(/\p{Script=Han}/gu);
  if (han) return han.slice(-2).join('');
  const w = n.split(/[\s._-]+/).map(x => x.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
  return ((w.length > 1 ? w[0][0] + w.at(-1)[0] : (w[0] || '?').slice(0, 2))).toUpperCase();
}
function emblem(addr, name) {
  const f = el('span', `face av-${tone(addr)}`, initials(addr, name));
  f.setAttribute('aria-hidden', 'true');
  return f;
}

// ---- The card behind a name.
function person(at, addr, name) {
  addr = addr.toLowerCase();
  if (own(addr)) return;
  const box = $('person'), head = el('div', 'who-is'), t = el('div'), inside = groups.filter(g => g.members.some(p => p.addr === addr)), from = open && $('reader').contains(at) ? { m: open, page, group } : null;
  t.append(el('b', '', name || nameOf(addr)), el('span', 'small', addr));
  head.append(emblem(addr), t);
  const list = el('div', 'their');
  for (const g of inside) {
    const b = el('button', 'their-group'), fresh = news(g).length, n = el('div');
    n.append(el('b', 'theirs', g.title), el('span', 'small', `${g.members.length} people${fresh ? `, ${fresh} new ${fresh > 1 ? 'files' : 'file'}` : ''}`));
    b.append(faces(g), n);
    b.onclick = () => { box.hidePopover(); enter(g, from); };
    list.append(b);
  }
  if (!inside.length) list.append(el('p', 'small', 'Not in a group yet. A group shows the mail and the newest files of everyone in it.'));
  const acts = el('div', 'acts'), act = (label, go, cls = 'soft') => { const b = el('button', cls, label); b.onclick = () => { box.hidePopover(); go(); }; acts.append(b); };
  if (group?.id && page === 'groups' && !group.members.some(p => p.addr === addr)) act(`Move into ${group.title}`, () => take_in(group, [{ addr, name: name || nameOf(addr) }]));
  act('Write', () => write({ to: addr }), 'go');
  const later = () => act('Mail and files', () => enter({ id: '', title: name || nameOf(addr), members: [{ addr, name: name || nameOf(addr) }], files: [], seen: {}, mail: null }, from));
  const later2 = () => !in_book(addr) && act('Add contact', () => { const n = calling(name && name !== addr ? name : nameOf(addr) === addr ? '' : nameOf(addr), addr); book.people[addr] = { name: n === addr ? '' : n }; keep_book().then(() => say(`${n} is in your contacts.`)); });
  const other = groups.filter(g => !inside.includes(g));
  act(other.length ? 'Add to a group' : 'New group', () => {
    const start = () => edit({ members: [{ addr, name: name || nameOf(addr) }] });
    if (!other.length) return start();
    menu(at, 'Add to', [...other.map(g => [g.id, g.title]), null, ['new', 'New group']], '', id => {
      const g = other.find(g => g.id === id);
      if (!g) return start();
      g.members.push({ addr, name: name || nameOf(addr) });
      g.synced = 0;
      store(g).then(() => say(`${name || nameOf(addr)} is in ${g.title}.`));
    });
  }, 'soft edge_');
  later();
  later2();
  if (hushed(addr)) act('Stop hiding', () => hush(addr, name, false));
  else if (from_(addr).length) act('Set all aside', () => hush(addr, name, true));
  box.replaceChildren(head, list, acts);
  box.showPopover();
  place_at(box, at);
}
function faces(g) {
  const f = el('span', 'faces');
  f.append(...g.members.slice(0, 4).map(p => emblem(p.addr)));
  if (g.members.length > 4) f.append(el('span', 'more', `+${g.members.length - 4}`));
  return f;
}

// ---- Files: the same file under changing names is one file with versions.
// After these words a number says which one it is, not which version: Figure 1, Reviewer 2.
const COUNTED = /(^|[\s_.-])(rcp|ssp|sres|era|depth|layer|level|cluster|group|batch|fig(ure)?s?|tab(le)?s?|reviewers?|referees?|editors?|chapters?|ch|parts?|sections?|sec|supp?|supplement(s|ary)?|si|appendix|appx|annex|data(sets?)?|movies?|videos?|samples?|sites?|lakes?|stations?|plots?|maps?|exp(eriments?)?|cases?|runs?|scenarios?|models?|weeks?|days?|months?|years?|quarters?|lectures?|labs?|lessons?|assignments?|homework|hw|questions?|tasks?|comments?|responses?|attachments?|files?|images?|img|photos?|scans?|screenshots?|slides?|pages?|panels?|schedules?|forms?|invoices?|receipts?|letters?|papers?|articles?|chap|no|number|图|表|附件|附录|审稿人|第)$/;
// Short words that say what is in a file, and are nobody's initials.
const APART = new Set('us uk eu ca cn jp de fr nz au max min avg sum std var mid low top dry wet hot day sea air ice raw map fig tab all old obs sim mod ref en zh no si sm ms am pm ne nw se sw'.split(' '));
function stem(name) {
  const cut = name.lastIndexOf('.'), end = cut > 0 ? name.slice(cut + 1).toLowerCase() : '';
  let s = (cut > 0 ? name.slice(0, cut) : name).toLowerCase(), was;
  do {
    was = s;
    s = s.replace(/[\s_.-]*\(\d+\)$/, '').replace(/[\s_.-]+(v|ver|version|rev|r)?[\s_.-]?\d{1,2}(\.\d+)?$/, (m, v, n, at, all) => !v && (/(^|\D)([2-9]\d)$/.test(m) || COUNTED.test(all.slice(0, at)) || COUNTED.test(all.slice(0, at).replace(/[\s_.-]+[a-z]$/, '')) || /(^|\D)(19|20)\d\d$/.test(all.slice(0, at))) ? m : '').replace(/[\s_.-]*(20\d\d[\s_.-]?[01]\d[\s_.-]?[0-3]\d|[0-3]?\d[\s_.-][01]?\d[\s_.-]20\d\d)$/, '')
      .replace(/[\s_.-]+(final|clean|tracked|track|changes|revised|revision|edited|edits|comments?|commented|copy|new|latest|updated?|draft|修改|修订|终稿|最终版|定稿)$/, '')
      // The initials of whoever changed it: on a text, or behind a version. "map_us" and "temp_max" are other files.
      .replace(/[_-]([a-z]{2,3})$/, (m, x, at, all) => !APART.has(x) && (/^(docx?|tex|md|rtf|odt|pptx?)$/.test(end) || /[\s_.-](v|ver|version|rev|r)?[\s_.-]?\d{1,2}$|(final|clean|tracked|changes|revised|revision|edited|edits|comments?|draft)$/.test(all.slice(0, at))) ? '' : m);
  } while (s !== was && s);
  return (s || was) + '.' + (end === 'doc' ? 'docx' : end);
}
function library(g) {
  const all = new Map(), add = x => (all.get(stem(x.name)) || all.set(stem(x.name), []).get(stem(x.name))).push(x);
  for (const m of g.mail || []) for (const f of m.files) add({ name: f.name, kind: f.kind, at: m.date, by: m.folder === 'sent' ? '' : m.addr.toLowerCase(), mail: m });
  for (const f of g.files) add({ ...f, by: '' });
  const out = [...all].map(([key, list]) => {
    list.sort((a, b) => b.at - a.at);
    // The same file sent to two people, or a reply that carries it along, is not a new version.
    return { key, list: list.filter((x, i) => !list.slice(i + 1).some(y => y.name === x.name && Math.abs(y.at - x.at) < 120)) };
  });
  return out.sort((a, b) => b.list[0].at - a.list[0].at);
}
// Files with a version the person has not looked at. What was there before the group is not news.
const news = g => g.id ? library(g).filter(f => f.list[0].at > (g.seen[f.key] || g.made)) : [];
async function store(g) {
  g.changed = Math.floor(Date.now() / 1000);
  try {
    if (g.id) await invoke('paper_save', { kind: 'groups', doc: g });
    if (g.id && !groups.includes(g)) groups.push(g);
  } catch (e) { say(String(e), true); }
  draw();
}
const g_bad = new Map(), mailbox_name = a => short(a.user);
async function gather_mail(g) {
  const key = g.id || g.members[0].addr;
  if (loading.has(key)) return;
  loading.add(key);
  draw();
  const got = await Promise.allSettled(view.accounts.map(a => invoke('between', { acct: a.user, people: g.members.map(p => p.addr) })));
  const bad = got.find(x => x.status === 'rejected');
  loading.delete(key);
  // Reading in the background stays quiet.
  g_bad.set(key, bad ? view.accounts.filter((a, i) => got[i]?.status === 'rejected').map(a => mailbox_name(a)).join(', ') : '');
  const good = got.flatMap(x => x.status === 'fulfilled' ? x.value : []);
  // Without an answer from one mailbox its earlier mail stays.
  g.names ||= {};
  for (const m of good) { for (const [a, n] of m.names || []) g.names[a] = calling(n, a); if (m.folder !== 'sent' && m.name !== m.addr) g.names[m.addr.toLowerCase()] = calling(m.name, m.addr); delete m.names; }
  learn();
  const lost = view.accounts.filter((a, i) => got[i].status === 'rejected').map(a => a.user);
  g.mail = [...good, ...(g.mail || []).filter(m => lost.includes(m.acct))].sort((a, b) => b.date - a.date).slice(0, 800);
  if (!bad) { g.synced = Math.floor(Date.now() / 1000); g.way = 3; }
  await store(g);
}
// After new mail: only groups with something new from a member are read again.
function keep_up() {
  // A group nobody opened yet is read when it is opened.
  for (const g of groups) if ((g.mail || !g.auto) && (g.way !== 3 || view.rows.some(m => m.date > (g.synced || 0) - 300 && g.members.some(p => on_it(m).includes(p.addr)) && !(g.mail || []).some(x => same(x, m) && x.folder !== 'sent')))) gather_mail(g);
}
let groups_read = false;
invoke('papers_list', { kind: 'groups' }).then(async l => { groups = l; await opened_book; groups_read = true; draw(); found_groups(); }, () => {});

// ---- Groups that make themselves: people who keep appearing on the same messages.
const topic = s => { let was; s = s || ''; do { was = s; s = s.replace(/^\s*((re|fwd?|aw|sv|回复|答复|转发)\s*(\[\d+\])?\s*[:：]|\[(ext|external|外部邮件)\])\s*/i, ''); } while (s !== was); s = s.trim(); return s.length > 48 ? s.slice(0, 48).replace(/\s+\S*$/, '') + '…' : s; };
const overlap = (a, b) => { const n = [...a].filter(x => b.has(x)).length; return n / (a.size + b.size - n || 1); };
function clusters() {
  const threads = new Map();
  for (const m of view.rows) {
    if (m.place === 'aside' || ROBOT.test(m.addr)) continue;
    const who = [m.addr.toLowerCase(), ...(m.with || [])].filter(a => !own(a) && !ROBOT.test(a));
    if (new Set(who).size < 2) continue;
    const k = topic(m.subject).toLowerCase(), t = threads.get(k) || threads.set(k, { title: topic(m.subject), mail: 0, seen: new Map(), last: 0 }).get(k);
    t.mail++;
    t.last = Math.max(t.last, m.date);
    for (const a of new Set(who)) t.seen.set(a, (t.seen.get(a) || 0) + 1);
  }
  // Threads with mostly the same people are one project. The busiest one gives it its name.
  const out = [];
  for (const t of [...threads.values()].sort((a, b) => b.mail - a.mail || b.last - a.last)) {
    const c = out.find(c => overlap(new Set(c.seen.keys()), new Set(t.seen.keys())) >= .6);
    if (!c) { out.push(t); continue; }
    c.mail += t.mail;
    for (const [a, n] of t.seen) c.seen.set(a, (c.seen.get(a) || 0) + n);
  }
  return out.filter(c => c.mail >= 3 && c.title && c.title !== '(no subject)').map(c => ({ ...c, who: new Set([...c.seen].filter(([, n]) => n > 1).map(([a]) => a)) })).filter(c => c.who.size >= 2).slice(0, 8);
}
let finding = false;
async function found_groups() {
  if (!groups_read || finding) return;
  finding = true;
  learn();
  for (const c of clusters()) {
    if ((book.gone || []).some(g => overlap(new Set(g), c.who) >= .5)) continue;
    const near = groups.map(g => [overlap(new Set(g.members.map(p => p.addr)), c.who), g]).sort((a, b) => b[0] - a[0])[0];
    if (near && near[0] >= .6) {
      // Its own groups grow with the project. A group the person made or changed stays as it is.
      const g = near[1], more = g.auto ? [...c.who].filter(a => !g.members.some(p => p.addr === a)) : [];
      if (more.length) { g.members.push(...more.map(a => ({ addr: a, name: nameOf(a) }))); g.synced = 0; await store(g); }
      continue;
    }
    // Inside a group the person made there is nothing to find.
    if (groups.some(g => !g.auto && [...c.who].every(a => g.members.some(p => p.addr === a)))) continue;
    await store({ id: crypto.randomUUID(), auto: true, title: c.title, members: [...c.who].map(a => ({ addr: a, name: nameOf(a) })), files: [], seen: {}, made: Math.floor(Date.now() / 1000), mail: null });
  }
  finding = false;
}

// Everybody on a message besides the person.
const on_it = m => [...new Set([...(m.folder === 'sent' ? [] : [m.addr.toLowerCase()]), ...(m.with || [])])].filter(a => !own(a));
// People who take part now and then without being in the group, with how often and with whom.
function outside(g) {
  const inside = new Set(g.members.map(p => p.addr)), out = new Map();
  for (const m of g.mail || []) {
    const all = on_it(m), mine = all.filter(a => inside.has(a));
    if (mine.length) for (const a of all) if (!inside.has(a) && !ROBOT.test(a)) {
      const o = out.get(a) || out.set(a, { addr: a, name: nameOf(a), n: 0, to: new Set() }).get(a);
      o.n++;
      mine.forEach(x => o.to.add(x));
    }
  }
  return [...out.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
function adopt(g) { g.auto = false; store(g).then(() => say(`${g.title} is one of your groups now.`)); }
async function take_in(g, list) {
  g.members.push(...list.map(p => ({ addr: p.addr, name: p.name })));
  g.auto = false;
  g.synced = 0;
  await store(g);
  say(list.length > 1 ? `${list.length} people are in ${g.title} now.` : `${list[0].name} is in ${g.title} now.`);
  gather_mail(g);
}
// ---- The group as a map. People who write with each other are drawn together, and the person using the app is in the middle.
const SVG_ = 'http://www.w3.org/2000/svg';
const svg_ = (tag, a, ...kids) => { const x = document.createElementNS(SVG_, tag); for (const k in a) if (a[k] != null) x.setAttribute(k, a[k]); x.append(...kids); return x; };
const ruler = document.createElement('canvas').getContext('2d');
const maps = new Map();
function net_of(g, far) {
  const inside = new Set(g.members.map(p => p.addr)), nodes = [{ id: 'you', name: 'You', n: 0, you: true }], at = new Map(), pair = new Map();
  for (const p of g.members) nodes.push({ id: p.addr, name: p.name || nameOf(p.addr), n: 0, files: 0 });
  for (const o of far) nodes.push({ id: o.addr, name: o.name, n: 0, files: 0, out: true });
  for (const n of nodes) at.set(n.id, n);
  const add = (a, b, sort) => { const k = a < b ? `${a} ${b}` : `${b} ${a}`; (pair.get(k) || pair.set(k, { a: at.get(a), b: at.get(b), sort, n: 0 }).get(k)).n++; };
  for (const m of g.mail || []) {
    const all = on_it(m).filter(a => at.has(a)), mine = all.filter(a => inside.has(a));
    for (const a of all) { at.get(a).n++; if (m.folder !== 'sent' && m.addr.toLowerCase() === a) at.get(a).files += m.files.length; }
    for (const a of mine) add('you', a, 'you');
    if (all.length < 30) for (const a of mine) for (const b of all) if (b !== a && (!inside.has(b) || a < b)) add(a, b, inside.has(b) ? 'co' : 'out');
  }
  return { nodes, edges: [...pair.values()] };
}
// Pushes everybody apart and pulls those together who share mail. The start depends on the addresses only, so the map looks the same each time.
function arrange({ nodes, edges }, W, H) {
  const N = nodes.length, big = N > 17, ratio = W / H;
  nodes.forEach((n, i) => {
    let h = 7;
    for (const c of n.id) h = (h * 31 + c.codePointAt(0)) >>> 0;
    const a = i * 2.39996 + h % 100 / 160, d = n.you ? 0 : (n.out ? 1.5 : .8) * 34 * Math.sqrt(i + 1);
    n.x = W / 2 + d * ratio * .8 * Math.cos(a);
    n.y = H / 2 + d * .8 * Math.sin(a);
    n.vx = n.vy = 0;
  });
  const top = Math.max(...edges.map(e => e.n), 1), push = big ? 3400 : 9000;
  for (let t = 1; t > .02; t *= .985) {
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const a = nodes[i], b = nodes[j], dx = (b.x - a.x) / ratio ** .5 || .1, dy = (b.y - a.y) * ratio ** .25 || .1, q = Math.max(dx * dx + dy * dy, 60), f = push / q / Math.sqrt(q) * t;
      a.vx -= dx * f; a.vy -= dy * f; b.vx += dx * f; b.vy += dy * f;
    }
    for (const e of edges) {
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, d = Math.hypot(dx, dy) || 1, want = (e.sort === 'out' ? 130 : 105) + (big ? 0 : 60) * (1 - Math.log2(e.n + 1) / Math.log2(top + 1)), f = (d - want) / d * t * (e.sort === 'you' ? .05 : .07) * Math.min(1, .3 + Math.log2(e.n + 1) / 4);
      e.a.vx += dx * f; e.a.vy += dy * f; e.b.vx -= dx * f; e.b.vy -= dy * f;
    }
    for (const n of nodes) {
      if (n.you) { n.x = W / 2; n.y = H / 2; n.vx = n.vy = 0; continue; }
      const pull = n.out ? .006 : .014;
      n.x += n.vx = (n.vx + (W / 2 - n.x) * pull * t) * .6;
      n.y += n.vy = (n.vy + (H / 2 - n.y) * pull * 1.5 * t) * .6;
    }
  }
  // The map uses the room there is.
  const reach = (k, m) => Math.max(...nodes.map(n => Math.abs(n[k] - m)), 1), sx = Math.max(.6, Math.min(big ? 2.2 : 1.7, (W / 2 - 80) / reach('x', W / 2))), sy = Math.max(.6, Math.min(1.5, (H / 2 - 62) / reach('y', H / 2)));
  for (const n of nodes) { n.x = W / 2 + (n.x - W / 2) * sx; n.y = H / 2 + (n.y - H / 2) * sy; }
  apart_({ nodes }, W, H);
}
// No name may lie on another one.
function apart_({ nodes }, W, H) {
  const N = nodes.length;
  for (let k = 0; k < 160; k++) {
    let moved = false;
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const a = nodes[i], b = nodes[j], ox = (a.w + b.w) / 2 + 8 - Math.abs(a.x - b.x), up = a.y < b.y ? a : b, low = up === a ? b : a, oy = up.r + (up.shown ? 24 : 5) + low.r + 5 - (low.y - up.y);
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      const s = a.you || b.you ? 1 : .5;
      if (ox < oy) { const d = (a.x < b.x ? -1 : 1) * ox * s; if (!a.you) a.x += d; if (!b.you) b.x -= d; }
      else { if (!up.you) up.y -= oy * s; if (!low.you) low.y += oy * s; }
    }
    for (const n of nodes) { n.x = Math.max(n.w / 2 + 14, Math.min(W - n.w / 2 - 14, n.x)); n.y = Math.max(n.r + 52, Math.min(H - n.r - 32, n.y)); }
    if (!moved) break;
  }
}
// Those who mostly write with each other.
function circles({ nodes, edges }) {
  const mark = new Map(nodes.filter(n => !n.you).map(n => [n, n.id]));
  for (let k = 0; k < 8; k++) for (const n of mark.keys()) {
    const v = new Map();
    for (const e of edges) if (e.sort !== 'you' && (e.a === n || e.b === n)) { const o = mark.get(e.a === n ? e.b : e.a); v.set(o, (v.get(o) || 0) + e.n); }
    const best = [...v].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
    if (best) mark.set(n, best[0]);
  }
  const sets = new Map();
  for (const [n, k] of mark) (sets.get(k) || sets.set(k, []).get(k)).push(n);
  return [...sets.values()];
}
// A large group stands in two rings around the person: those with the most mail inside, the others outside. People who write with each other stand side by side.
function rings(data, W, H) {
  const { nodes } = data, people = nodes.filter(n => !n.you), sets = circles(data).sort((a, b) => b.length - a.length), order = new Map(), rank = [...people].sort((a, b) => b.n - a.n), inner = new Set(rank.slice(0, Math.max(6, Math.min(16, Math.round(people.length * .3)))));
  sets.flatMap(s => s.sort((a, b) => b.n - a.n)).forEach((n, i, all) => order.set(n, i / all.length));
  for (const n of nodes) if (n.you) { n.x = W / 2; n.y = H / 2; }
  for (const [list, k] of [[people.filter(n => inner.has(n)), .52], [people.filter(n => !inner.has(n)), 1]]) {
    list.sort((a, b) => order.get(a) - order.get(b));
    // Each stands as near to its circle as an even distance to its neighbours allows.
    const turn = list.reduce((t, n, i) => t + order.get(n) - i / list.length, 0) / (list.length || 1), a = (W / 2 - 70) * k, b = (H / 2 - 62) * k;
    list.forEach((n, i) => { const w = (i / list.length + turn) * 2 * Math.PI - Math.PI / 2; n.x = W / 2 + a * Math.cos(w); n.y = H / 2 + b * Math.sin(w); });
  }
  apart_(data, W, H);
}
// They share a soft patch of color.
function patches(data) {
  return circles(data).filter(s => s.length > 1).sort((a, b) => b.length - a.length).slice(0, 5).map(s => {
    const x = s.reduce((t, n) => t + n.x, 0) / s.length, y = s.reduce((t, n) => t + n.y, 0) / s.length, far = k => Math.sqrt(s.reduce((t, n) => t + (n[k] - (k === 'x' ? x : y)) ** 2, 0) / s.length);
    return { cx: x, cy: y, rx: 55 + far('x') * 1.3, ry: 48 + far('y') * 1.3 };
  });
}
function chart(g, out, W) {
  const N = g.members.length, state = maps.get(g.id), H = Math.round(Math.max(420, Math.min(620, innerHeight * .56))), far = state.out ? out.slice(0, N > 15 ? 14 : 6) : [], data = net_of(g, far), { nodes, edges } = data;
  const rank = [...nodes].filter(n => !n.you).sort((a, b) => b.n - a.n), top = Math.max(1, rank[0]?.n || 1);
  // From 0 for five people to 1 for sixty: the more there are, the smaller they are drawn.
  const large = Math.max(0, Math.min(1, (N - 5) / 55));
  ruler.font = `500 12px ${getComputedStyle(document.body).fontFamily}`;
  for (const n of nodes) {
    const share = Math.log2(n.n + 1) / Math.log2(top + 1);
    n.r = n.you ? 22 - 4 * large : n.out ? (N > 15 ? 9 : 12) : 16 - 7 * large + (4 + 2 * large) * share;
    n.shown = n.you || N <= 15 || rank.indexOf(n) < 12;
    const w = n.name.split(/\s+/);
    n.label = N > 15 && w.length > 1 && !/\p{Script=Han}/u.test(n.name) ? `${w[0]} ${w.at(-1)[0]}.` : n.name.length > 24 ? n.name.slice(0, 23) + '…' : n.name;
    n.lw = ruler.measureText(n.label).width + 14;
    n.w = Math.max(n.r * 2, n.shown ? n.lw : 0);
  }
  N > 15 ? rings(data, W, H) : arrange(data, W, H);
  // In a large group only the strongest ties of each person are drawn at rest.
  const strong = new Set();
  for (const n of nodes) edges.filter(e => e.a === n || e.b === n).sort((a, b) => b.n - a.n).slice(0, N > 15 ? 2 : 99).forEach(e => strong.add(e));
  if (N > 15) for (const e of [...strong].sort((a, b) => b.n - a.n).slice(70)) strong.delete(e);
  const svg = svg_('svg', { viewBox: `0 0 ${W} ${H}`, class: 'map-svg' }), world = svg_('g', {}), id = 'm' + g.id.slice(0, 8), lines = svg_('g', {}), dots = svg_('g', {}), names = svg_('g', {});
  svg.append(svg_('defs', {}, svg_('pattern', { id: id + 'd', width: 20, height: 20, patternUnits: 'userSpaceOnUse' }, svg_('circle', { cx: 2, cy: 2, r: 1, class: 'map-dot' })), svg_('filter', { id: id + 'b', x: '-50%', y: '-50%', width: '200%', height: '200%' }, svg_('feGaussianBlur', { stdDeviation: 24 }))), svg_('rect', { width: W, height: H, fill: `url(#${id}d)` }), world);
  world.append(...patches(data).map((p, i) => svg_('ellipse', { ...p, class: `cloud c${i % 3}`, filter: `url(#${id}b)` })), lines, dots, names);
  const cap = N > 15 ? 2.2 : 3.2;
  svg.classList.toggle('many_', N > 15);
  for (const e of edges) {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, d = Math.hypot(dx, dy) || 1, mx = (e.a.x + e.b.x) / 2, my = (e.a.y + e.b.y) / 2, bend = Math.min(26, 10 + d * .07);
    // The line bows away from the middle, where the person is.
    let side = (mx - W / 2) * -dy + (my - H / 2) * dx >= 0 ? 1 : -1;
    e.el = svg_('path', { d: `M${e.a.x.toFixed(1)} ${e.a.y.toFixed(1)}Q${(mx - dy / d * bend * side).toFixed(1)} ${(my + dx / d * bend * side).toFixed(1)} ${e.b.x.toFixed(1)} ${e.b.y.toFixed(1)}`, class: `edge ${e.sort}${strong.has(e) ? '' : ' weak'}`, 'stroke-width': Math.min(cap, .9 + Math.log2(e.n + 1) * .45).toFixed(2) });
    lines.append(e.el);
  }
  const wrap = el('div', 'map'), tip = el('div', 'map-tip'), bar = el('div', 'map-act'), tools = el('div', 'map-tools'), key = el('div', 'map-key');
  wrap.dataset.mapTheme = localStorage.map === 'dark' ? 'slate' : 'atlas';
  wrap.style.height = `${H}px`;
  tip.hidden = bar.hidden = true;
  const light_up = n => {
    svg.classList.toggle('spot', !!n);
    const near = new Set(n ? [n] : []);
    for (const e of edges) { const on = n && (e.a === n || e.b === n); e.el.classList.toggle('on', !!on); if (on) { near.add(e.a); near.add(e.b); } }
    for (const x of nodes) { x.el.classList.toggle('on', near.has(x)); x.el.classList.toggle('main', x === n); x.tag.classList.toggle('on', near.has(x)); }
  };
  const tell = n => {
    tip.hidden = !n || n.you;
    if (tip.hidden) return;
    const mates = edges.filter(e => e.sort !== 'you' && (e.a === n || e.b === n)).sort((a, b) => b.n - a.n).slice(0, 2).map(e => (e.a === n ? e.b : e.a).name), files = n.files;
    tip.replaceChildren(el('b', 'theirs', n.name), el('span', '', n.id), el('span', '', `${n.n} mail · ${files} ${files === 1 ? 'file' : 'files'}`), ...(mates.length ? [el('span', '', `Mostly with ${mates.join(' and ')}`)] : []));
    const a = n.el.getBoundingClientRect(), b = wrap.getBoundingClientRect(), right = a.right - b.left + 10;
    tip.style.left = `${right + 240 > b.width ? Math.max(8, a.left - b.left - 10 - tip.offsetWidth) : right}px`;
    tip.style.top = `${Math.max(48, Math.min(b.height - tip.offsetHeight - 8, a.top - b.top - 6))}px`;
  };
  // People that fit the words stay clear, and the others step back.
  state.seek = found => { svg.classList.toggle('sought', !!found); for (const n of nodes) { const on = !!found && (n.you || found.has(n.id)); n.el.classList.toggle('fits', on); n.tag.classList.toggle('fits', on); } };
  let pinned = null;
  const pin = n => {
    pinned = n && !n.you && n !== pinned ? n : null;
    state.pin = pinned?.id;
    light_up(pinned);
    bar.hidden = !pinned;
    key.hidden = !!pinned;
    if (!pinned) return;
    tip.hidden = true;
    const act = (label, go, cls = 'soft') => { const b = el('button', cls, label); b.onclick = () => go(b); return b; }, see = t => () => { member = pinned.id; tab = t; draw(); };
    bar.replaceChildren(el('b', '', pinned.name), ...(pinned.out ? [act('Move into group', () => take_in(g, [{ addr: pinned.id, name: pinned.name }]), 'go')] : [act('Mail', see('mail')), act('Files', see('files'))]), act('Write', () => write({ to: pinned.id })), act('More', b => person(b, pinned.id, pinned.name)), act('Clear', () => pin(null), 'plain'));
  };
  for (const n of nodes) {
    const two = n.you ? Tongue.say('You') : initials(n.id, n.name), [fill, ink] = FILLS[tone(n.id)];
    n.el = svg_('g', { class: `dot_${n.you ? ' you' : n.out ? ' out' : ''}`, transform: `translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`, ...(n.you ? {} : { tabindex: 0, role: 'button', 'aria-label': `${n.name}, ${n.n} messages` }) },
      svg_('circle', { r: n.r + 5, class: 'halo', style: n.you ? null : `fill:${ink}` }), svg_('circle', { r: n.r, class: 'core', style: n.you ? null : `fill:${fill}` }), ...(n.out ? [svg_('circle', { r: n.r + 3, class: 'ring' })] : []));
    if (n.r >= 12) { const t = svg_('text', { class: 'two', 'text-anchor': 'middle', dy: '.35em', style: `font-size:${n.you ? 11.5 : n.r * .72}px;${n.you ? '' : `fill:${ink}`}` }); t.textContent = two; n.el.append(t); }
    n.tag = svg_('g', { class: `name${n.out ? ' out' : ''}${n.shown && !n.you ? '' : ' weak'}${n.you ? ' you' : ''}`, transform: `translate(${n.x.toFixed(1)} ${(n.y + n.r + 14).toFixed(1)})` }, svg_('rect', { x: -n.lw / 2, y: -9, width: n.lw, height: 18, rx: 5 }));
    const t = svg_('text', { 'text-anchor': 'middle', dy: '.35em' });
    t.textContent = n.label;
    n.tag.append(t);
    if (!n.you) {
      n.el.onpointerenter = n.el.onfocus = () => { if (!pinned) { light_up(n); tell(n); } };
      n.el.onpointerleave = n.el.onblur = () => { if (!pinned) { light_up(null); tip.hidden = true; } };
      n.el.onclick = e => { e.stopPropagation(); pin(n); };
      n.el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pin(n); } };
      names.append(n.tag);
    }
    dots.append(n.el);
  }
  // Zoom and moving around.
  let z = state.z || 1, px = state.x || 0, py = state.y || 0;
  const percent = el('button', 'plain'), place = () => {
    const m = Math.max(0, z - 1) / 2 + .45;
    px = Math.max(-W * m, Math.min(W * m, px)); py = Math.max(-H * m, Math.min(H * m, py));
    Object.assign(state, { z, x: px, y: py });
    world.setAttribute('transform', `translate(${W / 2 + px} ${H / 2 + py}) scale(${z}) translate(${-W / 2} ${-H / 2})`);
    svg.classList.toggle('near_', z >= 1.4);
    percent.textContent = `${Math.round(z * 100)}%`;
  }, zoom = to => { const k = Math.max(.6, Math.min(3, to)); px *= k / z; py *= k / z; z = k; place(); };
  const tool = (label, name, go) => { const b = el('button', 'plain', label); b.setAttribute('aria-label', name); b.title = name; b.onclick = go; return b; }, turn = (label, on, go) => { const b = el('button', 'plain turn', label); b.setAttribute('aria-pressed', on); b.onclick = go; return b; };
  percent.setAttribute('aria-label', 'Actual size');
  percent.onclick = () => zoom(1);
  tools.append(...(out.length ? [turn('Outside people', state.out, () => { state.out = !state.out; state.el = null; draw(); })] : []), turn('Dark map', localStorage.map === 'dark', () => { localStorage.map = localStorage.map === 'dark' ? '' : 'dark'; state.el = null; draw(); }), el('i'), tool('−', 'Zoom out', () => zoom(z / 1.2)), percent, tool('+', 'Zoom in', () => zoom(z * 1.2)), tool('Fit', 'Show the whole map', () => { z = 1; px = py = 0; place(); }));
  svg.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(z * Math.exp(-e.deltaY * .006)); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); px -= e.deltaX; place(); } }, { passive: false });
  let drag = null, dragged = false;
  svg.onpointerdown = e => { if (e.button === 0) { e.preventDefault(); drag = [e.clientX - px * svg.clientWidth / W, e.clientY - py * svg.clientWidth / W]; dragged = false; } };
  svg.onpointermove = e => { if (drag) { const k = W / svg.clientWidth, x = (e.clientX - drag[0]) * k, y = (e.clientY - drag[1]) * k; if (!dragged) { if (Math.hypot(x - px, y - py) < 4) return; dragged = true; tip.hidden = true; try { svg.setPointerCapture(e.pointerId); } catch {} } px = x; py = y; place(); } };
  svg.onpointerup = svg.onpointercancel = () => { drag = null; };
  svg.onclick = () => { if (!dragged && pinned) pin(null); };
  // The press that ends a drag does not choose the person under it.
  svg.addEventListener('click', e => { if (dragged) { e.stopPropagation(); dragged = false; } }, true);
  for (const [cls, name] of [['you', 'You'], ['co', 'With each other'], ...(far.length ? [['out', 'Outside the group']] : [])]) { const s = el('span', '', name); s.prepend(el('i', cls)); key.append(s); }
  place();
  wrap.append(svg, tools, key, tip, bar);
  if (state.pin) { const n = nodes.find(n => n.id === state.pin); if (n) pin(n); }
  return wrap;
}
function web(box, g) {
  const out = outside(g), W = Math.max(520, box.clientWidth - 48);
  if (!maps.has(g.id)) maps.set(g.id, { out: g.members.length <= 15 });
  const state = maps.get(g.id), sign = [W, innerHeight, (g.mail || []).length, g.synced, g.members.map(p => p.addr + p.name).join()].join();
  // The page is drawn again whenever mail comes in. The map stays as it is until its people or their mail change.
  if (!state.el || state.sign !== sign) { state.el = chart(g, out, W); state.sign = sign; }
  // The search and the button for more people lie on the map itself.
  const find_ = el('div', 'map-find'), add_ = el('button', 'soft', '+ Add people');
  add_.onclick = () => { edit(g); $('g-add').focus(); };
  state.el.querySelector('.map-find')?.remove();
  find_.append(seek_, add_);
  state.el.append(find_);
  box.append(state.el);
  if (!out.length) return box.append(el('p', 'small under', loading.has(g.id) ? 'Looking for their mail.' : 'Nobody else is on the mail of this group.'));
  const h = el('div', 'also');
  h.append(el('h2', 'team-head', 'Also on their mail'));
  if (g.id && out.length > 1) { const b = el('button', 'soft', 'Choose several'); b.onclick = () => edit(g, out); h.append(b); }
  box.append(h);
  for (const o of out.slice(0, 60)) {
    const item = el('div', 'item'), b = el('button', 'contact'), t = el('div');
    t.append(el('b', 'theirs', o.name), el('span', 'small', `${o.n} ${o.n > 1 ? 'messages' : 'message'}, with ${[...o.to].slice(0, 3).map(nameOf).join(', ')}`));
    b.append(emblem(o.addr, o.name), t);
    b.onclick = () => person(b, o.addr, o.name);
    item.append(b);
    if (g.id) { const x = el('button', 'soft', 'Move into group'); x.setAttribute('aria-label', `Move ${o.name} into the group`); x.onclick = () => take_in(g, [o]); item.append(x); }
    box.append(item);
  }
}
// A small drawing of a group for its card.
function mini(g) {
  const n = Math.min(8, Math.max(3, g.members.length)), svg = svg_('svg', { viewBox: '0 0 64 44', class: 'mini', 'aria-hidden': 'true' });
  let h = 5;
  for (const c of g.id || g.title) h = (h * 33 + c.codePointAt(0)) >>> 0;
  const next = () => (h = Math.imul(h ^ h >>> 13, 1540483477) >>> 0) / 4294967296, p = [...Array(n)].map((_, i) => { const a = i / n * 6.283 + next() * .7, d = .55 + next() * .4; return [32 + 23 * d * Math.cos(a), 22 + 15 * d * Math.sin(a)]; });
  p.forEach((a, i) => { for (const b of [p[(i + 1) % n], ...(next() > .5 ? [p[(i + 2) % n]] : [])]) svg.append(svg_('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1] })); });
  p.forEach(a => svg.append(svg_('circle', { cx: a[0], cy: a[1], r: 2.5 })));
  return svg;
}
function card_of_group(g) {
  const fresh = news(g).length, mail = g.mail || [], people = `${g.members.length} ${g.members.length === 1 ? 'person' : 'people'}`, names = g.members.map(p => p.name || nameOf(p.addr)).join(', ');
  if (g.auto) {
    const c = el('div', 'group-card suggested'), b = el('button', 'into'), y = el('button', 'soft', 'Add');
    b.append(el('b', 'theirs', g.title), el('span', 'small', names));
    b.onclick = () => enter(g);
    y.setAttribute('aria-label', `Add ${g.title} to your groups`);
    y.onclick = () => adopt(g);
    c.append(b, y);
    return c;
  }
  const b = el('button', 'group-card'), top = el('div', 'gc-top'), t = el('div'), meta = el('div', 'gc-meta'), n = library(g).length;
  const name_ = el('div', 'gc-name');
  name_.append(el('b', 'theirs', g.title));
  if (fresh) name_.append(el('span', 'badge', `${fresh} new ${fresh > 1 ? 'files' : 'file'}`));
  t.append(name_, el('span', 'small', names));
  top.append(t, mini(g));
  meta.append(el('span', '', [people, ...(g.mail ? [`${mail.length} mail`, `${n} ${n === 1 ? 'file' : 'files'}`] : [])].join(' · ')), el('span', '', mail[0] ? `Active ${since(mail[0].date)}` : ''));
  b.append(top, faces(g), meta);
  b.onclick = () => enter(g);
  return b;
}
// `from` is the message whose sender or receiver was pressed. Back then returns to it.
let came_ = null;
function enter(g, from) {
  came_ = from || null;
  group = g;
  seek_.value = ''; typing_ = false; ask_for(''); span = 'next';
  joint = false;
  member = null;
  tab = news(g).length ? 'files' : 'mail';
  go('groups');
  // Groups read by an earlier version of the app are read again.
  if (g.way !== 3) g.synced = 0;
  if (!g.mail || Date.now() / 1000 - (g.synced || 0) > 300) gather_mail(g);
}
function team(box) {
  if (!group) {
    for (const [head, some_] of [['Your groups', groups.filter(g => !g.auto)], ['Found in your mail', groups.filter(g => g.auto)]]) {
     if (!some_.length) continue;
     const grid = el('div', 'network-grid');
     grid.append(...some_.sort((a, b) => a.auto ? a.title.localeCompare(b.title) : (b.mail?.[0]?.date || b.made) - (a.mail?.[0]?.date || a.made)).map(card_of_group));
     box.append(el('h2', 'team-head', head), grid);
    }
    if (!groups.length) box.append(el('p', 'empty', 'No groups yet. Make one for a paper or a project, or press a name in your mail.'));
    return;
  }
  const g = group, inside = new Set(g.members.map(p => p.addr)), top = el('div', 'g-top'), tabs = el('div', 'tabs'), bar = el('div', 'g-bar'), part = el('div'), wait = loading.has(g.id || g.members[0].addr);
  const counts = {}, dates = DATES.of(g);
  for (const [k, name] of [['mail', 'Mail'], ['files', 'Files'], ['dates', 'Agenda'], ...(g.id ? [['people', 'Map']] : [])]) {
    const b = el('button', 'tab_', name);
    b.append(counts[k] = el('span'));
    b.setAttribute('aria-pressed', tab === k);
    b.onclick = () => { tab = k; draw(); };
    tabs.append(b);
  }
  if (g.auto) { const y = el('button', 'go', 'Add to your groups'); y.onclick = () => adopt(g); tabs.append(el('span', 'grow'), y); }
  if (tab !== 'people' || !g.id) bar.append(seek_);
  if (tab !== 'people' && g.members.length > 1) {
    const who = el('button', 'pickone', member ? nameOf(member) : 'Everyone');
    who.setAttribute('aria-label', `Person: ${member ? nameOf(member) : 'Everyone'}`);
    who.setAttribute('aria-haspopup', 'menu');
    who.onclick = () => menu(who, '', [['=', 'Everyone'], null, ...g.members.map(p => ['=' + p.addr, p.name || nameOf(p.addr)])], '=' + (member || ''), k => { member = k.slice(1) || null; draw(); });
    bar.append(who);
  }
  const seg = (list, now, go) => { const f = el('div', 'seg'); for (const [k, name] of list) { const b = el('button', '', name); b.setAttribute('aria-pressed', now === k); b.onclick = () => { go(k); draw(); }; f.append(b); } bar.append(f); };
  if (tab === 'mail' && g.members.length > 1) seg([[false, 'Any member'], [true, '2+ members']], joint, k => { joint = k; });
  if (tab === 'dates') seg(Object.entries(DATES.SPANS).map(([k, v]) => [k, v[0]]), span, k => { span = k; });
  const extra = (label, go) => { const b = el('button', 'soft', label); b.onclick = go; bar.append(b); };
  if (g.id && tab === 'files') extra('Add a file', () => choose(null));
  if (g.id && tab === 'dates') extra('Add a date', () => fresh('', g));
  top.append(tabs);
  if (bar.children.length) top.append(bar);
  box.append(top);
  const lost_ = g_bad.get(g.id || g.members[0].addr);
  if (lost_) {
    const n = el('div', 'note lost'), b = el('button', 'soft', 'Try again');
    b.onclick = () => gather_mail(g);
    n.append(el('span', '', `Mail from ${lost_} could not be read just now, so some may be missing here.`), b);
    box.append(n);
  }
  box.append(part);
  // Only this part is drawn again while words are typed, so that the field keeps its place.
  fill_ = () => {
    if (group !== g) return;
    const words = quest.toLowerCase().split(/\s+/).filter(Boolean), fits = (...t) => { const s = t.join(' ').toLowerCase(); return words.every(w => s.includes(w)); }, names = m => [m.name, m.addr, ...(m.with || []).map(a => `${a} ${nameOf(a)}`)].join(' ');
    // What the server found inside the messages comes on top of what is known here.
    const more = deep.q === quest && words.length ? deep.list.filter(m => on_it(m).some(a => inside.has(a)) && !(g.mail || []).some(x => same(x, m) && x.folder === m.folder)) : [], inner = new Set(deep.q === quest ? deep.list.map(m => `${m.acct} ${m.folder} ${m.uid}`) : []);
    const all = [...(g.mail || []).filter(m => fits(m.subject, m.excerpt, names(m), ...m.files.map(f => f.name)) || inner.has(`${m.acct} ${m.folder} ${m.uid}`)), ...more].filter(m => !member || on_it(m).includes(member)).sort((a, b) => b.date - a.date);
    const mail = joint ? all.filter(m => on_it(m).filter(a => inside.has(a)).length > 1) : all;
    const files = library(g).filter(f => (!member || f.list.some(x => x.by === member)) && (!words.length || f.list.some(x => fits(x.name, x.by ? `${x.by} ${nameOf(x.by)}` : 'you', x.mail?.subject || ''))));
    const days_ = dates.filter(x => (!member || x.who.includes(member)) && fits(x.title, x.text, x.sort, ...x.who.map(a => `${a} ${nameOf(a)}`))), found = g.members.filter(p => fits(p.addr, p.name || nameOf(p.addr)));
    counts.mail.textContent = all.length || '';
    counts.files.textContent = files.length || '';
    counts.dates.textContent = DATES.within(days_, 'next').length || '';
    if (counts.people) counts.people.textContent = found.length || '';
    if (tab === 'people' && g.id) {
      if (!part.children.length) web(part, g);
      return maps.get(g.id)?.seek?.(words.length ? new Set(found.map(p => p.addr)) : null);
    }
    part.replaceChildren();
    if (tab === 'mail') {
      part.append(...mail.slice(0, 300).map(m => line(mail_row(m))));
      if (deep.busy) part.append(el('p', 'small more', 'Looking inside the messages.'));
      else if (deep.bad) part.append(el('p', 'small more', 'The mailbox could not be searched just now. Only the first lines of each message were looked at.'));
      if (!mail.length && !deep.busy) part.append(el('p', 'empty', wait ? 'Looking for their mail.' : words.length ? 'No mail of this group with these words.' : joint ? 'No mail with two or more of them. Press “Any member” for mail with one of them.' : 'No mail with them in the inbox or in Sent.'));
    } else if (tab === 'dates') DATES.show(part, g, days_, span, words.length, wait);
    else {
      for (const f of files) part.append(shelf(g, f));
      if (!files.length) part.append(el('p', 'empty', wait ? 'Looking for their files.' : words.length ? 'No file of this group with these words.' : 'No files yet. Files in mail with these people appear here by themselves.'));
      Viewer.mark();
    }
  };
  fill_();
  if (typing_) { seek_.focus({ preventScroll: true }); }
}
// ---- Search in a group: subjects, first lines, names and files at once, then the whole text on the server.
let quest = '', span = 'next', deep = { q: '', list: [] }, fill_ = null, later_ = 0, typing_ = false;
const seek_ = Object.assign(el('input', 'seek'), { type: 'search', placeholder: 'Search this group', autocomplete: 'off', spellcheck: false });
seek_.setAttribute('aria-label', 'Search this group');
function ask_for(q) {
  quest = q.trim();
  clearTimeout(later_);
  deep = { q: '', list: [] };
  if (quest.length > 1 && !WEB) { deep.busy = true; later_ = setTimeout(look_inside, 500); }
  fill_?.();
}
async function look_inside() {
  const q = quest, mine_ = deep, got = await Promise.allSettled(view.accounts.map(a => invoke('search', { acct: a.user, words: q.split(/\s+/).filter(Boolean) })));
  if (deep !== mine_) return;
  deep = { q, list: got.flatMap(x => x.status === 'fulfilled' ? x.value : []), bad: got.some(x => x.status === 'rejected') };
  fill_?.();
}
seek_.oninput = () => ask_for(seek_.value);
seek_.onfocus = () => { typing_ = true; };
// Drawing the page again takes the field out for a moment. That is not the person leaving it.
seek_.onblur = () => { if (seek_.isConnected) typing_ = false; };
seek_.onkeydown = e => { if (e.key === 'Escape' && seek_.value) { e.stopPropagation(); seek_.value = ''; ask_for(''); } };
function mail_row(m) {
  const row = m.folder !== 'sent' && view.rows.find(x => same(x, m)), sent = m.folder === 'sent';
  return row || { ...m, folder: sent ? 'sent' : 'inbox', name: sent ? `You to ${m.with.map(a => nameOf(a)).slice(0, 3).join(', ')}` : m.name, addr: sent ? m.acct : m.addr, unread: false };
}
const whose = x => x.by ? nameOf(x.by) : 'you';
// The state of a document, and under it in small letters when it was last saved. The time goes on by itself.
function saved_(box, state, at) {
  if (at !== undefined) box.dataset.at = at || '';
  if (box.dataset.state !== state) { box.dataset.state = state; box.replaceChildren(el('span', '', state), el('time')); delete box.dataset.said; }
  const t = +box.dataset.at, d = Date.now() / 1000 - t, said = !t ? '' : d < 5 ? 'Just now' : d < 60 ? `${Math.floor(d / 5) * 5} s ago` : since(t);
  if (box.dataset.said !== said) { box.dataset.said = said; box.lastChild.textContent = said; }
}
setInterval(() => { for (const b of document.querySelectorAll('.saved_[data-state]')) if (b.offsetParent) saved_(b, b.dataset.state); }, 1000);
const since = s => { const d = Date.now() / 1000 - s; return d < 3600 ? `${Math.max(1, Math.round(d / 60))} min ago` : d < 86400 ? `${Math.round(d / 3600)} h ago` : when(s); };
function shelf(g, f) {
  const top = f.list[0], fresh = g.id && top.at > (g.seen[f.key] || g.made), item = el('div', 'shelf'), row = el('div', 'file-row'), t = el('div'), id = 'file' + f.key, acts = el('span', 'acts_');
  const sort = top.kind || 'File', head = el('div', 'who');
  head.append(el('b', '', top.name));
  if (fresh) head.append(el('span', 'badge', 'New'));
  t.append(head, el('div', 'small', `${f.list.length > 1 ? `Version ${f.list.length}, ` : ''}${top.edited ? 'edited' : top.mail ? 'sent' : 'added'} by ${whose(top)}, ${since(top.at)}`.replace(/^./, c => c.toUpperCase())));
  row.append(el('span', `sheet ${sort.toLowerCase()}`, sort), t, el('span', 'grow'), acts);
  const act = (label, go) => { const b = el('button', 'soft', label); b.setAttribute('aria-label', `${label}: ${top.name}`); b.onclick = async () => { b.disabled = true; try { await go(); } catch (e) { say(String(e), true); } b.disabled = false; }; acts.append(b); };
  const look = () => { if (g.id && fresh) { g.seen[f.key] = top.at; store(g); } };
  const into = window.openPaper && /\.docx$/i.test(top.name) && (async () => { const d = await contents(top); look(); await openPaper(d, { group: g.id, file: f.key }, top.mail && letter_(top.mail)); });
  // The file opens in the pane on the right, and the list stays. Its name does the same as Read.
  if (Viewer.reads(top.name)) {
    const key = `${g.id || g.title} ${f.key}`, go = () => show_file(top, look, into, key, g.id && [['New version…', () => choose(f)]]);
    act('Read', go);
    row.dataset.file = key;
    t.classList.add('opens'); t.title = 'Read';
    row.onclick = e => { if (!e.target.closest('button')) go(); };
  }
  if (into) act('Edit', into);
  act('Save', async () => { await fetch_file(top); look(); });
  if (g.id) act('New version', () => choose(f));
  if (f.list.length > 1) {
    const b = el('button', 'toggle old', 'Versions');
    b.setAttribute('aria-expanded', unfolded.has(id));
    b.onclick = () => { unfolded.has(id) ? unfolded.delete(id) : unfolded.add(id); draw(); };
    row.append(b);
  }
  item.append(row);
  if (unfolded.has(id)) f.list.slice(1).forEach((x, i) => {
    const o = el('div', 'older'), b = el('button', 'plain', 'Save');
    b.onclick = () => fetch_file(x).catch(e => say(String(e), true));
    o.append(el('span', '', `Version ${f.list.length - 1 - i}`), el('span', 'nm', x.name), el('span', 'small', `${whose(x)}, ${when(x.at)}`));
    if (Viewer.reads(x.name)) { const r = el('button', 'plain', 'Read'); r.onclick = () => show_file(x); o.append(r); }
    o.append(b);
    item.append(o);
  });
  return item;
}
function show_file(x, look, into, key, more) {
  const got = contents(x), data = got.then(d => d.data);
  data.then(() => look?.(), () => {});
  return Viewer.open({ name: x.name, data }, async () => invoke('put_file', await got), into, key, more);
}
// The bytes of a version, from the message it came with or from this app.
async function contents(x) {
  if (!x.mail) { const d = await invoke('paper_load', { kind: 'files', id: x.id }); return { name: x.name, data: d.data }; }
  const { acct, uid, folder } = x.mail, got = await invoke('open_message', { acct, uid, folder, whole: true }), i = got.message.files.findIndex(f => f.name === x.name);
  view = got.view;
  if (i < 0) throw `${x.name} is no longer in that message.`;
  const p = await invoke('file', { acct, uid, folder, index: i });
  return { name: x.name, data: p.data };
}
async function fetch_file(x) {
  const d = await contents(x);
  say(`Saved in Downloads as ${await invoke('put_file', d)}.`);
}
// Adds a file from this computer, as a new version when it belongs to one that is there.
let into = null;
function choose(f) { into = { g: group, f }; $('g-pick').click(); }
$('g-pick').onchange = async () => {
  const [file] = $('g-pick').files, { g, f } = into;
  $('g-pick').value = '';
  if (!file) return;
  if (file.size > 60e6) return say(`${file.name} is larger than 60 MB.`, true);
  const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
  let name = file.name;
  // Another name for the same paper: it takes the name of that paper and keeps its own ending.
  if (f && stem(name) !== f.key) name = f.list[0].name.replace(/\.[^.]*$/, '') + (name.match(/\.[^.]*$/) || [''])[0];
  await add_version(g, name, url.slice(url.indexOf(',') + 1));
  tab = 'files';
  draw();
  say(`${name} is in ${g.title}. Only you can see it, nothing was sent.`);
};
const SORTS = { pdf: 'PDF', doc: 'Word', docx: 'Word', xls: 'Sheet', xlsx: 'Sheet', csv: 'Sheet', ppt: 'Slides', pptx: 'Slides', png: 'Image', jpg: 'Image', jpeg: 'Image', svg: 'Image', tif: 'Image', zip: 'Zip', tex: 'LaTeX', bib: 'LaTeX', md: 'Text', txt: 'Text' };
async function add_version(g, name, data, edited) {
  const id = crypto.randomUUID(), at = Math.floor(Date.now() / 1000);
  await invoke('paper_save', { kind: 'files', doc: { id, title: name, changed: at, group: g.id, data } });
  g.files.push({ id, name, kind: SORTS[name.split('.').pop().toLowerCase()] || 'File', at, edited: !!edited });
  g.seen[stem(name)] = at;
  await store(g);
}

// ---- Making and changing a group.
let draft = null;
let nearby = null;
function edit(g = {}, others = null) {
  nearby = others;
  draft = { id: g.id, title: g.title || '', members: [...(g.members || [])] };
  $('g-title').textContent = g.id ? 'Change group' : 'New group';
  $('g-name').value = draft.title;
  $('g-add').value = '';
  $('g-drop').hidden = !g.id;
  roll();
  $('grp').showModal();
  $('g-name').focus();
}
function roll() {
  $('g-people').replaceChildren(...draft.members.map((p, i) => {
    const b = el('button', 'one');
    b.type = 'button';
    b.append(emblem(p.addr), p.name || p.addr, el('span', '', '×'));
    b.title = p.addr;
    b.setAttribute('aria-label', `Take out ${p.name || p.addr}`);
    b.onclick = () => { draft.members.splice(i, 1); roll(); };
    return b;
  }));
  // Whoever is on the same messages is likely in the same project.
  const has = new Set(draft.members.map(p => p.addr)), count = new Map();
  for (const m of view.rows) {
    const all = [m.addr.toLowerCase(), ...(m.with || [])];
    if (all.length < 16 && all.some(a => has.has(a))) for (const a of new Set(all)) if (!has.has(a) && !own(a) && !/no.?reply/.test(a)) count.set(a, (count.get(a) || 0) + 1);
  }
  if (draft.id) for (const o of outside(groups.find(g => g.id === draft.id))) if (!has.has(o.addr)) count.set(o.addr, Math.max(o.n, count.get(o.addr) || 0));
  const near = [...count].sort((a, b) => b[1] - a[1]).slice(0, nearby ? 60 : 8);
  $('g-near').hidden = !near.length;
  $('g-near').replaceChildren(el('span', 'small', 'On the same messages'), ...near.map(([a]) => {
    const b = el('button', 'one');
    b.type = 'button';
    b.append(emblem(a), nameOf(a));
    b.title = a;
    b.onclick = () => { draft.members.push({ addr: a, name: nameOf(a) }); roll(); };
    return b;
  }));
  $('g-save').disabled = !draft.members.length;
}
function put() {
  // A whole address line can be pasted, with the names in it.
  const text = $('g-add').value.trim(), all = recognise(text);
  for (const p of all) if (!draft.members.some(x => x.addr === p.addr)) draft.members.push({ addr: p.addr, name: p.name === p.addr ? nameOf(p.addr) : p.name });
  if (all.length || !text || own(text.toLowerCase())) $('g-add').value = '';
  roll();
  return !$('g-add').value;
}
const hint_add = () => offer($('g-add'), lookup($('g-add').value, draft.members.map(p => p.addr)), p => { draft.members.push({ addr: p.addr, name: p.name }); $('g-add').value = ''; roll(); hint_add(); });
$('g-add').oninput = $('g-add').onfocus = $('g-add').onclick = hint_add;
$('g-add').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); put(); } };
$('g-add').onchange = () => /@/.test($('g-add').value) && put();
$('g-no').onclick = () => $('grp').close();
$('grp').querySelector('form').onsubmit = async e => {
  e.preventDefault();
  if (!put()) return say(`Choose ${$('g-add').value} from the list, or type the whole address.`, true);
  const title = $('g-name').value.trim();
  if (!title || !draft.members.length) return;
  const old = groups.find(g => g.id === draft.id), g = old || { id: crypto.randomUUID(), files: [], seen: {}, made: Math.floor(Date.now() / 1000), mail: null };
  if (!old || old.members.map(p => p.addr).join() !== draft.members.map(p => p.addr).join()) g.synced = 0;
  Object.assign(g, { title, members: draft.members, auto: false });
  $('grp').close();
  await store(g);
  enter(g);
};
$('g-drop').onclick = async () => {
  const g = groups.find(g => g.id === draft.id);
  $('grp').close();
  if (!await ask(`Remove the group ${g.title}?`, 'No mail is deleted. Files that you added only here go with the group.', 'Remove')) return;
  try { await invoke('paper_drop', { kind: 'groups', id: g.id }); } catch (e) { return say(String(e), true); }
  groups = groups.filter(x => x !== g);
  // It must not come back by itself.
  book.gone = [...(book.gone || []), g.members.map(p => p.addr)];
  await keep_book();
  group = null;
  draw();
};
$('g-new').onclick = () => edit();
$('g-edit').onclick = () => edit(group);
$('g-write').onclick = () => write({ to: (member ? [member] : group.members.map(p => p.addr)).join(', ') });
$('g-back').onclick = async () => { const back = came_; group = came_ = null; if (!back) return draw(); await go(back.page); group = back.group; read(back.m); };
