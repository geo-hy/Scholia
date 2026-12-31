// Numbers of figures, tables and equations, and the places in the text that name them.
// Everything stays plain text in the page and in the Word file. The numbers follow the order of the figures.
const NUMBERS = (() => {
  // Text that is marked as deleted is not read: "Table S2" crossed out before "Supplementary Table 2" would hide the new name.
  const SKIP = '.raw,.cite,.eq,.refs,annotation,del';
  // The words of a block with the place of each letter in the page.
  function read(e) {
    const parts = [], w = document.createTreeWalker(e, 5, { acceptNode: n => n.nodeType === 1 ? (n.matches(SKIP) ? 2 : 3) : 1 });
    let text = '';
    for (let n; (n = w.nextNode());) { parts.push([n, text.length]); text += n.data; }
    return { text, parts };
  }
  const at = (m, i, end) => { let p = m.parts[0]; for (const x of m.parts) if (end ? x[1] < i : x[1] <= i) p = x; return [p[0], i - p[1]]; };
  function range(m, from, to) { const r = document.createRange(); r.setStart(...at(m, from)); r.setEnd(...at(m, to, true)); return r; }
  // Puts other letters in a place, in the look of the first letter there.
  function put(m, from, to, s) {
    const [n, o] = at(m, from);
    let gone = to - from;
    for (const [x, start] of m.parts) {
      const a = Math.max(from, start) - start, b = Math.min(to, start + x.length) - start;
      if (b > a && start + x.length > from && start < to) x.deleteData(a, b - a);
      if ((gone -= Math.max(0, b - a)) <= 0) break;
    }
    n.insertData(o, s);
  }
  const KIND = w => /^t/i.test(w) ? 'tab' : /^e/i.test(w) ? 'eq' : 'fig';
  const SERIES = (pre, s) => /^ext/i.test(pre || '') ? 'E' : pre || s ? 'S' : '';
  const CAPTION = /^\s*(Supplementary\s+|Supporting\s+|Extended\s+Data\s+)?(Fig(?:ure)?|Table)(\.?)\s*(S)?\s*(\d+)/i;
  const holders = 'p,h2,h3,h4,figcaption';
  // One figure, table or equation of the page. `n` is empty for a new one that has no number yet.
  function caption(e) {
    const own = e.querySelector('.num');
    if (own) { const m = own.textContent.match(CAPTION); return { el: e, own, kind: own.dataset.kind === 'table' ? 'tab' : 'fig', series: m ? SERIES(m[1], m[4]) : null, n: m ? +m[5] : 0, rest: read(e).text.replace(own.textContent, '').trim() }; }
    const t = read(e), m = t.text.match(CAPTION);
    if (!m) return null;
    const after = t.text.slice(m[0].length), b = at(t, m[0].length - m[5].length)[0].parentElement;
    // "Fig. 2 shows" is a sentence. A caption has a mark after the number, a field of Word, bold type or the style for captions.
    if (!/^\s*[|.:]/.test(after) && !e.matches('figcaption,.caption') && !e.querySelector('.raw[data-xml*=" SEQ "]') && !(b.closest('b,strong') && /^\s+\S/.test(after))) return null;
    if (/^\s*[.,]?\s*(shows?|presents?|illustrates?|summari[sz]es|lists?|gives|compares?|and|to|–|-)\b/i.test(after)) return null;
    return { el: e, kind: KIND(m[2]), series: SERIES(m[1], m[4]), n: +m[5], rest: after.replace(/^\s*[|.:]?\s*/, '').trim(), form: [m[1] || '', m[2], m[3], m[4] || ''], from: m[0].length - m[5].length, to: m[0].length };
  }
  const cached = new WeakMap();
  // `facts` gives a store for each block that is emptied when the block changes, so that a long paper is not read again at every pause.
  const fact = (facts, e, k, f) => { const s = facts ? facts(e) : cached.get(e) || cached.set(e, {}).get(e); return s[k] ??= f(); };
  function items(root, facts) {
    const out = [];
    for (const b of root.children) {
      if (b.matches('.refs')) continue;
      out.push(...fact(facts, b, 'items', () => {
        const l = [];
        for (const e of b.matches(holders) ? [b] : b.querySelectorAll(holders)) { const c = caption(e); if (c) l.push(c); }
        for (const q of b.querySelectorAll('.eq[data-no]')) { const m = q.dataset.no.match(/^(S?)(\d*)$/); if (m) l.push({ el: q, kind: 'eq', series: m[1], n: +m[2] || 0, rest: q.dataset.tex || q.querySelector('math')?.textContent || '' }); }
        return l;
      }));
    }
    return out;
  }
  const NAME = /(?:\b(Supplementary|Supporting(?:\s+Information)?|Extended\s+Data)\s+)?\b(Figures?|Figs?|Tables?|Equations?|Eqs?)(\.?)\s*(?=[(S\d?])/gi;
  const ONE = /^(\(?)(S?)(\d+|\?)([a-z](?![a-z])(?:\s?[,–-]\s?[a-z](?![a-z]))*)?(\)?)/, SEP = /^\s*(?:,\s*(?:and\s+)?|and\s+|&\s*|–|-|to\s+)(?=\(?S?\d)/;
  function namesIn(t) {
    const out = [];
    for (const m of t.text.matchAll(NAME)) {
      let i = m.index + m[0].length, first = true;
      for (;;) {
        const x = t.text.slice(i).match(ONE);
        if (!x || (KIND(m[2]) === 'eq' && x[4])) break;
        const from = i + x[1].length + x[2].length, long = x[0].length - (x[5] && !x[1] ? 1 : 0); // The bracket around "(Table 1)" is not part of the name.
        // The name of the first one belongs to it, so that all of it can be pressed.
        out.push({ kind: KIND(m[2]), series: SERIES(m[1], x[2]), n: x[3] === '?' ? 0 : +x[3], part: x[4] || '', from, to: from + x[3].length, a: first ? m.index : i, z: i + long, word: m[0].trim() });
        i += long;
        first = false;
        const s = t.text.slice(i).match(SEP);
        if (!s) break;
        i += s[0].length;
      }
    }
    return out;
  }
  const lines = 'p,li,h2,h3,h4,figcaption,td';
  // All places that name a figure, table or equation. A caption does not name itself.
  function names(root, facts) {
    const out = [];
    for (const b of root.children) {
      if (b.matches('.refs')) continue;
      out.push(...fact(facts, b, 'names', () => {
        const l = [];
        for (const e of b.matches(lines) ? [b] : b.querySelectorAll(lines)) {
          if (e.querySelector('p,li') || !/fig|table|eq/i.test(e.textContent)) continue;
          const t = read(e), c = caption(e);
          for (const r of namesIn(t)) if (!(c && r.a <= (c.from ?? 0))) l.push({ ...r, el: e, range: range(t, r.a, r.z), gone: !!at(t, r.from)[0].parentElement.closest('del') });
        }
        return l;
      }));
    }
    return out;
  }
  const key = x => `${x.kind}|${x.series || ''}`;
  // Gives an item another number.
  function set(x, n) {
    if (x.kind === 'eq') { x.el.dataset.no = x.series + n; const s = x.el.querySelector('.eq-no'); if (s) s.textContent = `(${x.series}${n})`; }
    else if (!x.own) { const t = read(x.el); put(t, x.from, x.to, String(n)); }
    x.n = n;
  }
  // Changes the names in the text: `to` maps "fig||3" to the new number, or to 0 when that figure is gone.
  function rename(root, to, facts) {
    let n = 0;
    const by = new Map();
    for (const r of names(root, facts)) if (!r.gone && r.n && to.has(`${key(r)}|${r.n}`)) by.set(r.el, [...(by.get(r.el) || []), r]);
    for (const [e, l] of by) {
      // From the last to the first, so that the places before stay right.
      for (const r of l.sort((a, b) => b.from - a.from)) { put(read(e), r.from, r.to, String(to.get(`${key(r)}|${r.n}`) || '?')); n++; }
    }
    return n;
  }
  return { items, names, set, rename, key, caption, read, range };
})();
