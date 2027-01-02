// AI refine for a message that is being written. Suggestions are kept beside the text and never in it, so nothing of them
// can be sent: the words of the message change only when one is accepted. The signature and the quoted message stay out of it.
const MailRefine = (() => {
  const box = $('w-text'), ui = k => $('w-refine' + k), SKIP = 'p,h1,h2,h3,h4,li,ul,ol,table,figcaption,figure,div,blockquote,.sig';
  const EXACT = /https?:\/\/[^\s)\]]+|[^\s<>()]+@[^\s<>()]+\w|\[[^\][]*\]/g;
  let now = null; // { note, list, work, job }
  // The person's own lines: not the signature, not what they answer, and nothing of a message they pass on.
  function own_() {
    const all = [box, ...box.querySelectorAll('div,p,li,h1,h2,h3,h4,blockquote')], on = all.find(b => b !== box && /^Forwarded message$/.test(b.textContent.trim()));
    const words = b => [...b.childNodes].filter(c => c.nodeType === 3 || c.nodeType === 1 && !c.matches(SKIP)).map(c => c.textContent).join('').trim();
    return all.filter(b => !b.closest('.sig') && !/^>|^On .+ wrote:$/.test(words(b)) && !(on && b !== box && (on === b || on.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)));
  }
  const plain_ = s => s.replace(/[\s\u00a0\u200b\u2060]+/g, ' ').trim();
  const still = x => x.range.startContainer.isConnected && box.contains(x.range.startContainer) && plain_(x.range.toString()) === plain_(x.old) && (x.old || x.by.n.isConnected && x.by.n.data[x.by.i] === x.by.x);
  function range_(l, a, z, gap, first) {
    const r = document.createRange();
    if (z > a) { r.setStart(l[a].n, l[a].i); r.setEnd(l[z - 1].n, l[z - 1].i + 1); return [r, l[a]]; }
    // New words stand after the letter before them, or before the first one.
    const c = a ? l[a - 1] : l[0] || gap || first, after = !!(a || !l.length && gap);
    if (c.e) { after ? r.setStartAfter(c.e) : r.setStartBefore(c.e); } else r.setStart(c.n, c.i + (after ? 1 : 0));
    r.collapse(true);
    return [r, c.e ? null : { ...c, x: c.n.data[c.i] }];
  }
  function paint() {
    if (!window.Highlight || !CSS.highlights) return;
    const l = now?.list || [];
    // Where only new words are added, the word beside them shows the place.
    const show = x => {
      if (!x.range.collapsed || !x.by) return x.range;
      const r = document.createRange(), { n, i } = x.by, [a, z] = [/\S*$/.exec(n.data.slice(0, i))[0].length, /^\S*/.exec(n.data.slice(i))[0].length];
      r.setStart(n, i - a);
      r.setEnd(n, i + Math.max(1, z));
      return r;
    };
    if (l.length) CSS.highlights.set('refine', new Highlight(...l.map(show))); else CSS.highlights.delete('refine');
    const on = l.filter(x => x.on);
    if (on.length) { const h = new Highlight(...on.map(show)); h.priority = 2; CSS.highlights.set('refine-on', h); } else CSS.highlights.delete('refine-on');
  }
  function show() {
    const l = now?.list || [];
    ui('').hidden = !l.length && !now?.work;
    ui('').querySelector('.acts').hidden = !l.length;
    ui('-n').textContent = l.length || '';
    Papers.wording.paint('w', now?.work);
    const list = ui('-list'), at = list.scrollTop;
    list.replaceChildren(...l.map(card));
    list.scrollTop = at;
    const on = !!now?.job, b = $('w-ai');
    b.textContent = on ? 'Refining…' : 'AI refine';
    b.title = on ? 'Press to stop' : 'Improve wording and clarity';
    b.setAttribute('aria-busy', String(on));
    paint();
  }
  function card(x) {
    const k = el('div', `change ${x.old && x.text ? 'both' : x.text ? 'ins' : 'del'}`), a = el('div', 'links');
    for (const [t, c] of [[x.old, 'old'], [x.text, 'new']]) if (t) {
      const g = el('button', `quote ${c}`, t.trim().slice(0, 90) || 'Space');
      g.type = 'button';
      g.onclick = () => { now.list.forEach(y => { y.on = y === x; }); paint(); (x.by?.n || x.range.startContainer).parentElement?.scrollIntoView({ behavior: smooth(), block: 'center' }); };
      k.append(g);
    }
    for (const [t, yes] of [['Accept', true], ['Reject', false]]) { const b = el('button', yes ? 'plain' : 'plain away', t); b.type = 'button'; b.onclick = () => settle([x], yes); a.append(b); }
    k.append(a);
    return k;
  }
  // From the last one to the first, so that the places of the others stay true. Undo takes each one back.
  function settle(l, yes) {
    const n = now;
    n.busy = true;
    if (yes) for (const x of [...l].reverse()) {
      if (!still(x)) continue;
      box.focus({ preventScroll: true });
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(x.range.cloneRange());
      x.text ? document.execCommand('insertText', false, x.text) : document.execCommand('delete');
    }
    n.busy = false;
    n.list = n.list.filter(x => !l.includes(x) && still(x));
    if (!n.list.length && n.work?.end) n.work = null;
    show();
  }
  // A suggestion for words that the person has changed since goes away.
  box.addEventListener('input', () => { if (!now || now.busy || !now.list.length) return; const l = now.list.filter(still); if (l.length !== now.list.length) { now.list = l; show(); } else paint(); });
  const timer = () => { const n = now; clearInterval(n.tick); n.tick = setInterval(() => { if (now !== n || !n.job) return clearInterval(n.tick); Papers.wording.paint('w', n.work); }, 500); };
  async function no_key() {
    if (!await ask('Connect a model first', 'Refining works with your own API key for Gemini, Claude, OpenAI or another service. You enter it once, under Settings, and then come back here.', 'Enter the key')) return;
    const n = note;
    if (!n) return;
    n.touched = true;
    if (await keep() === false) return;
    await to_key(async () => { const d = view.drafts.find(x => x.id === n.id); if (d) write(d); }, 'Back to your message');
  }
  async function run() {
    if (sending || !note) return;
    if (now?.job) { now.job = now.work = null; show(); return say('Refining stopped.'); }
    const s = getSelection(), some = s.rangeCount && !s.isCollapsed && box.contains(s.anchorNode) && box.contains(s.focusNode), r = some ? s.getRangeAt(0).cloneRange() : document.createRange();
    if (!some) r.selectNodeContents(box);
    const l = own_().filter(b => r.intersectsNode(b)).map(b => Papers.wording.passage(b, r, SKIP)).filter(Boolean), long = l.reduce((n, p) => n + p.text.length, 0);
    if (!l.length) return say('There is no text to refine here.');
    if (long > 40000) return say('Select less text at a time, up to about ten pages.');
    if (!prefs.helpers?.[prefs.helper]) return no_key();
    const sets = [], job = {}, mark = `refine ${prefs.helper} ${prefs.helpers[prefs.helper]?.model || ''}`;
    let size = 1e9;
    for (const p of l) { if (size + p.text.length > 2500) { sets.push([]); size = 0; } sets.at(-1).push(p); size += p.text.length; }
    const n = now = { note, list: [], job, work: { who: { gemini: 'Gemini', claude: 'Claude', openai: 'OpenAI' }[prefs.helper] || 'The model', since: Date.now(), of: sets.length, done: 0, usual: +localStorage[mark] || 0 } }, w = n.work;
    show();
    timer();
    const got = await Promise.allSettled(sets.map(x => invoke('polish_text', { items: x.map(p => p.text), mail: true }).then(a => { w.done++; w.again = 0; return a; })));
    if (now !== n || n.job !== job || note !== n.note) return;
    n.job = null;
    w.end = Date.now();
    const bad = got.find(g => g.status === 'rejected');
    if (!bad) localStorage[mark] = Math.max(1, (w.end - w.since) / 1000).toFixed(1);
    let left = 0, moved = 0;
    sets.forEach((x, i) => got[i].status === 'fulfilled' && x.forEach((p, k) => {
      const text = got[i].value[k], e = Papers.wording.answer(p, text), same = t => (t.match(EXACT) || []).join('\n');
      if (!e || same(p.text) !== same(text)) return left++;
      if (p.own.some(c => c.e ? !box.contains(c.e) : !box.contains(c.n) || (c.n.data[c.i] === '\n' ? ' ' : c.n.data[c.i]) !== c.x)) return moved++;
      e.forEach((l, j) => l.forEach(([a, z, t]) => { const q = p.parts[j], [range, by] = range_(q, a, z, p.gaps[j], p.own[0]); n.list.push({ range, by, old: q.slice(a, z).map(c => c.x).join(''), text: t }); }));
    }));
    const c = n.list.length, more = `${left ? ` ${left} ${left === 1 ? 'paragraph was' : 'paragraphs were'} left as ${left === 1 ? 'it was' : 'they were'}, because a number or a link would have changed.` : ''}${moved ? ` ${moved} ${moved === 1 ? 'paragraph' : 'paragraphs'} changed in the meantime and ${moved === 1 ? 'was' : 'were'} left.` : ''}`.trim();
    w.bad = !!bad;
    w.says = bad ? `${c ? `${c} ${c === 1 ? 'suggestion' : 'suggestions'}. A part of the text was not refined. ` : ''}${bad.reason}` : more || (c ? '' : 'No changes suggested for this text.');
    if (!w.says) n.work = null;
    show();
    if (w.says) say(w.says, w.bad);
  }
  $('w-ai').onclick = run;
  ui('').onmousedown = e => { if (e.target.closest('button')) e.preventDefault(); };
  ui('-do').onclick = run;
  ui('-x').onclick = () => { now = null; show(); };
  ui('-all').onclick = () => settle(now.list, true);
  ui('-none').onclick = () => settle(now.list, false);
  if (!WEB && !frameElement) listen('refine-again', e => { if (now?.job) { now.work.again = e.payload; Papers.wording.paint('w', now.work); } });
  // Another message, or none, is open now.
  return { look: () => { if (now && now.note !== note) { now = null; show(); } } };
})();
