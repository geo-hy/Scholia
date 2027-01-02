// The supplement beside a paper is this same page in a frame. It talks to the app through the window around it.
const BESIDE_ID = new URLSearchParams(location.search).get('beside');
const TAURI = BESIDE_ID ? parent.__TAURI__ : window.__TAURI__;
const { invoke } = TAURI.core, { listen } = TAURI.event;
const $ = id => document.getElementById(id);
let view = { accounts: [], rows: [], removed: [], events: [], drafts: [], known: [], unread: 0 }, page = 'inbox', open = null, busy = false, again = false, timer, only = null, adding = false, note = null;
// A message is known by its account and its number there.
const same = (a, b) => a.uid === b.uid && a.acct === b.acct;
const mine = x => !only || x.acct === only;
const KINDS = { people: 'People', research: 'Research', codes: 'Codes', travel: 'Travel', transfers: 'Transfers', bills: 'Bills and plans', parcels: 'Parcels', security: 'Security', home: 'Home', other: 'Other' };
// Line drawings on a 20 by 20 grid.
const ICONS = {
  download: 'M10 3.500v9M6.200 8.900l3.800 3.800 3.800-3.800M4 16.200h12',
  insert: 'M10 4v12M4 10h12',
  folder: 'M3 6a1.200 1.200 0 0 1 1.200-1.200h3.600l1.700 1.800h6.300A1.200 1.200 0 0 1 17 7.800v6.400a1.200 1.200 0 0 1-1.200 1.200H4.200A1.200 1.200 0 0 1 3 14.200z',
  accounts: 'M4 6h7M15 6h1M4 14h1M9 14h7M13 4v4M7 12v4',
  tuck: 'M10 3.500v9M6 8.800l4 4 4-4M5 16.300h10',
  fold: 'M12 5.500 7.500 10l4.500 4.500',
  search: 'M13.500 8.700a4.800 4.800 0 1 1-9.600 0 4.800 4.800 0 0 1 9.600 0M12.200 12.200 16.300 16.300',
  inbox: 'M3 11.5 5.2 4.8A1.2 1.2 0 0 1 6.3 4h7.4a1.2 1.2 0 0 1 1.1.8L17 11.5V15a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 15zM3 11.5h4l1 2h4l1-2h4',
  people: 'M10.2 7a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 0 1 5.4 0M2.8 16c.2-3 2-4.7 4.7-4.7s4.500 1.700 4.700 4.700M12.600 4.600a2.500 2.500 0 0 1 0 4.800M14.300 11.700c1.700.6 2.700 2.100 2.900 4.300',
  research: 'M8 3.500h4M8.800 3.500v4.700L4.300 15a1 1 0 0 0 .9 1.500h9.600a1 1 0 0 0 .9-1.500l-4.500-6.800V3.500M6.500 12.200h7',
  travel: 'M17 3 9 11M17 3l-5 14-3-6-6-3z',
  transfers: 'M3.500 7h12.500M13 4l3 3-3 3M16.500 13H4M7 10l-3 3 3 3',
  bills: 'M5 3h10v14l-2.500-1.500L10 17l-2.500-1.500L5 17zM7.800 7h4.400M7.800 10.500h4.400',
  codes: 'M10.200 9.800 16.500 3.500M13.600 6.400l2.300 2.300M11.300 13a3.900 3.900 0 1 1-7.800 0 3.900 3.900 0 0 1 7.800 0z',
  parcels: 'M10 2.800 16.500 6.200v7.600L10 17.200l-6.500-3.400V6.200zM3.500 6.200 10 9.700l6.500-3.500M10 9.700v7.500',
  security: 'M10 2.800 16 5v4.500c0 3.700-2.400 6.300-6 7.700-3.600-1.400-6-4-6-7.700V5zM7.500 9.800l1.900 1.900 3.300-3.500',
  home: 'M3 9.500 10 3.500l7 6M5 8v8.500h10V8M8.300 16.500v-4.700h3.400v4.700',
  other: 'M4.500 4h4v4h-4zM11.500 4h4v4h-4zM4.500 12h4v4h-4zM11.500 12h4v4h-4z',
  calendar: 'M4.200 4.500h11.600A1.200 1.200 0 0 1 17 5.700v9.600a1.200 1.200 0 0 1-1.200 1.200H4.200A1.200 1.200 0 0 1 3 15.300V5.700a1.200 1.200 0 0 1 1.200-1.200M3 8.500h14M6.800 2.800v3M13.200 2.800v3',
  drafts: 'M4 16l.8-3.300 8.700-8.700 2.500 2.500-8.700 8.700zM11.800 5.700l2.500 2.500',
  sent: 'M3 4l14 6-14 6 2-6zM5 10h6',
  flag: 'M5 17V3.500M5 4.200c3-1.700 5.500 1.700 10 0v7c-4.500 1.700-7-1.700-10 0',
  bell: 'M10 3a4.600 4.600 0 0 0-4.600 4.600c0 3.600-1.400 4.700-1.900 5.400h13c-.5-.7-1.900-1.800-1.900-5.400A4.600 4.600 0 0 0 10 3zM8.300 15.600a1.800 1.800 0 0 0 3.400 0',
  clip: 'M15.500 9.300l-5.600 5.600a3.300 3.300 0 0 1-4.700-4.700l6-6a2.200 2.200 0 0 1 3.100 3.100l-5.900 5.900a1.100 1.100 0 0 1-1.600-1.600l5.200-5.200',
  aside: 'M3.500 4h13v3.500h-13zM4.500 7.500V16h11V7.500M8 10.500h4',
  groups: 'M9 6.500a2.300 2.300 0 1 1-4.600 0 2.300 2.300 0 0 1 4.600 0M15.600 6.500a2.300 2.300 0 1 1-4.600 0 2.300 2.300 0 0 1 4.600 0M2.500 15.500c.2-3 1.800-4.500 4.200-4.500 1.500 0 2.700.6 3.300 1.700.6-1.100 1.800-1.700 3.300-1.700 2.400 0 4 1.500 4.200 4.500M10 12.700v3',
  contacts: 'M5.500 3h9A1.500 1.500 0 0 1 16 4.500v11a1.500 1.500 0 0 1-1.500 1.500h-9zM5.500 3v14M3.500 6.500h2M3.500 10h2M3.500 13.500h2M12.500 8a1.700 1.700 0 1 1-3.400 0 1.700 1.700 0 0 1 3.400 0M8 13.500c.2-1.800 1.200-2.700 2.800-2.700s2.600.9 2.800 2.700',
  more: 'M5 10h.01M10 10h.01M15 10h.01',
  'a-left': 'M3.500 3v14M6.500 5.500h10v3h-10zM6.500 11.500h6v3h-6z',
  'a-center': 'M10 3v2.500M10 8.500v3M10 14.500V17M5 5.500h10v3H5zM7 11.500h6v3H7z',
  'a-right': 'M16.500 3v14M3.500 5.500h10v3h-10zM7.500 11.500h6v3h-6z',
  'a-top': 'M3 3.500h14M5.500 6.500h3v10h-3zM11.500 6.500h3v6h-3z',
  'a-middle': 'M3 10h2.500M8.500 10h3M14.500 10H17M5.500 5h3v10h-3zM11.500 7h3v6h-3z',
  'a-bottom': 'M3 16.500h14M5.500 3.500h3v10h-3zM11.500 7.500h3v6h-3z',
  'a-across': 'M3.500 3.500v13M16.500 3.500v13M8 6h4v8H8z',
  'a-down': 'M3.500 3.500h13M3.500 16.500h13M6 8h8v4H6z',
  's-w': 'M3.500 5v10M16.500 5v10M5.500 10h9M7.500 8l-2 2 2 2M12.500 8l2 2-2 2',
  's-h': 'M5 3.500h10M5 16.500h10M10 5.500v9M8 7.500l2-2 2 2M8 12.500l2 2 2-2',
  's-both': 'M3.500 3.500h7v5h-7zM9.500 11.500h7v5h-7z',
  't-left': 'M4 4v4h4M4.300 8A6.300 6.300 0 1 1 4 12',
  't-right': 'M16 4v4h-4M15.700 8A6.300 6.300 0 1 0 16 12',
  't-h': 'M10 3v2M10 7.300v2M10 11.500v2M10 15.500v1.500M7.500 5.500v9H2.500zM12.500 5.500v9h5z',
  't-v': 'M3 10h2M7.300 10h2M11.500 10h2M15.500 10H17M5.500 7.500h9V2.500zM5.500 12.500h9v5z',
  't-shape': 'M3 5.500h8v5H3zM12.500 9.500a4 4 0 0 1 0 6M14.500 16.500l-2.200-.9.900-2.200',
  'o-front': 'M3.500 3.500h8v8h-8zM14 8.500h2.500v8h-8V14',
  'o-back': 'M8.500 8.500h8v8h-8zM11.500 6V3.500h-8v8H6',
  'o-up': 'M4 16.500h12M10 13V4M6.500 7.500 10 4l3.500 3.500',
  'o-down': 'M4 3.500h12M10 7v9M6.500 12.500 10 16l3.500-3.500',
  'd-cut': 'M6.500 13a2 2 0 1 1-.01 0M13.500 13a2 2 0 1 1-.01 0M7.500 13.200 13.500 3.500M12.500 13.200 6.500 3.500',
  'd-copy': 'M7 7h9.500v9.500H7zM13 4.500V3.500H3.500V13h1',
  'd-paste': 'M7.500 4.500h-3v12h11v-12h-3M7.500 3h5v3h-5zM7.500 10h5M7.500 13h5',
  'd-write': 'M4 16l.8-3.200L13 4.500l2.500 2.500-8.300 8.200zM11.500 6l2.500 2.500',
  'd-flat': 'M3 4h14v12H3zM6 13l3-4 2.5 3 1.5-2 2 3M13 7.5h.01',
  'd-photo': 'M7 7h10v10H7zM4 13V4h9M9 15l2-3 2 2 1-1 1.5 2',
  'd-parts': 'M3 3h6v6H3zM14.5 11a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 9l3-6 3 6zM3 12h6v5H3z',
  'd-swap': 'M3 4h14v12H3zM3 14l4-4 3 3 3-4 4 5',
  'd-look': 'M4.500 3.500h11v4h-11zM10 7.500v3M8.500 10.500h3v6h-3z',
  'd-use': 'M4.500 3.500h11v4h-11zM10 7.500v3M8.500 10.500h3v6h-3z',
  'd-group': 'M3 3h3M3 3v3M17 3h-3M17 3v3M3 17h3M3 17v-3M17 17h-3M17 17v-3M6 6h5v5H6zM9.500 13.500h4.500V9',
  'd-all': 'M3.500 3.500h3M8.500 3.500h3M13.500 3.500h3v3M16.500 8.500v3M16.500 13.500v3h-3M11.500 16.500h-3M6.500 16.500h-3v-3M3.500 11.500v-3M3.500 6.500v-3M7 7h6v6H7z',
  'o-twin': 'M7 7h9.500v9.500H7zM13 4.500V3.500H3.500V13h1',
  'o-drop': 'M4 6h12M8 6V4h4v2M5.500 6l.8 10.500h7.400L14.500 6',
  figure: 'M3.500 4h6v5h-6zM13.500 11.200a2.600 2.600 0 1 0 .001 0M9.500 6.500h4v4.700',
  papers: 'M5.500 3h6l3.500 3.500V17h-9.500zM11.500 3v3.500H15M7.800 10h4.600M7.800 13h4.600',
  junk: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M5.100 5.100l9.800 9.800',
  glow: 'M12.200 3.800l4 4-6.700 6.700H6.300l-1-1v-2.800zM9.500 6.500l4 4M3.500 17h13',
  polish: 'M8.500 3.500c.6 3.700 1.800 4.900 5.500 5.500-3.700.6-4.900 1.800-5.500 5.500-.6-3.700-1.800-4.900-5.500-5.500 3.700-.6 4.900-1.800 5.500-5.500zM15 12.500c.3 1.700.8 2.200 2.500 2.500-1.700.3-2.200.8-2.500 2.500-.3-1.700-.8-2.200-2.500-2.500 1.700-.3 2.200-.8 2.500-2.500z',
  keys: 'M3.500 5.500h13a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM5.500 8.500h.01M8.500 8.500h.01M11.500 8.500h.01M14.500 8.500h.01M7 11.500h6',
  align: 'M3.500 5h13M3.500 8.500h13M3.500 12h13M3.500 15.500h13',
  list: 'M7.500 5.500h9M7.500 10h9M7.500 14.500h9M4 5.500h.01M4 10h.01M4 14.500h.01',
  figure: 'M3.500 4.500h13v11h-13zM3.500 13l3.700-3.700 3 3 2.300-2.300 4 4M12.800 7.700h.01',
  table: 'M3.500 4.500h13v11h-13zM3.500 8.200h13M3.500 11.900h13M8 4.500v11M12.300 4.500v11',
  brush: 'M4 3.500h10v4H4zM14 5.500h2.500v4.500H9.500v2.500M8 12.500h3v5H8z',
  equation: 'M15 4.500H6l5 5.500-5 5.500h9',
  name: 'M8.700 11.300a2.900 2.900 0 0 0 4.100 0l2.300-2.300A2.900 2.900 0 0 0 11 4.900l-.9.900M11.300 8.700a2.900 2.900 0 0 0-4.100 0L4.900 11A2.900 2.900 0 0 0 9 15.100l.9-.9',
  font: 'M2.500 15.500 7 4.500l4.500 11M4 12h6M17.500 9v6.500M17.500 12.200a2.500 3.200 0 1 1-5 0 2.500 3.200 0 1 1 5 0',
  cite: 'M4 13.500V10c0-2.500 1.200-4 3.500-4.500M4 10h3.500v3.500H4zM11.500 13.500V10c0-2.500 1.200-4 3.500-4.500M11.500 10H15v3.500h-3.500z',
  comment: 'M3.500 4.500h13v9H9l-3.500 3v-3h-2z',
  page: 'M5.500 3h9v14h-9zM3 10h14',
  removed: 'M4 5.500h12M8 5.500v-2h4v2M5.500 5.500l.7 11h7.600l.7-11M8.500 8.500v5M11.500 8.500v5',
};
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', g = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  g.setAttribute('viewBox', '0 0 20 20');
  g.setAttribute('class', 'icon');
  g.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', ICONS[name]);
  g.append(p);
  return g;
}
document.querySelectorAll('#mid > button[data-go], #folders > button, #top > [data-go]').forEach(b => b.prepend(icon(b.dataset.go)));
$('p-brush').append(icon('brush'));
document.querySelectorAll('#p-bar [data-icon]').forEach(b => { b.setAttribute('aria-label', b.textContent); b.replaceChildren(icon(b.dataset.icon), el('span', 'w', b.textContent)); });
const NAMES = { inbox: 'Inbox', search: 'Search', aside: 'Set aside', papers: window.SCHOLIA_WEB ? 'Papers' : 'Write & Draw', bin: 'Trash', groups: 'Network', contacts: 'Contacts', calendar: 'Calendar', drafts: 'Drafts', sent: 'Sent', junk: 'Junk', removed: 'Recently removed', accounts: 'Settings' };
const unfolded = new Set();
const letter = $('r-body').attachShadow({ mode: 'open' });

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (tag === 'button') e.type = 'button';
  return e;
}
function say(text, bad) {
  clearTimeout(timer);
  $('status').hidden = !text;
  $('status').textContent = text || '';
  $('status').classList.toggle('bad', !!bad);
  if (text) timer = setTimeout(say, bad ? 12000 : 4000);
}
function when(s) {
  if (!(s > 0)) return '—';
  const d = new Date(s * 1000), n = new Date();
  if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit', hour12: false });
  return d.toLocaleDateString(LOC(), d.getFullYear() === n.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' });
}
// A short name for a mailbox: Gmail, EDU and so on, with a number when there are several of one sort.
const HOSTS = { 'gmail.com': 'Gmail', 'googlemail.com': 'Gmail', 'outlook.com': 'Outlook', 'hotmail.com': 'Outlook', 'live.com': 'Outlook', 'icloud.com': 'iCloud', 'me.com': 'iCloud', 'qq.com': 'QQ', 'foxmail.com': 'QQ', '163.com': '163', '126.com': '126', 'yahoo.com': 'Yahoo' };
// Universities whose addresses do not say "edu" or "ac".
const SCHOOLS = /(^|\.)(edu|ac)(\.|$)|univ|^uni-|\.uni-|college|(^|\.)(yorku|utoronto|ubc|mcgill|ualberta|uwaterloo|mcmaster|queensu|uottawa|ucalgary|sfu|uvic|dal|umanitoba|usask|uwo|carleton|concordia|ulaval|umontreal|torontomu|uoguelph|ethz|epfl|kth|lu|uu|tudelft|wur|ku|dtu|uio|uib|helsinki|tum|kit)\.(ca|ch|se|nl|dk|no|fi|de)$/;
function sort(user) {
  const host = user.split('@')[1].toLowerCase();
  return HOSTS[host] || (SCHOOLS.test(host) ? 'EDU' : host.split('.').at(-2).replace(/^./, c => c.toUpperCase()));
}
function box(user) {
  const s = sort(user), all = view.accounts.filter(a => sort(a.user) === s);
  return all.length > 1 ? `${s} ${all.findIndex(a => a.user === user) + 1}` : s;
}
const short = user => user.split('@')[0];
// The part before the @: of the other address when there is one, else of the address itself.
const called = a => WEB ? a.name : short(a.alias || a.user);
function mailbox(user) {
  const t = el('span', 'acct', box(user));
  t.title = user;
  return t;
}
const tag = m => view.accounts.length < 2 || only ? [] : [mailbox(m.acct)];
// Everybody has a small logo. Companies and lists have a letter in a square instead.
function face(m) {
  // Journals, offices and other senders that are not a person have a square, people a circle.
  const office = m.kind === 'research' && (ROBOT.test(m.addr || '') || /\b(journals?|press|publish\w*|editor\w*|office|society|union|associat\w*|conference|institut\w*|universit\w*|college|library|foundation|council|team|submissions?|elsevier|springer|wiley|nature|science|copernicus|agu|egu|arxiv|researchgate|scholar|zotero|orcid|overleaf|github)\b|期刊|编辑部|出版社|学会/i.test(m.name));
  if (!office && (!m.kind || m.kind === 'people' || m.kind === 'research' || m.place === 'reply')) return emblem(m.addr || m.name, m.name !== m.addr && !m.name.startsWith('You to ') ? m.name : '');
  const first = [...m.name.replace(/[^\p{L}\p{N}]/gu, '')][0] || '?';
  let n = 0;
  for (const c of (m.addr || m.name).toLowerCase()) n = (n * 31 + c.codePointAt(0)) >>> 0;
  const f = el('span', 'face firm', first.toUpperCase());
  f.setAttribute('aria-hidden', 'true');
  return f;
}
// What comes with a message: kinds of files, and an invitation.
function marks(m) {
  const list = [...new Set((m.files || []).map(f => f.kind))], out = list.slice(0, 2).map(k => { const c = el('span', 'mark-file'); c.append(icon('clip'), k); return c; });
  if (list.length > 2) out.push(el('span', 'mark-file', `+${list.length - 2}`));
  if (m.cc) { const c = el('span', 'mark-file', 'Cc'); c.title = 'You only got a copy'; out.unshift(c); }
  if (m.invite) { const c = el('span', 'mark-file invite'); c.append(icon('calendar'), 'Invite'); out.push(c); }
  return out;
}
function row(m) {
  const b = el('button', 'row' + (m.unread ? ' new' : '')), left = el('div'), who = el('div', 'who');
  left.style.minWidth = 0;
  who.append(el('b', '', m.name), ...tag(m), ...marks(m));
  left.append(who, el('div', 'what', m.subject));
  b.append(el('span', 'dot'), face(m), left, el('div', 'text', m.excerpt), el('div', 'when', when(m.date)));
  if (m.unread) b.setAttribute('aria-label', `Unread. ${m.name}. ${m.subject}`);
  b.onclick = e => e.target === who.firstChild || e.target.closest('.face') ? person(who, m.addr, m.name) : read(m);
  who.firstChild.title = 'Person and groups';
  const item = el('div', 'item');
  item.append(b, tools(m));
  if (!m.folder && passing(m.kind) && m.place !== 'reply') item.oncontextmenu = e => read_menu(e, b, [m], 'Mark as read');
  return item;
}
// Mail of the other groups is often clear from its subject. A right click has it read without opening it.
const passing = k => k in KINDS && k !== 'people' && k !== 'research';
function read_menu(e, from, list, name) {
  e.preventDefault();
  const fresh = list.filter(m => m.unread);
  menu(from, '', [fresh.length ? ['read', name] : 'No unread mail here.'], '', async () => {
    try {
      for (const a of new Set(fresh.map(m => m.acct))) view = await invoke('set_read', { acct: a, uids: fresh.filter(m => m.acct === a).map(m => m.uid) });
    } catch (x) { say(String(x), true); }
    draw();
  });
  place_at($('menu'), new DOMRect(e.clientX, e.clientY, 1, 1));
}
// What can be done with a message, on its row and in the open message.
// Where the pane is narrow, all but the answers go into one menu.
function more_tools() {
  const b = el('button', 'soft dots only_', ''), find_ = q => $('r-tools').querySelector(q);
  b.append(icon('more'));
  b.setAttribute('aria-label', 'More'); b.title = 'More'; b.setAttribute('aria-haspopup', 'menu');
  b.onclick = () => {
    const m = open, all = [...$('r-tools').querySelectorAll('.fold_')], now_ = m.rule === 'hide' ? 'hide' : m.chosen || 'auto';
    menu(b, '', [...all.map((x, i) => [String(i), x.dataset.name || x.textContent]), ...(find_('.pickone') ? [['move', 'Move…', `All mail from ${m.name}`]] : [])], '', k => k === 'move' ? setTimeout(() => menu(b, `All mail from ${m.name}`, [...Object.entries(KINDS), null, ['hide', 'Set aside'], ['auto', 'Sort automatically']], now_, to => move(m, to))) : all[k].click());
  };
  return b;
}
function tools(m) {
  const box = el('div', 'tools');
  if (m.place === 'reply' || m.settled) {
    const b = el('button', 'soft', m.settled ? 'Needs a reply' : 'Mark as read');
    b.classList.add('fold_');
    b.onclick = () => settle(m, !m.settled);
    if (!m.settled || open) box.append(b);
  }
  const now = m.rule === 'hide' ? 'hide' : m.chosen || 'auto', s = el('button', 'pickone', 'Move');
  s.setAttribute('aria-label', `Move mail from ${m.name}`);
  s.setAttribute('aria-haspopup', 'menu');
  s.onclick = () => menu(s, `All mail from ${m.name}`, [...Object.entries(KINDS), null, ['hide', 'Set aside'], ['auto', 'Sort automatically']], now, to => move(m, to));
  const f = el('button', 'flag fold_'), pair = el('div', 'pair-of');
  f.append(icon('flag'));
  f.setAttribute('aria-pressed', !!m.flagged);
  f.setAttribute('aria-label', `Flag ${m.subject}`);
  f.title = f.dataset.name = m.flagged ? 'Remove the flag' : 'Flag';
  f.onclick = async () => {
    f.disabled = true;
    try {
      view = await invoke('set_flag', { acct: m.acct, uid: m.uid, on: !m.flagged });
      m.flagged = !m.flagged;
      if (open === m) f.replaceWith(tools(m).querySelector('.flag'));
    } catch (e) { say(String(e), true); }
    f.disabled = false;
    draw();
  };
  pair.append(s, f);
  box.append(pair);
  return box;
}
// A short list of choices under a button. The system's own list would use another font.
// Puts a small window beside what was pressed, always as a whole inside the window. It stays so when it grows, or when the window gets smaller.
// `way` is where it goes when there is room: 'below' or 'right'.
let placed_ = null;
const room_ = new ResizeObserver(() => put_()), edge_ = el('div', 'edge__');
document.body.append(edge_);
function place_at(box, at, way = 'below') {
  placed_ = { box, way, at, rect: at.getBoundingClientRect ? at.getBoundingClientRect() : at };
  room_.disconnect();
  room_.observe(box);
  put_();
}
function put_() {
  if (!placed_) return;
  const { box, way, at } = placed_;
  if (!box.isConnected || box.popover && !box.matches(':popover-open')) { placed_ = null; return room_.disconnect(); }
  // What was pressed may have moved with the window, or been drawn anew.
  if (at.isConnected && at.getClientRects().length) placed_.rect = at.getBoundingClientRect();
  const r = placed_.rect, W = edge_.offsetWidth, H = edge_.offsetHeight, G = 8;
  box.style.maxWidth = `${W - 2 * G}px`;
  box.style.maxHeight = `${H - 2 * G}px`;
  const w = box.offsetWidth, h = box.offsetHeight;
  let x = r.left, y = r.bottom + 4;
  if (way === 'right') { x = r.right + 10 + w <= W - G ? r.right + 10 : r.left - w - 10; y = r.top - 20; } else if (y + h > H - G) y = r.top - 4 - h;
  box.style.left = `${Math.max(G, Math.min(x, W - G - w))}px`;
  box.style.top = `${Math.max(G, Math.min(y, H - G - h))}px`;
}
addEventListener('resize', put_);
// A menu that opens while a mouse button is down, as with a right click, must not be closed by letting go: the engine takes that for a press beside it. Such a menu is closed here, by the next press beside it.
let button_down = false, again_ = null;
addEventListener('pointerdown', e => {
  const box = $('menu'), open = box.matches(':popover-open'), inside = box.contains(e.target);
  button_down = e.pointerType !== 'touch';
  // A press on the button of an open menu only closes the menu.
  again_ = open && !inside && placed_?.box === box && placed_.at.contains?.(e.target) ? placed_.at : null;
  if (open && !inside && box.popover === 'manual') box.hidePopover();
}, true);
for (const k of ['pointerup', 'pointercancel', 'dragend']) addEventListener(k, () => { button_down = false; }, true);
addEventListener('keydown', () => { again_ = null; button_down = false; }, true);
addEventListener('blur', e => { const box = $('menu'); if (e.target !== window) return; button_down = false; if (box.popover === 'manual' && box.matches(':popover-open')) box.hidePopover(); });
function menu(from, title, items, now, pick) {
  const box = $('menu'), home = from.closest('dialog') || document.body;
  if (again_ && again_ === from) { again_ = null; return; }
  if (box.matches(':popover-open')) box.hidePopover();
  box.popover = button_down ? 'manual' : 'auto';
  // Over a dialog only what is inside it can be pressed.
  if (box.parentNode !== home) home.append(box);
  box.style.minWidth = '';
  // The place for the tick is only kept where something can be ticked.
  box.classList.toggle('bare_', !items.some(i => i && i[0] === now && typeof i !== 'string'));
  box.replaceChildren(...(title ? [el('p', '', title)] : []), ...items.map(i => {
    if (!i) return el('hr');
    if (typeof i === 'string') return el('p', '', i);
    const b = el('button');
    b.type = 'button';
    if (ICONS[i[0]] || i[0] === 'hide') b.append(icon(i[0] === 'hide' ? 'aside' : i[0]));
    // A fourth part is a color, shown as a small round sample.
    if (i[3]) { const s = el('i', 'dye' + (i[3][0] === '#' ? '' : i[3] === 'add' ? ' add' : ' bare')); if (i[3][0] === '#') s.style.background = i[3]; b.append(s); }
    if (i[2]) { const t = el('span', 'two', i[1]); t.append(el('small', '', i[2])); b.append(t); } else b.append(i[1]);
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', i[0] === now);
    b.onclick = () => { box.hidePopover(); if (i[0] !== now || from.dataset.again) pick(i[0]); };
    return b;
  }));
  box.showPopover();
  place_at(box, from);
  const all = [...box.querySelectorAll('button')];
  (all.find(b => b.getAttribute('aria-checked') === 'true') || all[0])?.focus();
  box.onkeydown = e => {
    e.stopPropagation();
    const n = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (n) { e.preventDefault(); all[(all.indexOf(document.activeElement) + n + all.length) % all.length].focus(); }
    if (e.key === 'Tab' || e.key === 'Escape') { e.preventDefault(); box.hidePopover(); from.focus(); }
  };
}
// The list of a select is drawn by the system, on a Mac in another font. The app shows its own menu instead. With a finger the system's picker stays.
function choices(s) {
  const all = [...s.options], line = o => ['at' + all.indexOf(o), o.text];
  menu(s, '', [...s.children].flatMap(c => c.tagName === 'OPTGROUP' ? [c.label, ...[...c.children].map(line)] : [line(c)]), 'at' + s.selectedIndex, k => {
    s.selectedIndex = +k.slice(2);
    s.focus();
    for (const kind of ['input', 'change']) s.dispatchEvent(new Event(kind, { bubbles: true }));
  });
  const box = $('menu');
  box.style.minWidth = `${s.getBoundingClientRect().width}px`;
  place_at(box, s);
}
let finger_ = false;
let pressed_ = null;
// ---- Nothing may hold on to the pointer or the window.
// When the button comes up where the app does not hear of it, such as over another app, what was being dragged is let go.
let grip_ = null;
const let_go = () => { const x = grip_; grip_ = null; if (x) (x.isConnected ? x : window).dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })); };
addEventListener('pointerdown', e => { grip_ = e.target; }, true);
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { grip_ = null; }, true);
addEventListener('pointermove', e => { if (grip_ && !e.buttons && e.pointerType === 'mouse') let_go(); }, true);
addEventListener('blur', e => { if (e.target === window) let_go(); });
// A press beside a dialog closes it, as Escape does. When something was typed in it, it stays, and shows where the way out is.
let beside_ = null;
const outside_ = e => { const d = e.target; if (d?.tagName !== 'DIALOG' || !d.open) return null; const r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom ? d : null; };
const filled_ = new WeakSet();
addEventListener('input', e => { const d = e.target.closest?.('dialog'); if (d) filled_.add(d); }, true);
addEventListener('close', e => filled_.delete(e.target), true);
addEventListener('mousedown', e => { beside_ = e.button ? null : outside_(e); }, true);
addEventListener('click', e => {
  const d = outside_(e);
  if (!d || d !== beside_) return;
  if (filled_.has(d)) { d.classList.remove('nudge_'); void d.offsetWidth; d.classList.add('nudge_'); return; }
  if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close();
}, true);
addEventListener('pointerdown', e => { finger_ = e.pointerType === 'touch'; }, true);
addEventListener('mousedown', e => {
  const s = e.target.closest?.('select');
  if (!s || s.disabled || e.button || finger_) return;
  e.preventDefault();
  s.focus();
  // It opens when the button is let go, as every other menu: opened earlier, letting go would count as a press beside it. A press on a select whose menu is open only closes that.
  pressed_ = $('menu').matches(':popover-open') && placed_?.at === s ? null : s;
}, true);
addEventListener('click', e => {
  const s = pressed_;
  pressed_ = null;
  if (s && e.target === s) choices(s);
}, true);
addEventListener('keydown', e => {
  if (e.target.tagName !== 'SELECT' || e.metaKey || e.ctrlKey || ![' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  choices(e.target);
}, true);
async function settle(m, yes, quiet) {
  try {
    view = await invoke('set_settled', { acct: m.acct, uid: m.uid, settled: yes, read: yes && !quiet });
    if (!quiet) { close(); say(yes ? 'Moved out of Needs your reply.' : 'Back in Needs your reply.'); }
  } catch (e) { say(String(e), true); }
}
// Asks first, and says how many messages the choice covers.
// With `other` there is a third button, and pressing it gives 'other'.
// A dialog can also be closed in other ways, such as Cmd+W. Whoever waits for an answer gets one then too.
let asking_ = null;
function ask(title, text, yes, other) {
  asking_?.(false);
  $('ask').querySelector('.news_')?.remove();
  $('ask-title').textContent = title;
  $('ask-text').textContent = text;
  $('ask-yes').textContent = yes;
  $('ask-other').hidden = !other;
  $('ask-other').textContent = other || '';
  $('ask').showModal();
  $('ask-no').focus();
  return new Promise(ok => {
    const done = asking_ = v => { if (asking_ === done) asking_ = null; ok(v); };
    $('ask').onclose = () => { if (!$('ask').open) done(false); };
    $('ask-yes').onclick = () => { $('ask').close(); done(true); };
    $('ask-no').onclick = () => { $('ask').close(); done(false); };
    $('ask-other').onclick = () => { $('ask').close(); done('other'); };
    $('ask').oncancel = () => done(false);
  });
}
// Asks for one line of text, such as a name.
function ask_name(title, text, value, yes) {
  $('o-title').textContent = title;
  $('o-label').textContent = text;
  $('o-text').value = value;
  $('o-yes').textContent = yes;
  $('one').showModal();
  $('o-text').select();
  return new Promise(done => {
    $('one').querySelector('form').onsubmit = e => { e.preventDefault(); const v = $('o-text').value.trim(); if (v) { $('one').close(); done(v); } };
    $('o-no').onclick = () => { $('one').close(); done(''); };
    $('one').oncancel = () => done('');
    $('one').onclose = () => { if (!$('one').open) done(''); };
  });
}
// All mail of one sender, in every mailbox: out of sight now and from now on, or back again.
const from_ = addr => view.rows.filter(m => m.addr.toLowerCase() === addr);
const hushed = addr => from_(addr).some(m => m.rule === 'hide');
async function hush(addr, name, on) {
  const l = from_(addr), who = name || nameOf(addr);
  if (on && !await ask(`Move ${l.length > 1 ? `all ${l.length} messages` : 'the message'} from ${who} to Set aside?`, `New mail from ${addr} will go there too. Nothing is deleted from your mailbox. You can put it back from Set aside, under Recently removed.`, 'Move')) return;
  try {
    for (const a of view.accounts) view = await invoke('set_rule', { acct: a.user, addr, rule: on ? 'hide' : null, kind: null });
    draw();
    if (on && open && open.addr.toLowerCase() === addr) close();
    say(on ? `Mail from ${who} goes to Set aside from now on.` : `Mail from ${who} is no longer hidden.`);
  } catch (e) { say(e, true); }
}
async function move(m, to) {
  const n = view.rows.filter(x => x.acct === m.acct && x.addr.toLowerCase() === m.addr.toLowerCase()).length;
  const mail = n > 1 ? `all ${n} messages` : 'the message', name = to === 'hide' ? 'Set aside' : KINDS[to];
  const ok = await (to === 'auto'
    ? ask(`Sort mail from ${m.name} automatically?`, 'Your earlier choice for this sender is forgotten.', 'Sort automatically')
    : ask(`Move ${mail} from ${m.name} to ${name}?`, `New mail from ${m.addr} will go there too. Nothing is deleted from your mailbox.${to === 'hide' ? ' You can put it back from Set aside, under Recently removed.' : ''}`, 'Move'));
  if (!ok) return draw();
  if (m.place === 'reply' && to !== 'auto') await settle(m, true, true);
  // Mail that is set aside needs "show" as well, or the choice of a group would have no effect.
  if (to === 'hide') await rule(m, 'hide');
  else if (to === 'auto') await rule(m, null);
  else await rule(m, m.place === 'aside' || m.rule === 'show' ? 'show' : null, to);
  close();
}
const shown = () => view.rows.filter(m => mine(m) && m.place !== 'aside');
// What a list can be narrowed to.
const SIEVES = { all: ['All', () => true], unread: ['Unread', m => m.unread], flagged: ['Flagged', m => m.flagged], files: ['With files', m => m.files?.length], invites: ['Invitations', m => m.invite] };
let sieve = 'all';
// What is not in the inbox: put there by the app, by the mail service, or by the person.
const AWAY = { aside: 'Set aside', junk: 'Junk', removed: 'Recently removed' };
function sieves() {
  const all = page === 'inbox' || KINDS[page], boxes = view.accounts.length > 1 && (all || ['search', 'aside', 'drafts', 'sent', 'junk', 'removed'].includes(page));
  $('sieves').hidden = !all && !boxes && !AWAY[page];
  $('sieves').replaceChildren(...Object.entries(AWAY[page] ? AWAY : {}).map(([k, name]) => {
    const b = el('button', '', name);
    b.setAttribute('aria-pressed', page === k);
    b.onclick = async () => { await go(k); $('sieves').querySelector('[aria-pressed=true]')?.focus(); };
    return b;
  }), ...Object.entries(all ? SIEVES : {}).map(([k, [name]]) => {
    const b = el('button', '', name);
    b.setAttribute('aria-pressed', sieve === k);
    b.onclick = () => { sieve = k; draw(); $('rows').scrollTop = 0; $('sieves').querySelector('[aria-pressed=true]').focus(); };
    return b;
  }));
  if (!boxes) return;
  // All mailboxes together, or one of them.
  const g = el('div', 'boxes');
  g.setAttribute('role', 'group');
  g.setAttribute('aria-label', 'Mailbox');
  for (const [user, name] of [[null, all ? 'All mailboxes' : 'All'], ...view.accounts.map(a => [a.user, mailbox(a.user).textContent])]) {
    const b = el('button', '', name);
    if (user) b.title = user;
    b.setAttribute('aria-pressed', only === user);
    b.onclick = () => { only = user; draw(); $('rows').scrollTop = 0; };
    g.append(b);
  }
  $('sieves').append(g);
}
function inbox(box) {
  // A flag keeps a message in sight, even one that was set aside.
  const all = (sieve === 'flagged' ? view.rows.filter(mine) : shown()).filter(m => (page === 'inbox' || m.kind === page) && SIEVES[sieve][1](m));
  // Unread mail from people and research stands above everything else, and first in every other part. It moves to its own part once it was read.
  const top = m => sieve !== 'unread' && m.unread && m.place !== 'reply' && (m.kind === 'people' || m.kind === 'research'), copied = m => m.cc && m.kind === 'people', first = l => [...l.filter(m => m.unread), ...l.filter(m => !m.unread)], rest = all.filter(m => m.place !== 'reply' && !top(m));
  const groups = (page === 'inbox' ? [['Unread', all.filter(top)], ['Needs your reply', all.filter(m => m.place === 'reply')], ['Network', rest.filter(copied), 'You are in copy'], ...Object.keys(KINDS).map(k => [KINDS[k], rest.filter(m => !copied(m) && m.kind === k)])] : [['', all]]).map(([n, l, t]) => [n, first(l), t]);
  for (const [name, list, note] of groups) {
    if (!list.length) continue;
    if (name) { const h = el('h2', name === 'Needs your reply' ? 'reply' : '', name); h.append(el('span', '', list.length), ...(note ? [el('small', '', note)] : [])); const k = Object.keys(KINDS).find(k => KINDS[k] === name); if (passing(k)) h.oncontextmenu = e => read_menu(e, h, list, 'Mark all as read'); box.append(h); }
    box.append(...list.map(row));
  }
  if (page === 'inbox') box.prepend(...Assist.note(), ...strays());
  if (!all.length) box.append(el('p', 'empty', busy ? 'Reading your mail.' : { all: 'Nothing needs your attention.', unread: 'No unread mail here.', flagged: 'No flagged mail here. Use the flag beside a message to keep it at hand.', files: 'No mail with files here.', invites: 'No invitations here.' }[sieve]));
}
function kinds() {
  const all = Object.keys(KINDS).filter(k => k === 'people' || k === 'research' || k === page || shown().some(m => m.kind === k)), folded = localStorage.folded === 'yes';
  // One with unread mail stays until it is read.
  const used = folded ? all.filter(k => k === 'people' || k === 'research' || k === page || shown().some(m => m.kind === k && m.unread)) : all;
  $('fold').setAttribute('aria-expanded', !folded);
  $('fold').setAttribute('aria-label', folded ? 'Show all groups' : 'Show only People and Research');
  $('kinds').replaceChildren(...used.map(k => {
    const b = el('button');
    b.append(icon(k), el('em', '', KINDS[k]));
    b.dataset.go = k;
    b.append(el('span', '', shown().filter(m => m.kind === k && m.unread).length || ''));
    b.onclick = () => go(k);
    if (passing(k)) b.oncontextmenu = e => read_menu(e, b, shown().filter(m => m.kind === k), 'Mark all as read');
    return b;
  }));
}
$('fold').onclick = () => { localStorage.folded = localStorage.folded === 'yes' ? 'no' : 'yes'; kinds(); draw(); };
async function go(p) {
  if (p !== 'accounts') ai_back = null;
  if (Figures.doc && await Figures.shut() === false) return;
  if (Papers.doc && await Papers.leave() === false) return;
  page = p;
  sieve = 'all';
  if (p === 'calendar') { centre = true; picked = null; }
  $('rows').scrollTop = 0;
  close();
  if (p === 'bin') Papers.look();
  if (['sent', 'junk', 'removed'].includes(p)) fetchFolder(p === 'removed' ? 'trash' : p);
}
// Mail in the server's own folders, read when the page is opened.
const folders = {}, unread_ = new Set();
async function fetchFolder(f) {
  const got = await Promise.allSettled(view.accounts.map(a => invoke('folder', { acct: a.user, folder: f }).then(l => l.map(m => ({ ...m, acct: a.user, folder: f })))));
  folders[f] = got.flatMap(g => g.status === 'fulfilled' ? g.value : []).sort((a, b) => b.date - a.date);
  const bad = got.find(g => g.status === 'rejected');
  bad ? unread_.add(f) : unread_.delete(f);
  if (bad) say(String(bad.reason), true);
  draw();
  if (f === 'sent') ahead_(f, folders[f]);
}
// The messages most likely to be opened are read ahead of time.
function ahead_(folder, list) {
  for (const a of view.accounts) {
    const uids = list.filter(m => m.acct === a.user).slice(0, folder === 'sent' ? 50 : 15).map(m => m.uid);
    if (uids.length) invoke('preload_from', { acct: a.user, folder, uids }).catch(() => {});
  }
}
// Sent mail is opened often and would otherwise wait for the server, so it is fetched quietly a while after the start.
let sent_at = 0;
async function sent_ahead() {
  if (Date.now() - sent_at < 18e5 || !view.accounts.length) return;
  sent_at = Date.now();
  const got = await Promise.allSettled(view.accounts.map(a => invoke('folder', { acct: a.user, folder: 'sent' }).then(l => l.map(m => ({ ...m, acct: a.user, folder: 'sent' })))));
  if (got.some(g => g.status === 'rejected')) { sent_at = 0; return; }
  folders.sent = got.flatMap(g => g.value).sort((a, b) => b.date - a.date);
  if (page === 'sent' && !open && !note) draw();
  ahead_('sent', folders.sent);
}
// After the computer slept, or when the window comes to the front, the connections are looked after before a message is pressed.
let woke = 0;
addEventListener('focus', () => { if (Date.now() - woke > 15000) { woke = Date.now(); invoke('wake').catch(() => {}); } });
// Mail from the person's own addresses or contacts that the mail service took for junk.
let looked = 0, lost_mail = [];
async function look_in_junk() {
  if (Date.now() - looked < 9e5 || !view.accounts.length) return;
  looked = Date.now();
  const got = await Promise.allSettled(view.accounts.map(a => invoke('folder', { acct: a.user, folder: 'junk' }).then(l => l.map(m => ({ ...m, acct: a.user, folder: 'junk' })))));
  const known = new Set(everybody().map(p => p.addr)), since_ = Date.now() / 1000 - 14 * 86400;
  lost_mail = got.flatMap(g => g.status === 'fulfilled' ? g.value : []).filter(m => m.date > since_ && (own(m.addr) || known.has(m.addr.toLowerCase())));
  if (lost_mail.length && page === 'inbox' && !open && !note) draw();
  ahead_('junk', lost_mail);
}
function strays() {
  const seen = new Set((localStorage.strays || '').split(' '));
  return lost_mail.filter(m => mine(m) && !seen.has(`${m.acct}:${m.uid}`)).slice(0, 3).map(m => {
    const n = el('div', 'note stray'), look = el('button', 'soft', 'Read it'), x = el('button', 'plain', 'Dismiss'), r = el('div', 'links');
    look.onclick = () => read(m);
    x.onclick = () => { localStorage.strays = [...seen, `${m.acct}:${m.uid}`].slice(-200).join(' '); draw(); };
    r.append(look, x);
    n.append(el('span', '', `${mailbox(m.acct).textContent} put “${m.subject}” from ${own(m.addr) ? `your own address ${m.addr}` : m.name} in Junk, which is under Set aside. To stop that, mark it as not spam on the web page of that mailbox.`), r);
    return n;
  });
}
function aside(box) {
  const reasons = new Map();
  for (const m of view.rows.filter(m => mine(m) && m.place === 'aside')) {
    const senders = reasons.get(m.reason) || reasons.set(m.reason, new Map()).get(m.reason);
    const key = m.acct + ' ' + m.addr.toLowerCase();
    (senders.get(key) || senders.set(key, []).get(key)).push(m);
  }
  for (const [reason, senders] of [...reasons].sort((a, b) => b[1].size - a[1].size)) {
    box.append(el('h2', '', reason));
    for (const [addr, list] of [...senders].sort((a, b) => b[1].length - a[1].length)) {
      const g = el('div', 'group'), top = el('div'), t = el('button', 'toggle'), id = reason + addr;
      t.append(el('b', '', list[0].name), ...tag(list[0]), el('span', '', list.length === 1 ? '1 message' : `${list.length} messages`));
      t.title = list[0].addr;
      t.setAttribute('aria-expanded', unfolded.has(id));
      t.onclick = () => { unfolded.has(id) ? unfolded.delete(id) : unfolded.add(id); draw(); };
      const show = el('button', 'soft', list[0].rule === 'hide' ? 'Stop hiding' : 'Always show');
      show.setAttribute('aria-label', `${show.textContent}: ${list[0].name}`);
      show.onclick = () => rule(list[0], list[0].rule === 'hide' ? null : 'show');
      top.append(t, show);
      g.append(top);
      if (unfolded.has(id)) for (const m of list) {
        const b = el('button', 'row');
        b.append(el('div', 'what', m.subject), el('div', 'when', when(m.date)));
        b.onclick = () => read(m);
        g.append(b);
      }
      box.append(g);
    }
  }
  if (!box.children.length) box.append(el('p', 'empty', 'Nothing has been set aside.'));
}
function line(m, label, act) {
  const item = el('div', 'item'), b = el('button', 'row'), left = el('div'), who = el('div', 'who');
  left.style.minWidth = 0;
  who.append(el('b', '', m.name), ...tag(m), ...marks(m));
  left.append(who, el('div', 'what', m.subject));
  b.append(el('span', 'dot'), face(m), left, el('div', 'text', m.excerpt || ''), el('div', 'when', when(m.date)));
  b.onclick = () => read(m);
  const t = el('div', 'tools');
  if (label) { const p = el('button', 'soft', label); p.onclick = act; t.append(p); }
  item.append(b, t);
  return item;
}
function stored(box, f, none) {
  const l = folders[f]?.filter(mine);
  if (l && unread_.has(f)) { const p = el('p', 'empty', l.length ? 'This folder could not be read in every mailbox. ' : 'This folder could not be read. '), b = el('button', 'plain', 'Try again'); b.onclick = () => { b.disabled = true; fetchFolder(f); }; p.append(b); box.append(p); if (!l.length) return; }
  if (!l || !l.length) box.append(el('p', 'empty', l ? none : 'Reading this folder.'));
  else box.append(...l.map(m => line(m)));
}
const sent = box => stored(box, 'sent', 'Nothing has been sent yet.'), junk = box => stored(box, 'junk', 'No junk mail.');
// The last 20 messages the person moved out, then the newest mail in the mailbox's own trash.
async function lay_back(m) { try { view = await invoke('lay_aside', { acct: m.acct, uids: [m.uid], on: false }); draw(); say('The message is back in the inbox.'); } catch (e) { say(String(e), true); } }
function removed(box) {
  const list = view.removed.filter(mine).map(r => [r, view.rows.find(m => same(m, r))]).filter(x => x[1]);
  box.append(el('h2', '', 'Moved out of the inbox by you'));
  if (!list.length) box.append(el('p', 'empty', 'Nothing yet. Mail you move to Set aside is listed here, up to 20 messages.'));
  for (const [r, m] of list) box.append(line(m, 'Put back', () => m.reason === 'You set this message aside' ? lay_back(m) : rule(m, r.rule, r.kind)));
  box.append(el('h2', '', 'Deleted in your mailbox'));
  stored(box, 'trash', 'The trash is empty.');
}
function drafts(box) {
  for (const d of view.drafts.filter(mine)) box.append(((m, item) => { item.querySelector('.row').onclick = () => write(d); return item; })(null, line({ acct: d.acct, name: d.to ? `To ${d.to}` : 'No address yet', subject: d.subject || '(no subject)', excerpt: d.body.slice(0, 240), date: d.saved }, 'Delete', () => discard(d))));
  if (!box.children.length) box.append(el('p', 'empty', 'No drafts. They are kept in this app, not in your mailbox.'));
}
// Five sizes for the whole window. The page is scaled as one, so rows, icons and spaces keep their proportions.
const SIZES = [[.9, 'Small'], [1, 'Standard'], [1.1, 'Comfortable'], [1.22, 'Large'], [1.36, 'Largest']];
function sizes() {
  const box = el('div'), row = el('div', 'sizes');
  row.setAttribute('role', 'radiogroup');
  row.setAttribute('aria-label', 'Text size');
  for (const [z, name] of SIZES) {
    const b = el('button'), a = el('span', 'aa', 'Aa');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(Math.abs((prefs.size || 1) - z) < .01));
    a.style.fontSize = `${Math.round(17 * z * z)}px`;
    b.append(a, name);
    b.onclick = () => set_prefs('set_size', { size: z });
    row.append(b);
  }
  box.append(el('h2', '', 'Text size'), row);
  return box;
}
// English or Chinese, for the words of the app only.
function language() {
  const box = el('div'), row = el('div', 'sizes tongues');
  row.setAttribute('role', 'radiogroup');
  row.setAttribute('aria-label', 'Language');
  for (const [k, name, code] of [['en', 'English', 'en'], ['zh', '中文', 'zh-CN']]) {
    const b = el('button', '', name);
    b.lang = code;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(Tongue.now === k));
    b.onclick = () => { Tongue.set(k); set_prefs('set_language', { zh: k === 'zh' }); };
    row.append(b);
  }
  box.append(el('h2', '', 'Language'), row, el('p', 'small tongue-note', 'Only the words of the app change. Papers and mail stay as they are.'));
  return box;
}
// The icon in the menu bar and the notices about new mail.
function alerts() {
  const box = el('div'), card = el('div', 'manner alerts_'), mac = /Mac/.test(navigator.platform);
  const row = (key, title, text) => {
    const l = el('label', 'switch_'), i = el('input'), t = el('span');
    i.type = 'checkbox';
    i.checked = prefs[key] !== false;
    i.onchange = () => set_prefs('set_alerts', { tray: prefs.tray !== false, notices: prefs.notices !== false, [key]: i.checked });
    t.append(el('b', '', title), el('span', 'small', text));
    l.append(i, t);
    return l;
  };
  card.append(row('tray', mac ? 'Number in the menu bar' : 'Icon near the clock', mac ? 'A small icon with the number of messages to read. Press it for the newest ones.' : 'Shows the number of messages to read. With the icon on, Scholia keeps checking your mail after you close its window.'),
    row('notices', 'Notifications for new mail', `Only for mail that is worth reading, never for mail that is set aside. If none appear, allow Scholia in ${mac ? 'System Settings' : 'the Windows settings'} under Notifications.`));
  box.append(el('h2', '', 'New mail'), card);
  return box;
}
function accounts(box) {
  box.append(sizes(), language(), el('h2', '', 'Mailboxes'));
  for (const a of view.accounts) {
    const r = el('div', 'acc'), t = el('div'), x = el('button', 'soft', 'Remove'), name = el('b');
    name.append(mailbox(a.user), a.user);
    t.append(name, state(a));
    x.setAttribute('aria-label', `Remove ${a.user}`);
    x.onclick = async () => {
      if (!await ask(`Remove ${a.user} from this app?`, 'Your mail stays in the mailbox. This app forgets the password and the events it found there. Your own events, your signature and your choices for senders come back when you add the mailbox again.', 'Remove')) return;
      try { view = await invoke('sign_out', { acct: a.user }); } catch (e) { say(String(e), true); view = await invoke('list'); }
      if (only === a.user) only = null;
      for (const f in folders) delete folders[f];
      if (!view.accounts.length) page = 'inbox';
      draw();
    };
    r.append(t, x);
    const whole = el('div', 'acc-card');
    whole.append(r, manner(a));
    box.append(whole);
  }
  const m = el('div'), b = el('button', 'go', 'Add account');
  m.id = 'more';
  b.onclick = () => { adding = true; draw(); $('user-in').focus(); };
  m.append(b);
  box.append(m, ...(view.accounts.length > 1 ? [sends_from()] : []), alerts(), writing(), ...(WEB ? [] : [helper_(), Assist.settings()]), sharing(), ...(WEB ? [] : [newest()]), el('p', 'rights', `Scholia ${VERSION}. © 2026 Yuan He. Made with Claude (Anthropic). Design review by Antigravity (Google DeepMind).`));
}
function newest() {
  const box = el('div'), card = el('div', 'manner newest_'), b = el('button', next_ ? 'go' : 'soft', next_ ? `Update to ${next_.next}` : 'Check for updates');
  b.type = 'button';
  b.disabled = part_ !== null;
  b.onclick = async () => { if (next_) return update_(); b.disabled = true; await look_new(true); b.disabled = false; };
  card.append(el('span', '', `This is version ${VERSION}.`), b);
  box.append(el('h2', '', 'Updates'), card);
  return box;
}
// The same pages run in a browser for people who open a shared project without the app.
const WEB = !!window.SCHOLIA_WEB;
let VERSION = '';
invoke('version').then(v => { VERSION = String(v || ''); $('ver').textContent = VERSION; $('ver').title = `Version ${VERSION}`; }, () => {});
// ---- A newer version. The app looks for one at the start, every quarter of an hour (watch in main.rs) and when its window comes to the front.
// It says so in a card and at the bottom left, and changes nothing until it is told to.
let next_ = null, part_ = null, looked_new = 0;
async function look_new(asked) {
  if (WEB || part_ !== null) return;
  looked_new = Date.now();
  const was = next_?.next;
  try {
    const v = await invoke('new_version');
    next_ = v?.next ? v : null;
    if (asked && !next_) say('This is the newest version.');
  } catch (e) { if (asked) say(String(e), true); }
  new_line();
  if (page === 'accounts' && next_?.next !== was) draw();
  new_card();
}
// The card comes once for each version, and again a day after "Later". It takes nothing away from what is being written.
function new_card() {
  if (!next_ || part_ !== null) return $('newer')?.remove();
  if ($('newer')?.dataset.v === next_.next) return;
  $('newer')?.remove();
  const [v, at] = (localStorage.later || '').split(' ');
  if (v === next_.next && Date.now() - at < 864e5) return;
  const c = el('div'), news = news_(), list = el('dl', 'news_'), r = el('div', 'links'), no = el('button', 'soft', 'Later'), yes = el('button', 'go', 'Update');
  c.id = 'newer';
  c.dataset.v = next_.next;
  c.setAttribute('role', 'status');
  no.type = yes.type = 'button';
  no.onclick = () => { localStorage.later = `${next_?.next} ${Date.now()}`; c.remove(); };
  yes.onclick = () => update_(true);
  for (const [v, what] of news) list.append(el('dt', '', v), el('dd', '', what));
  if (news.length) { list.tabIndex = 0; list.setAttribute('aria-label', 'What is new'); }
  r.append(el('p', 'small', 'Saves your work, then opens again.'), no, yes);
  c.append(el('b', '', `Scholia ${next_.next} is ready`), ...(news.length ? [list] : []), r);
  document.body.append(c);
}
function new_line() {
  let b = $('new-one');
  if (!next_) return b?.remove();
  if (!b) { b = el('button', ''); b.type = 'button'; b.id = 'new-one'; b.onclick = update_; $('users').before(b); }
  b.disabled = part_ !== null;
  b.replaceChildren(el('b', '', part_ === null ? `Update to ${next_.next}` : part_ < 100 ? `Downloading ${part_}%` : 'Installing'), ...(part_ === null ? [el('span', '', 'A new version is ready')] : []));
}
// What each version since this one brought, newest first. The list comes with the news as one line for each version: its number, a space, its title.
function news_() {
  const num = v => v.split('.').map(Number), after = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  return (next_.what || '').split('\n').map(l => l.match(/^(\d+\.\d+\.\d+) (.+)$/)).filter(m => m && after(m[1], next_.now) && !after(m[1], next_.next)).map(m => [m[1], m[2][0].toUpperCase() + m[2].slice(1)]);
}
async function update_(sure) {
  if (!next_ || part_ !== null) return;
  if (sure !== true) {
    $('newer')?.remove();
    const news = news_(), list = el('dl', 'news_'), answer = ask(`Update Scholia to ${next_.next}?`, 'Your work is saved first. Scholia then closes and opens again by itself. Your mail, papers and settings stay.', 'Update', 'All details');
    for (const [v, what] of news) list.append(el('dt', '', v), el('dd', '', what));
    if (news.length) { list.tabIndex = 0; list.setAttribute('aria-label', 'What is new'); $('ask-text').before(list); }
    const pick = await answer;
    list.remove();
    if (pick === 'other') return invoke('open_link', { url: 'https://github.com/geo-hy/Scholia/blob/main/CHANGELOG.md' }).catch(e => say(String(e), true));
    if (!pick) return;
  }
  // What is open is put away as if another page were opened, so nothing that was written is lost.
  if (note && await keep() === false) return;
  if (Figures.doc && await Figures.shut() === false) return;
  if (Papers.doc && await Papers.leave() === false) return;
  draw();
  part_ = 0;
  new_line();
  new_card();
  try { await invoke('update'); } catch (e) { say(String(e), true); }
  part_ = null;
  new_line();
}
// The app is about to end: what was written in the last seconds is saved first. What cannot be saved is said, and then the person decides.
let ends_ = false;
async function ending_() {
  invoke('end', { ok: null });
  if (ends_) return;
  ends_ = true;
  for (;;) {
    for (let n = 0; sending && n < 200; n++) await new Promise(r => setTimeout(r, 100));
    let why = '';
    try { why = note && await keep() === false && 'The draft could not be saved.' || await Papers.settle() || await Figures.settle(); } catch (e) { why = String(e?.message || e); }
    if (!why) break;
    await invoke('end', { ok: false });
    const yes = await ask('The last changes are not saved', `${why} Without them Scholia closes as it was saved before.`, 'Try again', 'Close anyway');
    if (!yes) { ends_ = false; return; }
    if (yes !== true) break;
  }
  ends_ = false;
  invoke('end', { ok: true });
}
// The name on tracked changes, and where papers are saved.
let prefs = { author: '', folder: '', own: false };
invoke('settings').then(s => { prefs = s; if (page === 'papers') draw(); }, () => {});
async function set_prefs(what, args) {
  try { const was = Papers.me(); prefs = await invoke(what, args); Papers.renamed(was); draw(); if (/_ai$/.test(what)) Assist.renew(); return true; } catch (e) { say(String(e), true); }
}
function writing() {
  const f = el('form', 'manner'), l = el('label', '', 'Your name on tracked changes'), n = el('input'), go = el('button', 'go', 'Save'), d = el('div', 'label'), b = el('button', 'soft', 'Change folder'), u = el('button', 'plain', 'Use the usual folder'), r = el('div', 'links');
  n.value = typed[''] ?? prefs.author;
  n.placeholder = Papers.me();
  n.maxLength = 100;
  go.type = 'submit';
  go.disabled = typed[''] === undefined;
  n.oninput = () => { typed[''] = n.value; go.disabled = false; };
  f.onsubmit = async e => { e.preventDefault(); if (await set_prefs('set_author', { name: n.value })) { delete typed['']; document.activeElement.blur(); draw(); say('Saved.'); } };
  l.append(n);
  b.type = u.type = 'button';
  b.onclick = () => set_prefs('set_folder', { usual: false });
  u.onclick = () => set_prefs('set_folder', { usual: true });
  r.append(b, ...(prefs.own ? [u] : []));
  d.append('Folder for saved papers', el('span', 'path', prefs.folder), el('span', 'small', 'Save in a paper puts a Word copy here. The paper itself always stays in the app as well.'), r);
  f.append(l, go, d);
  const box = el('div');
  box.append(el('h2', '', 'Write & Draw'), f);
  return box;
}
// Polishing in Write, by a model of the person's choice and with their own key. The keys go into the system keychain and are never shown again.
// `ai_back` leads to the paper or message from which the person came here, `ai_pick` is the service that is shown while it has no key yet.
const SERVICES = {
  gemini: ['Gemini', 'Google', 'https://aistudio.google.com/apikey'],
  claude: ['Claude', 'Anthropic', 'https://platform.claude.com/settings/keys'],
  openai: ['OpenAI', 'OpenAI', 'https://platform.openai.com/api-keys'],
  other: ['Other', ''],
};
let ai_typed = {}, ai_busy = false, ai_back = null, ai_says = '', ai_pick = '';
const ai_models = {};
async function back_to() { const f = ai_back; ai_back = null; await f?.(); }
const host_ = u => { try { return new URL(u).host; } catch { return u; } };
function helper_() {
  const f = el('form', 'manner'), box = el('div'), name = ai_pick || prefs.helper || 'gemini', [title, firm, keys] = SERVICES[name], mine = prefs.helpers?.[name], other = name === 'other';
  const pick = (label, l, v, f) => { const x = el('label', '', label), s = el('select'); for (const [k, t] of l) { const o = el('option', '', t); o.value = k; s.append(o); } s.value = v; s.onchange = () => f(s.value); x.append(s); return x; };
  box.id = 'ai-box';
  const which = pick('Service', Object.entries(SERVICES).map(([k, [t]]) => [k, k === 'other' ? 'Other, compatible with OpenAI' : t]), name, k => {
    ai_typed = {};
    if (prefs.helpers?.[k]) { ai_pick = ''; set_prefs('set_ai', { name: k }); } else { ai_pick = k; draw(); }
  });
  which.querySelector('select').id = 'ai-which';
  if (mine) {
    const to = other ? host_(mine.base) : firm, d = el('div', 'label'), r = el('div', 'links'), x = el('button', 'soft', 'Remove the key'), all = ai_models[name];
    x.type = 'button';
    x.onclick = async () => { if (await ask('Remove the key from this computer?', `Refining with it stops until you enter a key again. The key itself goes on working at ${to}.`, 'Remove')) { delete ai_models[name]; ai_pick = ''; await set_prefs('part_ai', { name }); } };
    d.append(`${other ? to : title} is connected`, el('span', 'small', Assist.on() ? `Your key is kept in the system keychain. The text you refine and your new mail are sent to ${to}.` : `Your key is kept in the system keychain. Only the text you refine is sent to ${to}.`), r);
    r.append(x);
    let m;
    if (other && !all?.length) {
      const i = el('input');
      m = el('label', '', 'Model');
      i.value = mine.model;
      i.maxLength = 200;
      i.spellcheck = false;
      i.onchange = () => i.value.trim() ? set_prefs('set_ai', { name, model: i.value.trim() }) : i.value = mine.model;
      m.append(i);
    } else m = pick('Model', [...new Set([mine.model, ...(all || [])])].map(x => [x, x]), mine.model, model => set_prefs('set_ai', { name, model }));
    m.lastChild.id = 'ai-model';
    // The list of models comes from the service, once while the app is open.
    if (!all) { ai_models[name] = []; invoke('ai_models', { name }).then(l => { ai_models[name] = l; if (l.length && page === 'accounts' && $('ai-model') && $('ai-model') !== document.activeElement) draw(); }).catch(() => {}); }
    f.append(which, d, m, pick('Effort', [['low', 'Low: faster, uses less credit'], ['medium', 'Medium: thinks longer']], prefs.effort, effort => set_prefs('set_ai', { name, effort })));
  } else {
    const go = el('button', 'go', ai_busy ? 'Checking…' : 'Connect'), ready = () => !ai_busy && (other ? ai_typed.base?.trim() && ai_typed.model?.trim() : ai_typed.key?.trim());
    const field = (id, label, k, hint) => {
      const l = el('label', '', label), i = el('input');
      i.id = id;
      i.autocomplete = 'off';
      i.spellcheck = false;
      i.maxLength = 500;
      i.value = ai_typed[k] || '';
      if (hint) i.placeholder = hint;
      if (k === 'key') i.type = 'password';
      i.oninput = () => { ai_typed[k] = i.value; go.disabled = !ready(); };
      l.append(i);
      return l;
    };
    go.type = 'submit';
    go.disabled = !ready();
    f.onsubmit = async e => {
      e.preventDefault();
      if (!ready()) return;
      ai_busy = go.disabled = true;
      go.textContent = 'Checking…';
      delete ai_models[name];
      const ok = await set_prefs('connect_ai', { name, key: ai_typed.key || '', base: ai_typed.base || '', model: ai_typed.model || '' });
      ai_busy = false;
      if (ok) { ai_typed = {}; ai_pick = ''; }
      if (page === 'accounts') draw();
      if (ok) { say('The model is connected.'); await back_to(); }
    };
    f.append(el('p', 'small', 'A model improves the language of your papers and messages. Its changes come as suggestions that you accept or reject. Only the text you refine is sent, with your own key and on your own credit.'), which);
    if (other) f.append(field('ai-base', 'Address', 'base', 'https://…/v1'), field('ai-name', 'Model', 'model'), field('ai-key', 'API key, if the service needs one', 'key'), go);
    else {
      const a = el('button', 'plain', `Get a key from ${firm}`);
      a.type = 'button';
      a.onclick = () => join_(keys);
      f.append(field('ai-key', `Your ${title} API key`, 'key'), go, a);
    }
  }
  if (ai_back) { const b = el('button', 'soft', ai_says); b.type = 'button'; b.onclick = back_to; f.append(b); }
  box.append(el('h2', '', 'Refining'), f);
  return box;
}
// From a paper or a message to the place for the key, and back when it is there.
async function to_key(back, says = 'Back to your paper') {
  ai_back = back;
  ai_says = says;
  await go('accounts');
  $('ai-box')?.scrollIntoView({ block: 'center' });
  ($('ai-key') || $('ai-which'))?.focus({ preventScroll: true });
}
// The code for sharing. Who owns the server also gives codes to others here.
let codes_ = null, asked_ = '';
async function desk(m) { try { codes_ = await SHARE.desk(...prefs.share, m); } catch (e) { say(String(e), true); return false; } draw(); return true; }
async function give_code() {
  $('c-name').value = ''; $('c-most').value = '5';
  $('cod').showModal();
  const yes = await new Promise(done => { $('cod').querySelector('form').onsubmit = e => { e.preventDefault(); $('cod').close(); done(true); }; $('c-no').onclick = () => { $('cod').close(); done(false); }; $('cod').oncancel = $('cod').onclose = () => done(false); });
  if (!yes) return;
  const code = SHARE.code(), name = $('c-name').value.trim();
  if (await desk({ do: 'add', name, most: +$('c-most').value, hash: await SHARE.print(code) })) { const p = SHARE.pass(prefs.share[0], code); if (await ask_name(`The code for ${name}`, 'Send it to them yourself. It is shown only this once.', p, 'Copy')) navigator.clipboard.writeText(p).then(() => say('The code is copied.'), () => {}); }
}
// The mailbox for new messages. Answers always go out from the mailbox that got the message.
const usual_ = () => (view.accounts.find(a => a.user === localStorage.sendFrom) || view.accounts[0]).user;
function sends_from() {
  const box_ = el('div'), c = el('div', 'manner'), l = el('label', '', 'Send new messages from'), s = el('select');
  s.append(...view.accounts.map(a => new Option(`${box(a.user)}: ${a.alias || a.user}`, a.user)));
  s.value = usual_();
  s.onchange = () => { localStorage.sendFrom = s.value; say('Saved.'); };
  l.append(s);
  c.append(l, el('p', 'small', 'You can still change it in each message. A reply goes out from the mailbox that got the message, and while you look at one mailbox only, new messages go out from that one.'));
  box_.append(el('h2', '', 'Sending'), c);
  return box_;
}
function sharing() {
  const box = el('div'), c = el('div', 'manner'), b = el('button', 'soft', prefs.share ? 'Change the code' : 'Enter a code');
  b.onclick = () => Papers.server_(true);
  const say_ = prefs.share ? `You can share papers and projects on ${prefs.share[0].replace(/^https?:\/\//, '')}.` : 'With a code you can share your own papers and projects. Links from others open without one.';
  const r = el('div', 'links');
  r.append(b);
  c.append(el('p', '', say_));
  // Asked once for each code; the answer is a list only for the owner.
  if (prefs.share && asked_ !== prefs.share.join()) { asked_ = prefs.share.join(); codes_ = null; SHARE.desk(...prefs.share, { do: 'list' }).then(l => { codes_ = l; if (l && page === 'accounts') draw(); }, () => { asked_ = ''; }); }
  if (codes_) {
    const add = el('button', 'go', 'Give someone a code');
    add.onclick = give_code;
    r.prepend(add);
    const l = el('div', 'codes');
    for (const x of codes_) {
      const row = el('div', 'code' + (x.off ? ' off' : '')), more = el('button', 'soft dots');
      more.append(icon('more'));
      more.setAttribute('aria-label', `More for ${x.name}`);
      more.onclick = () => menu(more, '', [...(x.off ? [['on', 'Allow again'], ...(x.n ? [] : [['drop', 'Remove from the list']])] : [['off', 'Stop the code', 'What is shared now goes on']]), ...(x.n ? [['end', 'Stop it and end their shares…', 'Everyone keeps their copy']] : []), null, ...[1, 5, 20].filter(n => n !== x.most).map(n => ['m' + n, `Allow ${n} at a time`])], '', async k => {
        if (k === 'end' && !await ask(`End everything ${x.name} shares?`, 'Their links stop working and the papers are deleted from the server. Everyone keeps the copy they have now.', 'End')) return;
        desk(k[0] === 'm' ? { do: 'most', id: x.id, most: +k.slice(1) } : { do: k, id: x.id });
      });
      row.append(el('b', 'theirs', x.name), el('span', 'small', `${x.off ? 'Stopped. ' : ''}${x.n} of ${x.most} shared`), more);
      l.append(row);
    }
    if (!codes_.length) l.append(el('p', 'small', 'Nobody else has a code yet. People with a code can share on your server. Everyone they invite needs only the link.'));
    c.append(l);
  }
  c.append(r);
  box.append(el('h2', '', 'Sharing'), c);
  return box;
}
// The name on mail from an account, and its signature. Half-typed text survives a refresh.
const typed = {};
function manner(a) {
  const f = el('form', 'manner'), now = typed[a.user] || { nick: a.nick || a.name || '', alias: (a.alias || '').split('@')[0], signature: a.signature || '' };
  const other = el('input'), at = el('div', 'alias'), l3 = el('label', '', 'Your other address, from your mail provider'), test = el('button', 'soft test_', 'Check that it works');
  const nick = el('input'), sign = el('textarea'), go = el('button', 'go', 'Save'), l1 = el('label', '', 'Name on mail you send'), l2 = el('label', '', 'Signature');
  nick.value = now.nick;
  nick.placeholder = short(a.user);
  nick.maxLength = 100;
  other.value = now.alias;
  other.placeholder = 'first.last';
  other.maxLength = 64;
  other.spellcheck = false;
  at.append(other, el('span', '', '@' + a.user.split('@')[1]));
  test.type = 'button';
  test.hidden = !a.alias;
  test.onclick = () => try_alias(a);
  sign.value = now.signature;
  sign.rows = 4;
  sign.placeholder = 'Added to new messages and replies from this account';
  go.type = 'submit';
  go.disabled = !typed[a.user];
  f.oninput = () => { typed[a.user] = { nick: nick.value, alias: other.value, signature: sign.value }; go.disabled = false; };
  f.onsubmit = async e => {
    e.preventDefault();
    try {
      view = await invoke('set_account', { acct: a.user, nick: nick.value, alias: other.value.split('@')[0], signature: sign.value });
      delete typed[a.user];
      go.disabled = true;
      say('Saved.');
      document.activeElement.blur();
      draw();
    } catch (x) { say(String(x), true); }
  };
  l1.append(nick);
  l2.append(sign);
  l3.append(at, el('span', 'small', 'Only for an address your school or provider already gave to this mailbox, in its web settings. New mail then goes out from it.'));
  f.append(l1, l3, test, l2, go);
  return f;
}
// Sends one short message from the other address to itself, and looks if it comes back.
async function try_alias(a) {
  if (!await ask('Send a test message?', `One short message goes from ${a.alias} to ${a.alias}. Nobody else gets it.`, 'Send test')) return;
  const word = 'Scholia address test ' + Math.random().toString(36).slice(2, 8);
  say('Sending the test.');
  try { view = (await invoke('send', { draft: { id: crypto.randomUUID(), acct: a.user, from: a.alias, to: a.alias, subject: word, body: 'This address works.' } })).view || view; } catch (e) { return say(`The provider did not accept ${a.alias}. ${e}`, true); }
  for (let i = 0; i < 6; i++) {
    await new Promise(go => setTimeout(go, 10000));
    try { view = await invoke('refresh', { acct: a.user }); } catch {}
    const m = view.rows.find(m => m.acct === a.user && m.subject === word);
    if (m) { draw(); return say(m.addr.toLowerCase() === a.alias ? `${a.alias} works. New mail goes out from it.` : `The provider changed the sender back to ${m.addr}. Add ${a.alias} in its web settings first.`, m.addr.toLowerCase() !== a.alias); }
  }
  say(`The test was sent but has not come back after a minute. Check that ${a.alias} belongs to this mailbox.`, true);
}
const lamp = a => el('span', `lamp${a.live === null ? '' : a.live ? ' on' : ' off'}`);
const status = a => a.live === null ? 'Connecting' : a.live ? 'Live' : '';
// The dot, and "Live" or a link to try again.
function state(a) {
  const l = el('small');
  l.append(lamp(a), status(a));
  if (a.live === false) {
    const b = el('button', 'retry', 'Try again');
    b.setAttribute('aria-label', `${a.user} is offline. Try again`);
    if (a.why) b.title = a.why;
    b.onclick = async e => {
      e.stopPropagation();
      try { view = await invoke('retry', { acct: a.user }); } catch (x) { say(String(x), true); }
      draw();
      refresh();
    };
    l.append(b);
  }
  return l;
}
// ---- Calendar
const LANDS = { CA: 'Canada', US: 'United States', CN: 'China' };
let lands = new Set((localStorage.lands ?? 'CA,US,CN').split(',').filter(Boolean)), picked = null, centre = true;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Invitations name a time zone; trips and own events are in local time already.
// Exchange names time zones in its own way.
const ZONES = { 'Eastern Standard Time': 'America/Toronto', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles', 'Atlantic Standard Time': 'America/Halifax', 'Newfoundland Standard Time': 'America/St_Johns', 'GMT Standard Time': 'Europe/London', 'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'Romance Standard Time': 'Europe/Paris', 'Central European Standard Time': 'Europe/Warsaw', 'FLE Standard Time': 'Europe/Helsinki', 'China Standard Time': 'Asia/Shanghai', 'Taipei Standard Time': 'Asia/Taipei', 'Singapore Standard Time': 'Asia/Singapore', 'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul', 'India Standard Time': 'Asia/Kolkata', 'AUS Eastern Standard Time': 'Australia/Sydney', 'New Zealand Standard Time': 'Pacific/Auckland', 'E. South America Standard Time': 'America/Sao_Paulo', 'Dateline Standard Time': 'Etc/GMT+12', 'UTC-11': 'Etc/GMT+11', 'Aleutian Standard Time': 'America/Adak', 'Hawaiian Standard Time': 'Pacific/Honolulu', 'Marquesas Standard Time': 'Pacific/Marquesas', 'Alaskan Standard Time': 'America/Anchorage', 'UTC-09': 'Etc/GMT+9', 'Pacific Standard Time (Mexico)': 'America/Tijuana', 'UTC-08': 'Etc/GMT+8', 'US Mountain Standard Time': 'America/Phoenix', 'Mountain Standard Time (Mexico)': 'America/Mazatlan', 'Yukon Standard Time': 'America/Whitehorse', 'Central America Standard Time': 'America/Guatemala', 'Easter Island Standard Time': 'Pacific/Easter', 'Central Standard Time (Mexico)': 'America/Mexico_City', 'Canada Central Standard Time': 'America/Regina', 'SA Pacific Standard Time': 'America/Bogota', 'Eastern Standard Time (Mexico)': 'America/Cancun', 'Haiti Standard Time': 'America/Port-au-Prince', 'Cuba Standard Time': 'America/Havana', 'US Eastern Standard Time': 'America/Indianapolis', 'Turks And Caicos Standard Time': 'America/Grand_Turk', 'Paraguay Standard Time': 'America/Asuncion', 'Venezuela Standard Time': 'America/Caracas', 'Central Brazilian Standard Time': 'America/Cuiaba', 'SA Western Standard Time': 'America/La_Paz', 'Pacific SA Standard Time': 'America/Santiago', 'Tocantins Standard Time': 'America/Araguaina', 'SA Eastern Standard Time': 'America/Cayenne', 'Argentina Standard Time': 'America/Buenos_Aires', 'Greenland Standard Time': 'America/Godthab', 'Montevideo Standard Time': 'America/Montevideo', 'Magallanes Standard Time': 'America/Punta_Arenas', 'Saint Pierre Standard Time': 'America/Miquelon', 'Bahia Standard Time': 'America/Bahia', 'UTC-02': 'Etc/GMT+2', 'Azores Standard Time': 'Atlantic/Azores', 'Cape Verde Standard Time': 'Atlantic/Cape_Verde', 'Greenwich Standard Time': 'Atlantic/Reykjavik', 'Sao Tome Standard Time': 'Africa/Sao_Tome', 'Morocco Standard Time': 'Africa/Casablanca', 'W. Central Africa Standard Time': 'Africa/Lagos', 'Jordan Standard Time': 'Asia/Amman', 'GTB Standard Time': 'Europe/Bucharest', 'Middle East Standard Time': 'Asia/Beirut', 'Egypt Standard Time': 'Africa/Cairo', 'E. Europe Standard Time': 'Europe/Chisinau', 'Syria Standard Time': 'Asia/Damascus', 'West Bank Standard Time': 'Asia/Hebron', 'South Africa Standard Time': 'Africa/Johannesburg', 'Israel Standard Time': 'Asia/Jerusalem', 'Jerusalem Standard Time': 'Asia/Jerusalem', 'South Sudan Standard Time': 'Africa/Juba', 'Kaliningrad Standard Time': 'Europe/Kaliningrad', 'Sudan Standard Time': 'Africa/Khartoum', 'Libya Standard Time': 'Africa/Tripoli', 'Namibia Standard Time': 'Africa/Windhoek', 'Arabic Standard Time': 'Asia/Baghdad', 'Turkey Standard Time': 'Europe/Istanbul', 'Arab Standard Time': 'Asia/Riyadh', 'Belarus Standard Time': 'Europe/Minsk', 'Russian Standard Time': 'Europe/Moscow', 'E. Africa Standard Time': 'Africa/Nairobi', 'Iran Standard Time': 'Asia/Tehran', 'Arabian Standard Time': 'Asia/Dubai', 'Astrakhan Standard Time': 'Europe/Astrakhan', 'Azerbaijan Standard Time': 'Asia/Baku', 'Russia Time Zone 3': 'Europe/Samara', 'Mauritius Standard Time': 'Indian/Mauritius', 'Saratov Standard Time': 'Europe/Saratov', 'Georgian Standard Time': 'Asia/Tbilisi', 'Volgograd Standard Time': 'Europe/Volgograd', 'Caucasus Standard Time': 'Asia/Yerevan', 'Afghanistan Standard Time': 'Asia/Kabul', 'West Asia Standard Time': 'Asia/Tashkent', 'Ekaterinburg Standard Time': 'Asia/Yekaterinburg', 'Pakistan Standard Time': 'Asia/Karachi', 'Qyzylorda Standard Time': 'Asia/Qyzylorda', 'Sri Lanka Standard Time': 'Asia/Colombo', 'Nepal Standard Time': 'Asia/Katmandu', 'Central Asia Standard Time': 'Asia/Bishkek', 'Bangladesh Standard Time': 'Asia/Dhaka', 'Omsk Standard Time': 'Asia/Omsk', 'Myanmar Standard Time': 'Asia/Rangoon', 'SE Asia Standard Time': 'Asia/Bangkok', 'Altai Standard Time': 'Asia/Barnaul', 'W. Mongolia Standard Time': 'Asia/Hovd', 'North Asia Standard Time': 'Asia/Krasnoyarsk', 'N. Central Asia Standard Time': 'Asia/Novosibirsk', 'Tomsk Standard Time': 'Asia/Tomsk', 'North Asia East Standard Time': 'Asia/Irkutsk', 'W. Australia Standard Time': 'Australia/Perth', 'Ulaanbaatar Standard Time': 'Asia/Ulaanbaatar', 'North Korea Standard Time': 'Asia/Pyongyang', 'Aus Central W. Standard Time': 'Australia/Eucla', 'Transbaikal Standard Time': 'Asia/Chita', 'Yakutsk Standard Time': 'Asia/Yakutsk', 'Cen. Australia Standard Time': 'Australia/Adelaide', 'AUS Central Standard Time': 'Australia/Darwin', 'E. Australia Standard Time': 'Australia/Brisbane', 'West Pacific Standard Time': 'Pacific/Port_Moresby', 'Tasmania Standard Time': 'Australia/Hobart', 'Vladivostok Standard Time': 'Asia/Vladivostok', 'Lord Howe Standard Time': 'Australia/Lord_Howe', 'Bougainville Standard Time': 'Pacific/Bougainville', 'Russia Time Zone 10': 'Asia/Srednekolymsk', 'Magadan Standard Time': 'Asia/Magadan', 'Norfolk Standard Time': 'Pacific/Norfolk', 'Sakhalin Standard Time': 'Asia/Sakhalin', 'Central Pacific Standard Time': 'Pacific/Guadalcanal', 'Russia Time Zone 11': 'Asia/Kamchatka', 'UTC+12': 'Etc/GMT-12', 'Fiji Standard Time': 'Pacific/Fiji', 'Chatham Islands Standard Time': 'Pacific/Chatham', 'UTC+13': 'Etc/GMT-13', 'Tonga Standard Time': 'Pacific/Tongatapu', 'Samoa Standard Time': 'Pacific/Apia', 'Line Islands Standard Time': 'Pacific/Kiritimati' };
// "(UTC-05:00) Eastern Time (US & Canada)", "/some.server/America/Toronto" and names that the calendar does not know: what they stand for, or an offset in minutes, or nothing.
const PLACES_ = { 'eastern time': 'America/Toronto', 'central time': 'America/Chicago', 'mountain time': 'America/Denver', 'pacific time': 'America/Los_Angeles', 'atlantic time': 'America/Halifax', newfoundland: 'America/St_Johns', arizona: 'America/Phoenix', alaska: 'America/Anchorage', hawaii: 'Pacific/Honolulu', saskatchewan: 'America/Regina', 'indiana (east)': 'America/Indianapolis', dublin: 'Europe/London', london: 'Europe/London', amsterdam: 'Europe/Berlin', berlin: 'Europe/Berlin', brussels: 'Europe/Paris', paris: 'Europe/Paris', belgrade: 'Europe/Budapest', sarajevo: 'Europe/Warsaw', helsinki: 'Europe/Helsinki', athens: 'Europe/Bucharest', jerusalem: 'Asia/Jerusalem', moscow: 'Europe/Moscow', istanbul: 'Europe/Istanbul', beijing: 'Asia/Shanghai', taipei: 'Asia/Taipei', 'kuala lumpur': 'Asia/Singapore', bangkok: 'Asia/Bangkok', osaka: 'Asia/Tokyo', seoul: 'Asia/Seoul', chennai: 'Asia/Kolkata', canberra: 'Australia/Sydney', brisbane: 'Australia/Brisbane', adelaide: 'Australia/Adelaide', perth: 'Australia/Perth', auckland: 'Pacific/Auckland', brasilia: 'America/Sao_Paulo' };
const zones_ = new Map();
function zone_(tz) {
  if (zones_.has(tz)) return zones_.get(tz);
  const known = z => { try { clock_in(z); return true; } catch { return false; } }, name = tz.trim().replace(/^"|"$/g, ''), low = name.toLowerCase(), part = name.match(/([A-Z][A-Za-z]+\/[A-Za-z_+\-\/0-9]+)$/)?.[1];
  const by = ZONES[name] || Object.entries(ZONES).find(([k]) => k.toLowerCase() === low || k.toLowerCase().replace('standard', 'daylight') === low)?.[1] || (known(name) ? name : part && known(part) ? part : Object.entries(PLACES_).find(([k]) => low.includes(k))?.[1]), off = name.match(/(?:UTC|GMT)\s*([+\-−])\s*(\d{1,2})(?::?(\d\d))?/i);
  const z = by || (off ? (off[1] === '+' ? 1 : -1) * (off[2] * 60 + +(off[3] || 0)) : /\b(UTC|GMT)\b/i.test(name) ? 'UTC' : null);
  zones_.set(tz, z);
  return z;
}
const clocks_ = new Map(), clock_in = tz => clocks_.get(tz) || clocks_.set(tz, new Intl.DateTimeFormat('sv', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' })).get(tz);
function here(e) {
  const local = s => {
    if (!e.tz || !s || s.length < 16) return s;
    try {
      const want = Date.parse(s + 'Z'), z = zone_(e.tz), f = typeof z === 'string' && clock_in(z);
      if (z === null) return s;
      let t = f ? want : want - z * 6e4;
      if (f) for (let i = 0; i < 2; i++) t += want - Date.parse(f.format(t).replace(' ', 'T') + 'Z');
      const d = new Date(t);
      return `${iso(d)}T${d.toTimeString().slice(0, 5)}`;
    } catch { return s; }
  };
  return { ...e, start: local(e.start), end: local(e.end) };
}
function festivals(d) {
  const y = +d.slice(0, 4);
  return Object.keys(LANDS).filter(c => lands.has(c)).flatMap(c => HOLIDAYS(y, c).filter(h => h[0] === d).map(h => ({ land: c, name: h[1], sort: h[2] || '', of: h[3] })));
}
const hours = e => e.start.length < 16 ? e.kind === 'due' ? 'Deadline' : 'All day' : e.start.slice(11) + (e.end && e.end.length >= 16 ? ` to ${e.end.slice(0, 10) === e.start.slice(0, 10) ? '' : dayName(e.end) + ' '}${e.end.slice(11)}` : '');
const dayName = s => new Date(s.slice(0, 10) + 'T12:00').toLocaleDateString(LOC(), { weekday: 'short', month: 'short', day: 'numeric' });
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const smooth = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
const WEEKS = 157, BEFORE = 52;
const firstDay = () => { const n = new Date(); return plus(n, -n.getDay() - BEFORE * 7); };
// The days an event covers. The last day of a whole-day event is not part of it, as in every calendar file.
// One with hours that runs over night, such as a flight, stays on the day it begins. A longer one is on each of its days.
function days(e) {
  const a = e.start.slice(0, 10), b = (e.end || '').slice(0, 10), out = [a], timed = e.start.length >= 16;
  if (b > a && (!timed || e.end.length >= 16 && Date.parse(e.end) - Date.parse(e.start) >= 864e5)) for (let d = plus(new Date(a + 'T12:00'), 1); (iso(d) < b || timed && iso(d) === b && e.end.slice(11) > '00:00') && out.length < 60; d = plus(d, 1)) out.push(iso(d));
  return out;
}
const pay = e => !!e.kind && e.kind !== 'due';
// Money that has moved already, which the calendar keeps like an account book.
const moved = e => ['in', 'out', 'spent', 'paid', 'billed'].includes(e.kind);
const sum_ = e => e.amount ? (e.kind === 'in' ? '+' : '−') + e.amount : '';
// "Phone Company bill $48.20", "Cloud Storage ends"
const label = e => e.kind === 'billed' ? `${e.title} bill${e.amount ? ' ' + e.amount : ''}` : moved(e) ? `${sum_(e)} ${e.title}`.trim() : e.kind === 'bill' ? `${e.title} bill${e.amount ? ' ' + e.amount : ''}` : e.kind === 'renews' ? `${e.title} renews${e.amount ? ' ' + e.amount : ''}` : e.kind === 'ends' ? `${e.title} ends` : e.title;
// The country of an airport, from its code. Other airports are shown by city.
const AIRPORTS = {
  Canada: 'YYZ YTZ YUL YVR YYC YOW YEG YHZ YWG YQB YYJ YXE YQR YHM YKF YLW YQM YYT YXU', US: 'IAH HOU JFK LGA EWR BOS PHL DCA IAD BWI ATL MIA MCO FLL TPA CLT RDU ORD MDW DTW MSP STL MSY DFW DAL AUS SAT DEN SLC PHX LAS LAX SFO SJC OAK SAN SEA PDX HNL ANC CLE CMH PIT BNA IND MCI ABQ',
  China: 'PEK PKX PVG SHA CAN SZX CTU TFU CKG XIY HGH NKG WUH CSX KMG XMN TAO TSN DLC SHE HRB CGO TNA FOC NNG HFE LHW URC INC XNN HAK SYX KWL', 'Hong Kong': 'HKG', Taiwan: 'TPE TSA KHH', Japan: 'NRT HND KIX NGO FUK CTS OKA ITM', Korea: 'ICN GMP PUS CJU', Singapore: 'SIN', Thailand: 'BKK DMK HKT CNX', Malaysia: 'KUL PEN', Indonesia: 'CGK DPS', Vietnam: 'SGN HAN DAD', Philippines: 'MNL CEB', India: 'DEL BOM BLR MAA HYD CCU',
  UK: 'LHR LGW STN LTN LCY MAN EDI GLA BHX BRS', Ireland: 'DUB', France: 'CDG ORY NCE LYS MRS TLS', Germany: 'FRA MUC BER DUS HAM CGN STR', Austria: 'VIE SZG', Switzerland: 'ZRH GVA BSL', Netherlands: 'AMS', Belgium: 'BRU', Italy: 'FCO MXP LIN VCE NAP BLQ', Spain: 'MAD BCN AGP VLC', Portugal: 'LIS OPO', Denmark: 'CPH', Sweden: 'ARN GOT', Norway: 'OSL BGO', Finland: 'HEL', Iceland: 'KEF', Poland: 'WAW KRK', Czechia: 'PRG', Greece: 'ATH', Turkey: 'IST SAW', UAE: 'DXB AUH', Qatar: 'DOH', Australia: 'SYD MEL BNE PER ADL', 'New Zealand': 'AKL CHC WLG', Mexico: 'MEX CUN GDL', Brazil: 'GRU GIG', Chile: 'SCL', Peru: 'LIM', 'South Africa': 'JNB CPT', Egypt: 'CAI',
};
const land = p => { const c = p.match(/\(([A-Z]{3})\)/)?.[1]; return c && Object.keys(AIRPORTS).find(k => AIRPORTS[k].split(' ').includes(c)); };
// A few words for the small box of a day. The day's list has the rest.
function brief(e) {
  const trip = e.title.match(/^[A-Z0-9]{2}\d{2,4} (.+?) to (.+)$/);
  if (trip) {
    const [a, b] = [trip[1], trip[2]].map(p => land(p));
    return a && b && a !== b ? `${a} to ${b}` : `✈ ${trip[2].replace(/\s*\(.*/, '')}`;
  }
  return e.kind === 'bill' || e.kind === 'renews' ? `${e.about ? '≈ ' : ''}${e.title}${e.amount ? ' ' + e.amount : ''}` : label(e);
}
function chip(e, d) {
  const k = el('div', 'ev' + (moved(e) ? e.kind === 'in' ? ' came' : ' went' : pay(e) ? e.about ? ' about' : ' pay' : e.kind === 'due' ? ' due' : ''));
  k.event = e;
  k.append(el('span', '', brief(e)));
  if (e.start.length >= 16 && (!d || d === e.start.slice(0, 10))) k.append(el('time', '', e.start.slice(11)));
  k.title = label(e);
  return k;
}
let every = [];
const last_day = () => iso(plus(firstDay(), WEEKS * 7 - 1));
function calendar() {
  Assist.button();
  every = REPEAT.all(view.events.filter(e => mine(e) || !e.uid), last_day()).sort((a, b) => a.start < b.start ? -1 : 1);
  if (!$('c-week').children.length) $('c-week').append(...['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => el('div', 'wd', d)));
  const byDay = new Map(), today = iso(new Date()), start = firstDay(), cells = [];
  // What takes place comes before what was paid.
  for (const e of [...every.filter(e => !moved(e)), ...every.filter(moved)]) for (const d of days(e)) (byDay.get(d) || byDay.set(d, []).get(d)).push(e);
  for (let i = 0; i < WEEKS * 7; i++) {
    const d = plus(start, i), s = iso(d), now = s === today, fest = festivals(s);
    const box = el('div', `day${s < today ? ' past' : d.getDay() % 6 ? '' : ' free'}${now ? ' now' : ''}${s === picked ? ' picked' : ''}`), top = el('div', 'top'), things = el('div', 'things');
    const en = LOC() === 'en', one = d.getDate() === 1, num = one && en ? el('span', 'first', d.toLocaleDateString('en', { month: 'short' })) : '';
    top.append(num, el('b', '', one && !en ? `${d.getMonth() + 1}月1日` : d.getDate()));
    if (now) top.append(el('em', '', 'Today'));
    for (const e of byDay.get(s) || []) things.append(chip(e, s));
    const names = new Map();
    for (const f of fest) names.set(f.name, names.get(f.name) || f);
    for (const f of names.values()) { const h = el('div', `hol ${f.land} ${f.sort}`, f.name); h.title = f.name; things.append(h); }
    box.dataset.day = s;
    box.tabIndex = s === (picked || today) ? 0 : -1;
    box.setAttribute('role', 'button');
    box.setAttribute('aria-label', `${now ? 'Today, ' : ''}${d.toLocaleDateString(LOC(), { weekday: Tongue.now === 'zh' ? 'short' : 'long', month: 'long', day: 'numeric', year: 'numeric' })}${things.children.length ? `, ${things.children.length} items` : ''}`);
    // Three at most. The list of the day has the rest.
    const many_ = things.children.length;
    if (many_ > 3) { while (things.children.length > 2) things.lastChild.remove(); things.append(el('div', 'rest_', `+${many_ - 2} more`)); }
    box.append(top, things);
    cells.push(box);
  }
  const top = $('c-scroll').scrollTop;
  $('c-grid').replaceChildren(...cells);
  $('c-scroll').scrollTop = top;
  if (centre) { centre = false; toDay(today, 'auto'); }
  heading();
  side();
}
const rowOf = s => Math.floor(Math.round((new Date(s + 'T12:00') - new Date(iso(firstDay()) + 'T12:00')) / 864e5) / 7);
// The exact height of a week. Rounded, the part of a pixel would add up over the weeks above.
const high = () => $('c-grid').getBoundingClientRect().height / ($('c-grid').children.length / 7) || 1;
// Where the calendar stands, in weeks. When the window changes its size, the same weeks stay in view.
let stood = 0, week_high = 0;
// Scrolls so that the week of a day is the middle row.
function toDay(s, how = smooth()) { $('c-scroll').scrollTo({ top: rowOf(s) * high() - ($('c-scroll').clientHeight - high()) / 2, behavior: how }); }
// The month of the middle row, which the title names.
function middle() { const d = plus(firstDay(), Math.floor(($('c-scroll').scrollTop + $('c-scroll').clientHeight / 2) / high()) * 7 + 3), now = new Date(iso(new Date()) + 'T12:00'); return Math.abs(Math.round((d - now) / 864e5)) <= 3 ? now : d; }
function heading() { $('c-title').textContent = middle().toLocaleDateString(LOC(), { month: 'long', year: 'numeric' }); money(); }
// What came in and went out in the month that is shown, for each currency.
const money_now = () => money();
// The dollar that a plain "$" means here, from the time zone of this computer.
function home_dollar() {
  const z = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  return /^Australia\//.test(z) ? 'A$' : z === 'Pacific/Auckland' ? 'NZ$' : z === 'Asia/Hong_Kong' ? 'HK$' : z === 'Asia/Singapore' ? 'SG$' : /^(?:Canada\/|America\/(?:Toronto|Montreal|Vancouver|Edmonton|Calgary|Winnipeg|Halifax|Regina|St_Johns|Moncton|Whitehorse|Yellowknife|Iqaluit|Thunder_Bay|Nipigon|Glace_Bay|Goose_Bay|Swift_Current|Dawson|Dawson_Creek|Fort_Nelson|Creston|Inuvik|Rankin_Inlet|Resolute|Cambridge_Bay|Atikokan|Rainy_River|Pangnirtung|Blanc-Sablon)$)/.test(z) ? 'CA$' : 'US$';
}
function money() {
  const box = $('c-money'), m = middle(), key = iso(m).slice(0, 7), today = iso(new Date());
  if (!box || box.dataset.of === key) return;
  box.dataset.of = key;
  const sums = new Map(), home = home_dollar();
  for (const e of every) {
    if (!pay(e) || e.about || e.kind === 'ends' || e.start.slice(0, 7) !== key || e.start.slice(0, 10) > today) continue;
    const n = parseFloat((e.amount.match(/[\d,]+(?:\.\d+)?/) || [''])[0].replace(/,/g, ''));
    if (!n) continue;
    const sign = e.amount.replace(/[\d,.\s]/g, '').replace('￥', '¥').replace('元', '¥'), unit = sign === '$' ? home : sign, s = sums.get(unit) || sums.set(unit, [0, 0, 0]).get(unit);
    // A bill that came and is not known to be paid is no money that went out.
    s[e.kind === 'in' ? 0 : e.kind === 'billed' ? 2 : 1] += n;
  }
  // Its own dollar is a plain "$" as long as there is no other.
  const other = [...sums.keys()].some(u => u.endsWith('$') && u !== home), show = (n, u) => `${u === home && !other ? '$' : u}${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  box.hidden = !sums.size;
  box.replaceChildren(el('h2', '', `Money in ${m.toLocaleDateString(LOC(), { month: 'long' })}`), ...[...sums].map(([u, [a, b, c]]) => { const k = el('div', 'card sums_'); k.append(el('span', '', 'Came in'), el('b', '', show(a, u)), el('span', '', 'Went out'), el('b', '', show(b, u))); if (c) k.append(el('span', '', 'Bills that came'), el('b', '', show(c, u))); return k; }));
}
// What takes place today and was not marked as seen yet. The number beside Calendar counts it.
const seen_ = () => new Set(JSON.parse(localStorage.seen_events || '[]'));
const mark_of = e => `${iso(new Date())} ${e.acct} ${e.id}`;
function todays() {
  const today = iso(new Date()), seen = seen_();
  return REPEAT.all(view.events.filter(e => (mine(e) || !e.uid) && !moved(e)), today).filter(e => days(e).includes(today) && !seen.has(mark_of(e))).sort((a, b) => a.start < b.start ? -1 : 1);
}
function have_seen(l) {
  const today = iso(new Date());
  localStorage.seen_events = JSON.stringify([...[...seen_()].filter(x => x.startsWith(today)), ...l.map(mark_of)]);
  draw();
}
let goal = null, calm;
function turn(n) {
  const m = goal || middle();
  goal = new Date(m.getFullYear(), m.getMonth() + n, 15);
  toDay(iso(goal));
}
function pick(s) {
  picked = picked === s ? null : s;
  document.querySelectorAll('.day.picked').forEach(d => d.classList.remove('picked'));
  if (picked) document.querySelector(`[data-day="${s}"]`)?.classList.add('picked');
  side();
}
// Which countries' holidays are shown.
function countries() {
  const box = el('div');
  box.id = 'c-lands';
  box.append(...Object.entries(LANDS).map(([c, n]) => {
    const l = el('label'), i = el('input');
    i.type = 'checkbox';
    i.checked = lands.has(c);
    i.onchange = () => { i.checked ? lands.add(c) : lands.delete(c); localStorage.lands = [...lands]; draw(); };
    l.append(i, n);
    return l;
  }));
  return box;
}
function side() {
  const box = $('c-side'), today = iso(new Date()), note = (t, c) => el('p', c || 'small', t);
  box.replaceChildren();
  if (picked) {
    const day_ = every.filter(e => days(e).includes(picked)), list = [...day_.filter(e => !moved(e)), ...day_.filter(moved)], fest = festivals(picked), back = el('button', 'plain back-to', '‹ Coming up');
    back.onclick = () => pick(picked);
    box.append(back, el('h1', '', new Date(picked + 'T12:00').toLocaleDateString(LOC(), { weekday: Tongue.now === 'zh' ? 'short' : 'long', month: 'long', day: 'numeric' }) + (picked === today ? ', today' : '')));
    box.append(...list.map(e => card(e, true)));
    for (const f of fest) {
      const k = el('div', 'card');
      k.append(el('b', '', f.name), el('div', '', f.sort === 'work' ? `People in China work on this weekend day to make up for the ${f.of} holiday.` : f.sort === 'off' ? 'Public holiday in China. Offices and universities are closed.' : LANDS[f.land]));
      box.append(k);
    }
    if (!list.length && !fest.length) box.append(note('Nothing on this day.'));
    const add = el('button', 'soft', 'Add an event');
    add.onclick = () => fresh(picked);
    box.append(add);
    return;
  }
  const now_ = todays(), shown_ = new Set(now_.map(e => e.acct + e.id));
  if (now_.length) {
    const h = el('h2', '', 'Today');
    if (now_.length > 1) { const b = el('button', 'plain', 'Mark all as seen'); b.onclick = () => have_seen(now_); h.append(b); }
    box.append(h, ...now_.map(e => card(e, true)));
  }
  // Only the next one of each series.
  const series = new Set(), next = every.filter(e => !pay(e) && !(shown_.has(e.acct + e.id) && days(e).includes(today)) && (e.end || e.start).slice(0, 10) >= today && !(e.rule && series.has(e.id)) && series.add(e.id)).slice(0, 8);
  box.append(el('h2', '', 'Coming up'));
  if (!next.length) box.append(note('Nothing planned. Flights, reservations and invitations in your inbox are added by themselves.'));
  box.append(...next.map(e => card(e)));
  // Only the next one of each payment.
  const seen = new Set(), money = every.filter(e => pay(e) && !moved(e) && e.start >= today && !(shown_.has(e.acct + e.id) && e.start === today) && !seen.has(e.acct + e.addr + e.title) && seen.add(e.acct + e.addr + e.title)).slice(0, 8);
  if (money.length) box.append(el('h2', '', 'Next payments'), ...money.map(e => card(e)));
  { const m = el('div'); m.id = 'c-money'; box.append(m); money_now(); }
  const fest = [];
  for (let i = 0; i < 90 && fest.length < 5; i++) {
    const s = iso(plus(new Date(), i));
    for (const f of festivals(s).filter(f => !f.sort)) { const old = fest.find(x => x[0] === s && x[1] === f.name); old ? old[2].push(LANDS[f.land]) : fest.push([s, f.name, [LANDS[f.land]]]); }
  }
  box.append(el('h2', '', 'Next holidays'), countries(), ...fest.map(([d, n, c]) => { const k = el('div', 'card'); k.append(el('b', '', n), el('div', '', Tongue.now === 'zh' ? `${dayName(d)} · ${c.map(Tongue.say).join('、')}` : `${dayName(d)}, ${c.join(', ')}`)); return k; }));
}
function source(e) {
  const m = view.rows.find(m => same(m, e));
  if (m) read(m);
}
async function gone_event(e) {
  if (!await ask(`Remove ${label(e)}?`, e.about ? 'All expected payments of this kind are taken off this calendar.' : e.rule ? 'This meeting repeats. All of them are taken off this calendar.' + (e.uid ? ' The message stays where it is.' : '') : 'It is taken off this calendar.' + (e.uid ? ' The message stays where it is.' : ''), 'Remove')) return;
  try { view = await invoke('drop_event', { acct: e.acct, id: e.id }); } catch (y) { say(String(y), true); }
  draw();
}
// An online meeting is joined from the calendar. The link comes from the invitation, or from the place that the person typed.
const JOINS = [[/zoom/i, 'Zoom'], [/teams\./i, 'Teams'], [/meet\.google/i, 'Google Meet'], [/webex/i, 'Webex'], [/tencent|voov/i, 'Tencent Meeting'], [/feishu|larksuite/i, 'Feishu']];
const link_of = e => /^https:\/\//i.test(e.link || '') ? e.link : (e.place || '').match(/https:\/\/[^\s"'<>]+/i)?.[0].replace(/[.,;)]+$/, '') || '';
const join_name = l => { const n = JOINS.find(([r]) => r.test(l.split('/')[2]))?.[1]; return n ? `Join on ${n}` : 'Open the link'; };
const join_ = l => invoke('open_link', { url: l }).catch(x => say(String(x), true));
// The place without the link, which has a button of its own.
const where_ = e => (e.place || '').replace(/https?:\/\/[^\s"'<>]+/gi, '').replace(/^[\s,;()|-]+|[\s,;()|-]+$/g, '');
// The bubble of an event: when and where it is, and the message it comes from.
function beside(at) {
  const box = $('bubble');
  if (!box.matches(':popover-open')) box.showPopover();
  place_at(box, at, 'right');
}
function day_bubble(at, day) {
  const box = $('bubble');
  box.replaceChildren(el('h2', '', new Date(day + 'T12:00').toLocaleDateString(LOC(), { weekday: Tongue.now === 'zh' ? 'short' : 'long', month: 'long', day: 'numeric' })), ...every.filter(e => days(e).includes(day)).map(e => card(e, true)), ...festivals(day).map(f => { const k = el('div', 'card'); k.append(el('b', '', f.name)); return k; }));
  beside(at);
}
let bubble_of = null;
async function bubble(at, e) {
  const box = $('bubble'), m = view.rows.find(m => same(m, e)), facts = el('dl'), acts = el('div', 'acts'), fact = (k, v) => { if (v) facts.append(el('dt', '', k), typeof v === 'string' ? el('dd', '', v) : v); };
  bubble_of = e;
  const long = s => new Date(s.slice(0, 10) + 'T12:00').toLocaleDateString(LOC(), { weekday: Tongue.now === 'zh' ? 'short' : 'long', month: 'long', day: 'numeric', year: 'numeric' }), last = days(e).at(-1);
  fact('When', `${long(e.start)}${last > e.start.slice(0, 10) ? ` to ${long(last)}` : ''}`);
  if (e.start.length >= 16) fact('Time', hours(e) + (e.tz ? zone_(e.tz) === null ? `, as written for “${e.tz}”` : ', your time' : ''));
  fact('Repeats', REPEAT.said(e));
  const link = link_of(e);
  fact('Where', where_(e) || (link ? 'Online' : ''));
  if (link) { const d = el('dd'), b = el('button', 'plain link_', link); b.title = join_name(link); b.onclick = () => join_(link); d.append(b); fact('Link', d); }
  if (pay(e)) fact('Amount', e.amount);
  if (m) { const d = el('dd', 'theirs', `${m.name}${m.name === m.addr ? '' : ` <${m.addr}>`}${Tongue.now === 'zh' ? '，' : ', '}`); d.append(el('span', 'day__', when(m.date))); fact('From', d); }
  else if (e.addr) fact('From', e.addr);
  if (e.about) fact('Note', 'Worked out from earlier payments. The amount and the day can differ.');
  box.replaceChildren(el('h2', '', label(e)), facts);
  if (e.note) box.append(el('p', 'said', `“${e.note}”`));
  const act = (label_, go, cls = 'soft') => { const b = el('button', cls, label_); b.onclick = () => { box.hidePopover(); go(); }; acts.append(b); };
  if (link) act(join_name(link), () => join_(link), 'go');
  if (m) act('Open message', () => read(m), link ? 'soft' : 'go');
  if (todays().some(t => t.id === e.id && t.acct === e.acct && t.start === e.start)) act('Mark as seen', () => have_seen([e]));
  // Only what the person added can be changed. The rest follows the message.
  const own = !e.uid && !e.kind && view.events.find(x => x.id === e.id && x.acct === e.acct && !x.uid);
  if (own) act('Change', () => fresh(null, null, own));
  act('Remove', () => gone_event(e));
  const letter_box = el('div', 'letter_box');
  letter_box.tabIndex = 0;
  if (e.uid && e.acct) { letter_box.append(el('b', '', m?.subject || 'Message'), el('div', 'words_', m?.excerpt || 'Opening the message.')); box.append(letter_box); }
  box.append(acts);
  beside(at);
  if (!e.uid || !e.acct) return;
  const place_ = `${e.acct} inbox ${e.uid}`, words = letter_box.lastChild;
  try {
    let got = letters.get(place_);
    if (!got) {
      got = await invoke('open_message', { acct: e.acct, uid: e.uid, folder: 'inbox', whole: false });
      view = got.view;
      $('n-inbox').textContent = shown().filter(m => m.unread).length || '';
      if (!got.more) letters.set(place_, { message: got.message });
    }
    words.textContent = got.message.text.trim() || 'This message has no text.';
  } catch (x) { if (!m?.excerpt) words.textContent = 'The message could not be opened. It may have left the inbox.'; }
}
// An invitation in an open message: what, when and where. Nothing here answers the sender.
function invited(raw, m, save) {
  const known = view.events.find(x => x.id === raw.id && x.acct === m.acct) || view.events.find(x => x.title === raw.title && here(x).start === here(raw).start), e = here(raw), link = link_of(e) || link_of(known || {}), at_ = where_(e);
  const k = el('div', 'invited'), t = el('div'), acts = el('div', 'acts'), act = (name, go, cls = 'soft') => { const b = el('button', cls, name); b.type = 'button'; b.onclick = go; acts.append(b); return b; };
  const last = (e.end || '').slice(0, 10), day = e.start.slice(0, 10), off = raw.cancelled || known?.cancelled;
  t.append(el('span', 'small', off ? 'This meeting was cancelled' : 'Calendar invitation'), el('b', '', e.title || 'Meeting'), el('span', '', `${dayName(day)}, ${hours(e)}${e.tz && e.start.length >= 16 ? zone_(e.tz) === null ? `, as written for “${e.tz}”` : ', your time' : ''}`));
  if (e.rule) t.append(el('span', 'small', REPEAT.said(e)));
  if (at_ || link) t.append(el('span', 'small', at_ || 'Online'));
  k.classList.toggle('off', !!off);
  if (link && !off) act(join_name(link), () => join_(link), 'go').title = link;
  if (known) act('Show in calendar', async () => { await go('calendar'); if (page === 'calendar') { toDay(day, 'auto'); pick(day); } });
  else if (!off) act('Add to calendar', async ev => {
    ev.target.disabled = true;
    try { view = await invoke('add_event', { title: e.title || 'Meeting', start: raw.start, end: raw.end || null, tz: raw.tz || null, place: e.place || null, link: link || null, rule: e.rule || null }); k.replaceWith(invited(raw, m, save)); say('The meeting is in your calendar.'); } catch (x) { say(String(x), true); ev.target.disabled = false; }
  });
  act('Save', save, 'plain').title = 'Save the invitation as a file';
  k.append(icon('calendar'), t, acts);
  return k;
}
function card(e, onDay) {
  const k = el('div', 'card'), links = el('div', 'links'), name_ = el('button', 'opens_', label(e));
  name_.onclick = () => bubble(name_, e);
  k.append(name_, el('div', '', pay(e) ? (moved(e) ? { in: 'Money received', out: 'Money sent', billed: 'The bill came on this day' }[e.kind] || 'Paid' : onDay ? e.about ? 'Expected date' : e.kind === 'ends' ? 'No more payments after this' : 'Payment date' : `${e.about ? 'About ' : ''}${dayName(e.start)}`) : onDay ? hours(e) : `${dayName(e.start)}, ${hours(e)}`));
  if (e.about) k.append(el('div', '', `Worked out from earlier payments. The amount and the day can differ.`));
  const link = link_of(e), at_ = where_(e);
  if (at_ && !e.title.includes(at_)) k.append(el('div', '', at_));
  if (link) { const b = el('button', 'plain', join_name(link)); b.title = link; b.onclick = () => join_(link); links.append(b); }
  if (view.rows.some(m => same(m, e))) { const b = el('button', 'plain', 'Open message'); b.onclick = () => source(e); links.append(b); }
  if (todays().some(t => t.id === e.id && t.acct === e.acct && t.start === e.start)) { const b = el('button', 'plain', 'Mark as seen'); b.title = 'Takes it out of the number beside Calendar'; b.onclick = () => have_seen([e]); links.append(b); }
  const x = el('button', 'gone_', '×');
  x.title = 'Remove';
  x.setAttribute('aria-label', `Remove ${e.title}`);
  x.onclick = async () => {
    await gone_event(e);
  };
  if (links.children.length) k.append(links);
  k.append(x);
  return k;
}
function draw() {
  if (document.readyState === 'loading') return;
  MailRefine.look();
  learn();
  const signedIn = view.accounts.length > 0, form = !signedIn || adding;
  // In the frame of a supplement there is only the paper. Until it is read, nothing is shown, as otherwise the form for a mailbox stood there for a moment.
  const part = BESIDE_ID ? (Papers.doc ? 'paper' : '') : form ? 'sign-in' : note ? 'write' : open ? 'reader' : page === 'papers' && Papers.doc ? 'paper' : page === 'calendar' ? 'cal' : 'list';
  $('nav').hidden = !signedIn;
  for (const p of ['sign-in', 'write', 'reader', 'paper', 'cal', 'list']) $(p).hidden = p !== part;
  $('in-no').hidden = !signedIn && !joining;
  $('in-title').textContent = signedIn ? 'Add another mailbox' : 'Connect a mailbox';
  if (!signedIn) return;
  $('users').replaceChildren(...view.accounts.map(a => {
    const many = view.accounts.length > 1, line = el('div', 'user'), b = el('button', 'who-am'), n = el('span', 'short', called(a));
    n.title = a.alias ? `${a.alias} (${a.user})` : a.user;
    const t = mailbox(a.user);
    t.textContent = t.textContent.replace('Gmail', 'GM');
    b.append(t, n);
    b.disabled = !many;
    if (many) { b.setAttribute('aria-pressed', only === a.user); b.title = `${a.user}. ${only === a.user ? 'Show all accounts' : 'Show only this account'}`; }
    if (only === a.user) line.classList.add('on');
    b.onclick = () => { only = only === a.user ? null : a.user; close(); };
    if (WEB) { b.disabled = false; b.title = 'Change your name'; b.replaceChildren(n); b.onclick = () => web_name(); }
    line.append(b, state(a));
    return line;
  }));
  // All tags are as wide as the longest, so that the names stand in one line.
  $('users').style.setProperty('--tag', `${Math.max(40, ...[...$('users').querySelectorAll('.acct')].map(t => t.textContent.length * 7 + 12))}px`);
  $('n-inbox').textContent = shown().filter(m => m.unread).length || '';
  $('n-drafts').textContent = view.drafts.filter(mine).length || '';
  { const n = todays().length, b = $('n-day'); b.textContent = n || ''; b.title = n ? `${n} today` : ''; }
  { const n = groups.reduce((n, g) => n + news(g).length, 0), b = $('n-groups'); b.className = n ? 'dot-new' : ''; b.textContent = ''; b.title = n ? `${n} new ${n === 1 ? 'file' : 'files'} in your groups` : ''; b.setAttribute('aria-label', b.title); }
  kinds();
  document.querySelectorAll('[data-go]').forEach(b => b.dataset.go === (AWAY[page] ? 'aside' : page) && part !== 'write' && !form ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  Papers.nav();
  if (part === 'cal') return calendar();
  if (part === 'paper') return;
  $('p-new').hidden = $('p-open').hidden = page !== 'papers';
  $('p-draw').hidden = page !== 'papers' || WEB;
  $('k-new').hidden = page !== 'contacts';
  const team_ = page === 'groups' ? group : null;
  $('title').className = team_ ? 'theirs' : '';
  $('title').textContent = team_ ? team_.title : NAMES[page] || KINDS[page];
  $('g-back').hidden = $('g-write').hidden = !team_;
  $('g-back').textContent = came_ ? 'Message' : 'Network';
  $('p-folder').hidden = page !== 'papers';
  $('g-edit').hidden = !team_?.id;
  $('g-new').hidden = page !== 'groups' || !!team_;
  const rows = view.rows.filter(mine), fresh = shown().filter(m => m.unread && (page === 'inbox' || m.kind === page)).length;
  $('sub').textContent = { search: hunting ? 'Looking in your mailboxes' : wanted ? `${results().length} ${results().length === 1 ? 'message' : 'messages'}` : '', removed: 'The last 20 messages of each kind', aside: `${rows.filter(m => m.place === 'aside').length} of your latest ${rows.length} messages, not counted as unread`, sent: 'The newest 50', junk: 'The newest 50, as sorted by your mail service', drafts: 'Kept in this app', accounts: '', papers: WEB ? 'Synced automatically' : prefs.folder ? `Saved in ${prefs.folder.replace(/^\/Users\/[^/]+(?=\/|$)/, '~').replace(/^[A-Z]:\\Users\\[^\\]+(?=\\|$)/, '~')}` : '', contacts: 'Only people you add yourself', groups: team_ ? (loading.has(team_.id || team_.members[0].addr) ? 'Reading' : team_.id ? 'Private' : '') : 'Only you can see your groups' }[page] ?? (fresh ? `${fresh} unread` : 'All read');
  $('sub').classList.toggle('way', page === 'papers');
  $('sub').classList.toggle('quiet', !!team_);
  $('sub').title = page === 'papers' && WEB ? 'Shared papers are the same for everyone who has the link' : page === 'papers' ? `${prefs.folder}\nPress to open the folder. The papers themselves are also kept in the app.` : team_ ? 'Only you can see this group' : '';
  if (WEB && !$('hello').hidden && $('hello').dataset.at !== ($('paper').hidden ? 'list' : 'paper')) hello();
  $('sub').onclick = page === 'papers' && !WEB ? () => invoke('show_folder').catch(e => say(String(e), true)) : null;
  $('refresh').hidden = page === 'drafts' || page === 'accounts' || page === 'groups' || page === 'papers' || page === 'bin' || page === 'contacts' || page === 'search';
  $('refresh').disabled = busy;
  $('refresh').textContent = busy ? 'Refreshing' : 'Refresh';
  sieves();
  const box = $('rows'), top = box.scrollTop;
  if (box.contains(document.activeElement) && document.activeElement.matches('.manner input, .manner textarea, .seek')) return;
  box.replaceChildren();
  ({ aside, removed, drafts, sent, junk, accounts, groups: team, contacts: people, search: searched, papers: Papers.list, bin: Papers.bin }[page] || inbox)(box);
  box.scrollTop = top;
}
async function refresh() {
  if (busy) { again = true; return; }
  busy = true;
  draw();
  if (['sent', 'junk', 'removed'].includes(page)) fetchFolder(page === 'removed' ? 'trash' : page);
  const got = await Promise.allSettled(view.accounts.map(a => invoke('refresh', { acct: a.user })));
  const bad = got.find(g => g.status === 'rejected');
  if (bad) say(String(bad.reason), true);
  view = await invoke('list');
  if (!bad) view.accounts.forEach(a => invoke('payments', { acct: a.user }).then(v => { if (v) { view = v; draw(); } }, () => {}));
  view.accounts.forEach(a => invoke('preload', { acct: a.user }).catch(() => {}));
  busy = false;
  draw();
  found_groups();
  look_in_junk();
  sent_ahead();
  keep_up();
  Assist.look();
  if (again) { again = false; refresh(); }
}
async function rule(m, r, kind = null) {
  try {
    view = await invoke('set_rule', { acct: m.acct, addr: m.addr, rule: r, kind });
    draw();
    say(r === 'hide' ? `Mail from ${m.name} will be set aside.` : kind ? `Mail from ${m.name} goes to ${KINDS[kind]}.` : r === 'show' ? `Mail from ${m.name} will be in the inbox.` : `Mail from ${m.name} is sorted automatically.`);
    if (r !== 'hide') refresh();
  } catch (e) { say(String(e), true); }
}
const size = n => n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
// Puts a cleaned message on the page. Tracking dots are never loaded, and other pictures only on request.
function paint(sheet, html, pictures) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  const tiny = (i, k) => { const v = parseFloat(i.getAttribute(k) ?? i.style[k]); return v <= 3; };
  for (const i of d.querySelectorAll('img')) {
    const own = (i.getAttribute('src') || '').startsWith('data:');
    if (!i.hasAttribute('src') || tiny(i, 'width') || tiny(i, 'height')) i.remove();
    else if (!pictures && !own) i.replaceWith(d.createTextNode(i.alt ? ` ${i.alt} ` : ''));
  }
  letter.innerHTML = sheet;
  letter.append(...d.body.childNodes);
  letter.querySelectorAll('img').forEach(i => i.onerror = () => i.replaceWith(i.alt ? ` ${i.alt} ` : ''));
  letter.querySelectorAll('a[href]').forEach(a => a.title = a.getAttribute('href'));
  legible();
}
const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
const light = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
// Text the sender meant for a background that is not there, such as white on a missing dark band, gets a readable color.
function legible() {
  const fixes = [];
  for (const e of letter.querySelectorAll('*')) {
    if (e.tagName === 'STYLE' || ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
    let back = [253, 252, 250];
    for (let p = e; p instanceof Element; p = p.parentNode) {
      const c = rgb(getComputedStyle(p).backgroundColor);
      if (c.length === 3 || c[3] > .5) { back = c; break; }
    }
    const a = light(rgb(getComputedStyle(e).color).slice(0, 3)), b = light(back.slice(0, 3));
    if ((Math.max(a, b) + .05) / (Math.min(a, b) + .05) < 4.5) fixes.push([e, b > .18 ? '#26292B' : '#FFFFFF']);
  }
  for (const [e, c] of fixes) e.style.setProperty('color', c, 'important');
}
// What is needed to find a message again from a paper.
const letter_ = m => ({ acct: m.acct, uid: m.uid, folder: m.folder || '', name: m.name || m.addr, addr: m.addr, subject: m.subject, date: m.date, place: m.place });
// The people a message went to. A press on one shows their card, with mail and files, Write and Add contact.
function addresses_(label, text, known) {
  const all = [...new Set((text || '').match(/[^\s,;<>"]+@[^\s,;<>"]+/g) || [])];
  if (!all.length) return;
  const row = el('div', 'to_'), chip = a => {
    const b = el('button', 'addr', a), name = known.find(p => p[0].toLowerCase() === a.toLowerCase())?.[1] || nameOf(a.toLowerCase());
    if (own(a.toLowerCase())) { b.disabled = true; b.title = 'You'; } else { b.title = name && name !== a ? name : 'Mail, files and contact'; b.onclick = () => person(b, a, name && name !== a ? name : ''); }
    return b;
  };
  const them = el('div', 'them_');
  row.append(el('span', 'small', label === 'to' ? 'To' : 'Cc'), them);
  them.append(...all.slice(0, all.length > 10 ? 8 : 10).map(chip));
  if (all.length > 3) { const b = el('button', 'plain few_', `+${all.length - 3} more`); b.onclick = () => { row.classList.add('all_'); them.querySelector('.rest__')?.click(); }; them.append(b); }
  if (all.length > 10) { const more = el('button', 'plain rest__', `${all.length - 8} more`); more.onclick = () => more.replaceWith(...all.slice(8).map(chip)); them.append(more); }
  $('r-to').append(row);
}
// Messages opened in this session stay at hand.
const letters = new Map();
async function read(m) {
  if (Figures.doc && await Figures.shut() === false) return;
  if (Papers.doc && await Papers.leave() === false) return;
  if (note) keep();
  note = null;
  open = m;
  $('back').textContent = page === 'groups' && group ? group.title : NAMES[page] || KINDS[page];
  $('r-subject').textContent = m.subject;
  $('r-wait').textContent = '';
  const by = el('button', 'by'), firm = m.folder === 'sent' ? el('span') : face(m);
  by.append(firm, m.folder === 'sent' ? m.acct : m.name === m.addr ? m.addr : `${m.name} <${m.addr}>`);
  by.onclick = () => person(by, m.folder === 'sent' ? m.acct : m.addr, m.name);
  by.disabled = m.folder === 'sent';
  if (m.folder !== 'sent') by.title = 'Mail, files and contact';
  $('r-from').replaceChildren(by);
  $('r-to').textContent = new Date(m.date * 1000).toLocaleString(LOC(), { dateStyle: 'medium', timeStyle: 'short' });
  $('r-tools').replaceChildren(...(m.folder ? [] : [tools(m)]));
  $('r-files').replaceChildren();
  $('r-book').replaceChildren();
  $('r-blocked').hidden = true;
  const place_ = `${m.acct} ${m.folder || 'inbox'} ${m.uid}`, had = letters.get(place_);
  if (!had) letter.textContent = m.excerpt || '';
  if (!had) $('r-wait').textContent = 'Opening the message.';
  if (!had) letter.prepend(Object.assign(el('style'), { textContent: ':host{white-space:pre-wrap;font-size:15px;line-height:1.6;color:#26292B}' }));
  draw();
  $('letter').scrollTop = 0;
  $('reader').focus();
  const date_ = $('r-to').textContent, ask = whole => invoke('open_message', { acct: m.acct, uid: m.uid, folder: m.folder || 'inbox', whole }), stay = got => {
    view = got.view;
    letters.set(place_, { message: got.message });
    if (letters.size > 30) letters.delete(letters.keys().next().value);
  };
  let shown = '', rest_ = null;
  const whole_ = () => rest_ ||= ask(true).catch(e => { rest_ = null; throw e; });
  // `more` says that only the first part of a long message is here yet.
  const show = (f, more) => {
    $('r-to').textContent = date_;
    $('r-wait').textContent = more ? 'Loading the rest of this message.' : '';
    $('r-files').replaceChildren();
    $('r-tools').replaceChildren(...(m.folder ? [] : [tools(m)]));
    for (const [label, l] of [['to', f.to], ['cc', f.cc]]) addresses_(label, l, f.people || []);
    $('r-book').lastFull = f;
    to_book(m, f);
    if (m.folder !== 'junk' && m.folder !== 'trash') $('r-tools').prepend(...answers(m, f, more && whole_), ...(m.folder ? [] : [el('i', 'rule')]));
    if ($('r-tools').querySelector('.fold_,.pickone')) $('r-tools').append(more_tools());
    // The HTML was cleaned in Rust, and the page's policy blocks scripts and remote files.
    const sheet = `<style>:host{font-size:15px;line-height:1.6;color:#26292B}a{color:#4F5E64}table{max-width:100%}pre{white-space:pre-wrap}blockquote{margin:12px 0;padding-left:14px;border-left:2px solid #DDD8D0;color:#4A4843}img{max-width:100%}img[height]{height:auto}</style>`;
    const quiet = m.folder === 'junk' || m.folder === 'trash' || m.place === 'aside';
    if (f.html !== shown) paint(sheet, f.html, !quiet);
    shown = f.html;
    $('r-show').onclick = () => { paint(sheet, f.html, true); $('r-blocked').hidden = true; };
    $('r-blocked').hidden = !quiet || !/<img[^>]+src=/.test(f.html);
    const met = new Set();
    f.files.forEach((x, i) => {
      if (x.inside) return;
      const save_ = () => invoke('save_file', { acct: m.acct, uid: m.uid, folder: m.folder || 'inbox', index: i }).then(p => say(`Saved in Downloads as ${p}.`)).catch(e => say(String(e), true));
      if (x.invites?.length) {
        // The same invitation often comes twice, in the text and as a file.
        for (const e of x.invites) { const k = `${e.id} ${e.start}`; if (!met.has(k)) $('r-files').append(invited(e, m, save_)); met.add(k); }
        return;
      }
      const c = el('div', 'file-chip'), b = el('button', 'plain', 'Save'), key = `${place_} ${i}`;
      c.dataset.file = key;
      b.setAttribute('aria-label', `Save ${x.name}`);
      c.append(icon('clip'), el('b', 'theirs', x.name), el('span', 'small', size(x.size)));
      b.onclick = async () => {
        b.disabled = true;
        try { say(`Saved in Downloads as ${await invoke('save_file', { acct: m.acct, uid: m.uid, folder: m.folder || 'inbox', index: i })}.`); } catch (e) { say(String(e), true); }
        b.disabled = false;
      };
      $('r-files').append(c);
      const from = { acct: m.acct, uid: m.uid, folder: m.folder || 'inbox', index: i };
      const into = /\.docx$/i.test(x.name) && (async () => {
        const p = await invoke('file', from), g = groups.find(g => g.members.some(q => q.addr === m.addr.toLowerCase()));
        await Papers.openFile({ name: x.name, data: p.data }, g && { group: g.id, file: stem(x.name) }, letter_(m), true);
      });
      const act = (label, what, go) => { const w = el('button', 'plain', label); w.setAttribute('aria-label', what); w.onclick = async () => { w.disabled = true; try { await go(); } catch (e) { say(String(e), true); } w.disabled = false; }; c.append(w); };
      if (Viewer.reads(x.name)) {
        const show = () => Viewer.open({ name: x.name, data: invoke('file', from).then(d => d.data) }, () => invoke('save_file', from), into, key);
        act('Read', `Read ${x.name}`, show);
        c.lastChild.classList.add('reads_');
        const n = c.querySelector('b');
        n.classList.add('opens'); n.title = 'Read'; n.onclick = show;
      }
      if (into) act('Edit', `Open ${x.name} in Write & Draw`, into);
      c.append(b);
    });
    Viewer.mark();
    draw();
  };
  try {
    const got = had || await ask(false);
    if (!had) got.more ? view = got.view : stay(got);
    if (open !== m) return draw();
    show(got.message, got.more);
    if (!got.more) return;
    const all = await whole_();
    stay(all);
    if (open === m) show(all.message); else draw();
  } catch (e) {
    if (open !== m) return;
    $('r-wait').textContent = '';
    if (shown) $('r-files').replaceChildren(el('span', 'small', String(e))); else letter.textContent = String(e);
  }
}
function close() { if (note) keep(); note = null; open = null; adding = false; draw(); }

// ---- Writing
const own = a => view.accounts.some(x => x.user.toLowerCase() === a.toLowerCase() || (x.alias && x.alias === a.toLowerCase()));
const split = s => s.split(/[,;，；、\n]/).map(x => x.trim()).filter(Boolean);
// An answer goes out from the address the message came to.
const reached = (m, f) => { const a = account(m.acct).alias, all = [...split(f.to), ...split(f.cc)].map(x => x.toLowerCase()); return m.folder === 'sent' || !all.includes(m.acct.toLowerCase()) || all.includes(a) ? a || '' : ''; };
let forwarding = null;
function answers(m, f, whole) {
  const from = m.acct, base = m.subject.replace(/^((re|fwd?|aw|回复|答复|转发)\s*[:：]\s*)+/i, '');
  const to = m.folder === 'sent' ? f.to : f.answer, rest = [...split(f.to), ...split(f.cc)].filter(a => !own(a) && !split(to).includes(a));
  const who = m.folder === 'sent' ? m.acct : m.name;
  const quote = `\n\n\nOn ${new Date(m.date * 1000).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}, ${who} wrote:\n${f.text.split('\n').map(l => l.startsWith('>') ? '>' + l : '> ' + l).join('\n')}`;
  const back = { acct: from, to, subject: 'Re: ' + base, body: quote, reply_id: f.id, reply_uid: m.folder ? null : m.uid, from: reached(m, f) };
  const make = (t, go) => { const b = el('button', 'soft', t); b.onclick = () => go(b); return b; };
  const out = [make('Reply', () => write(back))];
  out[0].className = 'go';
  if (rest.length) out.push(make('Reply all', () => write({ ...back, cc: rest.join(', ') })));
  out.push(make('Forward', async b => {
    if (forwarding === m) return;
    b.disabled = true;
    forwarding = m;
    try {
      // Only the first part of a long message may be here yet, without all of its files.
      if (whole) f = (await whole()).message;
      const files = [], left_out = [];
      let all_ = 0;
      for (let i = 0; i < f.files.length; i++) {
        // Logos of a signature stay behind, a small plot in the text does not.
        if (f.files[i].inside && !f.files[i].shows) continue;
        if (all_ + f.files[i].size > 18e6) { left_out.push(f.files[i].name); continue; }
        all_ += f.files[i].size;
        files.push(await invoke('file', { acct: m.acct, uid: m.uid, folder: m.folder || 'inbox', index: i }));
      }
      if (open !== m || note) return;
      if (left_out.length) say(`${left_out.join(', ')} was not added: files of more than 18 MB together do not fit in one message.`, true);
      write({ acct: from, subject: 'Fwd: ' + base, body: `\n\n\nForwarded message\nFrom: ${who}${m.folder ? '' : ` <${m.addr}>`}\nDate: ${new Date(m.date * 1000).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}\nSubject: ${m.subject}\nTo: ${f.to}\n\n${f.text}`, files });
    } catch (e) { say(String(e), true); } finally { forwarding = null; b.disabled = false; }
  }));
  out.at(-1).classList.add('fold_');
  return out;
}
let saving, sending = null;
const account = user => view.accounts.find(a => a.user === user) || {};
const signature = user => account(user).signature || '';
const senders = () => view.accounts.flatMap(a => [...(a.alias ? [[a.user + ' ' + a.alias, a.user, a.alias]] : []), [a.user + ' ', a.user, '']]);
const sender = (user, from) => { const n = account(user).nick || account(user).name; return n && n !== user ? `${n} <${from || user}>` : from || user; };
// Puts a signature above the quoted text, or replaces the one of another account.
function signed(body, was, now) {
  const at = was ? body.indexOf('\n\n' + was) : -1;
  if (at >= 0) return body.slice(0, at) + (now && '\n\n' + now) + body.slice(at + 2 + was.length);
  if (!now) return body;
  const tail = note.tail && body.endsWith(note.tail) ? note.tail : '';
  return body.slice(0, body.length - tail.length) + '\n\n' + now + tail;
}
function write(d = {}) {
  if (Figures.doc) { Figures.shut().then(left => left !== false && write(d)); return; }
  if (Papers.doc) { Papers.leave().then(left => left !== false && write(d)); return; }
  if (sending && d.id === sending.id) return say('This message is being sent.');
  if (note) keep();
  note = { id: crypto.randomUUID(), acct: only || usual_(), to: '', cc: '', bcc: '', subject: '', body: '', reply_uid: null, reply_id: '', ...d, files: d.files || [] };
  if (!view.accounts.some(a => a.user === note.acct)) note.acct = usual_();
  note.from ??= account(note.acct).alias || '';
  if (note.from && note.from !== account(note.acct).alias) note.from = '';
  if (d.id && view.drafts.some(x => x.id === d.id)) fetch_files(note);
  if (!d.id) {
    note.html = `${lines_of(note.start || '')}${sig_of(note.acct)}${lines_of(note.body.replace(/^\n\n/, ''))}`;
  }
  $('w-from').textContent = sender(note.acct, note.from);
  for (const k of ['to', 'cc', 'bcc', 'subject']) $('w-' + k).value = note[k];
  $('w-text').innerHTML = Papers.clean(note.html || lines_of(note.body));
  note.font ||= localStorage.mailfont || 'Arial';
  letterhead();
  $('w-saved').textContent = '';
  extra(!!(note.cc || note.bcc));
  attached();
  draw();
  const at = note.to ? $('w-text') : $('w-to');
  at.focus();
  const top_ = $('w-text').firstChild;
  if (top_ && at === $('w-text')) getSelection().collapse(top_, 0);
  at.scrollTop = 0;
}
function extra(on) { $('w-cc-line').hidden = $('w-bcc-line').hidden = !on; $('w-more').hidden = on; }
function gather() {
  for (const k of ['to', 'cc', 'bcc', 'subject']) note[k] = $('w-' + k).value;
  note.html = $('w-text').innerHTML;
  note.body = words_in($('w-text')).join('\n').replace(/\u00a0/g, ' ').replace(/\s+$/, '');
  return note;
}
const blank = d => !d.invite && !d.files?.length && !(d.to + d.cc + d.bcc + d.subject + d.body.trim().replace(signature(d.acct).trim(), '')).trim();
// The files of a draft are kept beside it. They come back when the draft is opened, and are written only when others were chosen.
const print_ = l => l.map(f => `${f.name}/${f.data.length}`).join('|');
function fetch_files(n) {
  n.coming = invoke('draft_files', { id: n.id, files: null }).then(l => { n.kept = print_(l); n.files = [...l, ...n.files]; }, e => { n.lost = true; say(String(e), true); }).then(() => { n.coming = null; if (note === n && l_(n)) attached(); });
}
const l_ = n => n.files.length > 0;
async function keep_files(n) {
  await n.coming;
  const now_ = print_(n.files), was = n.kept || '';
  if (now_ === was || n.lost && !n.files.length) return;
  n.kept = now_;
  try { await invoke('draft_files', { id: n.id, files: n.files }); } catch (e) { n.kept = was; throw e; }
}
// Saves the draft in this app. Gives false when that did not work.
async function keep() {
  clearTimeout(saving);
  if (!note || sending === note) return;
  const n = note, d = { ...gather(), files: [], coming: null };
  if (blank({ ...d, files: n.files }) && !n.kept || (!n.touched && !view.drafts.some(x => x.id === d.id))) return;
  try {
    view = await invoke('save_draft', { draft: d });
    await keep_files(n);
    $('n-drafts').textContent = view.drafts.filter(mine).length || '';
    if (note?.id === d.id) $('w-saved').textContent = 'Draft saved';
    else draw();
  } catch (e) { say(String(e), true); return false; }
}
async function discard(d) {
  if (!(blank(d) && !view.drafts.some(x => x.id === d.id)) && !await ask('Delete this draft?', 'It cannot be brought back.', 'Delete')) return;
  clearTimeout(saving);
  if (note?.id === d.id) note = null;
  try { view = await invoke('drop_draft', { id: d.id }); } catch (e) { say(String(e), true); }
  draw();
}
function attached() {
  $('w-files').querySelectorAll('.file').forEach(x => x.remove());
  note.files.forEach((f, i) => {
    const b = el('button', 'soft file', `${f.name} (${size(f.data.length * .75)})  ×`);
    b.setAttribute('aria-label', `Remove ${f.name}`);
    b.onclick = () => { note.files.splice(i, 1); edited(); };
    $('w-files').append(b);
  });
  $('w-files').querySelector('.meet')?.remove();
  $('w-meet').hidden = !!note.invite;
  if (note.invite) {
    const i = note.invite, c = el('div', 'meet'), t = el('div'), a = el('button', 'soft', 'Change'), x = el('button', 'plain', 'Remove');
    t.append(el('b', '', i.title), el('span', 'small', [meeting(i), i.place].filter(Boolean).join('. ')));
    a.type = x.type = 'button';
    a.onclick = invite_;
    x.onclick = () => { note.invite = null; edited(); };
    c.append(icon('calendar'), t, a, x);
    $('w-files').prepend(c);
  }
}
// The day and time of an invitation, as the writer sees them.
function meeting(i) {
  const d = new Date(i.start.length > 10 ? i.start : i.start + 'T12:00'), past = new Date(i.start.length > 10 ? i.start : i.start + 'T23:59') < new Date();
  return `${d.toLocaleDateString(LOC(), { weekday: Tongue.now === 'zh' ? 'short' : 'long', month: 'long', day: 'numeric' })}, ${i.start.length > 10 ? `${i.start.slice(11)} to ${i.end.slice(11)}` : 'all day'}${past ? ' (in the past)' : ''}`;
}
function edited() { note.touched = true; $('w-saved').textContent = ''; attached(); clearTimeout(saving); saving = setTimeout(keep, 800); }
function invite_() {
  const i = note.invite, next = new Date(Date.now() + 864e5);
  $('i-title').value = i ? i.title : $('w-subject').value.trim();
  $('i-day').value = i ? i.start.slice(0, 10) : iso(next);
  $('i-start').value = i ? i.start.slice(11) : '10:00';
  $('i-end').value = i ? i.end.slice(11) : '11:00';
  $('i-place').value = i?.place || '';
  $('i-note').textContent = `Times are in your time zone (${Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ')}); others see their own. Leave them empty for a whole day. Everyone in To and Cc gets it when you send.`;
  $('inv').showModal();
  ($('i-title').value ? $('i-day') : $('i-title')).focus();
}
$('w-meet').onclick = invite_;
$('i-no').onclick = () => $('inv').close();
// The end follows the start, so that the length stays.
{ let was = ''; $('i-start').onfocus = () => { was = $('i-start').value; };
  $('i-start').onchange = () => {
    const m = s => s.slice(0, 2) * 60 + +s.slice(3), a = $('i-start').value, b = $('i-end').value;
    if (!a) $('i-end').value = '';
    else { const n = Math.min(m(a) + Math.max(was && b ? m(b) - m(was) : 60, 15), 1439); $('i-end').value = `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; }
    was = a;
  }; }
$('inv').querySelector('form').onsubmit = e => {
  e.preventDefault();
  const d = $('i-day').value, a = $('i-start').value, b = $('i-end').value;
  if (!!a !== !!b || (a && b <= a)) { $('i-note').textContent = 'The end has to be later than the start, on the same day.'; $('i-end').focus(); return; }
  const utc = t => new Date(`${d}T${t}`).toISOString().replace(/[-:]|\.\d+/g, ''), after = new Date(d + 'T12:00');
  after.setDate(after.getDate() + 1);
  note.invite = { id: note.invite?.id || `${crypto.randomUUID()}@scholia`, title: $('i-title').value.trim(), place: $('i-place').value.trim(), start: a ? `${d}T${a}` : d, end: a ? `${d}T${b}` : d, from: a ? utc(a) : d.replace(/-/g, ''), until: a ? utc(b) : iso(after).replace(/-/g, '') };
  if (!$('w-subject').value.trim()) $('w-subject').value = note.invite.title;
  $('inv').close();
  edited();
};
async function attach(list) {
  const d = note;
  for (const f of list) {
    if (d.files.reduce((n, x) => n + x.data.length * .75, f.size) > 18e6) { say(`${f.name} was not added: files of more than 18 MB together do not fit in one message.`, true); continue; }
    try {
      const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(`${f.name} could not be read.`); r.readAsDataURL(f); });
      d.files.push({ name: f.name, kind: f.type || 'application/octet-stream', data: url.slice(url.indexOf(',') + 1) });
    } catch (e) { say(String(e), true); }
  }
  added_(d);
}
// The message may have been left while its files were read.
function added_(d) { if (note === d) edited(); else if (view.drafts.some(x => x.id === d.id)) keep_files(d).catch(e => say(String(e), true)); }
// ---- The message itself: a few fonts, simple formatting and the signature.
const MAILFONTS = { Arial: 'Arial, Helvetica, sans-serif', Verdana: 'Verdana, Geneva, sans-serif', Tahoma: 'Tahoma, Geneva, sans-serif', Georgia: 'Georgia, serif' };
const lines_of = t => t.split('\n').map(l => `<div>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;') || '<br>'}</div>`).join('');
const sig_of = a => { const s = signature(a).trim(); return s ? `${lines_of('')}<div class="sig">${lines_of(s)}</div>` : ''; };
// The words of the message, line by line, with marks for lists and the address of links.
function words_in(box) {
  const out = [];
  let now = null;
  const add = t => { now = (now ?? '') + t; }, end = () => { if (now !== null) out.push(now); now = null; };
  const walk = n => {
    if (n.nodeType === 3) return n.data && add(n.data);
    if (n.nodeType !== 1) return;
    if (n.tagName === 'BR') { if (now === null) now = ''; return end(); }
    const block = /^(DIV|P|LI|UL|OL|BLOCKQUOTE|H\d)$/.test(n.tagName);
    if (block) end();
    if (n.tagName === 'LI') add(n.parentElement.tagName === 'OL' ? `${[...n.parentElement.children].indexOf(n) + 1}. ` : '- ');
    n.childNodes.forEach(walk);
    if (n.tagName === 'A' && /^https?:/.test(n.getAttribute('href') || '') && n.textContent.trim() !== n.getAttribute('href')) add(` (${n.getAttribute('href')})`);
    if (block) end();
  };
  box.childNodes.forEach(walk);
  end();
  return out;
}
// The signature goes under the person's own words and above the message they answer.
function after_words(f) {
  const all = [...$('w-text').children], at = all.find(e => /^On .+ wrote:$|^Forwarded message$/.test(e.textContent.trim()));
  at ? at.before(f) : $('w-text').append(f);
}
function letterhead() {
  $('w-text').style.fontFamily = MAILFONTS[note.font] || MAILFONTS.Arial;
  $('w-font').textContent = note.font;
  $('w-sig').textContent = signature(note.acct).trim() ? 'Signature' : 'Add signature';
}
const changed_ = () => $('w-text').dispatchEvent(new Event('input', { bubbles: true }));
$('w-tools').onmousedown = e => e.preventDefault();
for (const [id, cmd] of [['w-b', 'bold'], ['w-i', 'italic'], ['w-u', 'underline'], ['w-ul', 'insertUnorderedList'], ['w-ol', 'insertOrderedList']]) $(id).onclick = () => { $('w-text').focus(); document.execCommand('styleWithCSS', false, false); document.execCommand(cmd); };
$('w-clear').onclick = () => { $('w-text').focus(); if (getSelection().isCollapsed) return say('Select the text first.'); document.execCommand('removeFormat'); document.execCommand('unlink'); };
$('w-font').onclick = () => menu($('w-font'), 'Font of the message', Object.keys(MAILFONTS).map(f => [f, f]), note.font, f => { note.font = localStorage.mailfont = f; letterhead(); changed_(); });
let link_at = null;
$('w-link').onclick = () => { const s = getSelection(); if (!s.rangeCount || !$('w-text').contains(s.anchorNode)) $('w-text').focus(); link_at = getSelection().getRangeAt(0).cloneRange(); $('l-url').value = ''; $('lnk').showModal(); };
$('l-no').onclick = () => $('lnk').close();
$('lnk').querySelector('form').onsubmit = e => {
  e.preventDefault();
  let u = $('l-url').value.trim();
  if (!/^(https?:|mailto:)/i.test(u)) u = (/^[^\s\/]+@[^\s\/]+$/.test(u) ? 'mailto:' : 'https://') + u;
  $('lnk').close();
  $('w-text').focus();
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(link_at);
  if (s.isCollapsed) document.execCommand('insertHTML', false, (a => { a.href = u; return a.outerHTML; })(el('a', '', u.replace(/^mailto:/, '')))); else document.execCommand('createLink', false, u);
};
// Short messages to start from. Words in square brackets are for the person to fill in.
const LETTERS = [
  ['Ask for a meeting', 'Meeting about [topic]', 'Dear [name],\n\nCould we meet for 30 minutes to talk about [topic]? I am free on [day] and [day].\n\nI would like to discuss:\n1. [first point]\n2. [second point]\n\nBest wishes,'],
  ['Send a draft to co-authors', 'Draft for your comments: [title]', 'Dear all,\n\nPlease find attached the draft of our manuscript “[title]”. I would be grateful for your comments by [date].\n\nPlease use tracked changes in the file. I would especially like your view on [section].\n\nBest wishes,'],
  ['Ask for data or a paper', 'Request for data: [paper]', 'Dear Dr. [name],\n\nI read your paper “[title]” with great interest. I work on [topic] at [institution].\n\nWould you be able to share [data or paper]? I would use it for [purpose] and cite it accordingly.\n\nThank you and best wishes,'],
  ['Follow up', 'Following up: [topic]', 'Dear [name],\n\nI am following up on my message of [date] about [topic]. Could you let me know [question] by [date]?\n\nBest wishes,'],
  ['Ask an editor about a manuscript', 'Status of manuscript [number]', 'Dear Editor,\n\nI am writing to ask about the status of our manuscript [number], “[title]”, which we submitted on [date].\n\nThank you for your time.\n\nSincerely,'],
];
$('w-start').onclick = () => menu($('w-start'), 'Start from', LETTERS.map((l, i) => [String(i), l[0]]), '', i => {
  const [, subject, text] = LETTERS[+i], box = $('w-text'), t = document.createElement('template');
  if (!$('w-subject').value.trim()) $('w-subject').value = subject;
  t.innerHTML = lines_of(text);
  while (box.firstElementChild && !box.firstElementChild.matches('.sig') && !box.firstElementChild.textContent.trim() && box.children.length > 1 && !box.children[1].matches('.sig')) box.firstElementChild.remove();
  box.prepend(t.content);
  changed_();
});
$('w-sig').onclick = () => { $('s-text').value = signature(note.acct); $('s-who').textContent = `For mail from ${note.acct}`; $('sgn').showModal(); $('s-text').focus(); };
$('s-no').onclick = () => $('sgn').close();
$('sgn').querySelector('form').onsubmit = async e => {
  e.preventDefault();
  const a = account(note.acct);
  try { view = await invoke('set_account', { acct: a.user, nick: a.nick || '', alias: (a.alias || '').split('@')[0], signature: $('s-text').value }); } catch (x) { return say(String(x), true); }
  $('sgn').close();
  delete typed[a.user];
  const t = document.createElement('template'), was = $('w-text').querySelector('.sig');
  t.innerHTML = sig_of(a.user);
  if (was) was.replaceWith(...(t.content.querySelector('.sig') ? [t.content.querySelector('.sig')] : [])); else after_words(t.content);
  letterhead();
  changed_();
};
// Pasted text comes without its formatting. Pasted pictures become attachments.
PRESS.steady($('w-text'), { plain: true });
$('w-text').addEventListener('paste', e => {
  e.preventDefault();
  const f = [...e.clipboardData.files], t = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  if (t) document.execCommand('insertText', false, t); else if (f.length) attach(f);
});
$('w-text').addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length) attach([...e.dataTransfer.files]); });
document.addEventListener('selectionchange', () => { if (note && $('w-text').contains(getSelection().anchorNode)) for (const [id, c] of [['w-b', 'bold'], ['w-i', 'italic'], ['w-u', 'underline']]) $(id).setAttribute('aria-pressed', document.queryCommandState(c)); });
$('compose').onclick = () => write();
// ---- Side panels: the edge can be dragged, and a press on its arrow folds the panel away.
function grip(id, panel, side, key, usual, least, most) {
  const g = $(id), p = $(panel), b = el('button'), left = side === 'left';
  let width = +localStorage[`w-${key}`] || usual, shut = localStorage[`shut-${key}`] === 'yes', heavy = false;
  b.type = 'button';
  b.append(icon('fold'));
  g.append(b);
  Object.assign(g, { tabIndex: 0, title: 'Drag to change the width. Double-click for the usual width.' });
  for (const [k, v] of Object.entries({ role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Panel width', 'aria-valuemin': least, 'aria-valuemax': most })) g.setAttribute(k, v);
  g.classList.add(side);
  const room = () => Math.max(least, Math.min(most, g.parentElement.clientWidth - 480)), put = keep => {
    const begun = performance.now();
    p.style.width = `${width}px`;
    p.classList.toggle('shut', shut);
    g.classList.toggle('shut', shut);
    p.parentElement.style.setProperty('--panel', shut ? '18px' : p.style.width);
    b.setAttribute('aria-label', b.title = shut ? 'Show the panel' : 'Hide the panel');
    g.setAttribute('aria-valuenow', shut ? 0 : Math.round(width));
    if (keep) { localStorage[`w-${key}`] = Math.round(width); localStorage[`shut-${key}`] = shut ? 'yes' : ''; }
    // A long paper takes a while to lay out. Then only the edge moves until the mouse is let go.
    else { void p.offsetWidth; $('p-page').offsetHeight; heavy ||= performance.now() - begun > 24; }
  };
  const fold = g.fold = to => { shut = to; if (!shut && width < least) width = usual; put(true); };
  b.onclick = e => { e.stopPropagation(); fold(!shut); };
  b.onpointerdown = e => e.stopPropagation();
  g.ondblclick = e => { if (e.target.closest('button')) return; width = usual; fold(false); };
  g.onkeydown = e => {
    if (e.target !== g) return;
    const d = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
    if (e.key === 'Enter') { e.preventDefault(); fold(!shut); }
    if (d && !shut) { e.preventDefault(); width = Math.max(least, Math.min(room(), width + (left ? d : -d))); put(true); }
  };
  g.onpointerdown = e => {
    if (e.button) return;
    e.preventDefault();
    const from = e.clientX, was = shut ? 0 : p.offsetWidth;
    let next = 0, moved = false;
    heavy = false;
    try { g.setPointerCapture(e.pointerId); } catch {}
    document.body.classList.add('dragging');
    g.classList.add('on');
    const place = x => { const w = was + (left ? x - from : from - x); shut = w < least * .6; width = Math.max(least, Math.min(room(), w)); };
    g.onpointermove = e => {
      if (Math.abs(e.clientX - from) > 3) moved = true;
      if (!moved) return;
      place(e.clientX);
      if (heavy) { g.style.transform = `translateX(${e.clientX - from}px)`; return; }
      next ||= requestAnimationFrame(() => { next = 0; put(); });
    };
    g.onpointerup = g.onpointercancel = () => {
      cancelAnimationFrame(next);
      g.onpointermove = g.onpointerup = g.onpointercancel = null;
      g.style.transform = '';
      g.classList.remove('on');
      document.body.classList.remove('dragging');
      if (moved) put(true);
    };
  };
  put(true);
  p.style.maxWidth = 'calc(100% - 420px)';
  if (side === 'right') new ResizeObserver(() => { if (!shut && p.offsetWidth) p.parentElement.style.setProperty('--panel', `${p.offsetWidth}px`); }).observe(p);
}
grip('g-nav', 'nav', 'left', 'nav', 212, 190, 340);
grip('g-side', 'p-side', 'right', 'side', 276, 230, 520);
if (!BESIDE_ID) grip('g-beside', 'p-beside', 'right', 'beside', 480, 300, 1400);
if (!BESIDE_ID) grip('g-pdf', 'pdf', 'right', 'pdf', 560, 320, 1600);
grip('g-day', 'c-side', 'right', 'day', 280, 220, 440);
// ---- The guide. It opens by itself the first time, and after an update with what is new.
const GUIDE = [
  ['inbox', 'Inbox', 'Mail worth reading, sorted by kind. The rest waits in Set aside.'],
  ['groups', 'Network', 'Groups for your projects, with their mail and files. Private to you.'],
  ['papers', 'Write & Draw', 'Concept figures, journal templates, Word files, Zotero, suggestions, comments and shared projects.'],
  ['calendar', 'Calendar', 'Flights, bills and invitations are added from your mail.'],
  ['contacts', 'Contacts', 'Only the people you add, with suggestions below.'],
  ['search', 'Search', 'Words, titles and people in all your mailboxes.'],
];
const NEWS = { id: '0.28', items: [
  ['papers', 'Refine your text', 'Select text in a paper, or write a message, and press AI refine. Gemini, Claude, OpenAI or another model suggests better wording, and you accept or reject each change in the AI refine box. It needs your own key.'],
  ['papers', 'Keyboard shortcuts', 'Rest the pointer on the small keyboard at the bottom right of a paper to see them all.'],
  ['folder', 'Keep PDFs and slides with your papers', 'Under Write & Draw, press Open from, or drag files from your computer onto a project. Press a file to read it on the right.'],
  ['accounts', 'Updates inside the app', 'When a newer version is out, a small card shows what is new. Press Update there, or later at the bottom left.'],
  ['accounts', 'App in Chinese', 'Choose English or 中文 under Settings, Language. Papers and mail stay in their own language.'],
  ['papers', 'Move sections', 'Drag a section in the Outline to another place of its level. Numbers of sections, figures and tables follow, also where the text names them.'],
  ['papers', 'Change the journal', 'Under Page, press Change the template. Sections, styles, citations and limits follow the new journal, and your words stay.'],
  ['papers', 'Replace a picture', 'Right-click a picture in a paper, or choose it and paste. Its number, caption and width stay.'],
  ['papers', 'Copy the format', 'Press the brush beside Undo and then choose other text. Press it twice to use it more than once.'],
  ['papers', 'Choose whole lines', 'Click to the left of a line. Pull down for more lines, or click twice for the paragraph.'],
  ['folder', 'Figures in projects', 'Drag a figure to the project of its paper, or press Move to in its menu. A project can also start a new figure.'],
  ['papers', 'Write is now Write & Draw', 'Open figures stand in the same row of tabs as papers. Drag the tabs to change their order.'],
  ['papers', 'Temporary holds figures too', 'New figures wait there, at the foot of the page, until you put them in a paper, in a project or in Figures.'],
  ['papers', 'Figures from PowerPoint', 'Under Write & Draw, press From PowerPoint beside Figures and choose the slides. Each one becomes a figure that you can change.'],
  ['papers', 'Draw concept figures', 'Press New figure under Write & Draw, or Insert and then Draw a figure. Lines hold on to the shapes, and formulas are written between dollar signs.'],
  ['papers', 'Change a drawing as on a slide', 'Press a shape with the right button to copy it, group it, put it in front or copy its look. Colors, gradients and arrowheads are on the right.'],
  ['papers', 'Drawings stay up to date', 'Put in paper gives a figure its number and caption. Double-click it in the paper to change it.'],
  ['calendar', 'Meetings that repeat', 'A weekly meeting is in the calendar every week, without the ones that were cancelled.'],
  ['papers', 'Figures of every kind', 'Insert asks whether a figure or table is for the main text, Extended Data, the supplement, or a series with a name of your own.'],
  ['papers', 'Refer to them in two steps', 'Insert, then Refer to: choose figure, table or equation first, then the number and caption. The number follows by itself.'],
  ['search', 'Find and replace', 'Press Find in a paper, or Command and F. Replace one place or all of them.'],
  ['drafts', 'Text colors', 'Press A for the last color, or the arrow beside it for the list and for a palette with colors of your own.'],
] };
function guide(all) {
  $('u-title').textContent = all ? 'What Scholia does' : 'New in this version';
  $('u-list').replaceChildren(...(all ? GUIDE : NEWS.items).map(([k, t, d]) => {
    const b = el('button', 'tip'), x = el('span');
    b.type = 'button';
    x.append(el('b', '', t), el('span', '', d));
    b.append(icon(k), x);
    b.onclick = () => { $('tour').close(); if (k === 'search') return $('find').focus(); if (t === 'Keyboard shortcuts') return Papers.keys(); group = null; go(k); };
    return b;
  }));
  $('u-all').hidden = all;
  if (!$('tour').open) $('tour').showModal();
  $('tour').querySelector('.go').focus();
  localStorage.guide = NEWS.id;
}
$('guide').onclick = () => guide(true);
$('u-all').onclick = () => guide(true);
function greet() { if (view?.accounts?.length && !WEB && localStorage.guide !== NEWS.id && !document.querySelector('dialog[open]')) guide(!localStorage.guide); }
setTimeout(greet, 1500);
$('w-from').onclick = () => menu($('w-from'), '', senders().map(([k, u, f]) => [k, sender(u, f)]), `${note.acct} ${note.from}`, k => {
  const [, a, from] = senders().find(x => x[0] === k);
  note.from = from;
  const was = $('w-text').querySelector('.sig'), next = document.createElement('template');
  next.innerHTML = sig_of(a);
  if (was) was.replaceWith(next.content); else if (next.content.firstChild) after_words(next.content);
  note.acct = a;
  $('w-from').textContent = sender(a, from);
  letterhead();
  note.touched = true;
  keep();
});
$('w-back').onclick = close;
$('w-more').onclick = () => { extra(true); $('w-cc').focus(); };
$('w-drop').onclick = () => discard(gather());
$('w-attach').onclick = () => menu($('w-attach'), '', [['folder', 'From this computer…'], ['papers', 'From Write & Draw…', 'As a Word document']], '', k => k === 'folder' ? $('w-pick').click() : from_write());
// Papers from Write, chosen from a list. Each becomes a Word file, as it is now.
function from_write() {
  const all = Papers.all(), box = $('f-list'), folders = [...new Set(all.map(p => p.folder))].sort((a, b) => !a - !b || a.localeCompare(b));
  if (!all.length) return say('There are no papers in Write & Draw yet.');
  box.replaceChildren(...folders.flatMap(f => [el('p', 'small', f || Papers.area()), ...all.filter(p => p.folder === f).map(p => { const l = el('label'), c = el('input'); c.type = 'checkbox'; c.value = p.id; c.onchange = () => { $('f-yes').disabled = !box.querySelector(':checked'); }; l.append(c, el('span', '', p.name)); return l; })]));
  $('f-yes').disabled = true;
  $('frw').showModal();
}
$('f-no').onclick = () => $('frw').close();
$('frw').querySelector('form').onsubmit = async e => {
  e.preventDefault();
  const d = note, ids = [...$('f-list').querySelectorAll(':checked')].map(c => c.value);
  $('frw').close();
  $('w-attach').disabled = true;
  $('w-attach').textContent = 'Adding';
  for (const id of ids) try {
    const f = await Papers.file_of(id);
    if (d.files.reduce((n, x) => n + x.data.length * .75, f.data.length * .75) > 18e6) { say(`${f.name} was not added: files of more than 18 MB together do not fit in one message.`, true); continue; }
    d.files.push({ name: f.name, kind: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', data: f.data });
    added_(d);
  } catch (x) { say(String(x), true); }
  $('w-attach').disabled = false;
  $('w-attach').textContent = 'Attach files';
};
$('w-pick').onchange = () => { attach([...$('w-pick').files]); $('w-pick').value = ''; };
$('write').oninput = e => {
  if (e.target === $('w-pick')) return;
  note.touched = true;
  $('w-saved').textContent = '';
  clearTimeout(saving);
  saving = setTimeout(keep, 1500);
  if (['w-to', 'w-cc', 'w-bcc'].includes(e.target.id)) suggest(e.target);
};
// People for the address that is being typed.
function suggest(i) {
  const at = i.value.search(/[^,;，；、]*$/), start = i.value.slice(0, at), q = i.value.slice(at).trim();
  offer(i, q ? lookup(q, split(start).map(a => a.toLowerCase())) : [], p => { i.value = start + (start ? ' ' : '') + p.addr + ', '; i.dispatchEvent(new Event('input', { bubbles: true })); });
}
// Two full names with a comma between them and one address behind: the first may be a person whose address is missing.
function two_names(s) {
  const full = x => x.trim().split(/\s+/).filter(w => !/^(van|von|de|der|den|del|della|di|da|dos|la|le|el|al|bin|ibn|st\.?|dr\.?|prof\.?)$/i.test(w) && !/^\p{L}\.?$/u.test(w)).length > 1;
  for (const m of String(s || '').replace(/"[^"]*"/g, 'x').matchAll(/(?:^|[,;>，；、\n])\s*([^,;<>@，；、\n]+),\s*([^,;<>@，；、\n]+?)\s*<([^<>]+)>/g)) if (full(m[1]) && full(m[2])) return [m[1].trim(), m[2].trim(), m[3].trim()];
  return null;
}
// Return in an address field must not send the message.
$('write').onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); };
$('write').onsubmit = async e => {
  e.preventDefault();
  if (sending) return;
  const d = gather();
  // "Ann Lee, Bo Li <b@y.org>" can be one name or two people. Only who writes it knows.
  const odd = [d.to, d.cc, d.bcc].map(two_names).find(Boolean);
  if (odd && !await ask(`Is “${odd[0]}, ${odd[1]}” one person?`, `The message goes only to ${odd[2]}. If these are two people, cancel and give ${odd[0]} an address too.`, 'One person, send')) return;
  if (!d.subject.trim() && !await ask('Send without a subject?', 'The message has no subject yet.', 'Send')) return;
  await d.coming;
  if (d.lost && !await ask('Send without the files of this draft?', 'They could not be read. Cancel to add them again.', 'Send without them')) return;
  if (sending || note !== d) return;
  clearTimeout(saving);
  sending = gather();
  $('w-send').disabled = $('w-drop').disabled = $('w-back').disabled = true;
  $('w-send').textContent = 'Sending';
  let failed = false;
  try {
    const got = await invoke('send', { draft: d });
    view = got.view;
    if (note === d) { note = null; open = null; }
    say(got.note || 'Sent.', !!got.note);
  } catch (x) { failed = true; say(note === d ? String(x) : `The message was not sent. It was put in Drafts. ${x}`, true); }
  sending = null;
  // The words of a message that did not go out are kept, also when the page was left meanwhile.
  if (failed) { if (note === d) { d.touched = true; await keep(); } else try { view = await invoke('save_draft', { draft: { ...d, files: [], coming: null } }); await keep_files(d); } catch (x) { note || write({ ...d, files: d.files }); say(String(x), true); } }
  $('w-send').disabled = $('w-drop').disabled = $('w-back').disabled = false;
  $('w-send').textContent = 'Send';
  draw();
};

letter.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  e.preventDefault();
  follow(a.getAttribute('href'));
});
function follow(url) {
  if (/^mailto:/i.test(url)) {
    // A plus sign stands for itself here (RFC 6068).
    const [path, ask_ = ''] = url.slice(7).split('#')[0].split(/\?(.*)/s), say_ = s => { try { return decodeURIComponent(s); } catch { return s; } }, got = {};
    for (const x of ask_.split('&')) { const [, k, v] = x.match(/^([^=]+)=(.*)$/s) || [], n = k && say_(k).toLowerCase(); if (n) got[n] = got[n] ? got[n] + (n === 'body' ? '\n' : ', ') + say_(v) : say_(v); }
    write({ acct: open?.acct, to: [say_(path), got.to].filter(Boolean).join(', '), cc: got.cc || '', bcc: got.bcc || '', subject: (got.subject || '').replace(/[\r\n]+/g, ' '), start: (got.body || '').replace(/\r\n?/g, '\n') });
  } else if (/^https?:/i.test(url)) invoke('open_link', { url }).catch(x => say(String(x), true));
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && open && !note && !document.querySelector('dialog[open],:popover-open')) close(); });
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { group = null; $('find').value = wanted = ''; go(b.dataset.go); });
$('back').onclick = close;
$('c-prev').onclick = () => turn(-1);
$('c-next').onclick = () => turn(1);
$('c-today').onclick = () => { goal = null; toDay(iso(new Date())); };
$('c-date').onchange = () => {
  const d = $('c-date').value, end = iso(plus(firstDay(), WEEKS * 7 - 1));
  if (!d) return;
  if (d < iso(firstDay()) || d > end) return say('The calendar covers one year back and two years ahead.', true);
  goal = null;
  if (picked !== d) pick(d);
  toDay(d);
};
$('c-scroll').onscroll = () => { const h = high(); if (Math.abs(h - week_high) < .01 && Math.abs($('c-scroll').scrollTop - stood * h) > 1) stood = $('c-scroll').scrollTop / h; heading(); clearTimeout(calm); calm = setTimeout(() => goal = null, 160); };
new ResizeObserver(() => {
  if (page !== 'calendar' || $('cal').hidden || !$('c-grid').children.length || !$('c-scroll').clientHeight) return;
  const h = high();
  // Only the width has changed: nothing moves.
  if (Math.abs(h - week_high) < .01) return;
  if (week_high) $('c-scroll').scrollTop = stood * h; else stood = $('c-scroll').scrollTop / h;
  week_high = h;
}).observe($('c-scroll'));
$('c-grid').onclick = e => {
  const d = e.target.closest('.day'), one = e.target.closest('.ev'), more = e.target.closest('.rest_');
  if (!d) return;
  // An event opens its bubble. The day stays chosen, so that the list beside it does not jump away.
  if (picked !== d.dataset.day || !one && !more) pick(d.dataset.day);
  if (one) bubble(one.isConnected ? one : [...$('c-grid').querySelectorAll('.ev')].find(x => x.event?.id === one.event.id && x.event.start === one.event.start) || one, one.event);
  else if (more) day_bubble(more, d.dataset.day);
};
$('c-grid').onkeydown = e => {
  const d = e.target.closest('.day'), step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(d.dataset.day); }
  if (!step) return;
  e.preventDefault();
  const to = document.querySelector(`[data-day="${iso(plus(new Date(d.dataset.day + 'T12:00'), step))}"]`);
  if (to) { d.tabIndex = -1; to.tabIndex = 0; to.focus({ preventScroll: true }); toDay(to.dataset.day); }
};
// ---- Days and times. The system's own fields look different on each computer.
// A field with a day keeps it as 2027-01-05. The button in front of it shows it in words and opens a month.
function day_field(input, name) {
  const face = el('button', 'daybox'), raw = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const show = () => { const v = raw.get.call(input); face.textContent = v ? new Date(v + 'T12:00').toLocaleDateString(LOC(), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : input.id === 'new-until' ? 'No last day' : 'Choose a day'; };
  face.type = 'button';
  face.setAttribute('aria-haspopup', 'dialog');
  face.setAttribute('aria-label', name);
  input.hidden = true;
  Object.defineProperty(input, 'value', { get: () => raw.get.call(input), set: v => { raw.set.call(input, v); show(); } });
  input.focus = () => face.focus();
  input.before(face);
  show();
  face.onclick = e => { e.preventDefault(); month_of(face, input.value || iso(new Date()), v => { input.value = v; input.dispatchEvent(new Event('change', { bubbles: true })); }); };
}
function month_of(from, day, done) {
  const box = $('days'), at = from.getBoundingClientRect(), today = iso(new Date());
  let now = new Date(day + 'T12:00');
  const paint_ = () => {
    const first = new Date(now.getFullYear(), now.getMonth(), 1, 12), head = el('div', 'd-head'), grid = el('div', 'd-grid'), step = (cls, name, n) => { const b = el('button', `soft step ${cls}`); b.type = 'button'; b.setAttribute('aria-label', name); b.onclick = () => { now = new Date(now.getFullYear(), now.getMonth() + n, 1, 12); paint_(); }; return b; };
    head.append(el('b', '', first.toLocaleDateString(LOC(), { month: 'long', year: 'numeric' })), step('', 'Previous month', -1), step('next', 'Next month', 1));
    for (const d of ['S', 'M', 'T', 'W', 'T', 'F', 'S']) grid.append(el('span', '', d));
    for (let i = 0; i < 42; i++) {
      const d = plus(first, i - first.getDay()), s = iso(d), b = el('button', d.getMonth() === first.getMonth() ? '' : 'other', d.getDate());
      b.type = 'button';
      b.dataset.d = s;
      b.tabIndex = s === iso(now) ? 0 : -1;
      if (s === today) b.classList.add('today');
      if (s === day) b.setAttribute('aria-current', 'date');
      b.setAttribute('aria-label', d.toLocaleDateString(LOC(), { weekday: Tongue.now === 'zh' ? 'short' : 'long', month: 'long', day: 'numeric', year: 'numeric' }));
      b.onclick = () => { box.hidePopover(); from.focus(); done(s); };
      grid.append(b);
    }
    box.replaceChildren(head, grid);
  };
  const aim = () => box.querySelector(`[data-d="${iso(now)}"]`)?.focus();
  paint_();
  // Inside a dialog the month has to belong to it, or it cannot be pressed.
  (from.closest('dialog') || document.body).append(box);
  box.showPopover();
  place_at(box, from);
  aim();
  box.onkeydown = e => {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!n) return;
    e.preventDefault();
    now = plus(now, n);
    paint_();
    aim();
  };
}
day_field($('c-date'), 'Go to a day');
day_field($('new-day'), 'Day');
day_field($('new-to'), 'Last day');
day_field($('new-until'), 'Until');
day_field($('i-day'), 'Day');
// "2pm", "930" and "9.30" are times too.
function clock_(s) {
  const m = s.trim().toLowerCase().match(/^(\d{1,2})(?:[:.h ]?(\d{2}))?\s*([ap])?\.?m?\.?$/);
  if (!m) return null;
  let h = +m[1], n = +(m[2] || 0);
  if (m[3]) { if (h < 1 || h > 12) return null; h = h % 12 + (m[3] === 'p' ? 12 : 0); }
  return h < 24 && n < 60 ? `${String(h).padStart(2, '0')}:${String(n).padStart(2, '0')}` : null;
}
addEventListener('change', e => {
  if (!e.target.matches?.('.clock')) return;
  const v = e.target.value.trim(), t = v && clock_(v);
  e.target.setCustomValidity(t === null ? 'Write the time like 14:00 or 2pm.' : '');
  if (t === null) { e.stopImmediatePropagation(); e.target.reportValidity(); } else e.target.value = t;
}, true);
addEventListener('input', e => { if (e.target.matches?.('.clock')) e.target.setCustomValidity(''); }, true);
let dated_for = null, edited_ = null, day_was = '';
function fresh(day, g, old) {
  dated_for = g || null;
  edited_ = null;
  $('new-form').reset();
  for (const o of $('new-rule').querySelectorAll('[data-own]')) o.remove();
  $('new-bad').hidden = true;
  $('new-until').value = '';
  $('new-day').value = $('new-to').value = day || iso(new Date());
  if (old) {
    const e = here(old), d = e.start.slice(0, 10), timed = e.start.length >= 16, rule = (old.rule || '').replace(/;?UNTIL=[^;]*/i, ''), last = (old.rule || '').match(/UNTIL=(\d{4})(\d\d)(\d\d)/i);
    $('new-title').value = old.title;
    $('new-day').value = d;
    // The end of a whole day is the day after it.
    $('new-to').value = !e.end ? d : timed ? e.end.slice(0, 10) : iso(plus(new Date(e.end.slice(0, 10) + 'T12:00'), -1));
    if ($('new-to').value < d) $('new-to').value = d;
    if (timed) { $('new-start').value = e.start.slice(11, 16); $('new-end').value = (e.end || '').slice(11, 16); }
    if (rule && ![...$('new-rule').options].some(o => o.value === rule)) { const o = el('option', '', REPEAT.said(old)); o.value = rule; o.dataset.own = ''; $('new-rule').append(o); }
    $('new-rule').value = rule;
    if (last) $('new-until').value = last.slice(1).join('-');
    edited_ = { old, was: when_() };
  }
  day_was = $('new-day').value;
  $('new-head').textContent = old ? 'Change the event' : 'New event';
  $('new-go').textContent = old ? 'Save' : 'Add';
  often_();
  $('new').showModal();
  $('new-title').focus();
}
const often_ = () => { $('new-last').hidden = !$('new-rule').value; };
const when_ = () => ['day', 'start', 'to', 'end', 'rule', 'until'].map(k => $('new-' + k).value).join(' ');
$('new-day').addEventListener('change', () => { const d = $('new-day').value; if ($('new-to').value < d || $('new-to').value === day_was) $('new-to').value = d; day_was = d; });
$('new-rule').onchange = often_;
$('new-end').addEventListener('input', () => $('new-end').setCustomValidity(''));
$('c-add').onclick = () => fresh(picked);
$('new-no').onclick = () => $('new').close();
$('new-form').onsubmit = async ev => {
  // The form stays open until the event is kept, so that nothing typed is lost.
  ev.preventDefault();
  const d = $('new-day').value, a = clock_($('new-start').value) || '', b = clock_($('new-end').value) || '', r = $('new-rule').value, last = $('new-until').value, to = $('new-to').value || d, bad = $('new-bad');
  const wrong = (f, t) => { f.setCustomValidity(t); f.reportValidity(); }, no = t => { bad.textContent = t; bad.hidden = false; };
  bad.hidden = true;
  if (b && !a) return wrong($('new-start'), 'Write when it starts, too.');
  if (to < d) return no('The last day is before the first one.');
  if (a && !b && to > d) return wrong($('new-end'), 'Write when it ends, too.');
  if (b && b === a && to === d) return wrong($('new-end'), 'The end has to be after the start.');
  if (r && last && last < d) return no('The last day is before the first one.');
  const next = x => iso(plus(new Date(x + 'T12:00'), 1));
  // 22:00 to 01:30 ends on the next day.
  const e = { title: $('new-title').value, start: a ? `${d}T${a}` : d, end: a ? b ? `${to === d && b < a ? next(d) : to}T${b}` : null : to > d ? next(to) : null, rule: r ? r + (last ? `;UNTIL=${last.replace(/-/g, '')}` : '') : null };
  $('new-go').disabled = true;
  try {
    if (edited_) {
      const o = edited_.old, same_ = edited_.was === when_();
      view = await invoke('add_event', { ...e, ...(same_ ? { start: o.start, end: o.end || null, tz: o.tz || null, rule: o.rule || null } : {}), place: o.place || null, link: o.link || null, acct: o.acct, old: o.id });
    } else await DATES.add(dated_for, e);
  } catch (y) { return no(String(y)); } finally { $('new-go').disabled = false; }
  $('new').close();
  picked = d;
  draw();
  if (page === 'calendar') toDay(d, 'auto');
};
$('refresh').onclick = refresh;
// The servers and the kind of password follow from the address.
let asked = '';
$('user-in').onchange = async () => {
  const u = $('user-in').value.trim();
  if (!u.includes('@') || u === asked) return;
  asked = u;
  $('connect').disabled = true;
  $('in-help').textContent = 'Looking for the servers of this mailbox.';
  try {
    const g = await invoke('find_servers', { user: u });
    if (asked !== u) return;
    $('imap-in').value = g.imap;
    $('smtp-in').value = g.smtp;
    $('in-server').open = !g.sure;
    $('in-found').textContent = g.sure ? 'Found from your address. Add the port to the sending server if it is not 465, such as :587.' : 'The servers could not be found for certain. Check these names on the help pages of the mail service.';
    help(g.kind);
  } catch (e) { if (asked !== u) return; say(String(e), true); help(''); }
  $('connect').disabled = false;
};
function help(kind) {
  $('in-help').textContent = ({
    microsoft: 'This mailbox runs on Microsoft 365, which only lets registered apps sign in, so it cannot be connected here. Forward its mail to Gmail in the settings of Outlook on the web, and connect that Gmail mailbox instead.',
    china: 'First switch on IMAP/SMTP in the settings of the web mailbox. Then use the client password (客户端专用密码 or 授权码) you get there. If there is none, use your normal password. It is kept in this computer\'s keychain.',
    gmail: 'Use the 16-letter app password from your Google account, not your normal password. It is kept in this computer\'s keychain.',
  })[kind] || 'Use an app password if your mail service offers one. It is kept in this computer\'s keychain.';
}
let joining = 0, tries = 0;
$('in-no').onclick = () => {
  if (joining) invoke('cancel_sign_in');
  joining = 0;
  adding = false;
  asked = '';
  say();
  idle();
  $('sign-in').reset();
  help('gmail');
  draw();
};
function idle() { $('connect').disabled = false; $('connect').textContent = 'Connect'; }
$('sign-in').onsubmit = async e => {
  e.preventDefault();
  const me = joining = ++tries;
  $('connect').disabled = true;
  $('connect').textContent = 'Checking the password';
  $('in-no').hidden = false;
  say();
  try {
    const v = await invoke('sign_in', { user: $('user-in').value, password: $('pass-in').value, server: { imap: $('imap-in').value, smtp: $('smtp-in').value } });
    if (joining !== me) { view = v; return draw(); }
    view = v;
    $('sign-in').reset();
    help('gmail');
    asked = '';
    adding = false; only = null; page = 'inbox';
    for (const f in folders) delete folders[f];
    refresh();
  } catch (x) {
    if (joining !== me) return;
    say(String(x), true);
  }
  joining = 0;
  idle();
  draw();
};
(async () => {
  // The other parts of the app are loaded first.
  if (document.readyState === 'loading') await new Promise(r => addEventListener('DOMContentLoaded', r, { once: true }));
  if (BESIDE_ID) {
    [view, prefs] = await Promise.all([invoke('list'), invoke('settings')]);
    await Papers.openId(BESIDE_ID);
    $('b-close').onclick = () => parent.Papers.close();
    return parent.beside_ready?.();
  }
  listen('ending', ending_);
  // Command W closes the document in front. With nothing to close, the window is put away and the app goes on.
  listen('close-one', async () => { const d = document.querySelector('dialog[open]'); if (d) { if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); return; } if ($('pdf').contains(document.activeElement)) return Viewer.close(); if (Figures.doc) return Papers.close_figure(); if (await Papers.shut()) return; invoke('put_away'); });
  if (!/Mac/.test(navigator.platform)) addEventListener('keydown', async e => { if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'w') { e.preventDefault(); const d = document.querySelector('dialog[open]'); if (d) return d.close(); if (Figures.doc) return Papers.close_figure(); await Papers.shut(); } });
  help('gmail');
  await listen('live', e => { const a = view.accounts.find(a => a.user === e.payload.user); if (a) { a.live = e.payload.live; a.why = e.payload.why; } draw(); });
  await listen('changed', () => view.accounts.length && refresh());
  view = await invoke('list');
  if (WEB) return web_start();
  draw();
  await listen('update-part', e => { if (part_ !== null) { part_ = e.payload; new_line(); } });
  await listen('newer', e => { if (part_ !== null) return; const was = next_?.next; next_ = e.payload; looked_new = Date.now(); new_line(); if (page === 'accounts' && next_.next !== was) draw(); new_card(); });
  Assist.begin();
  setTimeout(() => look_new(), 3000);
  addEventListener('focus', () => { if (Date.now() - looked_new > 300e3) look_new(); });
  await listen('pressed', pressed);
  pressed();
  if (view.accounts.length) refresh();
})();
// A message chosen in the menu bar or on a notice, or the wish to write one.
async function pressed() {
  const x = await invoke('pressed');
  if (!x) return;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  if (x.new) return write({});
  const find = () => view.rows.find(m => same(m, x));
  if (!find()) view = await invoke('list');
  const m = find();
  if (!m) return say('This message is no longer in your inbox.', true);
  if (await go('inbox') !== false) read(m);
}
// In a browser there is only the part for papers. The link says which folder.
async function web_name() { const name = await ask_name('Your name', 'It is shown to the others and on your comments', prefs.author, 'Save'); if (name) { await set_prefs('set_author', { name }); view = await invoke('list'); draw(); } }
// A guide beside the paper for people who come here through a link. Pressing a line shows the button it is about.
const HELLO = {
  en: ['How this works', 'You can read and change this paper. Everything is saved by itself, and the others see it at once.', [
    ['p-page', 'Write', 'Click in the text and type. What you add or delete is marked with your name, so the others can accept it or not.'],
    ['p-note-add', 'Comment', 'Select some words, then press Comment.'],
    ['p-mode', 'Tracked changes', 'Suggesting marks your changes. To write without marks, choose Editing here.'],
    ['p-people', 'Who is here', 'The names of people who have the paper open now appear here and beside the line they work on.'],
    ['p-save', 'Keep a copy', 'Save downloads the paper as a Word document.'],
    ['', 'Your name', 'You appear as “{name}”. Press here to change it.'],
    ['get', 'Get the app', 'Scholia for Mac and Windows, with mail, journal templates and Zotero.'],
  ], 'Got it', '中文'],
  zh: ['使用方法', '你可以阅读并修改这篇文稿。内容会自动保存，其他人马上就能看到。', [
    ['p-page', '写作', '点一下正文就可以打字。你增加或删除的内容会标上你的名字，其他人可以选择接受或拒绝。'],
    ['p-note-add', '批注', '先选中文字，再点“批注”。'],
    ['p-mode', '修订', '“修订”会标出你的修改。想直接改、不留标记，就在这里选“编辑”。'],
    ['p-people', '谁在线', '正在看这篇文稿的人会显示在这里，名字也会出现在他们正在改的那一行旁边。'],
    ['p-save', '保存副本', '点“保存”可以下载 Word 文件。'],
    ['', '你的名字', '你现在显示为“{name}”。点这里可以修改。'],
    ['get', '下载应用', 'Mac 版和 Windows 版，还带有邮件、期刊模板和 Zotero。'],
  ], '知道了', 'English'],
};
function hello(on = true) {
  const inside = !$('paper').hidden, box = $('hello'), lang = localStorage.helloLang || (/^zh/i.test(navigator.language) ? 'zh' : 'en'), [title, text, all_, done, other] = HELLO[lang], steps = inside ? all_ : [lang === 'zh' ? ['rows', '打开文稿', '点文稿的名字就能打开，然后直接修改。'] : ['rows', 'Open a paper', 'Press the name of a paper. Then click in the text and type.'], ...all_.filter(s => !s[0] || s[0] === 'get')];
  box.dataset.at = inside ? 'paper' : 'list';
  box.hidden = $('g-hello').hidden = !on;
  if (!on) return void (localStorage.hello = 'seen');
  const head = el('header'), o = el('button', 'plain', other), x = el('button', 'soft x-pdf', '×'), ol = el('ol'), ok = el('button', 'go', done);
  box.lang = lang === 'zh' ? 'zh-CN' : 'en';
  o.lang = lang === 'zh' ? 'en' : 'zh-CN';
  o.onclick = () => { localStorage.helloLang = lang === 'zh' ? 'en' : 'zh'; Tongue.set(localStorage.helloLang); draw(); hello(); };
  x.setAttribute('aria-label', 'Close the guide');
  x.onclick = ok.onclick = () => hello(false);
  head.append(el('b', '', title), o, x);
  ol.append(...steps.filter(s => s[0] !== 'get' || app_).map(([id, t, d]) => {
    const li = el('li'), b = el('button'), s = el('span');
    b.type = 'button';
    s.append(el('b', '', t), el('span', '', d.replace('{name}', prefs.author)));
    b.append(s);
    b.onclick = async () => {
      if (!id) { await web_name(); return hello(); }
      if (id === 'get') return get_app();
      const at = $(id);
      if (!at?.offsetParent || !at.offsetWidth) return;
      at.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      at.classList.remove('look_'); void at.offsetWidth; at.classList.add('look_');
      setTimeout(() => at.classList.remove('look_'), 1700);
    };
    li.append(b);
    return li;
  }));
  const body = el('div', 'hello-body');
  body.append(el('p', '', text), ol, ok);
  box.replaceChildren(head, body);
}
// The web page offers the app, when the installers are there.
let app_ = null;
const GET = {
  en: { title: 'Get the app', text: v => `Scholia ${v} for Mac and Windows. It has everything on this page, and your mail, journal templates and Zotero.`, mac: ['Mac', 'Apple or Intel chip'], win: ['Windows', '10 or 11'],
    how: { mac: 'Open the file and drag Scholia to Applications. It is not signed with an Apple certificate yet, so macOS stops it the first time. Open System Settings, Privacy & Security, and press Open Anyway.', win: 'Run the file. If a blue window appears, press More info, then Run anyway.' }, then: 'To open this paper in the app: Write, New project, Open a shared project, and paste this link.', copy: 'Copy the link', no: 'Close' },
  zh: { title: '下载应用', text: v => `Scholia ${v}，有 Mac 版和 Windows 版。除了网页上的功能，还有邮件、期刊模板和 Zotero。`, mac: ['Mac', 'Apple 或 Intel 芯片'], win: ['Windows', '10 或 11'],
    how: { mac: '打开文件，把 Scholia 拖到“应用程序”。它还没有 Apple 签名，第一次打开会被拦下。请到“系统设置”的“隐私与安全性”里点“仍要打开”。', win: '运行文件。如果出现蓝色窗口，点“更多信息”，再点“仍要运行”。' }, then: '在 Scholia 应用中打开这篇文稿：点“写作与绘图”→“新建项目”→“打开共享项目”，粘贴这个链接。应用是英文界面时，对应 Write & Draw → New project → Open a shared project。', copy: '复制链接', no: '关闭' },
};
function get_app() {
  const zh = (localStorage.helloLang || (/^zh/i.test(navigator.language) ? 'zh' : 'en')) === 'zh', w = GET[zh ? 'zh' : 'en'], here = /Win/i.test(navigator.platform) ? 'win' : 'mac', box = $('get-list'), how = $('get-how');
  $('get').lang = zh ? 'zh-CN' : 'en';
  $('get').querySelector('h1').textContent = w.title;
  $('get-text').textContent = w.text(app_.version);
  $('get-no').textContent = w.no;
  const tell = k => { how.replaceChildren(el('p', 'small', w.how[k])); if (location.hash.length > 30) { const b = el('button', 'plain', w.copy); b.type = 'button'; b.onclick = () => navigator.clipboard.writeText(location.href).then(() => say(zh ? '已复制。' : 'Copied.'), () => {}); how.append(el('p', 'small', w.then), b); } };
  box.replaceChildren(...['mac', 'win'].sort(a => a === here ? -1 : 1).map(k => {
    const a = el('a', k === here ? 'go' : 'soft', '');
    a.append(icon('download'), el('b', '', w[k][0]));
    a.href = k === 'mac' ? 'app/Scholia-mac.dmg' : 'app/Scholia-windows.exe';
    a.download = `Scholia-${app_.version}${k === 'mac' ? '.dmg' : '-setup.exe'}`;
    a.append(el('span', '', w[k][1]));
    a.addEventListener('click', () => tell(k));
    return a;
  }));
  tell(here);
  $('get').showModal();
}
$('get-no').onclick = () => $('get').close();
async function web_start() {
  document.body.classList.add('web_');
  if (document.readyState === 'loading') await new Promise(r => addEventListener('DOMContentLoaded', r, { once: true }));
  prefs = await invoke('settings');
  page = 'papers';
  draw();
  if (!prefs.author) await web_name();
  // Without a name one is given, so that the others can tell people apart.
  if (!prefs.author) { await set_prefs('set_author', { name: `Guest ${10 + crypto.getRandomValues(new Uint8Array(1))[0] % 90}` }); view = await invoke('list'); draw(); say(`You appear as ${prefs.author}. Click that name at the bottom left to change it.`); }
  grip('g-hello', 'hello', 'right', 'hello', 300, 240, 460);
  $('rights').before(Object.assign(el('button', 'plain hello-again', 'Guide'), { onclick: () => hello() }));
  app_ = await fetch('app/version.json').then(r => r.ok ? r.json() : null).catch(() => null);
  if (app_) $('rights').before(Object.assign(el('button', 'plain hello-again', 'Get the app'), { onclick: get_app }));
  // Its steps are about a paper, so it waits until there is one.
  if (localStorage.hello !== 'seen' && (location.hash.length > 30 || Papers.all().length)) hello();
  if (location.hash.length > 30) await Papers.join(location.origin + '/' + location.hash);
}
