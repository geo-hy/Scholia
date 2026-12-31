// The address book. Only the person adds people. Those they write with often are suggested.
let book = { id: 'book', people: {} };
const opened_book = invoke('paper_load', { kind: 'contacts', id: 'book' }).then(b => { if (b?.people) book = b; draw(); }, () => {});
const ROBOT = /(^|[.\-_+])(no-?reply|do-?not-?reply|notifications?|alerts?|mailer-daemon|postmaster|bounces?|newsletters?|news|info|support|service|billing|receipts?)([.\-_+@]|$)/i;
// Everybody the person writes with, and those they added. Mail that was set aside does not count.
function everybody() {
  const all = new Map(), at = a => all.get(a) || all.set(a, { addr: a, name: '', sent: 0, got: 0, last: 0, person: false }).get(a);
  for (const [a, p] of Object.entries(view.people || {})) Object.assign(at(a), { name: p.name, sent: p.sent, last: p.last });
  for (const m of view.rows) {
    if (m.place === 'aside') continue;
    const p = at(m.addr.toLowerCase());
    p.got++;
    p.last = Math.max(p.last, m.date);
    if (m.name !== m.addr) p.name = m.name;
    if (m.kind === 'people' || m.kind === 'research' || m.place === 'reply') p.person = true;
  }
  const kept = [...all.values()].filter(p => !own(p.addr) && !ROBOT.test(p.addr) && ((p.sent && p.sent + p.got >= 2) || (p.person && p.got >= 3)));
  for (const [a, x] of Object.entries(book.people)) {
    const i = kept.findIndex(p => p.addr === a);
    if (x.hide) { if (i >= 0) kept.splice(i, 1); continue; }
    if (i < 0) kept.push({ ...(all.get(a) || { addr: a, sent: 0, got: 0, last: 0 }), name: x.name || all.get(a)?.name || '' });
    else if (x.name) kept[i].name = x.name;
  }
  for (const p of kept) p.name ||= nameOf(p.addr);
  return kept.sort((a, b) => a.name.localeCompare(b.name));
}
const kept_ = a => !!book.people[a] && !book.people[a].hide;
const contacts = () => everybody().filter(p => kept_(p.addr));
const suggested = () => everybody().filter(p => !kept_(p.addr)).sort((a, b) => b.sent + b.got - a.sent - a.got);
// The best matches for a few letters of a name or an address. Contacts come first, then suggested people, then anybody else the person wrote to.
function lookup(q, skip = []) {
  q = q.trim().toLowerCase();
  const hit = p => { const n = p.name.toLowerCase(); return n.startsWith(q) || p.addr.startsWith(q) ? 3 : n.split(/[\s.]+/).some(w => w.startsWith(q)) ? 2 : n.includes(q) || p.addr.includes(q) ? 1 : 0; };
  const mine = contacts(), near = suggested(), known = new Set([...mine, ...near].map(p => p.addr)), hidden = a => book.people[a]?.hide;
  const more = [...new Set([...view.known, ...view.rows.filter(m => m.place !== 'aside').map(m => m.addr.toLowerCase())])].filter(a => !known.has(a) && !own(a) && !hidden(a)).map(a => ({ addr: a, name: view.people?.[a]?.name || nameOf(a), sent: 0, got: 0 }));
  const rank = l => l.map(p => [q ? hit(p) : 1, p]).filter(x => x[0] && !skip.includes(x[1].addr)).sort((a, b) => b[0] - a[0] || b[1].sent + b[1].got - a[1].sent - a[1].got).map(x => x[1]);
  return [...rank(mine), ...rank(near), ...(q ? rank(more) : [])].slice(0, 8);
}
// Suggestions under a field, with arrows and Return.
function offer(field, list, pick) {
  const box = $('hints');
  if (!list.length || document.activeElement !== field) { box.hidden = true; return; }
  (field.closest('dialog') || document.body).append(box);
  let now = 0;
  const show = () => [...box.children].forEach((b, i) => { b.setAttribute('aria-selected', i === now); if (i === now) b.scrollIntoView({ block: 'nearest' }); });
  box.replaceChildren(...list.map((p, i) => {
    const b = el('div', 'hint'), t = el('div');
    t.append(el('b', 'theirs', p.name), el('span', 'small', p.name === p.addr ? '' : p.addr));
    b.append(emblem(p.addr), t);
    b.setAttribute('role', 'option');
    b.onmousedown = e => { e.preventDefault(); box.hidden = true; pick(p); };
    b.onmousemove = () => { if (now !== i) { now = i; show(); } };
    return b;
  }));
  box.style.maxHeight = '330px';
  box.hidden = false;
  show();
  const at = field.getBoundingClientRect(), up = field.closest('dialog')?.getBoundingClientRect() || { left: 0, top: 0 };
  box.style.left = `${at.left - up.left}px`;
  // It opens to the side with more room and scrolls there, so that it never runs out of the window.
  const below = innerHeight - at.bottom - 14, above = at.top - 14, over = below < Math.min(box.scrollHeight + 2, 240) && above > below;
  box.style.maxHeight = `${Math.max(90, Math.min(330, over ? above : below))}px`;
  box.style.top = over ? `${at.top - up.top - box.offsetHeight - 4}px` : `${at.bottom - up.top + 4}px`;
  box.style.width = `${Math.max(280, Math.min(at.width, 460))}px`;
  field.onblur = () => { box.hidden = true; };
  field.hint = e => {
    if (box.hidden) return false;
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) { now = (now + d + list.length) % list.length; show(); } else if (e.key === 'Enter' || e.key === 'Tab') { box.hidden = true; pick(list[now]); } else if (e.key === 'Escape') box.hidden = true; else return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  };
}
// Before anything else hears the key.
addEventListener('keydown', e => e.target.hint?.(e), true);

