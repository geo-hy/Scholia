// Numbers of figures, tables and equations, and the places in the text that name them.
// Everything stays plain text in the page and in the Word file. The numbers follow the order of the figures.
const NUMBERS = (() => {
  // Text that is marked as deleted is not read: "Table S2" crossed out before "Supplementary Table 2" would hide the new name.
  const SKIP = '.raw,.cite,.eq,.refs,annotation,del';
  // The words of a block with the place of each letter in the page.
  function read(e) {
    let text = '';
    const parts = [], cites = [], w = document.createTreeWalker(e, 5, { acceptNode: n => { if (n.nodeType !== 1) return 1; if (n.matches('.cite')) cites.push(text.length); return n.matches(SKIP) ? 2 : 3; } });
    for (let n; (n = w.nextNode());) { parts.push([n, text.length]); text += n.data; }
    return { text, parts, cites };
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
  // Which headings begin with a number of their own. "2018 heatwave" and "3 lakes" do not. `list` has the level and the words of each.
  const HEADED = /^(\s*)(\d{1,2}(?:\.\d{1,2})*)(?=\.?\s+\S)/;
  function headed(list) {
    const last = s => +s.match(/^\s*(?:\d+\.)*(\d+)/)[1], out = list.map(([, s]) => HEADED.test(s)), level = {};
    list.forEach(([l, s], i) => { if (out[i]) (level[l] ??= []).push(last(s)); });
    return list.map(([l, s], i) => out[i] && level[l].includes(1) && last(s) <= 2 * level[l].length + 1);
  }
  const KIND = w => /^t/i.test(w) ? 'tab' : /^e/i.test(w) ? 'eq' : 'fig';
  const SERIES = (pre, s) => /^ext/i.test(pre || '') ? 'E' : pre || s ? 'S' : '';
  const CAPTION = /^\s*(Supplementary\s+|Supporting\s+|Extended\s+Data\s+)?(Fig(?:ure)?|Table)(\.?)\s*(S)?\s*(\d+)/i;
  // Names that a person made for a series of figures or tables, such as Scheme or Appendix Fig., with what they stand for.
  let OWN = new Map(), own_at = null, own_in = null;
  const flat = s => s.replace(/\s+/g, ' ').trim();
  function words(map) {
    if (map.size === OWN.size && [...map].every(([w, k]) => OWN.get(w) === k)) return false;
    OWN = map;
    const l = [...map.keys()].sort((a, b) => b.length - a.length).map(w => (/^\w/.test(w) ? '\\b' : '') + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|');
    own_at = l ? new RegExp(`^\\s*(${l})\\s*(\\d+)`) : null;
    own_in = l ? new RegExp(`(${l})s?\\s*(?=[\\d?])`, 'g') : null;
    return true;
  }
  const custom = s => !!s && s !== 'E' && s !== 'S';
  const holders = 'p,h2,h3,h4,figcaption';
  // One figure, table or equation of the page. `n` is empty for a new one that has no number yet.
  function caption(e) {
    const own = e.querySelector('.num');
    if (own && custom(own.dataset.series)) return { el: e, own, kind: own.dataset.kind === 'table' ? 'tab' : 'fig', series: own.dataset.series, n: +own.textContent.match(/(\d+)\D*$/)?.[1] || 0, rest: read(e).text.replace(own.textContent, '').trim() };
    if (own) { const m = own.textContent.match(CAPTION); return { el: e, own, kind: own.dataset.kind === 'table' ? 'tab' : 'fig', series: own.dataset.series ?? (m ? SERIES(m[1], m[4]) : null), n: m ? +m[5] : 0, rest: read(e).text.replace(own.textContent, '').trim() }; }
    const t = read(e), o = own_at && t.text.match(own_at), m = o ? [o[0], '', o[1], '', '', o[2]] : t.text.match(CAPTION);
    if (!m) return null;
    const after = t.text.slice(m[0].length), b = at(t, m[0].length - m[5].length)[0].parentElement;
    // "Fig. 2 shows" is a sentence. A caption has a mark after the number, a field of Word, bold type or the style for captions.
    if (!/^\s*[|.:]/.test(after) && !e.matches('figcaption,.caption') && !e.querySelector('.raw[data-xml*=" SEQ "]') && !(b.closest('b,strong') && /^\s+\S/.test(after))) return null;
    if (/^\s*[.,]?\s*(shows?|presents?|illustrates?|summari[sz]es|lists?|gives|compares?|and|to|–|-)\b/i.test(after)) return null;
    return { el: e, kind: o ? OWN.get(flat(o[1])) : KIND(m[2]), series: o ? flat(o[1]) : SERIES(m[1], m[4]), n: +m[5], rest: after.replace(/^\s*[|.:]?\s*/, '').trim(), form: [m[1] || '', m[2], m[3], m[4] || ''], from: m[0].length - m[5].length, to: m[0].length };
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
        for (const q of b.querySelectorAll('.eq[data-no]')) { if (q.closest('del')) continue; const m = q.dataset.no.match(/^(S?)(\d*)$/); if (m) l.push({ el: q, kind: 'eq', series: m[1], n: +m[2] || 0, rest: q.dataset.tex || q.querySelector('math')?.textContent || '' }); }
        return l;
      }));
    }
    return out;
  }
  const NAME = /(?:\b(Supplementary|Supporting(?:\s+Information)?|Extended\s+Data)\s+)?\b(Figures?|Figs?|Tables?|Equations?|Eqs?)(\.?)\s*(?=[(S\d?])/gi;
  const ONE = /^(\(?)(S?)(\d+|\?)(?!\d|\.\d|,\d{3}\b)([a-z](?![a-z])(?:\s?[,–-]\s?[a-z](?![a-z]))*)?(\)?)/, SEP = /^\s*(?:,\s*(?:and\s+)?|and\s+|&\s*|–|-|to\s+)(?=\(?S?(?:\d|\?\)?))/;
  // Another number behind a name is not always a figure: "Fig. 1 and 2 lakes", "Fig. 1, 2 m winds", "Fig. 1–2 km". It is one when a mark or a word follows that goes on with the sentence.
  const GOES_ON = /^\s*(?:$|[.,;:)\]!?–—|]|-\s|and\b|or\b|&|to\b|with\b|for\b|from\b|in\b(?!\s*[.,;)])|of\b|on\b|at\b|by\b|as\b|but\b|while\b|where(?:as)?\b|which\b|that\b|because\b|when\b|if\b|then\b|also\b|both\b|all\b|here\b|above\b|below\b|respectively\b|together\b|clearly\b|further\b|(?:is|are|was|were|has|have|had|can|could|may|might|will|would|should|do|does|did|cannot)\b|(?:show|present|illustrat|summari[sz]|list|giv|compar|suggest|indicat|demonstrat|reveal|display|depict|provid|confirm|support|highlight|describ|report|contain|plot|compil|explain|emphasi[sz]|impl|point|us|cover|includ|represent|visuali[sz]|document|detail|make|mak|help|tell|allow|refer|correspond|differ|share|look|agree)(?:e|es|s|ed|ing|n|y|ies|ied)?\b)/i;
  // "In Fig. 1, 2 were excluded": after a comma alone, the word that follows must go on with the list.
  const LISTED = /^\s*(?:$|[.,;:)\]!?–—|&-]|and\b|or\b|to\b)/i;
  // "Fig. 1 and 2 to 4 m": a range of numbers is one of figures only when the sentence goes on behind its end.
  const goes_on = (s, rule) => { const m = s.match(/^\s*(?:to\s+|[–-]\s?)\d+(?:\.\d+)?/); return m ? !/\.\d/.test(m[0]) && GOES_ON.test(s.slice(m[0].length)) : rule.test(s); };
  const MONTHS = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Winter|Spring|Summer|Autumn|Fall)\\b';
  // A figure of another paper keeps its number: "Fig. 2 of Smith et al.", "(Smith et al., 2020, Fig. 2)", "their Fig. 2", and the same with a citation from Zotero.
  const THEIRS = new RegExp(`^\\s*,?\\s*(?:of|in|from)\\s+(?:refs?\\b\\.?|references?\\b|(?!${MONTHS})\\p{Lu}[\\p{L}'’-]+(?:\\s+(?:and|&|\\p{Lu}[\\p{L}'’-]+)){0,3}(?:\\s+et\\s+al\\b|,?\\s*\\(?(?:19|20)\\d\\d[a-z]?\\b))`, 'u');
  const AFTER = new RegExp(`\\b(?:their|his|her)\\s+$|\\([^()]*(?:et\\s+al\\.?|(?!${MONTHS})\\p{Lu}[\\p{L}'’-]+),?\\s+(?:19|20)\\d\\d[a-z]?,\\s*(?:see\\s+|their\\s+)?$`, 'u');
  const foreign = (t, a, z) => {
    const after = t.text.slice(z), before = t.text.slice(0, a);
    if (THEIRS.test(after) || AFTER.test(before)) return true;
    for (const c of t.cites || []) if (c >= z ? /^\s*,?\s*(?:of|in|from)\s*\(?$/.test(t.text.slice(z, c)) : /^\s*,\s*(?:see\s+|their\s+)?$/.test(t.text.slice(c, a)) && /\([^()]*$/.test(before)) return true;
    return false;
  };
  function namesIn(t) {
    const out = [], own = own_in ? [...t.text.matchAll(own_in)] : [];
    for (const m of [...own, ...t.text.matchAll(NAME)]) {
      const mine = own.includes(m) && flat(m[1]);
      if (!mine && own.some(o => m.index < o.index + o[0].length && m.index + m[0].length > o.index)) continue;
      const many = !mine && /s$/i.test(m[2]), mark = out.length;
      let i = m.index + m[0].length, first = true, and = '', done = false;
      for (;;) {
        const x = t.text.slice(i).match(ONE);
        if (!x || (mine ? x[2] : KIND(m[2]) === 'eq' && x[4])) break;
        if (!first && !x[2] && !x[4] && !(KIND(m[2]) === 'eq' && x[1]) && !(many && !done && /and|&|[–-]|to/.test(and)) && !goes_on(t.text.slice(i + x[0].length), /^\s*,\s*$/.test(and) ? LISTED : GOES_ON)) break;
        if (/and|&/.test(and)) done = true;
        const from = i + x[1].length + x[2].length, long = x[0].length - (x[5] && !x[1] ? 1 : 0); // The bracket around "(Table 1)" is not part of the name.
        // The name of the first one belongs to it, so that all of it can be pressed.
        out.push({ kind: mine ? OWN.get(mine) : KIND(m[2]), series: mine || SERIES(m[1], x[2]), n: x[3] === '?' ? 0 : +x[3], part: x[4] || '', from, to: from + x[3].length, a: first ? m.index : i, z: i + long, word: m[0].trim() });
        i += long;
        first = false;
        const s = t.text.slice(i).match(SEP);
        if (!s) break;
        i += s[0].length;
        and = s[0];
      }
      // The last place says whose figures these are.
      if (out.length > mark && foreign(t, m.index, out.at(-1).z)) out.length = mark;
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
          if (e.querySelector('p,li') || !(/fig|table|eq/i.test(e.textContent) || own_in && e.textContent.search(own_in) >= 0)) continue;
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
  return { headed, HEADED, words, custom, put, items, names, set, rename, key, caption, read, range, namesIn };
})();
