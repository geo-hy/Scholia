// Moving a paper to the template of another journal. The parts of a paper are known by their headings, whatever each journal calls them,
// so every part goes to the place where the new journal wants it. What was written is never dropped.
const JOURNAL = (() => {
  const SORTS = [
    ['abstract', /^(abstract|summary|synopsis)$/], ['points', /^(key points?|highlights)$/], ['plain', /^plain[- ]language summary$/], ['keywords', /^key ?words$/],
    ['intro', /^(introduction|background)$/], ['main', /^main text$/], ['both', /^results? (and|&) discussions?$/],
    ['methods', /^(((online|materials?|data) )?methods?|(materials?|data) (and|&) methods?|methods? (and|&) (materials?|data)|methodology)$/],
    ['data', /^data$/], ['results', /^(results?|findings)$/], ['discussion', /^discussions?$/], ['conclusions', /^(conclusions?|concluding remarks|(summary|discussion) (and|&) conclusions?|conclusions? (and|&) outlook)$/],
    ['dataAv', /^data availability( statement)?$/], ['codeAv', /^(code|software) availability( statement)?$/], ['allAv', /^(open research( section| statement)?|availability statement|(data|code|software|materials)(,? (and |& )?(data|code|software|materials))+ availability( statement)?)$/],
    ['ack', /^acknowledge?ments?$/], ['funding', /^(funding( information| sources)?|financial support)$/], ['contrib', /^(credit )?(authors?|authors?['’]s?) contributions?( statement)?$/],
    ['coi', /^(competing interests?( statement)?|(declaration of )?(conflicts? of|competing) interests?( disclosure| statement)?)$/], ['info', /^additional information$/], ['inclusion', /^inclusion in global research( statement)?$/],
    ['refs', /^(references( (and|&) notes)?|bibliography|literature cited|works cited)$/], ['tables', /^tables$/], ['legends', /^figure (legends|captions)$/], ['extended', /^extended data$/], ['supp', /^(supplementary (materials?|information)|supporting information)$/],
    ['any', /^subhead(ing)?$/],
  ];
  const MAIN = new Set(['intro', 'main', 'both', 'methods', 'data', 'results', 'discussion', 'conclusions', 'any', '']), FRONT = new Set(['abstract', 'points', 'plain', 'keywords']);
  // Parts that a journal does not ask for, and that would be in the way in the middle of the paper.
  const ENDS = new Set(['points', 'plain', 'inclusion']);
  // Parts that are only for papers that have them.
  const MAYBE = new Set(['tables', 'legends', 'extended', 'inclusion']);
  const NUMBER = /^\s*\d{1,2}(\.\d{1,2})*\.?\s+/;
  const bare = s => s.replace(/[\u200b\u2060]/g, '').replace(/\s+/g, ' ').trim().replace(/\s*[:.]$/, '').toLowerCase();
  const key = s => SORTS.find(([, r]) => r.test(bare(s)) || r.test(bare(s.replace(NUMBER, ''))))?.[0] || '';
  const said = e => { if (!e.querySelector('del,.remark')) return e.textContent; const c = e.cloneNode(true); c.querySelectorAll('del,.remark').forEach(x => x.remove()); return c.textContent; };
  const has = e => !!e.querySelector('img,.eq,.cite,table,.raw,.remark') || !!e.textContent.replace(/[\u200b\u2060]/g, '').trim();
  const lead_of = e => { const b = e.firstElementChild; return b && !b.previousSibling && b.matches('b,strong') && /[:.]\s*$/.test(b.textContent) ? b : null; };
  // A place of a template in which nothing was written.
  const vacant = e => e.matches('.refs') ? false : e.dataset.hint !== undefined && !has(e) || e.dataset.lead && e.textContent.replace(/[\u200b\u2060]/g, '').trim() === e.dataset.lead.trim() && !e.querySelector('img,.eq,.cite');

  // ---- The template: its first lines, and then one place for each part.
  function places(rows) {
    const front = [], out = [];
    let at = null;
    for (const r of rows) {
      const [tag, style, hint, text] = r, part = tag.split('/')[1], name = tag.match(/^\w+/)[0];
      if (!at && (name === 'h1' || /\.(authors|affil)/.test(tag))) { front.push(r); continue; }
      const k = part ? key(part) : /^h[2-4]$/.test(name) ? key(text) : name === 'p' && text ? key(text) : '';
      if (part) out.push(at = { key: k, part, row: r, body: [], style });
      else if (/^h[2-4]$/.test(name)) out.push(at = { key: k, head: r, body: [], name: text });
      else if (name === 'p' && k) out.push(at = { key: k, lead: text, row: r, body: [], style });
      else if (at) { at.body.push(r); if (name === 'p') at.style ??= style; }
      else front.push(r);
    }
    return { front, out };
  }

  // ---- The paper: its first lines, and its parts in the order in which they stand.
  function parts(kids, guess) {
    const front = { title: null, authors: [], affil: [], other: [] }, out = [];
    let at = null, up = null;
    // What stands after the list of references, such as figures, stays after it.
    const add = e => (at.list ? at.tail ||= [] : at.body).push(e);
    const open = (k, more) => out.push(at = { key: k, body: [], ...more });
    for (const e of kids) {
      const t = e.tagName, words = t === 'P' || /^H\d$/.test(t) ? said(e) : '';
      if (t === 'H1' && !front.title && !at) { front.title = e; continue; }
      if (e.matches('.refs')) { if (at?.key !== 'refs') { open('refs', {}); up = null; } at.list = e; continue; }
      if (/^H[12]$/.test(t)) { open(key(words), { head: e, name: words.trim() }); up = null; continue; }
      if (/^H[34]$/.test(t)) {
        const k = key(words);
        // A statement that one journal has inside another part, such as the availability of data in the methods.
        if (k && !MAIN.has(k) && !FRONT.has(k)) { up ||= at; open(k, { head: e, name: words.trim() }); } else { if (up) { at = up; up = null; } at ? add(e) : front.other.push(e); }
        continue;
      }
      if (t === 'P' && !e.matches('.authors,.affil')) {
        const b = lead_of(e), k = e.dataset.part ? key(e.dataset.part) : b ? key(b.textContent) : '';
        if (k) { if (!(at?.run && at.key === k)) { open(k, { run: true, name: e.dataset.part || b.textContent.trim().replace(/[:.]$/, '') }); up = null; } at.body.push(e); continue; }
        // A heading that is only a bold line, as in many Word files.
        if (key(words) && words.trim().length < 50 && !e.dataset.hint && (/^[^a-z]+$/.test(words.trim()) || [...e.childNodes].every(n => n.nodeType === 3 ? !n.data.trim() : n.matches('b,strong') || n.querySelector('b,strong')?.textContent.trim() === n.textContent.trim()))) { open(key(words), { head: e, name: words.trim() }); up = null; continue; }
      }
      if (at) { add(e); continue; }
      if (e.matches('.authors')) front.authors.push(e); else if (e.matches('.affil')) front.affil.push(e); else front.other.push(e);
    }
    // Without marks the first short lines under the title are the authors and where they work.
    if (guess && front.title && out.length && !front.authors.length && !front.affil.length) {
      const l = front.other.filter(e => e.tagName === 'P' && has(e));
      if (l.length && l.length < 12 && l.every(e => said(e).length < 400)) { front.authors = [l[0]]; front.affil = l.slice(1); front.other = front.other.filter(e => !l.includes(e) && has(e)); }
    }
    return { front, out };
  }

  // `row` makes the piece of page for a row of the template. `o`: map (styles of the journal's file), own (paragraphs carry a style), extra (styles for authors and so on), order (false keeps the order), numbered.
  function build(kids, rows, o) {
    const src = parts(kids, o.guess !== false), t = places(rows), list = [], note = { left: [], ends: [], fresh: [], also: [], out: [], bare: [] };
    const heads = src.out.filter(s => s.head).map(s => s.name), typed = heads.filter(h => NUMBER.test(h)).length > Math.max(1, heads.length / 3);
    const headings_ = kids.filter(e => /^H[2-4]$/.test(e.tagName)), real = NUMBERS.headed(headings_.map(e => [e.tagName, said(e)])), counted = new Set(headings_.filter((_, i) => real[i]));
    const el_ = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
    const made = r => { const d = document.createElement('template'); d.innerHTML = o.row(r); return d.content.firstElementChild; };
    // What an old style said is gone. Centered pieces, and marks of a tracked change at the end of a paragraph, stay.
    const keep = p => { const j = p.match(/<w:jc w:val="(center|right)"\s*\/>/)?.[0] || '', m = p.match(/<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<w:(ins|del)\b[\s\S]*?<\/w:rPr>/)?.[0]?.match(/<w:(ins|del)\b[^>]*\/>/g)?.join(''); return [j, m ? `<w:rPr>${m}</w:rPr>` : '']; };
    function wear(e, style, plain) {
      const [jc, m] = keep(e.dataset.ppr || ''), c = plain || !e.querySelector('img') ? '' : jc;
      e.removeAttribute('style');
      if (o.own) e.dataset.ppr = style && style.startsWith('<') ? style : `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${c}${m}</w:pPr>`;
      else if (m || c) e.dataset.ppr = `<w:pPr>${c}${m}</w:pPr>`; else delete e.dataset.ppr;
      return e;
    }
    const calm = e => { for (const k of ['hint', 'lead', 'part', 'tail']) delete e.dataset[k]; e.classList.remove('blank', 'lead', 'authors', 'affil'); if (!e.className) e.removeAttribute('class'); return e; };
    function retag(e, tag) { if (e.tagName === tag.toUpperCase()) return e; const n = el_(tag); n.append(...e.childNodes); if (e.dataset.ppr) n.dataset.ppr = e.dataset.ppr; return n; }
    // Fonts and sizes of the old file go. Bold, italics, colors and the rest stay.
    function runs(e) {
      for (const s of e.querySelectorAll('span[data-rpr]')) {
        if (s.closest('.raw,.eq')) continue;
        const r = s.dataset.rpr.replace(/<w:rFonts\b[^>]*\/>/g, x => /Symbol|dings|Math/i.test(x) ? x : '').replace(/<w:(sz|szCs|rStyle)\b[^>]*\/>/g, '');
        s.style.fontSize = s.style.fontFamily = '';
        if (/^<w:rPr>\s*<\/w:rPr>$/.test(r) && !s.className && Object.keys(s.dataset).length === 1) s.replaceWith(...s.childNodes); else { s.dataset.rpr = r; if (!s.getAttribute('style')) s.removeAttribute('style'); }
      }
      return e;
    }
    const cut = e => { const b = lead_of(e); if (b) { b.remove(); const n = e.firstChild; if (n?.nodeType === 3) n.data = n.data.replace(/^\s+/, ''); if (!e.firstChild) e.append(el_('br')); } return e; };
    function head(e, tag, style, plain, name) {
      const no = counted.has(e);
      e = calm(runs(retag(e, tag)));
      if (name && bare(said(e)) !== bare(name) && !e.querySelector('ins,del,.remark,.raw')) e.textContent = name;
      else if (typed && no) { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT).nextNode(); if (w) w.data = w.data.replace(NUMBER, ''); }
      e.classList.toggle('plain', !!plain);
      if (!e.className) e.removeAttribute('class');
      return wear(e, style, true);
    }
    // The text of a part, in the styles of the place where it goes.
    function text(l, style) {
      const out = [];
      for (let e of l) {
        if (vacant(e)) continue;
        if (/^H[34]$/.test(e.tagName)) { out.push(head(e, e.tagName.toLowerCase(), o.map?.[e.tagName.toLowerCase()], false)); continue; }
        runs(e);
        if (e.tagName === 'P') wear(calm(e), e.matches('.caption') ? o.map?.caption : style ?? o.map?.text);
        else if (e.matches('ul,ol')) for (const i of e.querySelectorAll('li')) { i.removeAttribute('style'); delete i.dataset.ppr; }
        else if (e.tagName === 'FIGURE') for (const c of e.querySelectorAll('figcaption')) wear(c, o.map?.caption, true);
        out.push(e);
      }
      return out;
    }
    const full = s => s.list || s.body.some(e => !vacant(e) && has(e));
    const body = (s, style) => text(s.run ? s.body.map((e, i) => !vacant(e) && e.tagName === 'P' && (!i || e.dataset.part || lead_of(e) && key(lead_of(e).textContent) === s.key) ? cut(e) : e) : s.body, style);
    const refs = s => s?.list || Object.assign(made(['refs']));

    // ---- First lines
    const sorted = o.order === false;
    const f = src.front, MAIL = /^\W*(corresponding author|correspondence)( to)?\s*[:.]?\s*(e-?mail\s*:?)?\s*/i, mail = e => MAIL.test(said(e));
    const line = (e, cls, r) => { e = calm(runs(e)); e.classList.add(cls); return wear(e, r?.[1] || o.extra?.[cls], true); };
    const F = t.front, row_ = (cls, m) => F.find(r => r[0] === 'p.' + cls && (cls !== 'affil' || !!(r[3] && MAIL.test(r[3])) === m && (m || r[2]))), hint_ = r => made(r);
    const h1 = F.find(r => r[0] === 'h1');
    if (f.title) { const e = f.title, empty = vacant(e) || !has(e); if (empty && h1) list.push(made(h1)); else { const c = head(e, 'h1', h1 ? h1[1] || o.map?.h1 : o.map?.h1, false); list.push(c); } } else if (h1) list.push(made(h1));
    if (sorted) list.length = 0;
    const prefix = (e, words) => { const b = el_('b'); b.textContent = words; if (e.childNodes.length === 1 && e.firstChild.nodeName === 'BR') e.firstChild.remove(); e.prepend(b, ' '); e.dataset.lead = words; return e; };
    const people = f.authors.filter(e => !vacant(e) && has(e)), all = f.affil.filter(e => !vacant(e) && has(e) && !/^affiliations?:?$/i.test(said(e).trim())), where = all.filter(e => !mail(e)), to = all.filter(mail);
    const a = row_('authors'), w = row_('affil', false), m = row_('affil', true), label = F.find(r => r[0] === 'p.affil' && r[3] && !r[2] && !MAIL.test(r[3]));
    const unlabel = e => { const b = lead_of(e); return b && /^authors?:?$/i.test(b.textContent.trim()) ? cut(e) : e; };
    if (sorted) {
      const l = kids.slice(0, kids.findIndex(e => src.out.some(s => s.head === e || s.body.includes(e) || s.list === e)) >>> 0);
      for (const e of l) { if (e === f.title) list.push(vacant(e) || !has(e) ? e : head(e, 'h1', o.map?.h1, false)); else if (vacant(e)) list.push(e); else if (f.authors.includes(e)) list.push(line(e, 'authors')); else if (f.affil.includes(e)) list.push(line(e, 'affil')); else { const w = e.dataset.lead; list.push(...text([e])); if (w) e.dataset.lead = w; } }
    } else {
    if (people.length) people.forEach((e, i) => { const x = line(unlabel(e), 'authors', a); list.push(!i && a?.[3] ? prefix(x, a[3]) : x); }); else if (a) list.push(hint_(a));
    if (label) list.push(made(label));
    if (where.length) list.push(...where.map(e => line(e, 'affil', w))); else list.push(...F.filter(r => r[0] === 'p.affil' && r[2] && !(r[3] && MAIL.test(r[3]))).map(made));
    if (to.length) to.forEach(e => {
      const b = lead_of(e); if (b) cut(e);
      const n = document.createTreeWalker(e, NodeFilter.SHOW_TEXT).nextNode(); if (n) n.data = n.data.replace(MAIL, '');
      list.push(prefix(line(e, 'affil', m || w), m?.[3] || 'Corresponding author:'));
    }); else if (m) list.push(made(m));
    list.push(...text(f.other));
    }

    // ---- Parts
    if (o.order === false) {
      for (const s of src.out) {
        if (s.run) { s.body.forEach(e => { if (!vacant(e)) { const p = e.dataset.part, l = e.dataset.lead; text([e]); if (p) e.dataset.part = p; if (l) e.dataset.lead = l; } }); list.push(...s.body.filter(e => !vacant(e))); continue; }
        if (s.head) list.push(head(s.head, /^H[1-4]$/.test(s.head.tagName) && s.head.tagName !== 'H1' ? s.head.tagName.toLowerCase() : 'h2', o.map?.[s.head.tagName === 'P' || s.head.tagName === 'H1' ? 'h2' : s.head.tagName.toLowerCase()], s.head.matches('.plain') || !MAIN.has(s.key)));
        list.push(...s.body.some(e => !vacant(e)) || !s.key ? text(s.body) : s.body);
        if (s.list) list.push(s.list);
        list.push(...text(s.tail || []));
      }
      return { list, note };
    }
    const T = t.out, find = k => T.find(p => p.key === k), used = new Map(T.map(p => [p, []])), begun = src.out.some(full), home = new Map();
    // A heading of the text stays also when nothing is written under it yet: Introduction, Methods, and those of the person's own.
    const mine = src.out.filter(s => full(s) || begun && s.head && (!s.key || MAIN.has(s.key)));
    const into = { intro: ['intro', 'main'], main: ['main', 'intro'], dataAv: ['dataAv', 'allAv'], codeAv: ['codeAv', 'allAv'], allAv: ['allAv', 'dataAv'], funding: ['funding', 'ack'], refs: ['refs'] };
    const free = [];
    for (const s of mine) {
      const p = s.key && s.key !== 'any' && (into[s.key] || [s.key]).map(find).find(Boolean);
      if (p) { used.get(p).push(s); home.set(s, p); if (s.head && !p.head && !p.lead && !p.part) note.bare.push(s.name.replace(NUMBER, '').replace(/[:.]$/, '')); } else free.push(s);
    }
    for (const s of src.out) if (!mine.includes(s) && s.head) { if (!s.key) free.push(s); else if (!(into[s.key] || [s.key]).some(find)) note.out.push(s.name.replace(NUMBER, '').replace(/[:.]$/, '')); }
    const line_ = () => { const e = el_('p'); e.append(el_('br')); return wear(e, o.map?.text); };
    const late = [], R_ = find('refs'), before_ = R_ && !T.slice(T.indexOf(R_) + 1).some(p => MAIN.has(p.key)) ? R_ : null, extra = new Map(T.map(p => [p, []])), ends = [], tops = [], start_ = [...T].reverse().find(p => FRONT.has(p.key)), i_ = p => T.indexOf(p), M = find('methods'), src_m = src.out.findIndex(s => s.key === 'methods'), next_ = find('results') || find('discussion'), early = M && next_ && i_(M) < i_(next_);
    const METHOD = /^(\d[\d.]* )?(data|datasets?|materials?|study (area|site|region)s?|sites?|models?|experiments?|statistic|observations?|measurements?|simulations?|set-?up|uncertaint)/i;
    for (const s of src.out.filter(s => free.includes(s))) {
      if (ENDS.has(s.key)) { ends.push(s); note.ends.push(s.name.replace(/[:.]$/, '')); continue; }
      // Statements that the template does not know, such as funding, stand together at the end and not inside the text.
      if (s.key && !MAIN.has(s.key) && !FRONT.has(s.key)) { late.push(s); note.left.push(s.name.replace(NUMBER, '')); continue; }
      const n = src.out.indexOf(s);
      let p = null;
      for (let i = n - 1; i >= 0 && !p; i--) { const h = home.get(src.out[i]); if (!h) continue; if (h === M && src.out[i].key === 'methods' && MAIN.has(s.key) && s.key !== 'data' && !METHOD.test(s.name || '')) continue; p = h; }
      // The methods stand before the results in one journal and at the end in another.
      if (p && early && MAIN.has(s.key) && src_m > n && i_(M) === i_(p) + 1 && used.get(M).length) p = M;
      p ||= MAIN.has(s.key) ? find('intro') || find('main') || start_ : start_;
      if (p) extra.get(p).push(s); else (FRONT.has(s.key) ? tops : ends).push(s);
      home.set(s, p);
      // Where the text has free headings, results and discussion are at home.
      if (s.key && !(find('any') && /^(results|discussion|both|conclusions|data)$/.test(s.key))) note.left.push(s.name.replace(NUMBER, ''));
    }
    const some = mine.some(s => MAIN.has(s.key) && full(s)), pics = kids.some(e => e.matches?.('figure,table') || e.querySelector?.('img'));
    const whole = s => { const back = !MAIN.has(s.key); return [head(s.head || Object.assign(el_('h2'), { textContent: s.name }), 'h2', o.map?.h2, back), ...(full(s) ? body(s) : [line_()]), ...(s.list ? [s.list] : []), ...text(s.tail || [])]; };
    for (const s of tops) list.push(...whole(s));
    for (const p of T) {
      const l = used.get(p);
      if (p === before_) for (const s of late) list.push(...whole(s));
      if (l.length) {
        const style = p.style;
        const given = l.flatMap(s => body(s, style || (p.part && /\.lead/.test(p.row[0]) ? o.extra?.lead : undefined)));
        if (p.head) { const h = l.find(s => s.head)?.head, tag = p.head[0].match(/^h\d/)[0]; list.push(h ? head(h, tag, p.head[1] || o.map?.[tag], /\.plain/.test(p.head[0]), p.name) : wear(made(p.head), p.head[1] || o.map?.[tag], true)); }
        if (p.part || p.lead) {
          let first = given.find(e => e.tagName === 'P');
          if (given[0] !== first || !first) given.unshift(first = wear(el_('p'), style));
          if (p.part) { first.dataset.part = p.part; const cls = p.row[0].match(/\.(\w+)/)?.[1]; if (cls) given.forEach(e => e.tagName === 'P' && e.classList.add(cls)); } else prefix(first, p.lead);
        }
        if (!given.length && p.head && p.key !== 'refs') given.push(...(p.body.length ? p.body.map(made) : [line_()]));
        list.push(...given);
        if (p.key === 'refs') { const s = l.find(s => s.list); if (s || !given.some(has)) list.push(refs(s)); for (const x of l) if (x.tail) list.push(...text(x.tail)); }
      } else if (p.key === 'refs') { if (p.head) list.push(made(p.head)); list.push(refs()); }
      else if (some && MAIN.has(p.key)) { if (p.key !== 'any' && !(p.key === 'main') && !(mine.some(s => s.key === 'both') && /^(results|discussion)$/.test(p.key))) note.also.push(p.name); }
      else if (some && (MAYBE.has(p.key) || p.key === 'supp')) { /* only for papers that have it */ }
      else { const r = p.head ? [p.head, ...p.body] : [p.row, ...p.body]; list.push(...r.map(made)); note.fresh.push((p.name || p.part || p.lead).replace(/[:.]$/, '')); }
      for (const s of extra.get(p)) list.push(...whole(s));
    }
    if (!before_) for (const s of late) list.push(...whole(s));
    for (const s of ends) list.push(...whole(s));
    return { list, note };
  }

  // ---- A Word file that has things of its own, such as notes, pictures and comments, stays, and takes over the styles, margins and page numbers of the journal.
  const depends = kids => kids.some(k => /\br:(id|embed|link|pict|href|dm)=|(foot|end)noteReference|<w:object|<w:tblStyle/.test(k.outerHTML.replace(/&quot;/g, '"').replace(/&lt;/g, '<')) || [...k.querySelectorAll('.remark:not([data-note])')].length);
  function adapt(old, next) {
    const T = DOCX.text, P = DOCX.pack64, a = new Map(old.map(f => [f.name.replace(/^\//, ''), f.data])), b = new Map(next.map(f => [f.name.replace(/^\//, ''), f.data])), ser = d => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + new XMLSerializer().serializeToString(d.documentElement);
    const doc = s => new DOMParser().parseFromString(s, 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', at = (e, n) => e.getAttributeNS(W, n) ?? e.getAttribute('w:' + n), kids = (d, n) => [...d.documentElement.children].filter(e => e.localName === n);
    const RD = 'word/_rels/document.xml.rels', RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', rel = doc(T(a.get(RD))), types = doc(T(a.get('[Content_Types].xml')));
    const PR = 'http://schemas.openxmlformats.org/package/2006/relationships', CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
    const relate = (id, type, target) => { const r = rel.createElementNS(PR, 'Relationship'); r.setAttribute('Id', id); r.setAttribute('Type', `${RT}/${type}`); r.setAttribute('Target', target); rel.documentElement.append(r); };
    const declare = (part, type) => { const t = types.createElementNS(CT, 'Override'); t.setAttribute('PartName', '/' + part); t.setAttribute('ContentType', `application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml`); types.documentElement.append(t); };
    // Lists of the new styles get numbers that the old file does not use.
    const far = 700 + 10 * [...a.keys()].filter(n => /scholia-part/.test(n)).length, NUM = 'word/numbering.xml';
    let css = T(b.get('word/styles.xml'));
    if (b.has(NUM)) {
      const n = doc(T(b.get(NUM))), had = a.has(NUM), base = had ? doc(T(a.get(NUM))) : null, ids = new Map(), abs = kids(n, 'abstractNum'), nums = kids(n, 'num');
      let top = Math.max(far, ...(base ? [...kids(base, 'num'), ...kids(base, 'abstractNum')].map(e => +(at(e, 'numId') ?? at(e, 'abstractNumId')) || 0) : [0])) + 1;
      if (top < 8000) {
        for (const x of abs) { ids.set('a' + at(x, 'abstractNumId'), top); x.setAttributeNS(W, 'w:abstractNumId', top++); }
        for (const x of nums) { ids.set('n' + at(x, 'numId'), top); x.setAttributeNS(W, 'w:numId', top++); const r = [...x.children].find(c => c.localName === 'abstractNumId'); r.setAttributeNS(W, 'w:val', ids.get('a' + at(r, 'val')) ?? 0); }
        css = css.replace(/<w:numId w:val="(\d+)"\s*\/>/g, (m, i) => ids.has('n' + i) ? `<w:numId w:val="${ids.get('n' + i)}"/>` : m);
        if (base) { const first = kids(base, 'num')[0] || kids(base, 'numIdMacAtCleanup')[0] || null, last = kids(base, 'numIdMacAtCleanup')[0] || null; for (const x of abs) base.documentElement.insertBefore(base.importNode(x, true), first); for (const x of nums) base.documentElement.insertBefore(base.importNode(x, true), last); a.set(NUM, P(ser(base))); }
        else { a.set(NUM, P(ser(n))); relate('rIdNewNum', 'numbering', 'numbering.xml'); declare(NUM, 'numbering'); }
      }
    }
    const s = doc(css);
    if (a.has('word/styles.xml')) { const have = new Set(kids(s, 'style').map(e => at(e, 'styleId'))), names = new Set(kids(s, 'style').map(e => at([...e.children].find(c => c.localName === 'name') || e, 'val')?.toLowerCase())); for (const x of kids(doc(T(a.get('word/styles.xml'))), 'style')) if (!have.has(at(x, 'styleId'))) { x.removeAttributeNS(W, 'default'); const n = [...x.children].find(c => c.localName === 'name'), v = n && at(n, 'val'); if (v && names.has(v.toLowerCase())) n.setAttributeNS(W, 'w:val', v + ' (old)'); s.documentElement.append(s.importNode(x, true)); } }
    else { relate('rIdNewStyles', 'styles', 'styles.xml'); declare('word/styles.xml', 'styles'); }
    a.set('word/styles.xml', P(ser(s)));
    if (b.has('word/theme/theme1.xml') && a.has('word/theme/theme1.xml')) a.set('word/theme/theme1.xml', b.get('word/theme/theme1.xml'));
    // The page: its size, margins and line numbers, and what stands at the top and the bottom.
    const main = doc(T(a.get('word/document.xml'))), from = doc(T(b.get('word/document.xml'))), brel = doc(T(b.get(RD))), body = main.documentElement.getElementsByTagNameNS(W, 'body')[0], last = d => [...d.documentElement.getElementsByTagNameNS(W, 'body')[0].children].filter(e => e.localName === 'sectPr').at(-1), sect = last(from);
    if (sect) {
      const x = main.importNode(sect, true);
      for (const r of [...x.children].filter(e => /^(header|footer)Reference$/.test(e.localName))) {
        const id = r.getAttributeNS(RT, 'id'), to = [...brel.documentElement.children].find(e => e.getAttribute('Id') === id)?.getAttribute('Target'), part = to && (to[0] === '/' ? to.slice(1) : 'word/' + to);
        // One with pictures or links of its own would need more files.
        if (!part || !b.has(part) || b.has(part.replace(/([^/]+)$/, '_rels/$1.rels'))) { r.remove(); continue; }
        let n = 1; while (a.has(`word/scholia-part${n}.xml`)) n++;
        const kind = r.localName.replace('Reference', '');
        a.set(`word/scholia-part${n}.xml`, b.get(part));
        relate(`rIdPart${n}`, kind, `scholia-part${n}.xml`); declare(`word/scholia-part${n}.xml`, kind);
        r.setAttributeNS(RT, 'r:id', `rIdPart${n}`);
      }
      x.removeAttributeNS(W, 'rsidR'); 
      const was = last(main); was ? was.replaceWith(x) : body.append(x);
      a.set('word/document.xml', P(ser(main)));
    }
    a.set(RD, P(ser(rel))); a.set('[Content_Types].xml', P(ser(types)));
    return [...a].map(([name, data]) => ({ name, data }));
  }
  // The styles of an uploaded Word template, by their names.
  function map_of(files) {
    const css = DOCX.text(files.find(f => f.name === 'word/styles.xml').data), by = {};
    for (const m of css.matchAll(/<w:style\s[^>]*>[\s\S]*?<\/w:style>/g)) if (/w:type="paragraph"/.test(m[0].slice(0, m[0].indexOf('>')))) by[(m[0].match(/<w:name w:val="([^"]*)"/)?.[1] || '').toLowerCase()] = m[0].match(/w:styleId="([^"]*)"/)?.[1];
    return { h1: by.title || '', h2: by['heading 1'] || '', h3: by['heading 2'] || '', h4: by['heading 3'] || '', text: by['body text'] || '', caption: by.caption || '', ref: by.bibliography || '' };
  }
  return { build, depends, adapt, map_of, key };
})();
if (typeof module !== 'undefined') module.exports = JOURNAL;