let sought = '', all_near = false;
function people(box) {
  const q = el('input', 'seek');
  q.id = 'c-seek';
  q.placeholder = 'Search by name or address';
  q.setAttribute('aria-label', 'Search contacts');
  q.value = sought;
  const list = el('div'), much_ = p => { const n = p.sent + p.got; return el('span', 'small much', n ? `${n} ${n === 1 ? 'message' : 'messages'}` : ''); };
  const fill = () => {
    const fits = p => !sought || (p.name + ' ' + p.addr).toLowerCase().includes(sought.toLowerCase()), all = contacts().filter(fits), near = suggested().filter(fits);
    list.replaceChildren(...all.map(p => {
      const item = el('div', 'item'), b = el('button', 'contact'), t = el('div'), x = el('button', 'soft', 'Edit'), inside = groups.filter(g => g.members.some(m => m.addr === p.addr)).map(g => g.title);
      // One line for every person: the first group, and how many more. The whole list is in the tip and on the card.
      const in_ = el('span', 'small in_', inside.length > 1 ? `${inside[0]} +${inside.length - 1}` : inside[0] || '');
      if (inside.length) in_.title = inside.join('\n');
      t.append(el('b', 'theirs', p.name), el('span', 'small', p.addr));
      b.append(emblem(p.addr), t, in_, much_(p));
      b.onclick = () => person(b, p.addr, p.name);
      x.setAttribute('aria-label', `Edit ${p.name}`);
      x.onclick = () => card_edit(p);
      item.append(b, x);
      return item;
    }));
    if (!all.length) list.append(el('p', 'empty', sought ? 'None of your contacts has this name or address.' : 'Nobody yet. Add people here, from a message, or from the suggestions.'));
    if (!near.length) return;
    list.append(el('h2', '', 'Suggested'));
    for (const p of near.slice(0, all_near || sought ? 200 : 8)) {
      const item = el('div', 'item'), b = el('button', 'contact'), t = el('div'), y = el('button', 'soft', 'Add'), x = el('button', 'plain', 'Dismiss'), a = el('div', 'near');
      t.append(el('b', 'theirs', p.name), el('span', 'small', p.addr));
      b.append(emblem(p.addr), t, much_(p));
      b.onclick = () => person(b, p.addr, p.name);
      y.setAttribute('aria-label', `Add ${p.name} to your contacts`);
      x.setAttribute('aria-label', `Do not suggest ${p.name}`);
      y.onclick = () => { book.people[p.addr] = { name: p.name === p.addr ? '' : p.name }; keep_book(); };
      x.onclick = () => { book.people[p.addr] = { hide: true }; keep_book(); };
      a.append(y, x);
      item.append(b, a);
      list.append(item);
    }
    if (near.length > 8 && !all_near && !sought) { const b = el('button', 'plain more', `Show all ${near.length} suggestions`); b.onclick = () => { all_near = true; fill(); }; list.append(b); }
  };
  q.oninput = () => { sought = q.value; fill(); };
  fill();
  box.append(q, list);
}
// A name as people write it: "Doe, Jane" is Jane Doe, and jane.doe@… is Jane Doe if there is nothing better.
function calling(name, addr) {
  let n = (name || '').replace(/^["'“”\s]+|["'“”\s]+$/g, '').replace(/\s+/g, ' ');
  if (/@/.test(n)) n = '';
  const turned = n.match(/^([^,]+),\s*([^,]+)$/);
  if (turned && !/^(phd|ph\.d\.?|md|jr\.?|sr\.?|dr\.?|prof\.?)$/i.test(turned[2])) n = `${turned[2]} ${turned[1]}`;
  if (n) return n;
  const w = addr.split('@')[0].split(/[._]/);
  return w.length > 1 && w.length < 4 && w.every(x => /^[a-z][a-z'-]*$/i.test(x)) && w.at(-1).length > 1 ? w.map(x => x[0].toUpperCase() + x.slice(1)).join(' ') : addr;
}
// Finds the people in any text: a copied address line, a signature, a table, or one address per line.
function recognise(text) {
  const out = new Map(), find = /[^\s<>()\[\]"',;:|]+@[^\s<>()\[\]"',;:|]+\.[\p{L}]{2,}/gu;
  let end = 0;
  for (const m of text.matchAll(find)) {
    const addr = m[0].toLowerCase();
    let name = text.slice(end, m.index).split(/[\n;|]/).map(s => s.replace(/mailto:/gi, '').replace(/^[\s>,\])]+|[\s<([]+$/g, '').trim()).filter(Boolean).at(-1) || '';
    name = name.replace(/^(to|cc|bcc|from|收件人|抄送|发件人)\s*[:：]\s*/i, '').replace(/[\s,]*\b(e-?mail|邮箱|电子邮件)\s*[:：]?\s*$/i, '').replace(/^(\d+[.)、]|[-•*·])\s*/, '').replace(/[\s:：,–—-]+$/, '').replace(/\t+/g, ' ');
    end = m.index + m[0].length;
    const after = text.slice(end).match(/^\s*\(([^)\n@]+)\)/);
    if (after) { end += after[0].length; name ||= after[1]; }
    if (name.length > 60 || name.split(/\s+/).length > 6) name = '';
    if (!out.has(addr) || name) out.set(addr, { addr, name: calling(name, addr) });
  }
  return [...out.values()].filter(p => !own(p.addr));
}
const in_book = kept_;
// Several people at once, from a message or from pasted text. Names can be put right before they are added.
let several = [], several_title = '';
function add_all(list, title = '') {
  several_title = title;
  several = list.map(p => ({ ...p, on: !ROBOT.test(p.addr) }));
  $('m-text').value = '';
  $('m-paste').hidden = !!list.length;
  $('m-title').textContent = list.length ? 'Add contacts' : 'New contacts';
  draw_several();
  $('many').showModal();
  $(list.length ? 'm-ok' : 'm-text').focus();
}
function draw_several() {
  $('m-list').replaceChildren(...several.map(p => {
    const r = el('div', 'pick'), c = el('input'), n = el('input'), t = el('span', 'small', p.addr + (in_book(p.addr) ? ', already in your contacts' : ''));
    c.type = 'checkbox';
    c.checked = p.on;
    c.setAttribute('aria-label', `Add ${p.addr}`);
    c.onchange = () => { p.on = c.checked; count_several(); };
    n.value = p.name === p.addr ? '' : p.name;
    n.placeholder = 'Name';
    n.maxLength = 100;
    n.setAttribute('aria-label', `Name of ${p.addr}`);
    n.oninput = () => { p.name = n.value.trim() || p.addr; };
    r.append(c, emblem(p.addr), n, t);
    return r;
  }));
  count_several();
}
function count_several() {
  const all = several.filter(p => p.on), n = all.filter(p => !in_book(p.addr)).length;
  $('m-ok').textContent = n > 1 ? `Add ${n} contacts` : 'Add contact';
  $('m-ok').disabled = !n;
  $('m-group').disabled = !all.length;
  $('m-group').hidden = several.length < 2;
}
async function keep_several() {
  const on = several.filter(p => p.on);
  for (const p of on) if (!in_book(p.addr) || !book.people[p.addr]?.name) book.people[p.addr] = { name: p.name === p.addr ? '' : p.name };
  $('many').close();
  await keep_book();
  return on;
}
$('m-text').oninput = () => { const was = new Map(several.map(p => [p.addr, p])); several = recognise($('m-text').value).map(p => was.get(p.addr) || { ...p, on: true }); draw_several(); };
$('m-no').onclick = () => $('many').close();
$('many').querySelector('form').onsubmit = async e => { e.preventDefault(); const n = several.filter(p => p.on && !in_book(p.addr)), on = await keep_several().then(() => n); say(on.length > 1 ? `${on.length} people are in your contacts.` : `${on[0].name} is in your contacts.`); };
$('m-group').onclick = async () => { const on = await keep_several(); edit({ title: several_title, members: on.map(p => ({ addr: p.addr, name: p.name })) }); };
// The buttons in an open message.
function to_book(m, f) {
  const all = (f.people || []).map(([addr, name]) => ({ addr, name: calling(name || (addr === m.addr.toLowerCase() && m.name !== m.addr ? m.name : '') || (nameOf(addr) === addr ? '' : nameOf(addr)), addr) })).filter(p => !own(p.addr));
  const fresh = all.filter(p => !in_book(p.addr) && !ROBOT.test(p.addr)), first = fresh.find(p => p.addr === m.addr.toLowerCase()), box = $('r-book');
  box.replaceChildren();
  if (m.folder === 'junk' || m.folder === 'trash' || m.place === 'aside') return;
  const act = (label, go) => { const b = el('button', 'soft', label); b.onclick = go; box.append(b); };
  if (first || (fresh.length === 1 && all.length === 1)) { const p = first || fresh[0]; act('Add contact', async () => { book.people[p.addr] = { name: p.name === p.addr ? '' : p.name }; await keep_book(); to_book(m, f); say(`${p.name} is in your contacts.`); }); }
  if (all.length > 1) act(fresh.length ? `Add all contacts (${fresh.length})` : 'Make a group of everyone', () => fresh.length ? add_all(all, topic(m.subject)) : edit({ title: topic(m.subject), members: all }));
}
$('many').onclose = () => { if (open && $('r-book').lastFull) to_book(open, $('r-book').lastFull); };
let card_of = null;
function card_edit(p) {
  card_of = p;
  $('k-title').textContent = p ? 'Edit contact' : 'New contact';
  $('k-name').value = p?.name === p?.addr ? '' : p?.name || '';
  $('k-addr').value = p?.addr || '';
  $('k-addr').disabled = !!p;
  $('k-drop').hidden = !p;
  $('ctc').showModal();
  $('k-name').focus();
}
async function keep_book() { try { await opened_book; await invoke('paper_save', { kind: 'contacts', doc: book }); } catch (e) { say(String(e), true); } draw(); }
$('ctc').querySelector('form').onsubmit = e => {
  e.preventDefault();
  book.people[$('k-addr').value.trim().toLowerCase()] = { name: $('k-name').value.trim() };
  $('ctc').close();
  keep_book();
};
$('k-no').onclick = () => $('ctc').close();
$('k-drop').onclick = () => { book.people[card_of.addr] = { hide: true }; $('ctc').close(); keep_book(); say(`${card_of.name} is no longer in your contacts. No mail was changed.`); };
$('k-new').onclick = () => add_all([]);
