// Writing papers: the list, the page, templates, citations from Zotero, tracked changes, and the ways out to Word, LaTeX and mail.
const Papers = (() => {
  const MAC = /Mac/.test(navigator.platform);
  let list = [], own_ = [], doc = null, dirty = false, saving_ = null, caret = null, side = 'checks', past = [], ahead = [], stamp = 0, hits = [], asked_ = '', changedNow = false;
  const page_ = $('p-page');
  const now = () => Math.floor(Date.now() / 1000), read64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(`${f.name} could not be read.`); r.readAsDataURL(f); });
  const FONTS = ['Times New Roman', 'STIX Two Text', 'Arial', 'Helvetica Neue', 'Georgia', 'Palatino', 'Cambria', 'Calibri', 'Garamond', 'Latin Modern Roman', 'Songti SC', 'SimSun'];
  // A font that is missing gives the width of the fallback.
  const installed = (() => { const c = document.createElement('canvas').getContext('2d'), w = (f, b) => { c.font = `40px "${f}", ${b}`; return c.measureText('mmMwWQli 0123 语言').width; }; return FONTS.filter(f => ['monospace', 'serif', 'sans-serif'].some(b => w(f, b) !== w('no such font', b))); })();
  const template = d => TEMPLATES.find(t => t.id === d.template) || null;
  const me = () => { const a = view.accounts[0] || {}; return prefs.author || a.nick || (a.name !== a.user && a.name) || 'Me'; };
  // After the person changed their name, their own changes on the open page carry the new one.
  function renamed(was) {
    if (!doc || was === me()) return;
    page_.querySelectorAll(`[data-by="${CSS.escape(was)}"]`).forEach(e => { e.dataset.by = me(); });
    dirty = true;
    save();
    panel();
  }

  // ---- What each paragraph holds, worked out again only for those that changed. Without this a long paper would be read whole at every pause.
  const kept = new WeakMap(), watch = new MutationObserver(l => stale(l));
  function stale(l) {
    for (const m of l) {
      if (['data-far', 'data-low', 'data-even', 'data-hold'].includes(m.attributeName)) continue;
      if (m.target === page_ && looking_) for (const n of m.addedNodes) if (n.nodeType === 1) near_.observe(n);
      if (looking_) for (const n of m.addedNodes) if (n.nodeType === 1) locks_(n);
      let e = m.target; while (e && e.parentNode !== page_) e = e.parentNode; if (e) kept.delete(e);
    }
  }
  watch.observe(page_, { subtree: true, childList: true, characterData: true, attributes: true });
  const facts = e => kept.get(e) || kept.set(e, {}).get(e);
  const fresh_ = () => stale(watch.takeRecords());
  const loose = () => page_.childNodes.length !== page_.children.length;
  const bare_html = h => h.includes(' data-') ? h.replace(/ data-(?:far="\d+"|low=""|even="")/g, '') : h;
  const pieces = () => { fresh_(); return loose() ? null : Array.from(page_.children, e => facts(e).html ??= bare_html(e.outerHTML)); };
  const whole = () => { const l = pieces(); return l ? l.join('') : bare_html(page_.innerHTML); };
  // The lines of a list and the cells of a table are not one word where they meet.
  const wordsIn = e => facts(e).words ??= count(e.matches('ul,ol,table') ? [...e.querySelectorAll('li,td')].map(x => { const c = x.cloneNode(true); c.querySelectorAll('ul,ol').forEach(l => l.remove()); return text_(c); }).join(' ') : text_(e));

  // ---- Only what is near the window is laid out and drawn, so a long paper costs no more than a short one. It also matters for other programs
  // that ask which words are in view, such as writing helpers: WebKit measures all laid out text for each such question.
  // A paragraph that is far away keeps its last height, so the page does not jump. The mark for that never reaches the saved paper.
  let looking_ = false, unit_ = 1;
  const heights = new Map(), tall_ = document.head.appendChild(document.createElement('style')).sheet;
  // The space above or below the first or last words of a list reaches out of the list, but not while it is kept away. It is given to the list then.
  function reach_(e, end) {
    let m = 0;
    for (let x = e; x; x = end ? x.lastElementChild : x.firstElementChild) {
      const c = getComputedStyle(x);
      if (!/^(block|list-item)$/.test(c.display)) break;
      m = Math.max(m, parseFloat(end ? c.marginBottom : c.marginTop) || 0);
      if (!/^(UL|OL|LI|DIV|FIGURE|BLOCKQUOTE)$/.test(x.tagName) || parseFloat(end ? c.paddingBottom : c.paddingTop) || parseFloat(end ? c.borderBottomWidth : c.borderTopWidth) || (end ? x.lastChild : x.firstChild)?.nodeType === 3) break;
    }
    return m;
  }
  // The rules hold the heights in the units of now. After a zoom only the rules are written again, and nothing far away is laid out for it.
  const rule_ = (id, [h, rest]) => `#p-page>[data-far="${id}"]{contain-intrinsic-height:${(h * unit_).toFixed(1)}px${rest}}`;
  function unit_set(u) {
    if (Math.abs(u - unit_) <= .001) return;
    unit_ = u;
    while (tall_.cssRules.length) tall_.deleteRule(0);
    for (const [k, id] of heights) tall_.insertRule(rule_(id, k.split('|')));
  }
  const near_ = new IntersectionObserver(l => {
    let real = 0;
    // First everything is measured and then everything is written. One after the other would lay out the paper again for each paragraph.
    const far = [], near = [], at = getSelection().focusNode;
    for (const { target: e, isIntersecting, boundingClientRect: b } of l) {
      if (!looking_ || e.parentNode !== page_) continue;
      if (isIntersecting) { grown_.observe(e); if (e.dataset.far) near.push(e); continue; }
      grown_.unobserve(e);
      // The piece with the cursor stays laid out: without that, WebKit draws the cursor in the corner of the page.
      if (e.dataset.far || !b.height || !e.offsetHeight || e.contains(at)) continue;
      real ||= page_.offsetHeight / (page_.getBoundingClientRect().height || 1);
      far.push([e, `${(e.getBoundingClientRect().height * real - pad_(e)).toFixed(1)}|${/^(UL|OL|DIV|FIGURE|BLOCKQUOTE)$/.test(e.tagName) ? `;margin-top:${reach_(e)}px!important;margin-bottom:${reach_(e, true)}px!important` : ''}`]);
    }
    for (const e of near) delete e.dataset.far;
    if (near.length) even_soon();
    for (const [e, k] of far) {
      if (!heights.has(k)) { heights.set(k, heights.size + 1); tall_.insertRule(rule_(heights.size, k.split('|'))); }
      e.dataset.far = heights.get(k);
    }
    clearTimeout(coloring_);
    coloring_ = setTimeout(() => { marks_of(); paint_(); lines_(); }, 120);
  }, { root: $('p-scroll'), rootMargin: '150px 0px' });
  const pad_ = e => { const c = getComputedStyle(e); return parseFloat(c.paddingTop) + parseFloat(c.paddingBottom) + parseFloat(c.borderTopWidth) + parseFloat(c.borderBottomWidth); };
  // ---- Line numbers, as reviewers want them. They stand beside the page and are never part of the text.
  let lined_ = 0, lines_at = 0;
  const every_ = () => !doc ? 0 : doc.look.by ?? (doc.sheet ? doc.sheet.lines?.by || 0 : doc.look.lines ? 1 : 0);
  // The lines of a paragraph, from the places of its words: [top, height] in the units of the page.
  function lines_in(b, unit) {
    const out = [], q = 'p,li,h1,h2,h3,h4,figcaption,.ref', top = b.getBoundingClientRect().top;
    if (b.matches('table')) return out;
    for (const e of b.matches(q) ? [b] : b.querySelectorAll(q)) {
      if (e.closest('td') || e.querySelector(':scope > p, :scope > .ref') || e.querySelector('.brk')) continue;
      const r = document.createRange(), under = e.matches('li') && [...e.children].find(x => x.matches('ul,ol'));
      r.selectNodeContents(e);
      // The lines of a list inside this one are its own.
      if (under) r.setEndBefore(under);
      let low = -1e9, line = null;
      for (const c of r.getClientRects()) {
        if (c.height < 2) continue;
        if ((c.top + c.bottom) / 2 > low) { line = [c.top, c.bottom]; low = c.bottom; out.push(line); }
        else if (c.bottom > low) { low = line[1] = c.bottom; }
      }
      if (!line) { const c = e.getBoundingClientRect(); if (c.height) out.push([c.top, c.bottom]); }
    }
    return out.map(([a, z]) => [(a - top) * unit, (z - a) * unit]);
  }
  // ---- Justified lines. Where the spaces of a paragraph are kept, WebKit leaves a line short that breaks at something else than a space, such as before an equation or in a long address. Word stretches it.
  // So a paragraph with such a line is set with plain spaces, as long as none of its spaces would be lost by that. The mark for it is not saved, and it is off at the moment text goes in, as WebKit would write other spaces then.
  let evening = 0;
  const even_soon = () => { if (!evening) evening = requestAnimationFrame(() => { evening = 0; even_(); }); };
  const lax_ = () => { const s = getSelection(); if (!s.rangeCount || !page_.contains(s.anchorNode)) return; const r = s.getRangeAt(0); for (const b of page_.querySelectorAll('[data-even]')) if (r.intersectsNode(b) || b.nextElementSibling && r.intersectsNode(b.nextElementSibling) || b.previousElementSibling && r.intersectsNode(b.previousElementSibling)) { delete b.dataset.even; for (let e = b; e; e = e.parentNode === page_ ? null : e.parentNode) if (e.parentNode === page_) delete facts(e).even; } };
  // The looks that stood in the text before a key was pressed. They are of the text, and not something that WebKit made while it joined two paragraphs.
  let looks_ = new Set();
  function note_looks() {
    const s = getSelection();
    looks_ = new Set();
    if (!s.rangeCount || !page_.contains(s.anchorNode)) return;
    for (const [n, o] of [[s.anchorNode, s.anchorOffset], [s.focusNode, s.focusOffset]]) {
      let b = n === page_ ? page_.children[Math.min(o, page_.children.length - 1)] : n;
      while (b && b.parentElement !== page_) b = b.parentElement;
      for (const x of b ? [b.previousElementSibling, b, b.nextElementSibling] : []) for (const q of x?.querySelectorAll('span[style],b[style],i[style],u[style],s[style],em[style],strong[style],sub[style],sup[style],a[style],mark[style]') || []) looks_.add(q.getAttribute('style'));
    }
  }
  const exec_ = (...a) => { lax_(); note_looks(); if (/^(delete|forwardDelete|insert\w+)$/.test(a[0])) { wake_(); if (whole_() === 'done' && /elete$/.test(a[0])) return true; if (pull_across() && /elete$/.test(a[0])) return true; } if (a[0] === 'insertParagraph' && parted_()) { touched(); return true; } return document.execCommand(...a); };
  const spaced_ = b => { let t = ''; const w = document.createTreeWalker(b, 5, n => n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : n.matches(FIXED + ',br,img') ? (t += '', NodeFilter.FILTER_ACCEPT) : NodeFilter.FILTER_SKIP); for (let n = w.nextNode(); n;) { if (n.nodeType === 3) { t += n.data; n = w.nextNode(); } else { if (n.getClientRects().length) t += 'x'; let e = n; while (e && e !== b && !e.nextSibling) e = e.parentNode; if (!e || e === b) break; const f = n; do n = w.nextNode(); while (n && f.contains(n)); } } return /^[ \u200b\u2060]* |  | $|[\n\t]/.test(t); };
  function even_() {
    if (!doc) return;
    fresh_();
    const key_ = `${page_.offsetWidth} ${page_.style.zoom}${page_.style.fontFamily}${page_.style.fontSize}${marks_}${final_}`, l = [];
    for (const e of page_.children) {
      if (e.dataset.far) continue;
      const f = facts(e);
      if (f.even === key_) continue;
      f.even = key_;
      for (const q of e.querySelectorAll('.eq:not(.wide)')) { const h = trail_(q); if (q.dataset.hold !== h) q.dataset.hold = h; }
      for (const b of e.matches('p,li') ? [e] : e.querySelectorAll('p,li')) if (b.firstChild && getComputedStyle(b).textAlign === 'justify') l.push(b);
    }
    if (!l.length) return;
    for (const b of l) delete b.dataset.even;
    const short = l.filter(b => {
      const r = document.createRange(), q = [], w = b.getBoundingClientRect();
      r.selectNodeContents(b);
      for (const c of r.getClientRects()) { if (c.height < 2 || !c.width) continue; const m = (c.top + c.bottom) / 2, e = q.find(x => m < x[0]); if (e) { e[0] = Math.max(e[0], c.bottom); e[1] = Math.max(e[1], c.right); } else q.push([c.bottom, c.right]); }
      // The right edge is where the other lines end.
      const edge = Math.min(w.right, Math.max(...q.map(x => x[1])));
      return q.length > 1 && q.slice(0, -1).some(x => edge - x[1] > 2) && !spaced_(b);
    });
    for (const b of short) b.dataset.even = '';
  }
  // ---- After an equation WebKit allows a break whatever follows. The letter behind an equation that nobody sees holds what stands there without a space, such as "),", and is as wide as that. In steps of half a letter's height, for the style sheet.
  const ruler_ = document.createElement('canvas').getContext('2d');
  function trail_(q) {
    const c = getComputedStyle(q.parentElement), size = parseFloat(c.fontSize) || 16, top = q.closest('p,li,h1,h2,h3,h4,td,th,figcaption') || q.parentElement;
    let t = '', wide = 0;
    for (let n = q; wide < 9 * size;) {
      while (n && n !== top && !n.nextSibling) n = n.parentNode;
      if (!n || n === top) break;
      n = n.nextSibling;
      while (n.nodeType === 1 && !n.matches('br,img,.raw,' + FIXED) && n.firstChild) n = n.firstChild;
      if (n.nodeType === 1) { if (!n.matches('.eq:not(.wide),.cite')) { if (n.matches('br,img,ul,ol')) break; continue; } wide += n.offsetWidth + 3; continue; }
      if (n.nodeType !== 3) continue;
      const i = n.data.search(/[ \t\n\u2002-\u200a]|[-\u2013\u2014/](?=.)/);
      t += i < 0 ? n.data : n.data.slice(0, i + (/\s/.test(n.data[i]) ? 0 : 1));
      if (i >= 0) break;
    }
    t = t.replace(/[\u200b\u2060]/g, '');
    if (!t && !wide) return '0';
    ruler_.font = `${c.fontStyle} ${c.fontWeight} ${size}px ${c.fontFamily}`;
    return String(Math.max(1, Math.min(18, Math.ceil((ruler_.measureText(t).width + wide + 1) / size * 2))));
  }
  new ResizeObserver(even_soon).observe(page_);
  // ---- What is selected, in one even color. The engines leave white strips between lines, around equations and raised numbers, each in its own way. So their own color is off in the page, and the lines in sight are shaded here.
  let filling = 0;
  const q_ = 'p,li,h1,h2,h3,h4,figcaption,td,th,blockquote,.ref';
  const fill_soon = () => { if (!filling) filling = requestAnimationFrame(() => { filling = 0; fill_(); }); };
  function fill_() {
    const box = $('p-fill'), s = getSelection(), out = [];
    if (doc && !s.isCollapsed && s.rangeCount && page_.contains(s.anchorNode) && page_.contains(s.focusNode)) {
      const sel = s.getRangeAt(0), view = $('p-scroll').getBoundingClientRect(), at = box.getBoundingClientRect(), all = page_.children, px = devicePixelRatio || 1;
      // WebKit gives places inside the zoomed page in the units of that page.
      const k = Math.abs(page_.getBoundingClientRect().width / page_.offsetWidth - 1) < .01 ? +page_.style.zoom || 1 : 1;
      let a = 0, z = all.length;
      while (a < z) { const m = (a + z) >> 1; if (all[m].getBoundingClientRect().bottom * k < view.top) a = m + 1; else z = m; }
      // Parts of one line are put together: a raised number does not start a line of its own.
      // A piece of text with a look of its own over several lines gives its lines first and those of its words after: each goes to the line it stands in.
      const rows = r => { const l = []; for (const q of r.getClientRects()) { if (q.height < 2 || !q.width) continue; const c = { top: q.top * k, bottom: q.bottom * k, left: q.left * k, right: q.right * k }, in_ = l.findLast(e => Math.min(c.bottom, e[1]) - Math.max(c.top, e[0]) > .35 * (c.bottom - c.top)), e = in_ || l.at(-1); if (e && (in_ || (c.top + c.bottom) / 2 < e[1])) { e[0] = Math.min(e[0], c.top); e[1] = Math.max(e[1], c.bottom); e[2] = Math.min(e[2], c.left); e[3] = Math.max(e[3], c.right); } else l.push([c.top, c.bottom, c.left, c.right]); } return l; };
      const to = n => Math.round(n * px) / px, paint = (x0, y0, x1, y1) => {
        const e = document.createElement('i'), x = to(x0 - at.left), y = to(y0 - at.top);
        e.style.cssText = `left:${x}px;top:${y}px;width:${to(x1 - at.left) - x}px;height:${to(y1 - at.top) - y}px`;
        out.push(e);
      };
      const inside = e => { const n = [...e.parentNode.childNodes].indexOf(e); return sel.comparePoint(e.parentNode, n) >= 0 && sel.comparePoint(e.parentNode, n + 1) <= 0; };
      for (; a < all.length && all[a].getBoundingClientRect().top * k < view.bottom; a++) {
        if (!sel.intersectsNode(all[a])) continue;
        for (const b of all[a].matches(q_) ? [all[a]] : all[a].querySelectorAll(q_)) {
          const under = b.matches('li') && [...b.children].find(x => x.matches('ul,ol'));
          if (!sel.intersectsNode(b) || !under && b.querySelector('p,li,.ref,.brk')) continue;
          const o = b.getBoundingClientRect();
          if (o.bottom * k < view.top || o.top * k > view.bottom) continue;
          const r = document.createRange();
          r.selectNodeContents(b);
          if (under) { r.setEndBefore(under); if (sel.compareBoundaryPoints(Range.END_TO_START, r) >= 0) continue; }
          const whole = rows(r), starts = r.compareBoundaryPoints(Range.START_TO_START, sel) < 0, ends = r.compareBoundaryPoints(Range.END_TO_END, sel) > 0;
          if (b.querySelector('.eq.wide')) { if ([...b.querySelectorAll('.eq.wide')].every(inside)) paint(o.left * k, o.top * k, o.right * k, o.bottom * k); continue; }
          if (!whole.length) { if (!starts && !ends) paint(o.left * k, o.top * k, o.left * k + 6, o.bottom * k); continue; }
          if (starts) r.setStart(sel.startContainer, sel.startOffset);
          if (ends) r.setEnd(sel.endContainer, sel.endOffset);
          const mine = rows(r), left = Math.min(...whole.map(w => w[2])), right = b.matches('td,th') ? Math.max(...whole.map(w => w[3])) : o.right * k;
          const of = w => { const mid = (w[0] + w[1]) / 2, i = whole.findIndex(v => mid > v[0] && mid < v[1]); return i < 0 ? whole.length - 1 : i; };
          if (!mine.length) continue;
          const from = of(mine[0]), last = of(mine.at(-1));
          for (let i = from; i <= last; i++) paint(i === from ? mine[0][2] : left, i ? whole[i - 1][1] : whole[0][0], i === last ? Math.min(mine.at(-1)[3], o.right * k) : right, whole[i][1]);
        }
        for (const g of all[a].matches('img') ? [all[a]] : all[a].querySelectorAll('img,.brk')) if (inside(g) && (!g.closest(q_) || g.matches('.brk'))) { const o = g.getBoundingClientRect(); paint(o.left * k, o.top * k, o.right * k, o.bottom * k); }
      }
    }
    if (out.length || box.firstChild) box.replaceChildren(...out);
    page_.classList.toggle('picked_', !!out.length);
  }
  document.addEventListener('selectionchange', fill_soon);
  $('p-scroll').addEventListener('scroll', () => { if (!getSelection().isCollapsed) fill_soon(); }, { passive: true });
  new ResizeObserver(fill_soon).observe(page_);
  function count_(all) { clearTimeout(lines_at); lines_at = setTimeout(() => { lines_(all); if (others_.size) who_(); }, 160); }
  // When a line more or less moves the text below it, the numbers go with it before the window is drawn again. Later on they would be seen to jump after it.
  const grown_ = new ResizeObserver(() => { if (doc && !pinch_ && every_()) lines_(); });
  grown_.observe(page_);
  // The words under a picture move when it is there: the lines of that piece are looked at again.
  page_.addEventListener('load', e => { const b = e.target.nodeName === 'IMG' && [...page_.children].find(b => b.contains(e.target)); if (b) { facts(b).way = ''; count_(); } }, true);
  function lines_(all) {
    const box = $('p-lines'), by = every_();
    page_.classList.toggle('lined', !!by);
    if (!by || !doc) { box.replaceChildren(); return; }
    fresh_();
    const p = page_.getBoundingClientRect(), unit = page_.offsetHeight / (p.height || 1), way_ = `${page_.style.width}${page_.style.fontFamily}${page_.style.fontSize}${page_.style.lineHeight}${final_}${marks_}`, blocks = [...page_.children], was = looking_;
    // What is far away has no lines until it was laid out once.
    if (was && blocks.some(b => b.dataset.far && facts(b).way !== way_)) { lazy_(false); setTimeout(() => { if (doc) lazy_(true); }); }
    let n = 0, html = '';
    Object.assign(box.style, { width: page_.style.width, zoom: page_.style.zoom });
    const side_ = parseFloat(page_.style.paddingLeft) || 76, gap = Math.min(side_ - 26, doc.sheet?.lines?.gap || 20);
    for (const b of blocks) {
      const f = facts(b);
      // In another size of the page the lines are looked at again only where they are seen.
      if (f.way !== way_ || f.zoom !== page_.style.zoom && !b.dataset.far) { f.lines = lines_in(b, unit); f.way = way_; f.zoom = page_.style.zoom; }
      if (!b.dataset.far || all === true) {
        const y = (b.getBoundingClientRect().top - p.top) * unit;
        f.lines.forEach(([t, h], i) => { if ((n + i + 1) % by === 0) html += `<i style="top:${(y + t).toFixed(1)}px;height:${h.toFixed(1)}px;line-height:${h.toFixed(1)}px">${n + i + 1}</i>`; });
      }
      n += f.lines.length;
    }
    lined_ = n;
    box.style.setProperty('--at', `${side_ - gap}px`);
    box.innerHTML = html;
  }
  function unit_now() {
    const t = page_.appendChild(el('div'));
    t.style.cssText = 'contain:strict;contain-intrinsic-height:1000px;padding:0;margin:0;border:0';
    const u = 1000 / (t.offsetHeight || 1000);
    t.remove();
    return u;
  }
  // ---- A piece that is locked, such as a citation, is unlocked while it is out of sight. macOS asks which words can be seen, walks up from the end of the paper
  // for the answer, and never gets past a locked piece: the app would stand still for good. For the time of a press or a key all of them are locked, so nothing can be typed into one.
  const LOCKED = '[contenteditable=false]';
  const lock_eye = new IntersectionObserver(l => {
    for (const { target: e, intersectionRatio: r, rootBounds: b, boundingClientRect: c } of l) {
      if (!looking_ || !e.isConnected) { lock_eye.unobserve(e); continue; }
      const out = r < .99 || !!b && c.bottom > b.bottom;
      if (out !== 'low' in e.dataset) out ? e.dataset.low = '' : delete e.dataset.low;
    }
  }, { root: $('p-scroll'), threshold: [0, .5, .99, 1] });
  function locks_(e) { if (e.matches(LOCKED)) lock_eye.observe(e); else for (const x of e.querySelectorAll(LOCKED)) lock_eye.observe(x); }
  let holds = 0;
  const locked_now = () => { clearTimeout(holds); page_.parentElement.classList.add('hold_'); holds = setTimeout(() => page_.parentElement.classList.remove('hold_')); };
  for (const k of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'keydown', 'beforeinput', 'compositionstart', 'drop']) page_.addEventListener(k, locked_now, true);
  // A selection that was made while a citation at its edge was unlocked may begin inside it for the engine, which then takes no key. It is made again under the lock.
  page_.addEventListener('keydown', e => {
    if (!(e.key.length === 1 || /^(Backspace|Delete|Enter)$/.test(e.key)) || e.isComposing) return;
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed || !page_.contains(s.anchorNode) || !page_.contains(s.focusNode) || !page_.querySelector('[data-low]')) return;
    const at = [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset];
    s.collapse(at[2], at[3]);
    s.setBaseAndExtent(...at);
  }, true);
  // The same for a caret that was put beside such a citation while it was out of sight.
  let low_caret = false;
  document.addEventListener('selectionchange', () => {
    const s = getSelection(), n = s.anchorNode;
    if (!doc || !s.rangeCount || !s.isCollapsed || n === page_ || !page_.contains(n)) return void (low_caret = false);
    const o = s.anchorOffset, by = n.nodeType === 3 ? [n.previousSibling, n.nextSibling, n.parentElement] : [n.childNodes[o - 1], n.childNodes[o], n];
    if (by.some(x => x?.nodeType === 1 && x.closest('[data-low]'))) low_caret = true; else if (!by.some(x => x?.nodeType === 1 && x.closest(LOCKED))) low_caret = false;
  });
  page_.addEventListener('keydown', e => {
    if (!low_caret || e.isComposing) return;
    const s = getSelection(), n = s.anchorNode, o = s.anchorOffset;
    low_caret = false;
    if (!s.rangeCount || !s.isCollapsed || !page_.contains(n)) return;
    const f = (n.nodeType === 3 ? n.parentElement : n).closest('.cite,.eq,.raw');
    s.collapse(page_, 0);
    f ? s.collapse(f.parentNode, [...f.parentNode.childNodes].indexOf(f) + 1) : s.collapse(n, o);
  }, true);
  // Behind a citation that ends a paragraph WebKit takes the start of the line for the start of the whole paper. Behind a sign without width it finds the right line.
  page_.addEventListener('keydown', e => {
    if (e.isComposing || !(MAC ? e.metaKey && !e.ctrlKey && /^(ArrowLeft|Backspace)$/.test(e.key) || e.ctrlKey && !e.metaKey && e.code === 'KeyA' : e.key === 'Home' && !e.ctrlKey)) return;
    const s = getSelection(), n = s.focusNode, b = s.rangeCount && n !== page_ && page_.contains(n) && para_(n);
    if (!b || !page_.contains(b) || !rim_(b, n, s.focusOffset, false)) return;
    const end_ = l => l.findLast(x => x.nodeName !== 'BR' && !(x.nodeType === 3 && !x.data));
    let last = end_(own_nodes(b));
    // The citation can stand inside bold or colored words, or inside an insertion.
    while (last?.nodeType === 1 && !last.matches(LOCKED) && end_([...last.childNodes])) last = end_([...last.childNodes]);
    let t = last?.nodeType === 3 ? last : null, x = t && !t.data.replace(/[\u200b\u2060]/g, '') ? next_(t, 'previousSibling') : last;
    if (x?.nodeType !== 1 || !x.matches(LOCKED)) return;
    if (!t) last.after(t = document.createTextNode('\u2060'));
    s.isCollapsed ? s.collapse(t, t.length) : s.extend(t, t.length);
  });
  // End goes to the end of its line. Where a citation, an equation or a comment ends the paragraph, the engine would go on into the next one.
  page_.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey || !(e.key === 'End' && !MAC && !e.ctrlKey && !e.metaKey || MAC && e.metaKey && !e.ctrlKey && e.key === 'ArrowRight')) return;
    const s = getSelection(), n = s.focusNode, b = s.rangeCount && n !== page_ && page_.contains(n) && para_(n);
    if (!b || !page_.contains(b)) return;
    e.preventDefault();
    s.modify(e.shiftKey ? 'extend' : 'move', 'forward', 'lineboundary');
    const own = own_nodes(b), last = own.findLast(x => x.nodeName !== 'BR' && !(x.nodeType === 3 && !x.data)), r = document.createRange();
    r.selectNodeContents(b);
    if (last) r.setEndAfter(last);
    if (s.focusNode === page_ || !page_.contains(s.focusNode) || r.comparePoint(s.focusNode, s.focusOffset) > 0) { let end = last; if (last && last.nodeType !== 3 && sub_of(b).length) last.after(end = document.createTextNode('\u200b')); const at = end?.nodeType === 3 ? [end, end.length] : [b, end ? [...b.childNodes].indexOf(end) + 1 : 0]; e.shiftKey ? s.extend(...at) : s.collapse(...at); }
  });
  // ---- The final view stands on sheets of paper. Lines that would run over the foot of a sheet begin on the next one.
  // Only rules of style do that, so nothing of it is in the text: a margin moves a whole paragraph, and a shape beside the lines holds back those of one that is parted.
  const sheet_rules = document.head.appendChild(el('style')), SHEET_GAP = 18, RIM_ = 90;
  let sheeted = 0, sheet_at = 0;
  function sheets_() {
    const on = final_ && !!doc && !small_();
    clearTimeout(sheet_at);
    if (!on && !sheeted) return;
    // The same words stay in sight.
    const box = $('p-scroll'), top = box.getBoundingClientRect().top, was = !!sheeted === on ? null : [...page_.children].find(b => in_window(b.getBoundingClientRect()).bottom > top + 1), off = was && in_window(was.getBoundingClientRect()).top;
    const back = () => { if (was && box.scrollTop > 4) box.scrollTop += in_window(was.getBoundingClientRect()).top - off; for (const b of page_.children) facts(b).way = ''; count_(); };
    sheet_rules.textContent = '';
    page_.classList.toggle('a4_', on);
    if (!on) { sheeted = 0; lazy_(true); return back(); }
    sheeted = 1;
    if (looking_) lazy_(false);
    const H = parseFloat(page_.style.getPropertyValue('--sheet')), step = H + SHEET_GAP, all = [], path = (b, i) => `#p-page.a4_>:nth-child(${i + 1})`;
    const unit = () => page_.offsetHeight / (page_.getBoundingClientRect().height || 1);
    let u = unit(), y0 = page_.getBoundingClientRect().top;
    const place = e => { const c = e.getBoundingClientRect(); return [(c.top - y0) * u, (c.bottom - y0) * u]; };
    const lines = e => {
      const l = [], r = document.createRange(), w = document.createTreeWalker(e, 5, n => n.nodeType === 3 || n.nodeName === 'IMG' ? 1 : n.matches('del,annotation') ? 2 : 3);
      for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) r.selectNodeContents(n); for (const c of n.nodeType === 3 ? r.getClientRects() : [n.getBoundingClientRect()]) if (c.height > 2 && c.width) l.push([(c.top - y0) * u, (c.bottom - y0) * u]); }
      const out = [];
      for (const c of l.sort((a, b) => a[0] + a[1] - b[0] - b[1])) { const e = out.at(-1); if (e && (c[0] + c[1]) / 2 < e[1]) { e[0] = Math.min(e[0], c[0]); e[1] = Math.max(e[1], c[1]); } else out.push(c); }
      return out;
    };
    [...page_.children].forEach((b, i) => {
      if (!b.offsetHeight) return;
      const many = b.matches('ul,ol') || b.matches('.refs') && b.children.length > 1;
      (many ? [...b.children].map((e, k) => [e, `${path(b, i)}>:nth-child(${k + 1})`]) : [[b, path(b, i)]]).forEach(([e, css]) => {
        if (!e.offsetHeight) return;
        // A table that is longer than a sheet is parted between its rows.
        const table = e.matches('table') ? e : null;
        if (table && e.offsetHeight > H - 2 * RIM_) return [...e.rows].forEach((w, n) => { const [a, z] = place(w); all.push({ e: w, css: n ? `${css}>:nth-child(${[...e.children].indexOf(w.parentNode) + 1})>:nth-child(${[...w.parentNode.children].indexOf(w) + 1})` : css, a, z, l: null, row: !!n, pad: n && parseFloat(getComputedStyle(w.cells[0] || w).paddingTop) || 0 }); });
        const [a, z] = place(e), cut = e.matches('p,li,.ref') && !e.querySelector('.eq.wide,.brk,img');
        all.push({ e, css, a, z, l: cut ? lines(e) : null, keep: /^H\d$/.test(e.tagName) || !!e.querySelector('img') && e.matches('p') && !!e.nextElementSibling?.matches('.caption'), brk: !!e.querySelector('.brk') || e.matches('.brk') });
      });
    });
    const cuts = [], begin = k => k * step + RIM_, end = k => k * step + H - RIM_;
    let k = 0, move = 0, next = false;
    const pinned = new Set();
    for (let i = 0; i < all.length; i++) {
      const x = all[i];
      x.then = [k, move, cuts.length, next];
      const jump = (at, from) => { k++; while (begin(k) < from + move - .5) k++; const by = begin(k) - from - move; move += by; cuts.push({ x, at, by, to: begin(k) }); };
      if (next || pinned.has(i)) { jump(0, x.a); next = false; }
      // A heading goes along with what it stands over.
      const whole = () => { let h = i; while (h && all[h - 1].keep && all[h - 1].then[0] === all[i].then[0] && !pinned.has(h - 1)) h--; if (h < i && h) { pinned.add(h); [k, move, , next] = all[h].then; cuts.length = all[h].then[2]; i = h - 1; return true; } jump(0, x.a); };
      const l = x.l || [[x.a, x.z]];
      let gone = false, from = 0;
      for (let n = 0; n < l.length; n++) {
        if (l[n][1] + move <= end(k)) continue;
        // No line of a paragraph stands alone at the foot or the head of a sheet.
        let at = n;
        if (x.l && at === l.length - 1 && at - from > 1) at--;
        if (at - from === 1 && !from) at = 0;
        if (at <= from) { if (!from && x.a + move > begin(k) + 1 && !cuts.some(c => c.x === x)) { if (whole()) { gone = true; break; } n = -1; continue; } if (!x.l || at === from) { while (l[n][1] + move > end(k)) k++; continue; } }
        jump(at, (l[at - 1][1] + l[at][0]) / 2);
        from = at; n = at - 1;
      }
      if (gone) continue;
      if (x.brk) next = true;
    }
    const write = () => {
      const by = new Map();
      for (const c of cuts) by.set(c.x, [...(by.get(c.x) || []), c]);
      let css = `#p-page.a4_{min-height:${(k + 1) * step - SHEET_GAP}px;padding-top:${RIM_}px;padding-bottom:0;background:repeating-linear-gradient(#fff 0 ${H}px,rgba(38,41,43,.16) ${H}px ${H + 1}px,var(--bed_) ${H + 1}px ${step}px)}`;
      for (const [x, l] of by) {
        const i = all.indexOf(x), gap = x.a - (i ? all[i - 1].z : RIM_);
        if (x.row) { css += `${x.css}>*{padding-top:${(x.pad + l[0].by).toFixed(1)}px!important}`; continue; }
        if (l[0].at === 0) css += `${x.css}{margin-top:${(gap + l[0].by).toFixed(1)}px!important}`;
        const holes = l.filter(c => c.at);
        if (!holes.length) continue;
        let add = 0;
        const pts = [];
        for (const c of holes) { const y = (x.l[c.at - 1][1] + x.l[c.at][0]) / 2 - x.a + add + 3; pts.push([y, y + c.by - 3]); add += c.by; }
        const poly = pts.flatMap(([a, b]) => [`0 ${a.toFixed(1)}px`, `100% ${a.toFixed(1)}px`, `100% ${b.toFixed(1)}px`, `0 ${b.toFixed(1)}px`]);
        css += `${x.css}::before{content:"";float:left;width:100%;height:${(pts.at(-1)[1] + 1).toFixed(1)}px;margin:0;shape-outside:polygon(${poly.join(',')});pointer-events:none}`;
      }
      sheet_rules.textContent = `@media screen{${css}}`;
    };
    write();
    // What margins did together is measured, and what is missing is added.
    for (let turn = 0; turn < 5 && cuts.length; turn++) {
      u = unit(); y0 = page_.getBoundingClientRect().top;
      let seen = 0, off_ = false;
      const fresh = new Map();
      for (const c of cuts) {
        if (c.at && !fresh.has(c.x)) fresh.set(c.x, lines(c.x.e));
        if (c.x.row) continue;
        const l = fresh.get(c.x), is = c.at ? l?.length === c.x.l.length ? l[c.at][0] - (c.x.l[c.at][0] - c.x.l[c.at - 1][1]) / 2 : NaN : place(c.x.e)[0], e = is - c.to;
        // A line that begins with an equation slips into what is left above the shape. Then the line before it goes to the next sheet too.
        if (!isFinite(e) || Math.abs(e) > 60) { const g = c.x.l, before = cuts[cuts.indexOf(c) - 1]; if (c.at > 1 && !(before?.x === c.x && before.at >= c.at - 1)) { c.by += (g[c.at][0] + g[c.at - 1][1] - g[c.at - 1][0] - g[c.at - 2][1]) / 2; c.at--; off_ = true; break; } continue; }
        if (Math.abs(e - seen) > .6) { c.by -= e - seen; off_ = true; }
        seen = e;
      }
      if (!off_) break;
      write();
    }
    sheeted = page_.offsetHeight;
    back();
  }
  // A picture or a font that came later moves the lines.
  new ResizeObserver(() => { if (sheeted && Math.abs(page_.offsetHeight - sheeted) > 1) { clearTimeout(sheet_at); sheet_at = setTimeout(sheets_, 120); } }).observe(page_);
  function lazy_(on) {
    if (on && sheeted) on = false;
    near_.disconnect();
    lock_eye.disconnect();
    looking_ = on;
    if (on) {
      // Engines differ in how zoom counts for kept heights, so it is measured.
      unit_set(unit_now());
    }
    if (on) { for (const e of page_.children) near_.observe(e); locks_(page_); }
    else for (const e of page_.querySelectorAll('[data-far],[data-low]')) { delete e.dataset.far; delete e.dataset.low; }
  }

  // ---- Pictures are files of their own. The page only has short links to them.
  const pics = new Map();
  function link_(data, id) {
    const [, type, b] = data.match(/^data:([^;,]+);base64,(.*)$/s) || [], raw = b && Uint8Array.from(atob(b), c => c.charCodeAt(0));
    if (!raw) return '';
    const url = URL.createObjectURL(new Blob([raw], { type }));
    PICTURES.set(url, { id, data });
    pics.set(id, url);
    return url;
  }
  async function keepPicture(data) {
    const id = crypto.randomUUID();
    await invoke('paper_save', { kind: 'files', doc: { id, title: 'picture', changed: now(), data } });
    return link_(data, id);
  }
  async function pictures(html, shared) {
    // Papers from earlier versions have the pictures in the text.
    const all = [...new Set(html.match(/src="data:image\/[^"]+"/g) || [])];
    for (const a of all) html = html.split(a).join(`src="${await keepPicture(a.slice(5, -1))}"`);
    for (const id of new Set([...html.matchAll(/src="pic:([\w-]+)"/g)].map(m => m[1]))) {
      if (!pics.has(id)) try { link_((await invoke('paper_load', { kind: 'files', id })).data, id); } catch (e) { if (!shared) say('A picture of this paper could not be read.', true); } // In a shared paper it is still on its way.
      if (pics.has(id)) html = html.split(`src="pic:${id}"`).join(`src="${pics.get(id)}"`);
    }
    return html;
  }
  // A picture that was dragged here from the other half of the window belongs to that half: its link ends with it. This page gets a copy of its own.
  function adopt_() {
    const mine = new Map();
    for (const i of page_.querySelectorAll('img[src^="blob:"]')) {
      const u = i.getAttribute('src');
      if (PICTURES.has(u)) continue;
      if (!mine.has(u)) {
        let x = null;
        for (const w of [BESIDE ? parent : frame_()]) try { x ||= w?.PICTURES?.get(u); } catch {}
        if (!x) continue;
        const id = crypto.randomUUID();
        mine.set(u, link_(x.data, id));
        invoke('paper_save', { kind: 'files', doc: { id, title: 'picture', changed: now(), data: x.data } }).catch(e => say(String(e), true));
      }
      i.src = mine.get(u);
      // Its Word code names a picture of the other file.
      delete i.dataset.xml;
    }
  }
  // Before 0.16.2 such a picture was saved with the link that had ended. The Word file it came from still has it, under the name that its code gives.
  async function heal_(d, html) {
    if (d.shared || !/src="blob:/.test(html)) return [html, 0];
    const t = document.createElement('template'), type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif' };
    t.innerHTML = html;
    let lost = [...t.content.querySelectorAll('img[src^="blob:"]')].filter(i => !PICTURES.has(i.getAttribute('src'))), n = 0;
    for (const id of [d.main, ...(d.supp || []), d.id]) {
      if (!lost.length) break;
      if (id) try {
        const p = id === d.id ? d : await invoke('paper_load', { kind: 'papers', id });
        if (!p.base) continue;
        const files = new Map((await invoke('unpack', { data: (await invoke('paper_load', { kind: 'files', id: p.base })).data })).map(f => [f.name, f.data])), names = new Map(), found = new Map();
        for (const e of new DOMParser().parseFromString(DOCX.text(files.get('word/_rels/document.xml.rels')), 'text/xml').getElementsByTagName('Relationship')) names.set(e.getAttribute('Id'), e.getAttribute('Target'));
        for (const i of lost) {
          const to = names.get(i.dataset.xml?.match(/r:embed="([^"]+)"/)?.[1]), name = to && (to[0] === '/' ? to.slice(1) : `word/${to}`), kind = name && type[name.split('.').pop().toLowerCase()];
          if (!kind || !files.has(name)) continue;
          if (!found.has(name)) found.set(name, await keepPicture(`data:${kind};base64,${files.get(name)}`));
          i.setAttribute('src', found.get(name));
          delete i.dataset.xml;
          n++;
        }
        lost = lost.filter(i => !PICTURES.has(i.getAttribute('src')));
      } catch {}
    }
    return [n ? t.innerHTML : html, n];
  }
  const stored_ = html => html.replace(/(<mover\b[^>]*?) class="(?:bar|low)_"/g, '$1').replace(/ data-(?:tail|hold)="\w*"/g, '').replace(/src="(blob:[^"]+)"/g, (a, u) => PICTURES.has(u) ? `src="pic:${PICTURES.get(u).id}"` : a).replace(/[\u200b\u2060]/g, '');

  let waiting_ = [], reads_ = [], loose_ = false;
  async function lists() {
    try { [list, own_, waiting_, reads_] = await Promise.all([invoke('papers_list', { kind: 'papers' }), invoke('papers_list', { kind: 'templates' }), invoke('papers_list', { kind: 'unsaved' }), WEB ? [] : invoke('papers_list', { kind: 'reads' })]); } catch (e) { say(String(e), true); }
  }
  lists().then(() => { draw(); if (!BESIDE) wake_shares().then(woken_, woken_); });
  let woken_; const waking_ = new Promise(r => woken_ = r);

  // ---- The list
  // Papers with the same name carry the day of their last change, and the time as well when the day is the same.
  const day_ = p => { const d = new Date(p.changed * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function apart(p) {
    const same_ = (p.kind === 'file' ? reads_ : list).filter(q => q.id !== p.id && named_(q) === named_(p));
    if (!same_.length) return '';
    return `-${day_(p)}${same_.some(q => day_(q) === day_(p)) ? ` ${new Date(p.changed * 1000).toTimeString().slice(0, 5)}` : ''}`;
  }
  const called_ = p => { const b = el('b', 'theirs', named_(p)), a = apart(p); if (a) b.append(el('span', 'day_of', a)); return b; };
  const area = () => localStorage.area || 'Temporary';
  const named_ = p => p.label || p.title || 'Untitled', sort_ = p => TEMPLATES.find(t => t.id === p.template)?.name || own_.find(t => t.id === p.template)?.title || (p.kind === 'word' ? 'Word document' : 'Paper');
  const folders_ = () => [...new Set([...(prefs.folders || []), ...[...list, ...reads_].map(p => p.folder).filter(Boolean)])];
  async function put_in(p, folder) {
    if ((p.folder || '') === folder) return;
    if (p.kind !== 'file' && !await moved_share(p, folder)) return;
    try { await invoke('paper_set', { id: p.id, key: 'folder', value: folder }); } catch (e) { return say(String(e), true); }
    await lists();
    draw();
    say(p.kind === 'file' && folder && share_of(folder) ? `${named_(p)} is in ${folder}. Only you see it there.` : folder ? `${named_(p)} is in ${folder}.` : `${named_(p)} is in ${area()}.`);
  }
  async function add_folder(then) {
    const name = await ask_name('New project', 'Name', '', 'Make');
    if (!name) return;
    if (!folders_().includes(name)) await set_prefs('set_folders', { folders: [...folders_(), name] });
    if (then) then(name);
  }
  $('p-folder').onclick = () => menu($('p-folder'), '', [['folder', 'New project…'], ['join', 'Open a shared project…', 'With the link you received']], '', k => k === 'join' ? join_folder() : add_folder());
  async function rename_(p) {
    const name = await ask_name('Rename', 'Name in the list and of saved files', named_(p), 'Rename');
    if (!name || name === named_(p)) return;
    try { if (p.shared && shares.has(p.shared)) { const d = newest_(await invoke('paper_load', { kind: 'papers', id: p.id })); d.label = name; await put_paper(d); } else await invoke('paper_set', { id: p.id, key: 'label', value: name }); } catch (e) { return say(String(e), true); }
    await lists();
    draw();
  }
  async function drop_paper(p) {
    if (!await ask(`Remove ${named_(p)}?`, `${shares.has(p.shared) && !shares.get(p.shared).one ? 'It leaves the shared project too, and the others keep the copy they have now. ' : ''}It goes to Trash, under Write & Draw, and stays there for a month. You can put it back until then.`, 'Remove')) return;
    if (shares.get(p.shared)?.one) { if (await stop_share(shares.get(p.shared)) !== true) return; } else if (p.shared && shares.has(p.shared)) await take_out(p, shares.get(p.shared));
    try { await invoke('paper_drop', { kind: p.kind === 'file' ? 'reads' : 'papers', id: p.id }); } catch (e) { say(String(e), true); }
    await lists();
    draw();
  }
  const DEEDS = {
    name: rename_,
    folder: (p, from) => setTimeout(() => menu(from, 'Move to', [...folders_().map(f => ['=' + f, f]), ...(p.folder ? [['=', area()]] : []), null, ['new', 'New project…']], '=' + (p.folder || ''), k => k === 'new' ? add_folder(f => put_in(p, f)) : put_in(p, k.slice(1)))),
    past: p => versions_(p),
    drop: drop_paper,
  };
  async function versions_(p) {
    let all = [];
    try { all = await invoke('versions', { id: p.id }); } catch (e) { say(String(e), true); }
    $('v-title').textContent = `Earlier versions of ${named_(p)}`;
    $('v-list').replaceChildren(...(all.length ? all.map(at => {
      const r = el('div', 'v-row'), a = el('button', 'soft', 'Go back to this'), b = el('button', 'plain', 'Delete');
      r.append(el('span', '', new Date(at * 1000).toLocaleString(LOC(), { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })), el('span', 'small grow', since(at)), b, a);
      a.type = b.type = 'button';
      a.onclick = async () => {
        $('vers').close();
        try { await invoke('version_back', { id: p.id, at }); if (p.shared) await put_paper(await invoke('paper_load', { kind: 'papers', id: p.id })); } catch (e) { return say(String(e), true); }
        await lists();
        await openId(p.id, true);
        say('This is the earlier version. The one before it is kept too.');
      };
      b.onclick = async () => { try { await invoke('version_forget', { id: p.id, at }); r.remove(); } catch (e) { say(String(e), true); } };
      return r;
    }) : [el('p', 'empty', 'There is no earlier version yet.')]));
    if (!$('vers').open) $('vers').showModal();
  }
  $('v-no').onclick = () => $('vers').close();
  const link_menu = f => [['link', 'Copy the link'], ...(WEB ? [] : [['mail', 'Invite by email…', 'You send the message yourself']]), ['stop', f.owner ? 'Stop sharing…' : 'Leave…']];
  const LINKS = { link: f => copy_link(f), mail: f => invite(f), stop: f => stop_share(f) };
  // ---- Files to read. A copy of a PDF or of slides is kept in the app and opens in the pane on the right.
  const READS = '.docx,.pdf,.pptx,.ppsx,.pptm,.ppsm,.potx,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.gif,.webp,.svg';
  const type_ = p => /\.pdf$/i.test(p.title) ? ['PDF', 'pdf'] : /\.(pp|po)\w+$/i.test(p.title) ? ['Slides', 'slides'] : /\.(xls\w|csv|tsv)$/i.test(p.title) ? ['Sheet', ''] : /\.(png|jpe?g|gif|webp|svg|bmp|tiff?)$/i.test(p.title) ? ['Image', 'image'] : /\.do\w+$/i.test(p.title) ? ['Word', 'word'] : ['TXT', ''];
  const badge_ = p => p.kind === 'file' ? el('span', `sheet ${type_(p)[1]}`, type_(p)[0]) : el('span', 'sheet word', p.kind === 'figure' ? 'Figure' : p.kind === 'word' ? 'Word' : 'Paper');
  const full_ = p => { const end = p.title.match(/\.\w+$/)?.[0] || ''; return named_(p).toLowerCase().endsWith(end.toLowerCase()) ? named_(p) : named_(p) + end; };
  const twin_ = async p => invoke('put_file', { name: full_(p), data: await invoke('read_data', { id: p.id }) });
  const read_ = p => Viewer.open({ name: full_(p), data: invoke('read_data', { id: p.id }) }, () => twin_(p), null, `read ${p.id}`);
  // Files chosen or dragged in. Word documents become papers that can be changed, and the others are kept to be read. With `show_` what came in is opened.
  async function take_in(files, to, show_) {
    const bad = [], got = [];
    let last;
    for (const f of files) try {
      if (/\.docx$/i.test(f.name)) {
        const had = new Set(list.map(p => p.id)), x = { name: f.name, data: await read64(f) };
        if (show_) { await openFile(x); if (doc && !had.has(doc.id)) await settle_in(to); continue; }
        const id = await id_of(x.data);
        if (!had.has(id)) { await invoke('paper_save', { kind: 'papers', doc: { id, changed: now(), ...await imported(x), track: true } }); await lists(); }
        const p = list.find(p => p.id === id);
        if (p && (to || !had.has(id))) await put_in(p, to);
        got.push(f.name);
      } else if (!WEB && Viewer.reads(f.name)) {
        if (f.size > 200e6) throw new Error('It is larger than 200 MB.');
        const d = { id: crypto.randomUUID(), kind: 'file', title: f.name, label: f.name.replace(/\.\w+$/, ''), folder: to, changed: now() };
        await invoke('read_add', { doc: d, data: await read64(f) });
        got.push(f.name); last = d;
      } else bad.push(f.name);
    } catch (e) { say(`${f.name}: ${e.message || e}`, true); }
    if (got.length) { await lists(); draw(); say(`${got.length > 1 ? `${got.length} files are` : `${got[0]} is`} in ${to || area()}.${last && to && share_of(to) ? ' Only you see PDFs and slides there.' : ''}`); }
    if (bad.length) say(WEB ? `${bad.join(', ')} cannot be opened here. The web page opens Word documents (.docx).` : `${bad.join(', ')} cannot be read here. Word (.docx), PDF, PowerPoint (.pptx), Excel, text and pictures can.`, true);
    if (show_ && last && got.length === 1) read_(last);
  }
  // A file that is let go beside a folder goes to the temporary area. Anywhere else nothing happens, as the window would show the file in place of the app.
  const loose_file = e => e.dataTransfer?.types.includes('Files') && !e.defaultPrevented && !e.target.closest?.('[contenteditable=true],textarea,input');
  addEventListener('dragover', e => { if (loose_file(e)) { e.preventDefault(); e.dataTransfer.dropEffect = page === 'papers' && !doc && !Figures.doc ? 'copy' : 'none'; } });
  addEventListener('drop', e => { if (!loose_file(e)) return; e.preventDefault(); if (page === 'papers' && !doc && !Figures.doc) take_in([...e.dataTransfer.files], ''); });
  let few_ = 0;
  function shelf_(box) {
    const file_ = p => {
      const kept_ = async () => ({ name: full_(p), id: p.id });
      const item = el('div', 'item doc-row'), b = el('button', 'paper-row'), x = el('button', 'soft dots');
      b.append(badge_(p), called_(p), el('span', 'kind_', 'To read'), el('span', 'time_', since(p.changed)));
      b.title = full_(p);
      b.onclick = () => read_(p);
      item.dataset.file = `read ${p.id}`;
      x.append(icon('more'));
      x.setAttribute('aria-label', `More for ${named_(p)}`);
      x.setAttribute('aria-haspopup', 'menu');
      x.onclick = () => menu(x, '', [['read', 'Read'], ['name', 'Rename…'], ['folder', 'Move to a project'], ['copy', 'Save a copy in Downloads'], ['post', 'Send by email'], null, ['drop', 'Remove']], '', async k => {
        if (k === 'read') return read_(p);
        if (k === 'post') return Carry.mail(kept_, named_(p));
        if (k === 'copy') { try { say(`Saved in Downloads as ${await twin_(p)}.`); } catch (e) { say(String(e), true); } return; }
        DEEDS[k](p, x);
      });
      item.oncontextmenu = e => { e.preventDefault(); x.click(); place_at($('menu'), new DOMRect(e.clientX, e.clientY, 1, 1)); };
      Carry.row(item, 'paper', p.id, full_(p), kept_);
      item.append(b, x);
      return item;
    };
    const row = p => { const r = p.kind === 'file' ? file_(p) : paper_(p); r.dataset.when = p.changed; return r; };
    const paper_ = p => {
      const item = el('div', 'item doc-row'), b = el('button', 'paper-row'), x = el('button', 'soft dots');
      const mark = el('span', 'sheet word', p.kind === 'word' ? 'Word' : 'Paper');
      b.append(mark, called_(p), el('span', 'kind_', p.main ? `Supplement of ${named_(list.find(q => q.id === p.main) || { title: 'another paper' })}` : p.kind === 'word' && !p.template ? '' : sort_(p)), el('span', 'time_', since(p.changed)));
      const f = shares.get(p.shared);
      if (f?.one) b.children[1].append(el('span', 'shared_', wires.get(f.id)?.up ? 'Shared' : 'Shared, offline'));
      b.title = named_(p) + apart(p);
      b.onclick = () => openId(p.id);
      x.append(icon('more'));
      x.setAttribute('aria-label', `More for ${named_(p)}`);
      x.setAttribute('aria-haspopup', 'menu');
      x.onclick = () => menu(x, '', [['name', 'Rename…'], ['folder', 'Move to a project'], ['past', 'Earlier versions…'], ...(WEB ? [] : [['post', 'Send by email', 'As a Word document']]), null, ...(f?.one ? link_menu(f) : [['share', 'Share…', 'Write in it together'], ...(f ? [['stop', f.owner ? 'Stop sharing…' : 'Leave…', `The project ${f.name}`]] : [])]), null, ['drop', 'Remove']], '', k => k === 'post' ? Carry.mail(() => file_of(p.id), named_(p)) : k === 'share' ? share_what('p:' + p.id) : LINKS[k] ? LINKS[k](f) : DEEDS[k](p, x));
      item.oncontextmenu = e => { e.preventDefault(); x.click(); place_at($('menu'), new DOMRect(e.clientX, e.clientY, 1, 1)); };
      Carry.row(item, 'paper', p.id, named_(p), () => file_of(p.id));
      item.append(b, x);
      return item;
    };
    const unsaved = p => {
      const item = el('div', 'item doc-row'), b = el('button', 'paper-row'), x = el('button', 'soft', 'Discard');
      b.append(el('span', 'sheet word', 'Word'), el('b', 'theirs', named_(p)), el('span', 'kind_ not_', 'Not saved'), el('span', 'time_', since(p.changed)));
      b.onclick = () => openWaiting(p.id);
      x.setAttribute('aria-label', `Discard the changes to ${named_(p)}`);
      x.onclick = async () => { if (!await ask(`Discard the changes to ${named_(p)}?`, 'The file in your mail stays as it is.', 'Discard')) return; await invoke('unsaved_drop', { id: p.id }).catch(e => say(String(e), true)); await lists(); draw(); };
      item.append(b, x);
      return item;
    };
    const part = (name, papers, real) => {
      const s = el('section', real ? 'folder' : 'folder area_'), closed = localStorage[`closed-${name}`] === 'yes';
      {
        const h = el('div', 'folder-head'), t = el('button', 'plain'), x = el('button', 'soft dots');
        t.append(icon(real ? 'folder' : 'papers'), el('b', real ? 'theirs' : '', real ? name : area()), el('span', 'small', String(papers.length + (real ? 0 : waiting_.length))), ...(real ? [] : [el('span', 'small', 'Until you put them in a project, or in Figures')]));
        t.setAttribute('aria-expanded', String(!closed));
        t.onclick = () => { localStorage[`closed-${name}`] = closed ? '' : 'yes'; draw(); };
        h.append(t);
        if (real) {
          x.append(icon('more'));
          x.setAttribute('aria-label', `More for the project ${name}`);
          const f = share_of(name);
          if (f) t.append(el('span', 'shared_', wires.get(f.id)?.up ? 'Shared' : 'Shared, offline'));
          x.onclick = () => menu(x, '', [['start', 'New paper here…'], ...(WEB ? [] : [['draw', 'New figure here']]), ['word', 'Open from…', WEB ? 'A Word document' : 'Word, PDF or slides on this computer'], null, ...(f ? link_menu(f) : [['share', 'Share…', 'Write in it together']]), null, ['name', 'Rename…'], ...(f ? [] : [['drop', 'Remove the project', 'What is in it stays']])], '', async k => {
            if (k === 'start') return start_in(name);
            if (k === 'draw') return Figures.open(null, name);
            if (k === 'word') { into_ = name; return choose_word('word'); }
            if (k === 'share') return share_what('f:' + name);
            if (LINKS[k]) return LINKS[k](f);
            const to = k === 'name' ? await ask_name('Rename the project', 'Name', name, 'Rename') : '';
            if (k === 'name' && (!to || to === name)) return;
            if (f) { f.name = f.called = to; await invoke('paper_save', { kind: 'shared', doc: { ...f, title: to } }); wires.get(f.id)?.flush(); if (doc?.shared === f.id) doc.folder = to; }
            for (const p of papers) await invoke('paper_set', { id: p.id, key: 'folder', value: to }).catch(e => say(String(e), true));
            if (!WEB) await Figures.refolder(name, to).catch(e => say(String(e), true));
            await lists();
            await set_prefs('set_folders', { folders: [...new Set((prefs.folders || []).map(f => f === name ? to : f).filter(Boolean))] });
          });
          h.append(x);
        } else {
          x.append(icon('more'));
          x.setAttribute('aria-label', `Rename ${area()}`);
          x.onclick = () => menu(x, '', [['name', 'Rename…']], '', async () => { const to = await ask_name('Rename this area', 'Name', area(), 'Rename'); if (to) { localStorage.area = to; draw(); } });
          h.append(x);
        }
        s.append(h);
      }
      const files = e => e.dataTransfer.types.includes('Files'), ours = e => files(e) || e.dataTransfer.types.includes('text/scholia-paper');
      s.ondragover = e => { if (ours(e)) { e.preventDefault(); s.classList.add('over'); } };
      s.ondragleave = e => { if (!s.contains(e.relatedTarget)) s.classList.remove('over'); };
      Carry.takes(s, 'paper', id => { const p = all_.find(p => p.id === id); if (p) put_in(p, real ? name : ''); });
      s.ondrop = e => { if (!ours(e)) return; e.preventDefault(); s.classList.remove('over'); if (files(e)) return take_in([...e.dataTransfer.files], real ? name : ''); const p = all_.find(p => p.id === e.dataTransfer.getData('text/scholia-paper')); if (p) put_in(p, real ? name : ''); };
      if (!closed && real) s.append(...papers.map(row));
      // The temporary area shows a few rows and scrolls, so that the page stays short.
      if (!closed && !real) {
        const few = el('div', 'few');
        few.want = few_;
        few.append(...waiting_.map(unsaved), ...papers.map(row));
        few.onscroll = () => { if (few.isConnected) few_ = few.scrollTop; };
        s.append(few);
        requestAnimationFrame(() => { few.scrollTop = few_; });
      }
      if (!papers.length && !closed && (real || !waiting_.length)) s.append(el('p', 'small none', real ? WEB ? 'Empty. Drag a paper here.' : 'Empty. Drag a paper, a figure or a file from your computer here.' : 'Empty. Documents you open and save come here first.'));
      if (real) s.dataset.folder = name;
      box.append(s);
    };
    const all_ = [...list, ...reads_].sort((a, b) => b.changed - a.changed);
    if (!all_.length && !waiting_.length && !folders_().length) return box.append(el('p', 'empty', 'No papers yet. Start one from a journal template, or open a Word document.'));
    for (const f of folders_()) part(f, all_.filter(p => p.folder === f), true);
    // On the web page an empty area would only stand in the way of what was shared.
    if (!WEB || waiting_.length || list.some(p => !p.folder)) part('Not in a project', all_.filter(p => !p.folder), false);
  }
  // Removed papers.
  let gone_ = null;
  async function look_() { try { gone_ = await invoke('papers_list', { kind: 'removed' }); } catch (e) { say(String(e), true); } draw(); }
  function bin(box) {
    for (const p of gone_ || []) {
      const item = el('div', 'item'), b = el('div', 'paper-row'), t = el('div'), y = el('button', 'soft', 'Put back'), x = el('button', 'plain', 'Delete for good'), a = el('div', 'near');
      t.append(el('b', 'theirs', named_(p)), el('span', 'small', `Removed ${since(p.gone)}. Deleted by itself ${new Date((p.gone + 30 * 86400) * 1000).toLocaleDateString(LOC(), { month: 'long', day: 'numeric' })}.`));
      b.append(badge_(p), t);
      y.setAttribute('aria-label', `Put back ${p.title || 'Untitled'}`);
      x.setAttribute('aria-label', `Delete ${p.title || 'Untitled'} for good`);
      y.onclick = async () => { try { await invoke('paper_restore', { id: p.id }); say(`${p.title || 'Untitled'} is back in Write & Draw.`); } catch (e) { say(String(e), true); } await lists(); await drawn_list(); look_(); };
      x.onclick = async () => {
        if (!await ask(`Delete ${p.title || 'this paper'} for good?`, 'It cannot be brought back afterwards. Copies you saved or exported stay where they are.', 'Delete')) return;
        try { await invoke('paper_erase', { id: p.id }); } catch (e) { say(String(e), true); }
        look_();
      };
      a.append(y, x);
      item.append(b, a);
      box.append(item);
    }
    if (!gone_?.length) box.append(el('p', 'empty', gone_ ? 'The trash is empty. Papers and figures you remove stay here for a month.' : 'Reading the trash.'));
  }
  // What was changed last, in the sidebar: papers, figures and files to read.
  let drawn_ = [], shown_ = '';
  const recent_ = () => [...list, ...drawn_, ...reads_ || []].sort((a, b) => (b.changed || 0) - (a.changed || 0)).slice(0, 3), sign_ = l => JSON.stringify(l.map(p => [p.id, p.title, p.label]));
  // All figures, or the one that was just saved.
  function drew(x) { drawn_ = Array.isArray(x) ? x : [x, ...drawn_.filter(f => f.id !== x.id)]; if (sign_(recent_()) !== shown_) nav(); }
  const drawn_list = async () => { if (!WEB) try { drew(await invoke('papers_list', { kind: 'drawings' })); } catch {} };
  drawn_list();
  function nav() {
    const last = recent_();
    shown_ = sign_(last);
    $('p-recent').replaceChildren(...last.map(p => {
      const b = el('button', 'last_'), figure = p.kind === 'figure', file = p.kind === 'file';
      b.append(icon(figure ? 'figure' : 'papers'), el('em', 'theirs', named_(p)));
      b.title = named_(p) + (figure || file ? '' : apart(p));
      if ((figure ? Figures.doc?.id : !Figures.doc && doc?.id) === p.id) b.setAttribute('aria-current', 'page');
      b.onclick = () => figure ? Figures.open(p.id) : file ? read_(p) : openId(p.id);
      return b;
    }), ...(['papers', 'bin'].includes(page) ? [(() => { const b = el('button', 'bin'); b.append(icon('removed'), el('em', '', 'Trash')); if (page === 'bin') b.setAttribute('aria-current', 'page'); b.onclick = () => go('bin'); return b; })()] : []));
  }

  // ---- Templates
  let place = null;
  // The folder for what is started or opened next. Without one it goes to the temporary area.
  let into_ = '';
  const shared_folder = f => share_of(f) ? 'Shared' : undefined;
  function where_() {
    $('t-in').replaceChildren(new Option(area(), ''), ...folders_().map(f => new Option(shared_folder(f) ? `${f} (shared)` : f, '=' + f)), new Option('New project…', 'new'));
    $('t-in').value = into_ && folders_().includes(into_) ? '=' + into_ : '';
  }
  $('t-in').onchange = async () => {
    const v = $('t-in').value;
    if (v !== 'new') return into_ = v.slice(1);
    await add_folder(f => { into_ = f; });
    where_();
  };
  // A shared folder asks first, as others will see the paper.
  async function settle_in(folder) {
    if (!folder || !doc || doc.folder === folder) return;
    if (!share_of(folder)) { doc.folder = folder; dirty = true; await save(); return lists().then(draw); }
    dirty = true; await save(); await lists();
    await put_in(doc, folder);
  }
  // Where should the Word document go? With no folders there is nothing to ask.
  function open_where(from) {
    if (!folders_().length) { into_ = ''; return choose_word('word'); }
    menu(from, 'Open a file in', [['=', area()], ...folders_().map(f => ['=' + f, f, shared_folder(f)]), null, ['new', 'New project…']], '', k => k === 'new' ? add_folder(f => { into_ = f; choose_word('word'); }) : (into_ = k.slice(1), choose_word('word')));
  }
  function start_in(folder) { into_ = folder; choose_(); }
  // With `pick` the paper on the page moves to another template.
  function choose_(pick) {
    where_();
    $('t-h').textContent = pick ? 'Change the template' : 'New paper';
    $('t-where').hidden = !!pick;
    const box = $('t-list');
    box.replaceChildren();
    const card_ = (t, sub, go, src) => {
      const c = el('div', 'tcard'), b = el('button', '', t);
      b.type = 'button';
      b.append(el('span', 'small', sub));
      b.onclick = go;
      c.append(b);
      if (src) c.append(src);
      return c;
    };
    const group_ = (name, cards) => { const g = el('div', 'tgroup'); g.append(...cards); box.append(el('h2', '', name), g); };
    const mine_ = own_.map(t => {
      const x = el('button', 'plain', 'Remove');
      x.type = 'button';
      x.setAttribute('aria-label', `Remove ${t.title}`);
      x.onclick = async () => { await invoke('paper_drop', { kind: 'templates', id: t.id }).catch(e => say(String(e), true)); await lists(); choose_(); };
      return card_(t.title, t.kind === 'tex' ? 'Your LaTeX template' : 'Your Word template', () => pick ? pick(t, true) : fromOwn(t.id), pick ? null : x);
    });
    const up = card_('Upload a template', '.docx, .dotx, .tex or .zip', () => { place = 'template'; $('p-pick').accept = '.docx,.dotx,.tex,.zip'; $('p-pick').click(); });
    up.classList.add('up');
    const families = [...new Set(TEMPLATES.map(t => t.family))].map(f => () => group_(f, TEMPLATES.filter(t => t.family === f && (!pick || fits_(t))).map(t => {
      const a = t.source ? el('button', 'plain', 'Journal rules') : null;
      if (a) { a.type = 'button'; a.onclick = () => invoke('open_link', { url: t.source }); }
      return card_(t.name, t.note || t.about || t.limits.filter(l => l[0] !== 'refs').slice(0, 3).map(l => `${{ title: 'Title', main: 'Text', all: 'Text', points: 'Key point', figures: 'Up to', units: 'Up to' }[l[0]] || l[0]} ${l[1].toLocaleString('en')} ${l[2]}`).join(', ') || (t.id === 'plain' ? 'Free form' : 'Numbered sections, author and year'), () => pick ? pick(t) : fromJournal(t), a);
    })));
    // The plain page comes first, so that Return starts it.
    families[0]();
    if (!pick || mine_.length) group_('Your templates', pick ? mine_ : [...mine_, up]);
    families.slice(1).forEach(f => f());
    if (!$('tpl').open) $('tpl').showModal();
    box.querySelector('.tcard button').focus();
  }
  const look = t => ({ font: installed.includes(t.font) ? t.font : installed[0] || 'Times New Roman', size: t.size, spacing: t.spacing, page: t.page, lines: t.lines, numbered: t.numbered, cite: t.cite, csl: t.csl, tex: t.tex, family: t.family, centered: t.centered });
  const start = html => `<h1 data-hint="Title"><br></h1><p class="authors" data-hint="Authors, such as Ann Example¹, Bo Li²"><br></p><p class="affil" data-hint="1 Department, University, City, Country"><br></p>${html}`;
  const safe = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const BACK = /^(open research|conflict of interest disclosure|inclusion in global research statement|financial support|figure legends|tables|additional information|extended data|methods references|supplementary text|appendix.*|abstract|summary|key points:?|plain language summary|keywords|references|references and notes|acknowledge?ments|open research section|supplementary materials|.*availability|author contributions?|competing interests|funding)$/i;
  // A row of a template as part of the page. What is asked for shows until something is written there.
  function row_of([tag, style, hint, text], own) {
    if (tag === 'refs') return '<div class="refs" contenteditable="false"></div>';
    if (tag === 'break') return `<p><span class="raw seen brk" contenteditable="false" data-xml="${safe(BREAK)}">Page break</span></p>`;
    const [, name, cls, part] = tag.match(/^(\w+)(?:\.(\w+))?(?:\/(.+))?$/), run = name === 'p' && hint !== undefined && text;
    const ppr = !style ? (own === true ? ' data-ppr="&lt;w:pPr>&lt;/w:pPr>"' : '') : ` data-ppr="${safe(style.startsWith('<') ? style : `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`)}"`;
    return `<${name}${cls ? ` class="${cls}"` : ''}${ppr}${part ? ` data-part="${part}"` : ''}${hint ? ` data-hint="${safe(hint)}"` : ''}${run && /[:.]$/.test(text) ? ` data-lead="${safe(text)}"` : ''}>${run ? `<b>${safe(text)}</b> ` : text ? safe(text) : '<br>'}</${name}>`;
  }
  // The journal's own file, from its publisher. It is kept on this computer after the first time.
  const FROM = { AGU: 'https://www.agu.org/publications/authors/journals/submission-checklists', EGU: 'https://publications.copernicus.org/for_authors/manuscript_preparation.html', Science: 'https://www.science.org/content/page/instructions-preparing-initial-manuscript' };
  const styles_in = async (data, t) => { try { const css = DOCX.text((await invoke('unpack', { data })).find(x => x.name === 'word/styles.xml').data); return Object.values(t.map).filter(Boolean).every(s => css.includes(`w:styleId="${s}"`)); } catch { return false; } };
  async function own_file(t) {
    const had = await invoke('paper_load', { kind: 'official', id: t.file }).catch(() => null);
    if (had?.data) return had.data;
    say(`Getting the template from ${t.family === 'EGU' ? 'Copernicus' : t.family}. This happens once.`);
    let data = await invoke('official', { name: t.file }).catch(() => null);
    if (!data || !await styles_in(data, t)) {
      const how = await ask(`Get the ${t.family} template`, `Scholia could not download it. Open the page of the publisher, save the Word template for ${t.supp ? 'supplementary material' : 'manuscripts'}, and then choose that file here. This is needed once.`, 'Choose the file', 'Open the page');
      if (how === 'other') { await invoke('open_link', { url: FROM[t.family] }); if (!await ask(`Get the ${t.family} template`, 'When the Word template is saved, choose it here.', 'Choose the file')) throw 'No template was chosen.'; } else if (!how) throw 'No template was chosen.';
      const f = await new Promise((done, no) => { const i = el('input'); i.type = 'file'; i.accept = '.docx,.dotx'; i.onchange = () => i.files[0] ? done(i.files[0]) : no('No template was chosen.'); i.oncancel = () => no('No template was chosen.'); i.click(); });
      data = await read64(f);
      if (!await styles_in(data, t)) throw `${f.name} is not the ${t.family} template for ${t.supp ? 'supplementary material' : 'manuscripts'}. It can still be used with Upload a template.`;
    }
    await invoke('paper_save', { kind: 'official', doc: { id: t.file, title: t.name, changed: now(), data } });
    return data;
  }
  // A paper in the journal's own Word file.
  async function official(t) {
    if (WEB) throw `The template of ${t.name} is only in the Scholia app.`;
    const data = await own_file(t), d = await imported({ name: `${t.name}.docx`, data });
    return { ...d, name: undefined, info: undefined, template: t.id, map: t.map, title: '', refs: {}, look: { ...look(t), numbered: t.numbered, by: d.sheet.lines?.by || 1 }, html: t.rows.map(r => row_of(r, true)).join('') };
  }
  async function fromJournal(t) {
    try { if (t.file) return await begin(await official(t)); } catch (e) { return say(String(e), true); }
    if (t.rows) return begin({ template: t.id, look: look(t), title: '', html: t.rows.map(row_of).join('') });
    if (t.parts) return begin({ template: t.id, look: look(t), title: '', html: t.parts.map(([tag, hint, text]) => `<${tag}${hint ? ` data-hint="${safe(hint)}"` : ''}>${text ? safe(text) : '<br>'}</${tag}>`).join('') });
    const html = t.body.map(([l, h, hint, role]) => `<h${l + 1}${BACK.test(h) ? ' class="plain"' : ''}>${safe(h)}</h${l + 1}>${role === 'refs' ? '<div class="refs" contenteditable="false"></div>' : role === 'points' ? `<ul><li data-hint="${safe(hint)}"><br></li></ul>` : `<p data-hint="${safe(hint || 'Text')}"><br></p>`}`).join('');
    begin({ template: t.id, look: look(t), html: start(html), title: '' });
  }
  async function fromOwn(id) {
    try {
      const t = await invoke('paper_load', { kind: 'templates', id });
      if (t.kind === 'word') return await begin(await imported({ name: t.title + '.docx', data: t.data }, { template: id, title: '' }));
      begin({ template: id, look: { ...look(TEMPLATES.at(-1)), tex: 'own' }, title: '', html: start(t.heads.map(([l, h]) => `<h${l + 1}${BACK.test(h) ? ' class="plain"' : ''}>${safe(h)}</h${l + 1}><p data-hint="Text"><br></p>`).join('') + '<h2 class="plain">References</h2><div class="refs" contenteditable="false"></div>') });
    } catch (e) { say(String(e), true); }
  }
  // ---- Another journal. The parts of the paper go to the places of the new template, and get its look, limits and citations.
  const fits_ = t => t.id !== 'cover' && t.id !== 'reply' && !!t.supp === !!(doc.main || template(doc)?.supp) || t.family === 'Basic' && /^(word|plain)$/.test(t.id);
  const rows_ = t => t.rows || (t.body?.length ? [['h1', '', 'Title'], ['p.authors', '', 'Authors, such as Ann Example¹, Bo Li²'], ['p.affil', '', '1 Department, University, City, Country'], ...t.body.flatMap(([l, h, hint, role]) => [[`h${l + 1}${BACK.test(h) ? '.plain' : ''}`, '', '', h], role === 'refs' ? ['refs'] : ['p', '', hint || 'Text']])] : null);
  function change_() { if (doc) choose_((t, own) => move_to(t, own).catch(e => say(String(e), true))); }
  async function move_to(t, own) {
    $('tpl').close();
    const d = doc, name = own ? t.title : t.name;
    let files = null, map = null, rows, look_;
    if (own) {
      const o = await invoke('paper_load', { kind: 'templates', id: t.id });
      if (o.kind === 'word') {
        files = await invoke('unpack', { data: o.data });
        const got = DOCX.read(files);
        map = JOURNAL.map_of(files);
        look_ = { ...(await imported({ name: t.title + '.docx', data: o.data })).look, tex: 'article' };
        const heads = [...got.box.querySelectorAll('h2,h3')].map(h => [h.tagName.toLowerCase(), h.textContent.trim().replace(/^\d{1,2}(\.\d{1,2})*\.?\s+/, '')]).filter(h => h[1]);
        rows = heads.some(h => JOURNAL.key(h[1])) ? [['h1', map.h1, 'Title'], ...heads.filter(h => h[0] === 'h2' || JOURNAL.key(h[1])).flatMap(([l, h]) => [[l + (BACK.test(h) ? '.plain' : ''), map[l], '', h], /^references/i.test(h) ? ['refs'] : ['p', map.text, 'Text']])] : null;
      } else {
        look_ = { ...look(TEMPLATES.at(-1)), tex: 'own' };
        rows = o.heads?.length ? [['h1', '', 'Title'], ...o.heads.map(([l, h]) => [`h${l + 1}${BACK.test(h) ? '.plain' : ''}`, '', '', h]).flatMap(h => [h, ['p', '', 'Text']]), ['h2.plain', '', '', 'References'], ['refs']] : null;
      }
    } else {
      look_ = look(t); rows = rows_(t);
      if (t.file) { files = await invoke('unpack', { data: await own_file(t) }); map = t.map; }
    }
    if (doc !== d) return;
    const kids = () => { lazy_(false); return [...page_.children]; }, hold = !!d.base && JOURNAL.depends(kids());
    lazy_(true);
    let extra;
    if (hold && !files) {
      // The Word file of the paper stays, so the styles of the template are put into it.
      files = DOCX.write(el('div'), { ...look_, numbered: false, refs: {}, field });
      map = { h1: 'Title', h2: 'Heading1', h3: 'Heading2', h4: 'Heading3', text: '', caption: 'Caption', ref: 'Bibliography' };
      extra = { authors: 'Authors', affil: 'Affiliations', lead: 'Summary' };
    }
    const o = { map, own: !!files, extra, order: rows && !t.supp ? undefined : false, guess: !doc.main && !t.supp, row: r => row_of(r, !!files) }, plan = JOURNAL.build(kids().map(e => e.cloneNode(true)), rows || [], o).note;
    lazy_(true);
    const l = [`The sections, headings, styles, citations and limits will follow ${name}. The words of your text stay as they are.`], say_ = a => a.length > 1 ? Tongue.now === 'zh' ? `${a.slice(0, -1).join('、')} 和 ${a.at(-1)}` : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0];
    if (plan.left.length) l.push(`Kept, although this template has no place for ${plan.left.length > 1 ? 'them' : 'it'}: ${say_(plan.left)}.`);
    if (plan.ends.length) l.push(`Moved to the end, as this template does not ask for ${plan.ends.length > 1 ? 'them' : 'it'}: ${say_(plan.ends)}.`);
    if (plan.bare.length) l.push(`This journal sets no heading over: ${say_(plan.bare)}.`);
    if (plan.fresh.length) l.push(`New places to fill in: ${say_(plan.fresh)}.`);
    if (plan.out.length) l.push(`Left out, as nothing is written in ${plan.out.length > 1 ? 'them' : 'it'} and this template does not ask for ${plan.out.length > 1 ? 'them' : 'it'}: ${say_(plan.out)}.`);
    if (plan.also.length) l.push(`This template also has: ${say_(plan.also)}.`);
    if (page_.querySelector('[data-ppr*="<w:sectPr"]')) l.push('Your text has section breaks. They go, so the whole text gets the page direction and the columns of the template.');
    const how = await ask(`Change to ${name}`, l.join('\n\n'), 'Change this paper', loose_ ? '' : 'Change a copy');
    if (!how || doc !== d) return;
    if (how === 'other') {
      await save();
      const c = JSON.parse(JSON.stringify(await invoke('paper_load', { kind: 'papers', id: d.id })));
      for (const k of ['shared', 'order', 'link']) delete c[k];
      if (share_of(c.folder)) delete c.folder;
      if (await show({ ...c, id: crypto.randomUUID(), label: `${named_(d)} (${name})`, changed: now() }) === false) return;
    }
    mark(true);
    let base, sheet, feet = doc.feet;
    if (files) {
      if (hold) files = JOURNAL.adapt(await invoke('unpack', { data: (await invoke('paper_load', { kind: 'files', id: doc.base })).data }), files); else feet = undefined;
      base = crypto.randomUUID();
      await invoke('paper_save', { kind: 'files', doc: { id: base, title: `${name}.docx`, changed: now(), data: await invoke('pack', { files }) } });
      sheet = WORDLOOK.sheet(files);
    } else feet = undefined;
    const blue = doc.look.blue;
    const set = { template: t.id, kind: files ? 'word' : 'paper', base, sheet, map: map || undefined, feet, look: { ...look_, ...(blue === undefined ? {} : { blue }), ...(files && (own || t.file) ? { by: sheet.lines?.by || 1 } : {}) } };
    for (const k of SET_) if (set[k] === undefined) delete doc[k]; else doc[k] = set[k];
    page_.replaceChildren(...JOURNAL.build(kids(), rows || [], o).list);
    if (sheet) WORDLOOK.dress(page_, sheet);
    caret = null;
    dress(); marks(); touched(); renumber(true); lazy_(true);
    $('p-scroll').scrollTop = 0;
    side = 'checks';
    renew_();
    say(`The paper follows ${name} now. ⌘Z brings the old template back.`);
  }
  // Citations and the list of references in the style of the journal.
  async function renew_() {
    const d = doc;
    format(); panel();
    if (!Object.keys(d.refs || {}).length) return;
    await fetchRefs(true);
    if (doc === d) { format(); panel(); touched(); }
  }
  async function begin(d) {
    $('tpl').close();
    const to = into_;
    into_ = '';
    const full = { id: crypto.randomUUID(), kind: 'paper', refs: {}, changed: now(), track: false, ...d };
    if (await show(full) === false) return;
    dirty = true;
    if (to) await settle_in(to); else save();
  }
  async function takeTemplate(f) {
    const data = await read64(f), id = crypto.randomUUID(), title = f.name.replace(/\.[^.]*$/, '');
    let t;
    if (/\.(docx|dotx)$/i.test(f.name)) { DOCX.read(await invoke('unpack', { data })); t = { kind: 'word', data }; }
    else {
      const files = /\.tex$/i.test(f.name) ? [{ name: f.name, data }] : await invoke('unpack', { data });
      const word = files.find(x => /\.(docx|dotx)$/i.test(x.name) && !x.name.startsWith('__MACOSX')), tex = files.some(x => /\.tex$/i.test(x.name));
      t = !tex && word ? { kind: 'word', data: word.data } : { kind: 'tex', ...LATEX.template(files.filter(x => !x.name.startsWith('__MACOSX'))) };
    }
    await invoke('paper_save', { kind: 'templates', doc: { id, title, changed: now(), ...t } });
    await lists();
    choose_();
    say(`${title} was added to your templates.`);
  }

  // ---- Word documents
  async function imported(f, more = {}) {
    const files = await invoke('unpack', { data: f.data }), got = DOCX.read(files), id = crypto.randomUUID();
    await invoke('paper_save', { kind: 'files', doc: { id, title: f.name, changed: now(), data: f.data } });
    const style = $('p-page').style, body = files.find(x => x.name === 'word/styles.xml'), css = body ? DOCX.text(body.data) : '', size = +(css.match(/<w:docDefaults>[\s\S]*?<w:sz w:val="(\d+)"/) || [])[1] / 2 || 11, font = (css.match(/w:styleId="Normal"[\s\S]*?<\/w:style>/) || [''])[0].match(/w:ascii="([^"]+)"/)?.[1] || (css.match(/<w:docDefaults>[\s\S]*?w:ascii="([^"]+)"/) || [])[1];
    const numeric = got.box.querySelector('.cite') && /^\W*\d/.test(got.box.querySelector('.cite').textContent);
    return { kind: 'word', name: f.name, title: got.box.querySelector('h1')?.textContent.trim() || f.name.replace(/\.[^.]*$/, ''), html: got.box.innerHTML, refs: got.refs, base: id, look: { ...look(TEMPLATES.at(-1)), font: installed.includes(font) ? font : installed[0], size, cite: numeric ? 'sup' : 'author', csl: numeric ? ['nature'] : ['apa'], numbered: false }, info: got.info, sheet: WORDLOOK.sheet(files), ...more };
  }
  const id_of = async data => 'w-' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)))].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
  // The same file opened twice is the same paper, with what was changed in it.
  // A file from mail is only looked at until the person presses Save. `back` says that it was opened from the message itself.
  let from_ = null;
  async function openFile(f, link, mail, back) {
    const id = await id_of(f.data);
    const way = () => { from_ = back ? mail : null; way_(); };
    if (list.some(p => p.id === id)) { if (await openId(id) === false) return; if (doc && link) doc.link = link; return way(); }
    if (doc?.id === id) return way();
    if (waiting_.some(p => p.id === id)) { if (await openWaiting(id) === false) return; return way(); }
    const d = await imported(f);
    // Changes in somebody else's file are tracked from the start.
    if (await show({ id, changed: now(), ...d, link, track: true }, !!mail) === false) return;
    way();
    if (!mail) { dirty = true; await save(); }
    const i = d.info, kept = [i.comments && `${i.comments} comment${i.comments > 1 ? 's' : ''}`, i.footnotes && `${i.footnotes} note${i.footnotes > 1 ? 's' : ''}`, i.objects && `${i.objects} drawing${i.objects > 1 ? 's' : ''} or object${i.objects > 1 ? 's' : ''}`].filter(Boolean);
    say(`${f.name} is open${mail ? ', and is kept only when you press Save' : ', and your changes are marked'}.${kept.length ? ` Kept in the file: ${kept.join(', ')}.` : ''}`);
  }
  // The message this file came in stays one press away.
  function way_() {
    const m = from_, b = $('p-mail');
    b.hidden = !m;
    if (!m) return;
    b.textContent = m.folder === 'sent' ? 'Back to your message' : `Back to ${m.name.length > 22 ? 'the' : m.name + '\u2019s'} message`;
    b.title = m.subject;
    b.onclick = async () => { if (await leave() === false) return; const row = !m.folder && view.rows.find(r => r.acct === m.acct && r.uid === m.uid); group = null; page = m.folder || 'inbox'; read(row || m); };
  }
  // The paper that is open stays as it is, with what was typed a moment ago. `again` reads it from the disk, for an earlier version.
  async function here_already(id) { if (doc?.id !== id) return false; if (page === 'papers' && !Figures.doc) return true; await save(); return false; }
  async function openId(id, again) {
    if (!again && await here_already(id)) return true;
    try { return await show(await invoke('paper_load', { kind: 'papers', id })); } catch (e) { say(String(e), true); }
  }
  // Changes to a file from mail that were neither saved nor thrown away, for example because the app was closed.
  async function openWaiting(id) {
    if (await here_already(id)) return true;
    try { if (await show(await invoke('paper_load', { kind: 'unsaved', id }), true) === false) return false; changedNow = true; } catch (e) { say(String(e), true); }
  }

  // ---- The page
  async function show(d, loose = false) {
    if (Figures.doc && await Figures.shut() === false) return false;
    const main = doc?.main;
    if (doc && doc.id !== d.id && await leave(tabs_.some(t => t.id === doc.id)) === false) return false;
    // The supplement that was just left may have given the paper new numbers.
    if (main && main === d.id && !loose) d = await invoke('paper_load', { kind: 'papers', id: d.id });
    if (note) keep();
    note = null; open = null; adding = false;
    // A Word document opened with an earlier version gets its sizes and spacing now.
    if (d.kind === 'word' && d.base && !d.sheet) try { d.sheet = WORDLOOK.sheet(await invoke('unpack', { data: (await invoke('paper_load', { kind: 'files', id: d.base })).data })); } catch {}
    if (d.base && !d.feet && /(foot|end)noteReference/.test(d.html)) try { d.feet = DOCX.feet(await invoke('unpack', { data: (await invoke('paper_load', { kind: 'files', id: d.base })).data })); } catch {}
    let html, joined;
    const now_shared = () => by_place(held.get(d.id)).filter(([, x]) => x.h !== null);
    // A shared paper is read from what was agreed last, as others may have changed it in between.
    do { if (d.shared && held.get(d.id)?.size) { joined = now_shared().map(([, x]) => x.h).join(''); Object.assign(d, JSON.parse(held.get(d.id).get('').h)); } html = clean(await pictures(joined ?? d.html, d.shared)); } while (joined !== undefined && held.get(d.id)?.size && joined !== now_shared().map(([, x]) => x.h).join(''));
    let healed = 0;
    [html, healed] = await heal_(d, html);
    for (const r of Object.values(d.refs || {})) if (typeof r.csl === 'string' || r.csl?.[0]) r.csl = work_of(r.csl);
    doc = d;
    page_.dataset.of = d.id;
    find_close();
    loose_ = loose;
    from_ = null;
    way_();
    final_ = false;
    asking = null;
    page = 'papers';
    // The cursor is taken away before the page is emptied. It outlives the focus, and WebKit would draw it in the corner of the page and could leave it there.
    const typing = document.activeElement === page_;
    if (page_.contains(getSelection().anchorNode)) getSelection().removeAllRanges();
    if (typing) page_.blur();
    page_.innerHTML = html;
    DOCX.signs(page_);
    if (joined !== undefined) { const l = now_shared(); [...page_.children].forEach((e, i) => l[i] && bids.set(e, l[i][0])); spot_.set(d.id, new Map(l.map(([b, x]) => [b, x.p]))); for (const i of page_.querySelectorAll('img[src^="pic:"]')) need_(i.getAttribute('src').slice(4)); }
    if (d.sheet) WORDLOOK.dress(page_, d.sheet);
    for (const e of page_.querySelectorAll('.raw.seen[data-xml*="w:type=\\"page\\""]:not(.brk)')) e.classList.add('brk');
    join_(page_);
    bare_();
    known_ = []; lost_ = []; moved_ = [];
    hues = [];
    [past, ahead] = steps_.get(d.id) || [[], []];
    steps_.delete(d.id);
    asides_.clear();
    caret = null; changedNow = false; dirty = false;
    tab_(d, loose);
    saved_($('p-saved'), loose ? 'Not saved' : 'Saved', loose ? 0 : d.changed);
    lazy_(false);
    dress();
    tidy();
    draw();
    // Equations from before 0.6 get their numbers.
    for (const e of page_.querySelectorAll('.eq[data-xml*="#"]:not([data-no])')) DOCX.equation(e);
    renumber(true);
    shown_state(); who_(); here_(true);
    lazy_(true);
    $('p-scroll').scrollTop = spots_.get(d.id) || 0;
    if (typing || !spots_.has(d.id) && !page_.querySelector('h1')?.textContent.trim()) { page_.offsetHeight; page_.focus({ preventScroll: true }); }
    beside(null);
    if (page_.querySelector('img[data-figure]')) Figures.renew(page_);
    if (healed) { dirty = true; save(); }
    mend_soon();
    panel();
    if (Object.values(doc.refs).some(r => !r.cite)) fetchRefs().then(() => { format(); panel(); });
    else format();
  }
  // The HTML is the app's own, but a paper file could have been changed by something else.
  function clean(html) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('script,style,iframe,object,embed,link,meta,base,form,input,button').forEach(e => e.remove());
    for (const e of d.querySelectorAll('*')) for (const a of [...e.attributes]) if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && !/^(https?:|mailto:|data:image\/|blob:|pic:[\w-]+$)/i.test(a.value))) e.removeAttribute(a.name);
    // Color in the same color says nothing.
    for (const e of [...d.querySelectorAll('.rev .rev')].reverse()) if (e.parentElement.closest('.rev').dataset.ink === e.dataset.ink) e.replaceWith(...e.childNodes);
    return d.body.innerHTML;
  }
  const small_ = () => WEB && innerWidth <= 760;
  function dress() {
    const l = doc.look;
    Object.assign(page_.style, { fontFamily: `"${l.font}", "Times New Roman", "Songti SC", serif`, fontSize: `${(l.size * 4 / 3).toFixed(1)}px`, lineHeight: 1.17 * l.spacing });
    page_.classList.toggle('numbered', !!l.numbered && (doc.kind !== 'word' || !!doc.map));
    page_.classList.toggle('centered', !!l.centered);
    page_.classList.toggle('faced', !!l.face);
    page_.dataset.cite = l.cite;
    $('p-size').textContent = l.size;
    page_.classList.toggle('word', !!doc.sheet);
    page_.classList.toggle('wide_', doc.sheet?.mode < 15);
    // On a phone the text runs over the whole width of the screen in a size that can be read. The page keeps its own size in the file.
    const [w, a, b] = small_() ? [Math.max(280, $('p-scroll').clientWidth || innerWidth), 20, 20] : doc.sheet?.page || (l.page === 'letter' ? [816, 96, 96] : [794, 96, 96]);
    Object.assign(page_.style, { width: `${w}px`, paddingLeft: `${a}px`, paddingRight: `${b}px` });
    // A page is never shorter than its sheet of paper, so that a new text can be scrolled like any other.
    page_.style.setProperty('--sheet', `${Math.round(w * (l.page === 'letter' ? 11 / 8.5 : 297 / 210))}px`);
    mode();
    zoom();
    count_();
  }
  // ---- One choice says what happens to what is typed: written plainly, marked with a name, or nothing, as the page is only read.
  // The two colors for revising, besides black. Dark enough to read in print.
  const INKS = { red: ['Dark red', '#A3211F'], blue: ['Royal blue', '#1F3FA6'], black: ['Black', '#000000'] };
  // Colors that the person added have their value as the name: x1a7f5a.
  const hex_ = c => INKS[c]?.[1] || (/^x[0-9a-f]{6}$/.test(c || '') ? '#' + c.slice(1).toUpperCase() : INKS.red[1]);
  const last_ink = () => { const c = localStorage.ink || 'red'; return INKS[c] || /^x[0-9a-f]{6}$/.test(c) ? c : 'red'; };
  function pen_() {
    const c = last_ink(), b = $('p-ink'), name = INKS[c]?.[0] || hex_(c);
    b.style.setProperty('--pen', hex_(c));
    b.title = `Text color: ${name}`;
    b.setAttribute('aria-label', b.title);
  }
  const own_inks = () => { try { return JSON.parse(localStorage.inks || '[]').filter(c => /^x[0-9a-f]{6}$/.test(c)); } catch { return []; } };
  const MODES = [['edit', 'Editing', 'Write directly in the text'], ['rev', 'Revising', 'What you write is in color, without marks'], ['track', 'Suggesting', 'Additions and deletions are marked'], ['final', 'Final view', 'Marks are hidden, for reading']];
  function mode(to) {
    if (to) {
      final_ = to === 'final';
      const pen = to === 'rev' ? doc.pen || 'red' : to === 'edit' ? null : doc.pen;
      if (!final_ && (!!doc.track !== (to === 'track') || (doc.pen || null) !== (pen || null))) { doc.track = to === 'track'; doc.pen = pen; dirty = true; save(); }
      if (to === 'track') side = 'changes';
      panel();
    }
    const now_ = final_ ? 'final' : doc.track ? 'track' : doc.pen ? 'rev' : 'edit';
    page_.classList.toggle('final', final_);
    // Outside Suggesting the text reads as if all changes were accepted, unless the marks are asked for.
    page_.classList.toggle('calm', /^(edit|rev)$/.test(now_) && !doc.see);
    page_.classList.toggle('noblue', localStorage.blue === 'no');
    pen_();
    $('p-mode').style.setProperty('--pen', now_ === 'rev' ? hex_(doc.pen) : '');
    marks();
    tint();
    $('p-say').hidden = $('p-go').hidden = true;
    page_.contentEditable = String(!final_);
    way_();
    feet_();
    sheets_();
    $('p-bar').hidden = final_;
    $('p-mode').dataset.mode = now_;
    $('p-mode').textContent = MODES.find(m => m[0] === now_)[1];
    $('p-note').hidden = now_ !== 'final';
    $('p-mode').title = now_ === 'track' ? `What you add or delete is marked as ${me()}` : 'How your changes are recorded';
    $('p-note').dataset.mode = now_;
    $('p-said').textContent = 'Final view. The marks are hidden, not removed, and the page cannot be changed here.';
    $('p-stop').textContent = 'Back to writing';
    return now_;
  }
  // ---- Comments. Two marks in the text hold the ends, as in Word, and the words between them are tinted.
  let asking = null;
  const noteId = c => c.dataset.xml.match(/w:id="(\d+)"/)?.[1];
  const remarks_ = () => [...page_.querySelectorAll('.remark')];
  function spans_() {
    const from = new Map([...page_.querySelectorAll('.raw[data-xml*="commentRangeStart"]')].map(e => [noteId(e), e]));
    return new Map(remarks_().filter(c => from.has(noteId(c)) && c.dataset.done !== '1').map(c => { const g = document.createRange(); const w = document.createTreeWalker(page_, 4); w.currentNode = from.get(noteId(c)); const t = w.nextNode(); t && !(t.compareDocumentPosition(c) & 2) ? g.setStart(t, 0) : g.setStartAfter(from.get(noteId(c))); g.setEndBefore(c); return [c, g]; }));
  }
  // Each person who comments has a color, in the order in which they appear in the paper. The writer's own comes first.
  const whose = c => c.dataset.by || c.title.match(/^([^:]*):/)?.[1] || '';
  let hues = [];
  function hue(name) {
    if (name === me()) return 0;
    if (!hues.includes(name)) hues = [...new Set([...page_.querySelectorAll('.remark,ins,del')].map(whose).filter(n => n && n !== me()))];
    const i = hues.indexOf(name);
    return i < 0 ? 7 : 1 + i % 7;
  }
  function tint(one) {
    if (!window.Highlight || !CSS.highlights) return;
    const all = final_ ? new Map() : spans_();
    const by = Array.from({ length: 8 }, () => []);
    for (const [c, g] of all) by[hue(whose(c))].push(g);
    if (asking) by[hue(me())].push(asking.range);
    by.forEach((g, i) => CSS.highlights.set(`notes-${i}`, new Highlight(...g)));
    for (const c of remarks_()) c.dataset.hue = hue(whose(c));
    CSS.highlights.set('note-on', new Highlight(...(all.has(one) ? [all.get(one)] : [])));
  }
  // The chosen words, without the empty ends that a triple click adds.
  function chosen() {
    const s = getSelection();
    if (!s.rangeCount || !page_.contains(s.anchorNode) || !page_.contains(s.focusNode)) return null;
    const g = s.getRangeAt(0).cloneRange();
    if (g.collapsed) { const b = blockAt(); if (!b || b === page_) return null; g.selectNodeContents(b); }
    const w = document.createTreeWalker(g.commonAncestorContainer.nodeType === 3 ? g.commonAncestorContainer.parentNode : g.commonAncestorContainer, 4), t = [];
    for (let n; (n = w.nextNode());) if (g.intersectsNode(n) && n.data.slice(n === g.startContainer ? g.startOffset : 0, n === g.endContainer ? g.endOffset : n.length).replace(/[\u200b\u2060]/g, '').trim() && !n.parentElement.closest('.refs')) t.push(n);
    if (!t.length) return null;
    const a = t[0], z = t.at(-1), fixed = n => { const e = n.parentElement.closest('[contenteditable=false]'); return e && page_.contains(e) && e !== page_ ? e : null; }, o = document.createRange();
    fixed(a) ? o.setStartBefore(fixed(a)) : o.setStart(a, a === g.startContainer ? g.startOffset : 0);
    fixed(z) ? o.setEndAfter(fixed(z)) : o.setEnd(z, z === g.endContainer ? g.endOffset : z.length);
    return o;
  }
  function comment() {
    if (final_) return;
    const range = chosen();
    if (!range) return say('Select the words you want to comment on first.');
    // In the low panel of a supplement the answers of the model lie over the comments.
    if (BESIDE) refine_shut.add(doc.id);
    asking = { range, text: '' };
    $('p-say').hidden = true;
    low_open();
    side = 'changes';
    panel();
    $('n-text').focus();
  }
  function put_() {
    if (!asking.text.trim()) return $('n-text').focus();
    mark(true);
    note_(asking.range, asking.text.trim());
    asking = null;
    getSelection().removeAllRanges();
    touched();
    panel();
  }
  function note_(g, text, parent) {
    const id = String(700000 + Math.floor(Math.random() * 1.4e9)), a = el('span', 'raw'), z = el('span', 'raw seen remark');
    a.contentEditable = z.contentEditable = 'false';
    a.dataset.xml = `<w:commentRangeStart w:id="${id}"/>`;
    Object.assign(z.dataset, { xml: `<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`, note: id, by: me(), at: `${new Date().toISOString().slice(0, 19)}Z` });
    reword(z, text);
    if (parent) { z.dataset.parent = parent; z.classList.add('answer'); }
    const end = g.cloneRange();
    end.collapse(false);
    end.insertNode(z);
    g.collapse(true);
    g.insertNode(a);
  }
  function reword(c, text) { c.dataset.text = text; c.title = `${c.dataset.by}: ${text}`; }
  function drop_(c) {
    mark(true);
    // The answers go with the comment they belong to.
    for (const x of [c, ...remarks_().filter(x => x.dataset.parent === noteId(c))]) {
      const id = noteId(x);
      page_.querySelectorAll('.raw[data-xml*="w:commentRange"]').forEach(e => { if (noteId(e) === id) e.remove(); });
      x.remove();
    }
    touched();
    panel();
  }
  // The box in which a comment is written or changed.
  function sheet_(value, ok, input, done, no) {
    const k = el('div', 'ask'), t = el('textarea'), a = el('div', 'acts'), y = el('button', 'go', ok), n = el('button', 'soft', 'Cancel');
    t.id = 'n-text'; t.rows = 3; t.value = value; t.placeholder = 'Write a comment';
    t.setAttribute('aria-label', 'Comment');
    t.oninput = () => input(t.value);
    t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); done(); } if (e.key === 'Escape') { e.preventDefault(); no(); } };
    y.onclick = done; n.onclick = no;
    a.append(y, n);
    k.append(t, a);
    return k;
  }
  function said_(c) {
    const [, who, what] = c.title.match(/^([^:]*): ?([\s\S]*)$/) || [0, 'Comment', c.title], k = el('div', 'change'), b = el('div', 'quote said_', what.trim() || 'Comment'), a = el('div', 'links');
    k.dataset.of = noteId(c);
    // The words can be selected and copied. A press without a selection goes to the place in the text.
    const there = () => { tint(c); c.scrollIntoView({ behavior: smooth(), block: 'center' }); };
    b.tabIndex = 0; b.setAttribute('role', 'button');
    b.onclick = () => { if (getSelection().isCollapsed || !b.contains(getSelection().anchorNode)) there(); };
    b.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); there(); } };
    const act = (t, f) => { const x = el('button', 'plain', t); x.onclick = f; a.append(x); return x; };
    if (c.dataset.note) act('Edit', () => { let v = c.dataset.text; b.replaceWith(sheet_(v, 'Save', x => v = x, () => { if (!v.trim()) return; mark(true); reword(c, v.trim()); touched(); panel(); }, () => panel())); a.remove(); $('n-text').focus(); });
    if (!c.dataset.parent) {
      act('Reply', () => {
        let v = '';
        a.replaceWith(sheet_('', 'Reply', x => v = x, () => {
          if (!v.trim()) return;
          mark(true);
          const g = spans_().get(c) || document.createRange();
          if (!g.startContainer.isConnected || g.startContainer === document) { g.setStartBefore(c); g.setEndBefore(c); }
          g.setEndAfter(c);
          note_(g, v.trim(), noteId(c));
          touched();
          panel();
        }, () => panel()));
        $('n-text').focus();
      });
      act(c.dataset.done === '1' ? 'Reopen' : 'Resolve', () => { mark(true); c.dataset.done = c.dataset.done === '1' ? '0' : '1'; touched(); panel(); });
    }
    const y = act('Copy', () => navigator.clipboard.writeText(what.trim()).then(() => { y.textContent = 'Copied'; setTimeout(() => y.textContent = 'Copy', 1500); }, e => say(String(e), true)));
    act('Delete', () => drop_(c));
    a.lastChild.classList.add('away');
    if (c.dataset.done === '1') k.classList.add('done');
    if (c.dataset.parent) k.classList.add('answer');
    k.dataset.hue = hue(whose(c));
    k.append(el('span', 'small author', `${who}${c.dataset.at ? `, ${when(Date.parse(c.dataset.at) / 1000)}` : ''}`), b, a);
    return k;
  }
  // ---- Footnotes stand at the end of the page, under a short line. The marks in the text and the notes lead to each other.
  const SIGNS = {
    decimal: n => n,
    chicago: n => '*†‡§'[(n - 1) % 4].repeat(Math.ceil(n / 4)),
    lowerRoman: n => [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce(([l, o], [v, s]) => [l % v, o + s.repeat(Math.floor(l / v))], [n, ''])[1],
    upperRoman: n => SIGNS.lowerRoman(n).toUpperCase(),
    lowerLetter: n => String.fromCharCode(97 + (n - 1) % 26).repeat(Math.ceil(n / 26)),
    upperLetter: n => SIGNS.lowerLetter(n).toUpperCase(),
  };
  const footmarks = () => [...page_.querySelectorAll('.raw.seen[data-xml*="noteReference"]')];
  function feet_() {
    const box = $('p-feet'), all = footmarks(), count = { foot: 0, end: 0 };
    if (box.contains(document.activeElement)) return;
    box.hidden = !all.length;
    page_.style.paddingBottom = '';
    if (!all.length) return;
    const free = !final_ && !doc.track;
    box.replaceChildren(...all.map(c => {
      const [, k, id] = c.dataset.xml.match(/<w:(foot|end)noteReference\b[^>]*?w:id="(-?\d+)"/) || [0, 'foot', ''], n = ++count[k], own_ = /customMarkFollows="(1|true)"/.test(c.dataset.xml), sign = own_ ? '' : String((SIGNS[doc.feet?.[k]] || SIGNS.decimal)(n));
      if (c.textContent !== (sign || '†')) c.textContent = sign || '†';
      c.classList.add('foot');
      const p = el('div', 'foot-note'), b = el('button', '', sign || '†'), t = el('span', doc.feet?.italic.includes(k + id) ? 'slant' : '', c.title);
      b.type = 'button';
      b.title = 'Go to this place in the text';
      b.onclick = () => { c.scrollIntoView({ behavior: smooth(), block: 'center' }); flash_(c); };
      if (free) {
        t.contentEditable = 'plaintext-only';
        t.setAttribute('role', 'textbox');
        t.setAttribute('aria-label', `Note ${n}`);
        let first = true;
        t.oninput = () => { if (first) mark(true); first = false; const w = t.textContent.replace(/\s+/g, ' ').trim(); c.title = c.dataset.text = w; dirty = changedNow = true; saved_($('p-saved'), loose_ ? 'Not saved' : 'Saving…'); save_soon(); };
        t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); t.blur(); } };
      } else if (!final_) t.title = 'Choose Editing at the top to change a note.';
      c.onclick = () => { p.scrollIntoView({ behavior: smooth(), block: 'center' }); flash_(p); };
      p.append(b, t);
      return p;
    }));
    const y = page_.style;
    Object.assign(box.style, { width: y.width, paddingLeft: y.paddingLeft, paddingRight: y.paddingRight, fontFamily: y.fontFamily, zoom: y.zoom });
    page_.style.paddingBottom = `${box.offsetHeight + 40}px`;
    box.style.marginTop = `-${box.offsetHeight}px`;
  }
  function flash_(e) { e.classList.add('lit'); setTimeout(() => e.classList.remove('lit'), 1400); }
  // A small button next to chosen words, so that a comment is one press away.
  // Places inside the page as they are in the window. Some versions of WebKit give them as if the page were not zoomed.
  function in_window(r) {
    const z = +getComputedStyle(page_).zoom || 1, k = Math.abs(page_.getBoundingClientRect().width / page_.offsetWidth - 1) < .01 ? z : 1;
    return { left: r.left * k, right: r.right * k, top: r.top * k, bottom: r.bottom * k, height: r.height * k, width: r.width * k };
  }
  function offer_() {
    const s = getSelection(), b = $('p-say');
    if (final_ || !doc || asking || !s.rangeCount || s.isCollapsed || !page_.contains(s.anchorNode) || !s.toString().trim() || break_on()) { b.hidden = true; return; }
    const at = in_window(s.getRangeAt(0).getBoundingClientRect()), box = $('p-body').getBoundingClientRect();
    b.hidden = false;
    b.style.left = `${Math.max(8, Math.min(at.right - box.left - 20, $('p-scroll').clientWidth - b.offsetWidth - 8))}px`;
    b.style.top = `${Math.max(6, at.top - box.top - b.offsetHeight - 6)}px`;
    if (!WEB) Object.assign($('p-better').style, { top: b.style.top, left: `${parseFloat(b.style.left) - $('p-better').offsetWidth - 6}px` });
  }
  // ---- Zoom. Without a choice the page fits the window.
  let scale = +localStorage.zoom || 0, final_ = false;
  const STEPS = [.5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const fit = () => Math.max(.4, Math.min(1.5, ($('p-scroll').clientWidth - 48) / (parseFloat(page_.style.width) || 794)));
  const scaled = () => small_() ? 1 : scale || Math.min(1, fit());
  function zoom(to) {
    const box = $('p-scroll'), at = box.scrollTop / (box.scrollHeight || 1);
    if (to !== undefined) { scale = to; localStorage.zoom = to || ''; }
    // While the paper is not on the screen its room cannot be measured.
    if (!scale && !small_() && !box.clientWidth) return requestAnimationFrame(() => { if (doc && box.clientWidth) zoom(); });
    const z = scaled();
    if (page_.style.zoom !== String(z)) { page_.style.zoom = $('p-feet').style.zoom = z; if (looking_) unit_set(unit_now()); box.scrollTop = at * box.scrollHeight; }
    $('p-zoom').textContent = `${Math.round(z * 100)}%`;
  }
  const bigger = d => { const z = scaled(); zoom(d > 0 ? STEPS.find(s => s > z + .01) || 3 : STEPS.findLast(s => s < z - .01) || .5); };
  let slim_ = false;
  new ResizeObserver(() => { if (!doc || !$('p-scroll').clientWidth) return; if (small_() || slim_) { slim_ = small_(); dress(); } else if (!scale) zoom(); }).observe($('p-scroll'));
  // With two fingers the page is first only drawn larger or smaller around the pointer, which costs nothing however long the paper is.
  // It is laid out in the new size once, when the fingers rest, with the same words under the pointer.
  let pinch_ = null, gesture_ = 0;
  function pinch(k, x, y) {
    if (!doc || small_()) return;
    if (!pinch_) {
      const e = document.elementFromPoint(x, y), b = e && e !== page_ && page_.contains(e) ? block_(e) : null, r = b && in_window(b.getBoundingClientRect()), z = scaled();
      pinch_ = { z, to: z, x, y, b, part: r ? (y - r.top) / (r.height || 1) : 0, box: $('p-scroll').getBoundingClientRect(), page: in_window(page_.getBoundingClientRect()), all: ['p-lines', 'p-who', 'p-page', 'p-feet'].map(i => [$(i), in_window($(i).getBoundingClientRect())]) };
      $('p-go').hidden = $('p-say').hidden = true;
      for (const [e] of pinch_.all) Object.assign(e.style, { transformOrigin: '0 0', willChange: 'transform' });
    }
    const p = pinch_;
    p.to = Math.max(.4, Math.min(3, p.to * k));
    p.frame ||= requestAnimationFrame(() => { p.frame = 0; if (pinch_ === p) pinch_draw(); });
  }
  // Where the page will stand in the new size.
  function pinch_place() {
    const { z, to, x, y, box, page: p } = pinch_, k = to / z, s = $('p-scroll'), pad = parseFloat(getComputedStyle(s).paddingLeft), W = p.width * k, H = Math.max(p.bottom, pinch_.all[3][1].bottom) - p.top;
    const left = W + 2 * pad <= s.clientWidth ? box.left + (s.clientWidth - W) / 2 : Math.min(box.left + pad, Math.max(box.left + s.clientWidth - pad - W, x - (x - p.left) * k));
    return { k, left, top: Math.min(box.top + pad, Math.max(box.top + s.clientHeight - pad - H * k, y - (y - p.top) * k)) };
  }
  function pinch_draw() {
    const { z, to, page: p, all } = pinch_, { k, left, top } = pinch_place();
    for (const [e, r] of all) e.style.transform = `translate(${(left + (r.left - p.left) * k - r.left) / z}px,${(top + (r.top - p.top) * k - r.top) / z}px) scale(${k})`;
    $('p-zoom').textContent = `${Math.round(to * 100)}%`;
  }
  function pinch_end() {
    if (!pinch_) return;
    const p = pinch_, { k, left, top } = pinch_place(), s = $('p-scroll');
    pinch_ = null;
    cancelAnimationFrame(p.frame);
    for (const [e] of p.all) Object.assign(e.style, { transform: '', transformOrigin: '', willChange: '' });
    if (!doc) return;
    zoom(Math.round(p.to * 1000) / 1000);
    const now = in_window(page_.getBoundingClientRect()), r = p.b?.isConnected && in_window(p.b.getBoundingClientRect());
    s.scrollLeft += now.left - left;
    s.scrollTop += r ? r.top + p.part * r.height - (top + (p.y - p.page.top) * k) : now.top - top;
  }
  let resting_ = 0;
  $('p-scroll').addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); if (gesture_) return; pinch(Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) / 100), e.clientX, e.clientY); clearTimeout(resting_); resting_ = setTimeout(pinch_end, 160); }, { passive: false });
  $('p-scroll').addEventListener('gesturestart', e => { e.preventDefault(); clearTimeout(resting_); gesture_ = e.scale || 1; });
  $('p-scroll').addEventListener('gesturechange', e => { e.preventDefault(); if (!gesture_) return; pinch(e.scale / gesture_, e.clientX, e.clientY); gesture_ = e.scale; });
  $('p-scroll').addEventListener('gestureend', e => { e.preventDefault(); gesture_ = 0; pinch_end(); });
  const text_ = e => { const c = e.cloneNode(true); c.querySelectorAll('del,.raw,.num,annotation').forEach(x => x.remove()); c.querySelectorAll('br').forEach(x => x.replaceWith(' ')); return c.textContent.replace(/[\u200b\u2060]/g, ''); };
  function tidy() {
    if (!page_.children.length) page_.innerHTML = '<p><br></p>';
    for (const e of page_.querySelectorAll('[data-hint]')) e.classList.toggle('blank', (!e.textContent.trim() || e.textContent.trim() === e.dataset.lead) && !e.querySelector('img,.eq,.cite'));
    styles_();
    if (!composing) line_ends_();
    for (const c of page_.querySelectorAll('figcaption .num')) {
      const x = known_.find(x => x.own === c);
      // A new one gets its number from its place, in renumber.
      if (!x?.n) continue;
      const k = c.dataset.kind === 'table' ? 'tab' : 'fig', s = c.dataset.series ?? x.series ?? undefined, t = label_(k, x.n, s);
      if (c.textContent !== t) c.textContent = t;
    }
    const t = page_.querySelector('h1');
    doc.title = t ? text_(t).trim() : doc.title;
    $('p-title').textContent = named_(doc);
    $('p-named').setAttribute('aria-label', `Rename ${named_(doc)}`);
  }
  // WebKit leaves a line break at the end of what is typed into an empty paragraph. It is not seen, but the mark of the paragraph and a selection that starts below it are put on a line of their own.
  // With text before it, it goes. In an empty paragraph it stays, as the line would have no height, and the mark is drawn before it. The mark is part of the line and has no width: one that is placed on its own stays behind when WebKit moves the lines.
  function line_ends_(some) {
    for (const e of some || page_.querySelectorAll('p,h1,h2,h3,h4')) {
      let n = before_(null, e), tail = n?.localName === 'br', more = false;
      if (tail) {
        const b = before_(n, e);
        if (b && b.localName !== 'br') { const s = getSelection(), at = s.anchorNode === n; n.remove(); tail = false; if (at) s.collapse(e, e.childNodes.length); }
        more = !!b;
      }
      // "" is an empty paragraph, "more" one that ends with a line break of its own, "own" one that ends with a block or shows nothing: a mark would add a line there.
      const is = tail ? more ? 'more' : '' : !n || n.nodeType === 1 && n.matches('.eq.wide,.brk') || !doc?.see && (n.nodeType === 3 ? n.parentElement : n).closest('del') && !text_(e).trim() ? 'own' : null;
      if (e.getAttribute('data-tail') !== is) is === null ? e.removeAttribute('data-tail') : e.setAttribute('data-tail', is);
    }
  }
  // While typing, the lines around the cursor are set at once, so that the mark never stands below an empty line until the next pause.
  function ends_here() {
    if (composing || !page_.classList.contains('marks')) return;
    const n = getSelection().anchorNode, e = n && page_.contains(n) && (n.nodeType === 3 ? n.parentElement : n).closest('p,h1,h2,h3,h4');
    if (e) line_ends_([e.previousElementSibling, e, e.nextElementSibling].filter(x => x?.matches('p,h1,h2,h3,h4')));
  }
  // The last thing that is seen in e before n: text, a line break, or something that is not typed in, such as a citation. Parts of a Word file that show nothing do not count.
  function before_(n, e) {
    let at = n;
    while (true) {
      if (!at) at = e.lastChild; else { while (at !== e && !at.previousSibling) at = at.parentNode; if (at === e) return null; at = at.previousSibling; }
      while (at && at.nodeType === 1 && at.lastChild && at.contentEditable !== 'false') at = at.lastChild;
      if (!at) return null;
      if (at.nodeType === 1 && at.matches('.raw:not(.seen,.remark,.brk),.raw.answer')) continue;
      if (at.nodeType === 3 ? at.data.replace(/[\u200b\u2060]/g, '') : at.nodeType === 1 && (at.localName === 'br' || at.localName === 'img' || at.contentEditable === 'false')) return at;
    }
  }
  // New headings, paragraphs and captions take the styles of the journal's file.
  const style_of = e => e.dataset.ppr?.match(/<w:pStyle w:val="([^"]*)"/)?.[1] || '';
  function styles_() {
    if (!doc.map) return;
    const m = doc.map, heads = new Set([m.h1, m.h2, m.h3, m.h4].filter(Boolean)), give = (e, name) => { e.dataset.ppr = name ? `<w:pPr><w:pStyle w:val="${name}"/></w:pPr>` : '<w:pPr></w:pPr>'; e.removeAttribute('style'); WORDLOOK.dress({ querySelectorAll: q => q.startsWith('[data-ppr]') ? [e] : [] }, doc.sheet); };
    for (const e of page_.children) {
      const k = e.tagName.toLowerCase(), has = e.dataset.ppr, now_ = style_of(e);
      if (/^h[1-4]$/.test(k)) { if (m[k] !== now_ && (!has && m[k] || has && now_ === m.text || heads.has(now_))) give(e, m[k]); }
      else if (k === 'p' && (!has || heads.has(now_))) give(e, m.text);
    }
    for (const e of page_.querySelectorAll('figcaption:not([data-ppr])')) give(e, m.caption);
  }
  // The app keeps its own history, because tracked changes edit the page behind the browser's back.
  const path = (n, o) => { const p = []; for (; n && n !== page_; n = n.parentNode) p.unshift([...n.parentNode.childNodes].indexOf(n)); return n ? [p, o] : null; };
  const find = p => { let n = page_; for (const i of p[0]) n = n.childNodes[i] || n; return [n, Math.min(p[1], n.nodeType === 3 ? n.length : n.childNodes.length)]; };
  // The template of a paper comes back with undo as well.
  const SET_ = ['template', 'look', 'sheet', 'map', 'base', 'feet', 'kind'];
  const shot = () => { const s = getSelection(); if (doc.shared) pieces_here(); const list = pieces(); return { list: list || [whole()], ids: list && doc.shared ? Array.from(page_.children, e => bids.get(e)) : [], at: s.rangeCount && page_.contains(s.anchorNode) ? path(s.anchorNode, s.anchorOffset) : null, font: doc.look.font, face: !!doc.look.face, sized: SIZED_.map(k => doc.look[k]), sheet: doc.sheet, set: Object.fromEntries(SET_.map(k => [k, doc[k]])) }; };
  const SIZED_ = ['size', 'spacing', 'shift', 'even'];
  // Only the paragraphs that differ are put back.
  function restore(list) {
    const now_ = pieces();
    if (!now_) { page_.innerHTML = list.join(''); return; }
    let a = 0, b = 0;
    while (a < list.length && a < now_.length && list[a] === now_[a]) a++;
    while (b < list.length - a && b < now_.length - a && list.at(-1 - b) === now_.at(-1 - b)) b++;
    const t = document.createElement('template'), old = [...page_.children].slice(a, now_.length - b), next = page_.children[now_.length - b] || null;
    t.innerHTML = list.slice(a, list.length - b).join('');
    old.forEach(e => e.remove());
    page_.insertBefore(t.content, next);
  }
  // Typing without a pause is a new step every few seconds, so that one undo does not take back a whole page.
  let typed_since = 0;
  function mark(force) {
    if (!force && Date.now() - stamp < 900 && Date.now() - typed_since < 6000) { stamp = Date.now(); return; }
    stamp = typed_since = Date.now();
    past.push(shot());
    if (past.length > 200) past.shift();
    ahead = [];
  }
  function step(from, to) {
    if (!from.length) return;
    const mine = shot(), s = from.pop();
    to.push(mine);
    // A figure that was moved to the supplement comes back from there, and goes there again.
    if (s.sent) { mine.sent = s.sent; setTimeout(sent_back, 0, s.sent, from === past); }
    restore(s.list);
    if (s.set && (s.set.template !== doc.template || s.set.base !== doc.base)) { for (const k of SET_) if (s.set[k] === undefined) delete doc[k]; else doc[k] = s.set[k]; dress(); marks(); renew_(); }
    if (s.font !== doc.look.font || s.face !== !!doc.look.face) { Object.assign(doc.look, { font: s.font, face: s.face }); dress(); marks(); }
    if (s.sized && SIZED_.some((k, i) => s.sized[i] !== doc.look[k])) { SIZED_.forEach((k, i) => { if (s.sized[i] === undefined) delete doc.look[k]; else doc.look[k] = s.sized[i]; }); if (s.sheet) doc.sheet = s.sheet; dress(); marks(); }
    if (s.at) { const [n, o] = find(s.at); getSelection().collapse(n, o); }
    stamp = 0;
    // The numbers come back with the text.
    fresh_();
    const was_ = known_;
    known_ = NUMBERS.items(page_, facts);
    if (doc.main || BESIDE) { told_gone(was_, known_); told_back(was_, known_); told_again(was_, known_); }
    touched();
    if (side === 'changes' || side === 'outline') panel();
  }
  async function sent_back(x, back) {
    const here = doc?.id;
    try {
      if (beside_id !== x.id && await beside(x.id) === false || doc?.id !== here) return;
      const far = frame_()?.Papers;
      if (!back) return void far.receive(JSON.parse(JSON.stringify(x.piece)));
      if (!far.give_back(x.kind, x.rest)) say('The copy in the supplement was changed after the move, so it stays there.');
    } catch (e) { say(String(e), true); }
  }
  let later_ = 0;
  let sending_ = 0;
  // Saves in the next pause, and after ten seconds also when there is none.
  let unsaved_at = 0;
  function save_soon() { unsaved_at ||= Date.now(); clearTimeout(saving_); saving_ = setTimeout(save, Math.max(0, Math.min(1200, unsaved_at + 10000 - Date.now()))); }
  function touched() {
    even_soon();
    dirty = changedNow = true;
    if (!composing) bare_();
    refind_();
    saved_($('p-saved'), loose_ ? 'Not saved' : 'Saving…');
    tidy();
    if (doc.shared) { const w = wires.get(doc.shared); if (w) w.typed = Date.now(); clearTimeout(sending_); sending_ = setTimeout(() => wires.get(doc?.shared)?.flush(), 250); }
    save_soon();
    clearTimeout(later_);
    later_ = setTimeout(settle_down, 500);
  }
  // ---- Figures, tables and equations are numbered in the order in which they stand, and the text that names them follows.
  // This waits until the person stops typing, so that a caption that is being written is not taken for a finished one.
  let known_ = [], lost_ = [];
  const body_ = x => `${x.kind}|${x.rest}`;
  const NAMES_ = { fig: ['Figure', 'Fig.'], tab: ['Table', 'Table'], eq: ['Equation', 'Eq.'] };
  // The way captions are written in this paper, or by its journal.
  // `series` is empty for the figures of the paper, S for supplementary, E for Extended Data, or a name that the person made.
  function label_(kind, n, series) {
    const s = series ?? (doc.main ? 'S' : ''), forms = known_.filter(x => x.form), same = x => (x.series || '') === s || (doc.main && s === 'S' && !x.series), x = forms.find(x => x.kind === kind && same(x)) || forms.find(same);
    const gap = () => forms.length ? NUMBERS.read(forms[0].el).text.slice(forms[0].to).match(/^\s*[|.:]\s*/)?.[0] || ' ' : doc.look.family === 'Nature' ? ' | ' : '. ';
    if (NUMBERS.custom(s)) return `${s} ${n}${gap()}`;
    if (x) { const word = kind === x.kind ? x.form[1] + x.form[2] : kind === 'tab' ? 'Table' : 'Figure', t = NUMBERS.read(x.el).text.slice(x.to).match(/^\s*[|.:]\s*/)?.[0] || ' '; return `${x.form[0]}${word} ${x.form[3]}${n}${t}`; }
    const j = doc.look.family;
    if (s === 'E') return `Extended Data ${kind === 'tab' ? 'Table' : 'Fig.'} ${n}${gap()}`;
    if (s === 'S') return j === 'Nature' || /^(Supp|Ext)/i.test(forms.find(x => x.form[0])?.form[0] || '') ? `Supplementary ${kind === 'tab' ? 'Table' : 'Fig.'} ${n}${gap()}` : `${kind === 'tab' ? 'Table' : j === 'Science' ? 'Fig.' : 'Figure'} S${n}. `;
    return kind === 'tab' ? `Table ${n}${j === 'Nature' ? ' | ' : '. '}` : j === 'Nature' ? `Fig. ${n} | ` : j === 'Science' ? `Fig. ${n}. ` : `Figure ${n}. `;
  }
  // The names that people made for their own series: those in this paper, and the last ones used on this computer.
  const kept_words = () => { try { return JSON.parse(localStorage.series || '[]'); } catch { return []; } };
  function own_words() {
    const map = new Map();
    for (const c of page_.querySelectorAll('.num[data-series]')) if (NUMBERS.custom(c.dataset.series) && !map.has(c.dataset.series)) map.set(c.dataset.series, c.dataset.kind === 'table' ? 'tab' : 'fig');
    for (const [w, k] of kept_words()) if (!map.has(w)) map.set(w, k);
    if (NUMBERS.words(map)) for (const b of page_.children) { const f = facts(b); delete f.items; delete f.names; }
    return map;
  }
  // A new figure among numbers that do not simply count up gets the one after the figure before it. Those that follow without a gap move on by one.
  function seat_(cur, i, moved) {
    const used = new Set(cur.map(x => x.n)), want = (cur[i - 1]?.n || base_(NUMBERS.key(cur[i]))) + 1;
    let z = i + 1;
    if (used.has(want)) {
      while (z < cur.length && cur[z].n === want + z - i - 1) z++;
      const last = want + z - i - 1, twice = cur.some((x, j) => (j < i || j >= z) && x.n >= want && x.n <= last);
      if (!moved || z === i + 1 || twice) return NUMBERS.set(cur[i], Math.max(...used) + 1);
      for (let j = z - 1; j > i; j--) { const n = cur[j].n; moved(n, n + 1); NUMBERS.set(cur[j], n + 1); }
    }
    NUMBERS.set(cur[i], want);
  }
  // All figures of a kind, or all tables, are numbered as they stand in the paper. The places that name them follow.
  const series_row = x => x ? known_.filter(y => NUMBERS.key(y) === NUMBERS.key(x)) : [];
  const uneven = x => !final_ && series_row(x).some((y, i) => y.n !== i + 1 + base_(NUMBERS.key(y)));
  const order_entry = x => uneven(x) ? [['order_', 'Number in order', `${1 + base_(NUMBERS.key(x))} to ${series_row(x).length + base_(NUMBERS.key(x))}, and the text follows`]] : [];
  function in_order(x) {
    mark(true);
    const to = new Map(), seen = new Set(), up = base_(NUMBERS.key(x)) + 1;
    series_row(x).forEach((y, i) => {
      // Of two with the same number, the text means the first.
      if (!seen.has(y.n) && y.n !== i + up) to.set(`${NUMBERS.key(y)}|${y.n}`, i + up);
      seen.add(y.n);
      if (y.n !== i + up) NUMBERS.set(y, i + up);
    });
    tidy();
    NUMBERS.rename(page_, to, facts);
    if (doc.main || BESIDE) told_numbers(to);
    touched();
    renumber(true);
    panel();
  }
  // Extended Data is one row: what stands in a supplement goes on after what the paper itself has.
  let mains_ = [], mains_of = null;
  function base_(k) {
    const [kind, s] = k.split('|');
    if (s !== 'E' || !doc.main) return 0;
    if (BESIDE) try { mains_ = parent.Papers.doc?.id === doc.main ? parent.Papers.items() : mains_; } catch { /* the paper is being opened */ }
    return Math.max(0, ...mains_.filter(x => x.kind === kind && x.series === 'E').map(x => x.n || 0));
  }
  function know_main() {
    if (mains_of === doc.id) return;
    const id = mains_of = doc.id;
    mains_ = [];
    if (doc.main && !BESIDE) peek(doc.main).then(({ box }) => { if (doc?.id === id) mains_ = NUMBERS.items(box).map(x => ({ kind: x.kind, series: x.series, n: x.n })); }).catch(() => {});
  }
  function renumber(first) {
    know_main();
    fresh_();
    own_words();
    let now_ = NUMBERS.items(page_, facts);
    const same_ = !first && now_.length === known_.length && now_.every((x, i) => x.el === known_[i].el && x.n && x.n === known_[i].n);
    // The numbers are the same, but the words of a caption may be new. The list of names to refer to shows them.
    if (same_ && !composing) known_ = now_;
    if (same_ || composing) return marks_of();
    const missing = [], to = new Map(), keys = new Set([...now_, ...known_].map(x => `${x.kind}|${x.series ?? ''}`));
    // A caption that is just being changed by hand is left alone until it reads as one again.
    if (!first && known_.some(x => x.el.isConnected && !x.el.closest('del') && x.el.textContent.trim() && !now_.some(y => y.el === x.el))) return marks_of();
    for (const x of now_) if (x.series === null) { const l = known_.filter(y => y.kind === x.kind && y.form); x.series = !doc.main && l.some(y => !y.series) ? '' : l.find(y => !NUMBERS.custom(y.series))?.series ?? ''; }
    for (const k of keys) {
      const cur = now_.filter(x => NUMBERS.key(x) === k), was = known_.filter(x => NUMBERS.key(x) === k), old = new Map(), up = base_(k) + 1;
      // Numbers that do not simply count up were chosen by somebody and stay.
      const plain = was.every((x, i) => x.n === (was[0].n === up ? up : 1) + i);
      if (first || !plain) { cur.forEach((x, i) => { if (!x.n) seat_(cur, i, first ? null : (n, to_) => to.set(`${k}|${n}`, to_)); }); continue; }
      const free = y => !old.has(y) && !was.some(z => z.el === y.el), put = (y, x) => y && old.set(y, x);
      for (const x of was) put(cur.find(y => y.el === x.el) || cur.find(y => free(y) && body_(y) === body_(x)), x);
      // What was changed in its place, such as an equation that was edited, is still the same one: it stands between the same neighbors.
      const met = () => was.map(x => cur.findIndex(y => old.get(y) === x));
      for (let i = 0, at_ = met(); i < was.length; i++) {
        if (at_[i] >= 0) continue;
        let j = i; while (j < was.length && at_[j] < 0) j++;
        const a = i ? at_[i - 1] + 1 : 0, z = j < was.length ? at_[j] : cur.length;
        if (z - a === j - i && cur.slice(a, z).every(free)) for (let k = i; k < j; k++) put(cur[a + k - i], was[k]);
        i = j;
      }
      for (const x of was) if (![...old.values()].includes(x)) { to.set(`${k}|${x.n}`, 0); missing.push({ ...x }); }
      cur.forEach((x, i) => { const o = old.get(x); if (o && o.n !== i + up) to.set(`${k}|${o.n}`, i + up); });
      // A number typed by hand into a caption that was there before is the person's choice.
      if (cur.some(x => { const o = old.get(x); return o && x.n && x.n !== o.n; })) continue;
      cur.forEach((x, i) => { if (x.n !== i + up) NUMBERS.set(x, i + up); });
    }
    if (!first) {
      // Names of a figure that was taken out show a question mark. When it is put in again, for example further down, they get its new number.
      const nos = new Map(), gone_no = x => { const no = Math.random(); nos.set(far_key(`${NUMBERS.key(x)}|${x.n}`), no); return no; };
      if (missing.length) { const l = NUMBERS.names(page_, facts); for (const x of missing) lost_.push({ no: gone_no(x), key: `${NUMBERS.key(x)}|${x.n}`, thing: thing_.get(x.el), body: body_(x), rest: x.rest, eq: x.kind === 'eq' && `${NUMBERS.key(x)}|${x.n}`, of: known_.filter(y => NUMBERS.key(y) === NUMBERS.key(x)).length, places: l.filter(r => r.kind === x.kind && r.series === (x.series || '') && r.n === x.n && !r.gone).map(r => r.range.cloneRange()) }); }
      if (to.size) NUMBERS.rename(page_, to, facts);
      const again = [];
      fresh_();
      now_ = NUMBERS.items(page_, facts);
      for (const x of now_) {
        if (known_.some(k => k.el === x.el && NUMBERS.key(k) === NUMBERS.key(x))) continue;
        // The picture or table says which one it is, or else the words of its caption, if only one had these words.
        const o = lost_.some(l => l.thing) && thing_of(x), alike = lost_.filter(l => l.rest && l.body === body_(x));
        let i = lost_.findIndex(l => o && l.thing === o && l.body.startsWith(x.kind));
        if (i < 0 && alike.length === 1) i = lost_.indexOf(alike[0]);
        // An equation that was deleted and written anew in the same place.
        if (i < 0) i = lost_.findIndex(l => l.eq === `${NUMBERS.key(x)}|${x.n}` && l.of === now_.filter(y => NUMBERS.key(y) === NUMBERS.key(x)).length);
        if (i < 0) continue;
        for (const g of lost_[i].places) { const n = g.startContainer; if (!n.isConnected) continue; const e = (n.nodeType === 3 ? n.parentElement : n).closest('p,li,h2,h3,h4,figcaption,td'); const m = e && (fresh_(), NUMBERS.names(page_, facts)).find(r => r.el === e && !r.n && r.kind === x.kind && r.range.compareBoundaryPoints(Range.START_TO_START, g) === 0); if (m) lost_[i].key.startsWith(`${NUMBERS.key(x)}|`) ? put_name(m, x.n) : put_whole(m, x); }
        if (x.kind !== 'eq') again.push([lost_[i].no, x]);
        lost_.splice(i, 1);
      }
      if (to.size) {
        dirty = true;
        save_soon();
        // A supplement tells the paper it belongs to, and the other way round.
        if (doc.main || BESIDE) told_numbers(to, nos);
      }
      if (BESIDE) for (const [no, x] of again) parent.Papers.found_again(no, item_of_(x));
      // A figure that is new here can be one that the text has missed for longer.
      if (now_.some(x => x.kind !== 'eq' && !known_.some(k => k.el === x.el && NUMBERS.key(k) === NUMBERS.key(x)))) { mend_soon(); if (BESIDE) parent.Papers.mend_soon(); }
    }
    fresh_();
    known_ = NUMBERS.items(page_, facts);
    things_();
    tidy();
    marks_of();
  }
  // ---- Sections. In the outline a section can be moved among those of its level, with all that is in it. The numbers of sections, and the places that name them, follow.
  const heads_ = () => [...page_.children].filter(e => e.matches('h2,h3,h4'));
  // The headings that begin with a number, and that number. A year or an amount at the start is part of the words.
  const counted_ = () => { const l = heads_(), t = l.map(h => NUMBERS.read(h).text), is = NUMBERS.headed(l.map((h, i) => [h.tagName, t[i]])); return new Set(l.filter((_, i) => is[i])); };
  const typed_no = (h, set) => set.has(h) && NUMBERS.read(h).text.match(NUMBERS.HEADED);
  // The number of each heading: written in it, or set by the look of the paper.
  function section_nos(set = counted_()) {
    const out = new Map(), n = [0, 0, 0], auto = page_.classList.contains('numbered');
    for (const h of heads_()) {
      const m = typed_no(h, set), k = h.tagName[1] - 2;
      if (m) { out.set(h, m[2]); continue; }
      if (!auto || h.matches('h2.plain')) continue;
      n[k]++; n.fill(0, k + 1);
      if (n[0] || k === 0) out.set(h, n.slice(0, k + 1).join('.'));
    }
    return out;
  }
  // A heading with all that belongs to it.
  function section_of(h) {
    const out = [h];
    for (let e = h.nextElementSibling; e && !e.matches('h1,.refs') && !(e.matches('h2,h3,h4') && e.tagName <= h.tagName); e = e.nextElementSibling) out.push(e);
    return out;
  }
  // The sections of the same level under the same heading, in their order.
  function level_of(h) {
    const all = heads_(), i = all.indexOf(h), out = [h];
    for (let k = i - 1; k >= 0 && all[k].tagName >= h.tagName; k--) if (all[k].tagName === h.tagName) out.unshift(all[k]);
    for (let k = i + 1; k < all.length && all[k].tagName >= h.tagName; k++) if (all[k].tagName === h.tagName) out.push(all[k]);
    return i < 0 ? [] : out;
  }
  const SECTION = /(\b(?:sub)?sections?|\bsect?s?\.|§§?|第)\s*(?=\d)/gi, NEXT_ = /^\s*(?:,\s*(?:and\s+|or\s+)?|and\s+|or\s+|&\s*|–|-|to\s+|through\s+|[、和至])\s*(?=\d)/;
  // Gives the names of sections in the text their new numbers.
  function rename_sections(to) {
    for (const e of page_.querySelectorAll('p,li,td,figcaption,h2,h3,h4')) {
      if (e.closest('.refs') || e.querySelector('p,li') || !/sect?|§|第/i.test(e.textContent)) continue;
      const m = NUMBERS.read(e), found = [];
      for (const x of m.text.matchAll(SECTION)) {
        // The sections of another text are not ours.
        if (/(supplementary|supporting(\s+information)?|appendix|SI)\s*$/i.test(m.text.slice(0, x.index))) continue;
        const l = [], many = /s\.?\s*$|§§/i.test(x[0]);
        let i = x.index + x[0].length;
        for (;;) {
          const n = m.text.slice(i).match(/^\d+(?:\.\d+)*/)?.[0];
          if (!n || l.length && !many && !n.includes('.')) break;
          l.push([i, i + n.length, n]);
          i += n.length;
          const s = m.text.slice(i).match(NEXT_);
          if (!s) break;
          i += s[0].length;
        }
        const after = m.text.slice(l.at(-1)?.[1] ?? i);
        if (x[1] === '第' ? !/^\s*节/.test(after) : /^\s*(of|in)\s+(the\s+)?(ref|suppl|supporting|appendix|SI\b|[A-Z])/.test(after)) continue;
        found.push(...l);
      }
      for (const [a, z, n] of found.reverse()) if (to.has(n)) NUMBERS.put(NUMBERS.read(e), a, z, to.get(n));
    }
  }
  // `at` is the place among the sections of its level.
  function move_section(h, at) {
    const l = level_of(h), from = l.indexOf(h);
    if (from < 0 || final_ || at === from || at < 0 || at >= l.length) return false;
    mark(true);
    renumber();
    const set = counted_(), has = x => typed_no(x, set), old = section_nos(set), slots = l.filter(has).map(x => has(x)[2]), piece = section_of(h);
    if (at < from) l[at].before(...piece); else section_of(l[at]).at(-1).after(...piece);
    // Numbers that are written in the headings stay in their order, and take those below along.
    level_of(h).filter(has).forEach((x, i) => {
      const was = has(x)[2], now = slots[i];
      if (was !== now) for (const y of section_of(x).filter(y => y.matches('h2,h3,h4'))) { const m = has(y); if (m && (m[2] === was || m[2].startsWith(was + '.'))) NUMBERS.put(NUMBERS.read(y), m[1].length, m[1].length + m[2].length, now + m[2].slice(was.length)); }
    });
    const now = section_nos(set), to = new Map();
    // A number that two headings have says nothing.
    const twice = [...old.values()].filter((n, i, a) => a.indexOf(n) !== i);
    for (const [x, n] of old) if (now.get(x) && now.get(x) !== n && !twice.includes(n)) to.set(n, now.get(x));
    if (to.size) rename_sections(to);
    const s = getSelection(), q = document.createRange();
    q.selectNodeContents(h); q.collapse(true);
    s.removeAllRanges(); s.addRange(q); caret = q.cloneRange();
    touched(); renumber(); format(); count_();
    return true;
  }
  function outline_(box) {
    const set = counted_(), nos = section_nos(set), rows = [], can = !final_ && page_.isContentEditable;
    // A supplement is mostly figures and tables, so they stand in its outline, each where it is in the text.
    const things = new Map(doc.main ? (fresh_(), NUMBERS.items(page_, facts)).filter(x => x.kind !== 'eq' && !x.el.closest('del')).map(x => [x.el, x]) : []);
    const all_ = [...new Set([...page_.querySelectorAll('h1,h2,h3,h4'), ...things.keys()])].sort((a, b) => a.compareDocumentPosition(b) & 4 ? -1 : 1);
    for (const h of all_) {
      const x = things.get(h);
      if (x) {
        const b = el('button', 'line-to thing_'), name = x.n ? whole_name(x) : x.kind === 'tab' ? 'Table' : 'Figure';
        b.type = 'button';
        const words = el('span', 'two_'); words.append(el('span', 'no_', name), x.rest); b.append(words);
        b.title = `${name} ${x.rest}`.trim();
        b.onclick = () => { (h.closest('figure') || h).scrollIntoView({ behavior: smooth(), block: 'center' }); flash_(h); };
        rows.push([h, b]);
        box.append(b);
        continue;
      }
      const b = el('button', 'line-to ' + h.tagName.toLowerCase()), n = !typed_no(h, set) && nos.get(h);
      b.type = 'button';
      if (n) b.append(el('span', 'no_', n));
      const name_ = text_(h).trim();
      b.append(name_ || (h.tagName === 'H1' ? 'Title' : 'Empty heading'));
      if (!name_ && h.tagName !== 'H1') { b.classList.add('void_'); b.title = 'A line with a heading style and no words. Delete it in the text if it is not needed.'; }
      b.onclick = () => h.scrollIntoView({ behavior: smooth(), block: 'start' });
      rows.push([h, b]);
      box.append(b);
      const l = can && h.parentElement === page_ ? level_of(h) : [];
      if (l.length < 2) continue;
      const i = l.indexOf(h), row = x => rows.find(([y]) => y === x)?.[1];
      const go = at => { const top = box.scrollTop; if (!move_section(h, at)) return; panel(); box.scrollTop = top; const k = [...page_.querySelectorAll('h1,h2,h3,h4')].indexOf(h), c = box.querySelectorAll('.line-to:not(.thing_)')[k]; c?.focus({ preventScroll: true }); c?.scrollIntoView({ block: 'nearest' }); h.scrollIntoView({ behavior: smooth(), block: 'center' }); flash_(h); };
      b.classList.add('can_');
      b.title ||= 'Drag to move this section among those of its level';
      b.onkeydown = e => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d && e.altKey) { e.preventDefault(); go(i + d); } };
      b.oncontextmenu = e => { e.preventDefault(); menu(b, '', [...(i ? [['up', 'Move up']] : []), ...(i < l.length - 1 ? [['down', 'Move down']] : [])], '', k => go(i + (k === 'up' ? -1 : 1))); place_at($('menu'), new DOMRect(e.clientX, e.clientY, 1, 1)); };
      b.onpointerdown = e => {
        if (e.button || e.pointerType === 'touch') return;
        const y0 = e.clientY;
        let on = false, at = i, line = null, y = y0, turn = 0;
        // The rows of a section are those of all its headings.
        const in_ = x => { const s = section_of(x); return rows.filter(([y]) => s.some(z => z.contains(y))).map(r => r[1]); }, last = x => in_(x).at(-1);
        const see = () => {
          const v = box.getBoundingClientRect();
          if (y < v.top + 24) box.scrollTop -= 6; else if (y > v.bottom - 24) box.scrollTop += 6;
          const edges = [...l.map(x => row(x).getBoundingClientRect().top), last(l.at(-1)).getBoundingClientRect().bottom];
          const k = edges.reduce((m, z, j) => Math.abs(z - y) < Math.abs(edges[m] - y) ? j : m, 0);
          at = k > i ? k - 1 : k;
          line.hidden = at === i;
          line.style.top = `${edges[k] - v.top + box.scrollTop}px`;
          turn = requestAnimationFrame(see);
        };
        const move = m => {
          y = m.clientY;
          if (on || Math.abs(y - y0) < 5) return;
          on = true;
          line = el('i', 'drop_');
          box.append(line);
          for (const z of in_(h)) z.classList.add('taken_');
          document.documentElement.classList.add('moving_');
          see();
        };
        const end = ok => {
          removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', no); removeEventListener('keydown', esc, true);
          cancelAnimationFrame(turn);
          if (!on) return;
          line.remove();
          document.documentElement.classList.remove('moving_');
          box.querySelectorAll('.taken_').forEach(z => z.classList.remove('taken_'));
          // Letting go after a move is not a press on the row.
          const still = c => { c.stopPropagation(); c.preventDefault(); };
          addEventListener('click', still, { capture: true, once: true });
          setTimeout(() => removeEventListener('click', still, true));
          if (ok) go(at);
        };
        const up = () => end(true), no = () => end(false), esc = k => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); end(false); } };
        addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', no); addEventListener('keydown', esc, true);
      };
    }
    if (rows.some(([, b]) => b.classList.contains('can_'))) box.append(el('p', 'small tip_', 'Drag a section to move it among those of its level. Numbers of sections, figures and tables follow, also in the text.'));
  }
  const whole_name = x => ref_text({ ...x, series: doc.main ? series_of(x) : x.series }).replace(' ', '\u00a0');
  const put_whole = (m, x) => NUMBERS.put(NUMBERS.read(m.el), m.a, m.z, (typeof x === 'string' ? x : whole_name(x)) + (m.part || ''));
  // The supplement gives its figures other numbers. Names of one that is gone show a question mark, and their places are kept for when it has a number again.
  let away_ = [];
  function rename_far(to, nos) {
    to = theirs_(to, page_);
    const gone = [...to].filter(([, n]) => !n).map(([k]) => k);
    if (gone.length) { leave_(Object.assign(new Map(to), { nos }), page_); const l = NUMBERS.names(page_, facts); for (const k of gone) { const places = l.filter(r => !r.gone && `${r.kind}|${r.series || ''}|${r.n}` === k).map(r => r.range.cloneRange()); if (places.length && nos?.has(k)) away_.push({ no: nos.get(k), id: doc.id, places }); } }
    if (!NUMBERS.rename(page_, to, facts)) return;
    // "Figure S7" that gets a new number is written out like the other names of the paper.
    fresh_();
    if (two_ways_().length) { long_names_(); marks_of(); }
    touched();
  }
  const item_of_ = x => ({ kind: x.kind, series: series_of(x), n: x.n }), tie_ = s => s.replace(' ', '\u00a0');
  function found_again(no, x) {
    const i = away_.findIndex(x => x.no === no && x.id === doc.id);
    if (i < 0) return;
    fresh_();
    let n = 0;
    for (const g of away_[i].places) { const c = g.startContainer, e = c.isConnected && (c.nodeType === 3 ? c.parentElement : c).closest('p,li,h2,h3,h4,figcaption,td'), m = e && (fresh_(), NUMBERS.names(page_, facts)).find(r => r.el === e && !r.n && r.range.compareBoundaryPoints(Range.START_TO_START, g) === 0); if (m) { put_whole(m, tie_(ref_text(x))); fresh_(); n++; } }
    away_.splice(i, 1);
    // The words of the line may have been written anew since.
    if (!n) n = back_again(no, x, page_, doc.look);
    left_.delete(no);
    fresh_();
    if (n) { touched(); marks_of(); }
  }
  // ---- Names that lost their number some time ago. Earlier states of the paper say which number stood there, and the states of that time which figure this was: its picture, its table or its words.
  // The old number alone says nothing, as figures get new numbers. What is not certain keeps its question mark.
  const facts_in = root => root === page_ ? (fresh_(), facts) : undefined;
  const bare_text = s => s.replace(/[\u200b\u2060]/g, '').replace(/\s+/g, ' ').trim();
  function sights_(root = page_) {
    const all = NUMBERS.items(root, facts_in(root));
    return all.filter(x => x.kind !== 'eq' && x.n).map(x => { const o = thing_of(x, all, root); return { kind: x.kind, series: x.series || '', n: x.n, words: /^Describe the (figure|table)\.$/.test(bare_text(x.rest)) ? '' : bare_text(x.rest), sign: !o ? '' : o.matches('img') ? stored_(`src="${o.getAttribute('src')}"`) : bare_text(o.textContent) }; });
  }
  // A name is known by the words around it. The numbers among these can be others by now.
  function spots_of(root) {
    return NUMBERS.names(root, facts_in(root)).filter(r => !r.gone && r.kind !== 'eq').map(r => { const t = NUMBERS.read(r.el).text, flat = s => s.replace(/[\u200b\u2060]/g, '').replace(/\s+/g, ' ').replace(/\d+|\?/g, '#'), a = flat(t.slice(0, r.a)).slice(-50), z = flat(t.slice(r.z)).slice(0, 50); return { ...r, keys: [`${r.kind}<${a}>${z}`, a.length > 24 ? `${r.kind}<${a}` : '', z.length > 24 ? `${r.kind}>${z}` : ''] }; });
  }
  const only_ = l => l.length === 1 ? l[0] : null;
  const one_of = (x, l) => { const s = l.filter(y => y.kind === x.kind), w = x.words && s.filter(y => y.words === x.words) || [], p = x.sign && s.filter(y => y.sign === x.sign) || []; if (w.length > 1 || !w.length) return only_(p.filter(y => !w.length || w.includes(y))); return p.length && !p.includes(w[0]) ? null : w[0]; };
  const same_one = (x, y) => x.kind === y.kind && !!(x.words && x.words === y.words || x.sign && x.sign === y.sign);
  const shots_ = new Map();
  async function shots_of(id) {
    const out = [];
    for (const at of await invoke('versions', { id })) {
      const k = `${id}|${at}`;
      if (!shots_.has(k)) { try { const box = document.createElement('template').content.ownerDocument.createElement('div'); box.innerHTML = clean((await invoke('version_load', { id, at })).html); shots_.set(k, { at, sights: sights_(box), spots: spots_of(box).map(r => ({ kind: r.kind, series: r.series || '', n: r.n, keys: r.keys })) }); } catch { continue; } await new Promise(ok => setTimeout(ok)); }
      out.push(shots_.get(k));
    }
    return out;
  }
  async function sights_in(id) { return beside_id === id && frame_()?.Papers?.sights ? frame_().Papers.sights() : sights_((await peek(id)).box); }
  // For each name without a number: the figure it means, if all that is known says the same.
  async function trace_() {
    const lack = spots_of(page_).filter(r => !r.n), id = doc.id;
    if (!lack.length) return [];
    const mine = await shots_of(id), supps = [];
    for (const s of doc.supp || []) try { supps.push({ shots: await shots_of(s), now: await sights_in(s) }); } catch {}
    if (doc?.id !== id) return [];
    const here = [...sights_().map(x => ({ ...x, own: true })), ...supps.flatMap(s => s.now.map(x => ({ ...x, series: x.series || 'S' })))], now_spots = spots_of(page_);
    const which = (p, shot) => {
      const own = shot.sights.filter(x => x.kind === p.kind && x.n === p.n && x.series === p.series);
      if (own.length) return only_(own);
      const is = x => x.kind === p.kind && x.n === p.n && (x.series || 'S') === p.series, hits = [];
      for (const s of supps) {
        // The states of the supplement before and after that of the paper must agree.
        const i = s.shots.findIndex(x => x.at <= shot.at), was = i < 0 ? null : s.shots[i].sights, then = i > 0 ? s.shots[i - 1].sights : s.now;
        const l = was?.filter(is) || [], m = then.filter(is);
        if (l.length > 1) return null;
        if (!l.length) { if (m.length) return null; continue; }
        if (m.length ? !(m.length === 1 && same_one(l[0], m[0])) : i <= 0 || then.some(x => same_one(l[0], x))) return null;
        hits.push(l[0]);
      }
      return only_(hits);
    };
    const out = [];
    for (const r of lack) {
      let first = null, found = null, sure = true;
      for (const shot of mine) {
        let p = null;
        for (let k = 0; k < 3 && !p; k++) if (r.keys[k] && now_spots.filter(x => x.keys[k] === r.keys[k]).length === 1) p = only_(shot.spots.filter(x => x.keys[k] === r.keys[k]));
        if (!p?.n) continue;
        first ||= p;
        const x = which(p, shot);
        if (!x) continue;
        if (!found) { if (first.n !== p.n || first.series !== p.series) { sure = false; break; } found = x; } else if (!same_one(found, x)) { sure = false; break; }
      }
      const to = sure && found && one_of(found, here);
      if (to) out.push({ r, to });
    }
    return out;
  }
  let mend_at = 0, mending = false;
  const mended_ = new Set();
  function mend_soon() { clearTimeout(mend_at); if (!WEB) mend_at = setTimeout(mend_, 1500); }
  async function mend_() {
    if (mending || !doc || loose_ || final_ || doc.shared || composing) return;
    mending = true;
    try {
      const id = doc.id, l = (await trace_()).filter(x => !mended_.has(`${id}|${x.r.keys[0]}`));
      if (doc?.id !== id || final_ || composing || !l.length) return;
      mark(true);
      let n = 0;
      for (const { r, to } of l.reverse()) {
        if (!r.el.isConnected) continue;
        const m = spots_of(page_).find(x => x.el === r.el && !x.n && x.a === r.a && x.keys[0] === r.keys[0]);
        if (!m) continue;
        mended_.add(`${id}|${r.keys[0]}`);
        (to.series || '') === (m.series || '') || doc.main && (to.series || 'S') === m.series ? put_name(m, to.n) : put_whole(m, to);
        n++;
      }
      fresh_();
      if (n) { touched(); marks_of(); say(n === 1 ? 'A reference has its number again.' : `${n} references have their numbers again.`); }
    } catch { /* an earlier state cannot be read: the question marks stay, and can be pressed */ } finally { mending = false; }
  }
  function put_name(m, n) { const r = document.createRange(), t = NUMBERS.read(m.el); const i = t.text.indexOf('?', m.a); if (i < 0) return; const g = NUMBERS.range(t, i, i + 1); r.setStart(g.startContainer, g.startOffset); g.deleteContents(); r.insertNode(document.createTextNode(String(n))); m.el.normalize(); }
  // The names in the text have a quiet color, and lead to the figure.
  let colored_ = [], coloring_ = 0;
  function marks_of() {
    if (!window.Highlight || !CSS.highlights) return;
    // Only near the window: each colored place costs time at every key.
    // A name that has a color of its own keeps it, so that it looks like the brackets around it.
    const l = final_ ? [] : NUMBERS.names(page_, facts).filter(r => { if (r.gone || own_color(r.range.startContainer)) return false; let e = r.el; while (e.parentNode && e.parentNode !== page_) e = e.parentNode; return !e.dataset.far; }), was = colored_;
    if (was.length === l.length && l.every((r, i) => r.range === was[i])) return;
    colored_ = l.map(r => r.range);
    if (l.length) CSS.highlights.set('names', new Highlight(...colored_)); else CSS.highlights.delete('names');
  }
  function find_name(x, y) {
    const c = document.caretRangeFromPoint?.(x, y);
    if (!c || !page_.contains(c.startContainer)) return null;
    return NUMBERS.names(page_, facts).find(r => !r.gone && r.range.isPointInRange(c.startContainer, c.startOffset));
  }
  // In a supplement a figure without a letter is a supplementary one.
  const series_of = x => x.series || 'S';
  const own_item = r => known_.find(x => x.kind === r.kind && (x.series || '') === r.series && x.n === r.n) || (doc.main && series_of(r) === 'S' && known_.find(x => x.kind === r.kind && x.n === r.n && series_of(x) === 'S'));
  // In the words of the text, where these say that it belongs to the supplement.
  const say_name = r => NUMBERS.custom(r.series) ? `${r.series} ${r.n || '?'}` : /^(supp|ext)/i.test(r.word || '') && r.kind !== 'eq' ? `${r.word.replace(/s(\.?)$/i, '$1').replace(/\s+/g, ' ')} ${r.n || '?'}` : `${r.series === 'E' ? 'Extended Data ' : ''}${{ fig: 'Fig.', tab: 'Table', eq: 'Eq.' }[r.kind]} ${r.kind === 'eq' ? `(${r.series}${r.n})` : (r.series === 'E' ? '' : r.series) + (r.n || '?')}`;
  function jump(x) {
    x.el.scrollIntoView({ block: 'center' });
    requestAnimationFrame(() => { const e = x.el.closest('figure') || x.el; e.scrollIntoView({ block: 'center' }); flash_(e); });
  }
  // Pressing a name offers the way to it. With the supplement beside the paper, the supplement moves at once.
  async function lead(e) {
    const b = $('p-go');
    b.hidden = true;
    if (!getSelection().isCollapsed) return;
    const r = find_name(e.clientX, e.clientY);
    if (!r) return;
    // Each name can be given another figure, and one that lost its number gets one again.
    const at = pointed_(e), list = await refs_to(r), other = list.length > (r.n ? 1 : 0) && (() => point_to(r, at, list));
    if (!r.n) return put_go(e, list.length ? 'Choose the number…' : 'This number is missing', other || null);
    const mine_ = own_item(r);
    if (!mine_ && r.series && doc.supp?.length) {
      const hit = await in_supp(r);
      if (hit && beside_id) { if (beside_id !== hit) await beside(hit); if (doc.id !== hit) front_(true); (doc.id === hit ? window : frame_())?.Papers?.leap(r.kind, r.n, r.series); return other && put_go(e, 'Refer to another…', other); }
      if (hit) return put_go(e, `Open ${say_name(r)} beside`, async () => { await beside(hit); (doc.id === hit ? window : frame_())?.Papers?.leap(r.kind, r.n, r.series); }, other);
    }
    if (mine_) return put_go(e, `Go to ${say_name(r)}`, () => jump(mine_), other);
    put_go(e, r.series === 'S' && !doc.supp?.length ? 'Add the supplement…' : `${say_name(r)} is not in ${r.series === 'S' ? 'the supplement' : r.series && doc.supp?.length ? 'this paper or its supplement' : 'this paper'}`, r.series === 'S' && !doc.supp?.length ? () => $('p-supp').click() : null, other);
  }
  // All that a name can stand for. Those of the same series come first, then the others, each by number.
  async function refs_to(r) {
    const own = known_.filter(x => x.kind === r.kind && x.n), id = x => `${doc.main ? series_of(x) : x.series || ''}|${x.n}`, far = (await supp_items()).filter(x => x.kind === r.kind && !own.some(y => id(y) === id(x)));
    const rank = x => r.n ? 0 : same_row(x, r) ? 0 : 1, at = x => ['', 'E', 'S'].indexOf(x.series || '') + 1 || 9;
    return [...own, ...far].sort((x, y) => rank(x) - rank(y) || at(x) - at(y) || (x.series || '').localeCompare(y.series || '') || x.n - y.n);
  }
  const same_row = (x, r) => (x.series || '') === (r.series || '') || !!doc.main && series_of(x) === r.series;
  function point_to(r, at, l) {
    const now_ = r.n ? l.findIndex(x => x.n === r.n && same_row(x, r)) : -1;
    menu(at, 'Refer to', l.flatMap((x, i) => [...(i && (l[i - 1].series || '') !== (x.series || '') ? [null] : []), [String(i), ref_text(x), short_rest(x)]]), now_ < 0 ? '' : String(now_), i => {
      const x = l[+i], m = +i !== now_ && r.el.isConnected && (fresh_(), NUMBERS.names(page_, facts)).find(x => x.el === r.el && x.n === r.n && x.a === r.a);
      if (!m) return;
      mark(true);
      // In the same row only the number changes, so that "Figs. 1 and 2" stays one name.
      if (same_row(x, r)) NUMBERS.put(NUMBERS.read(m.el), m.from, m.to, String(x.n));
      else { const to = tie_(ref_text(x)); hold_names(y => y.el === m.el && y.a === m.a); give_names(to); }
      fresh_();
      touched();
      renumber();
      marks_of();
    });
  }
  function put_go(e, text, f, other) {
    const b = $('p-go'), more = $('p-swap'), box = $('p-body').getBoundingClientRect();
    b.textContent = text;
    b.disabled = !f;
    b.onclick = () => { b.hidden = true; f(); };
    b.hidden = false;
    b.style.left = `${Math.max(8, Math.min(e.clientX - box.left - 20, $('p-scroll').offsetLeft + $('p-scroll').clientWidth - b.offsetWidth - 8))}px`;
    b.style.top = more.style.top = `${e.clientY - box.top + 14}px`;
    more.hidden = !other;
    if (!other) return;
    more.onclick = () => { b.hidden = true; other(); };
    const edge = $('p-scroll').offsetLeft + $('p-scroll').clientWidth - 8;
    b.style.left = `${Math.max(8, Math.min(parseFloat(b.style.left), edge - b.offsetWidth - more.offsetWidth - 6))}px`;
    more.style.left = `${parseFloat(b.style.left) + b.offsetWidth + 6}px`;
  }
  // ---- Naming a figure, table or equation in the text
  // The name of an item as this paper writes it.
  // `root` and `look` are those of the main paper, when a supplement writes into it: the paper names things its own way.
  function ref_text(x, root = page_, look = doc.look) {
    if (NUMBERS.custom(x.series)) return `${x.series} ${x.n}`;
    const used = NUMBERS.names(root, root === page_ ? facts : undefined).filter(r => !r.gone && !NUMBERS.custom(r.series)), k = x.kind;
    // In a supplement the captions show how it is written, as long as nothing in the text does.
    const seen_ = root === page_ && doc.main && known_.find(y => y.kind === k && y.n && k !== 'eq' && /^\s*supp/i.test(y.el.textContent)), caps = seen_ && seen_.el.textContent.match(/(fig(?:ure)?s?|table?s?)\.?/i)?.[0];
    const w = ((x.series === 'S' && used.find(r => r.kind === k && /^supp/i.test(r.word)) || used.find(r => r.kind === k))?.word || caps)?.replace(/s\.?$/, m => m.length > 1 ? '.' : '').trim().replace(/^(Supplementary|Extended\s+Data)\s+/i, '') || NAMES_[k][/Nature|Science|Copernicus/.test(look.family || '') || k === 'eq' ? 1 : 0];
    if (k === 'eq') return `${w} (${x.series}${x.n})`;
    if (x.series === 'E') return `Extended Data ${w} ${x.n}`;
    if (x.series === 'S' && (look.family === 'Nature' || seen_ || used.some(r => /^Supp/i.test(r.word)))) return `Supplementary ${w} ${x.n}`;
    return `${w} ${x.series || ''}${x.n}`;
  }
  // "Figure S7" beside "Supplementary Fig. 1" in one paper. The short ones get the long form, as soon as both are there.
  const say_short_ = r => `${r.word.trim()} S${r.n}`;
  function two_ways_(root = page_, look = doc.look) {
    const l = NUMBERS.names(root, facts_in(root)).filter(r => !r.gone && r.kind !== 'eq' && r.series === 'S'), long = r => /^supp/i.test(r.word);
    return l.some(long) ? l.filter(r => r.n && !long(r) && /^supp/i.test(ref_text(r, root, look))) : [];
  }
  function one_way_() {
    if (!two_ways_().length) return;
    mark(true);
    long_names_();
    fresh_(); touched(); marks_of(); panel();
  }
  const many_ = w => /\.$/.test(w) ? w.slice(0, -1) + 's.' : /[a-z]$/i.test(w) ? w + 's' : w;
  function long_names_(root = page_, look = doc.look) {
    // "Figures S4–S5" and "Figs. S1 and S3" stay one name for several: "Supplementary Figs. 4–5".
    const by = new Map();
    for (const r of two_ways_(root, look)) by.set(r.el, [...(by.get(r.el) || []), r]);
    for (const [e, all] of by) {
      all.sort((a, b) => a.a - b.a);
      const text = NUMBERS.read(e).text, runs = [];
      for (const r of all) { const q = runs.at(-1)?.at(-1); if (q && r.word === q.word && r.a - q.z < 8 && /^[\s,&–-]*(and\s+|to\s+)?$/.test(text.slice(q.z, r.a)) && !/fig|tab/i.test(text.slice(r.a, r.from))) runs.at(-1).push(r); else runs.push([r]); }
      for (const g of runs.reverse()) {
        if (g.length < 2) continue;
        const one = ref_text(g[0], root, look), word = one.replace(/\s*\S+$/, '');
        for (const r of g.slice(1).reverse()) NUMBERS.put(NUMBERS.read(e), r.a, r.z, r.n + r.part);
        NUMBERS.put(NUMBERS.read(e), g[0].a, g[0].z, `${many_(word)}\u00a0${g[0].n}${g[0].part}`);
      }
      if (root !== page_ && runs.some(g => g.length > 1)) root.innerHTML = root.innerHTML;
    }
    if (root === page_) fresh_();
    const l = two_ways_(root, look);
    for (const x of new Map(l.map(r => [`${r.kind}|${r.n}`, item_of_(r)])).values()) { const to = tie_(ref_text(x, root, look)); hold_names(r => r.kind === x.kind && r.n === x.n && r.series === 'S' && !/^supp/i.test(r.word), root, facts_in(root), '\uE0FF'); give_names(to, root, '\uE0FF'); if (root !== page_) root.innerHTML = root.innerHTML; }
  }
  // Several at once: "equations (1)–(3)", "Figs. 1, 2 and 5". Those of other series follow with their own name.
  function refs_text(l) {
    if (l.length === 1) return ref_text(l[0]);
    const by = new Map();
    for (const x of l) by.set(x.series || '', [...(by.get(x.series || '') || []), x]);
    return [...by.values()].map(g => {
      g.sort((a, b) => a.n - b.n);
      if (g.length === 1) return ref_text(g[0]);
      const one = ref_text(g[0]), tail = one.match(/\S+$/)[0], word = one.slice(0, -tail.length).trim(), no = n => tail.replace(/\d+/, n), parts = [];
      for (let i = 0; i < g.length; i++) { let j = i; while (g[j + 1]?.n === g[j].n + 1) j++; if (j - i > 1) parts.push(`${no(g[i].n)}–${no(g[j].n)}`); else for (let k = i; k <= j; k++) parts.push(no(g[k].n)); i = j; }
      return `${many_(word)} ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}`;
    }).join(' and ');
  }
  const tied_ = s => s.replace(/ (?=\(?S?\d+\)?(?:[–,]|$| and))/, '\u00a0');
  const short_rest = x => { const t = x.rest.replace(/\s+/g, ' ').trim(); return t.length > 46 ? t.slice(0, 45) + '…' : t; };
  const pointed_ = e => ({ getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY, 1, 1), closest: () => null, focus: () => page_.focus({ preventScroll: true }), dataset: {} });
  // First what it is, then which one.
  async function name_menu() {
    renumber();
    const own = known_.filter(x => x.n), far = await supp_items(), id = x => `${x.kind}|${x.series || ''}|${x.n}`;
    if (!own.length && !far.length) return say('Add a figure, table or equation first. It can then be named in the text.');
    const all = [...own, ...far.filter(x => !own.some(y => id(y) === id(x)))], of = k => all.filter(x => x.kind === k);
    const kinds = [['fig', 'Figure', 'figures'], ['tab', 'Table', 'tables'], ['eq', 'Equation', 'equations']].filter(([k]) => of(k).length);
    const which = k => {
      const order = [...new Set(['', 'E', 'S', ...of(k).map(x => x.series || '')])], list = [];
      for (const s of order) { const l = of(k).filter(x => (x.series || '') === s).sort((a, b) => a.n - b.n); if (l.length) list.push(...(list.length ? [null] : []), ...l); }
      menu($('p-insert'), `Which ${kinds.find(x => x[0] === k)[1].toLowerCase()}?`, list.map((x, i) => x && [String(i), ref_text(x), short_rest(x)]), '', i => put_refs([list[+i]]));
      several_(list.filter(Boolean));
    };
    const put_refs = l => {
        to_spot();
        back_();
        mark(true);
        // A space goes in where the name would stick to the words around it.
        const r = caret?.cloneRange(), b = blockAt(), side_ = end => { const q = document.createRange(); q.selectNodeContents(b); end ? q.setStart(r.endContainer, r.endOffset) : q.setEnd(r.startContainer, r.startOffset); return q.toString().replace(/[\u200b\u2060]/g, ''); };
        const t = (r && /[^\s([{\u2013/-]$/.test(side_()) ? ' ' : '') + tied_(refs_text(l)) + (r && /^[\p{L}\d]/u.test(side_(true)) ? ' ' : '');
        if (doc.track) { cut_(); typed_(t); } else place_(safe(t));
        touched();
        renumber();
    };
    // A press ticks a line, so that several can be named in one place. Two presses, or Enter, name that one at once.
    const several_ = all => {
      const box = $('menu'), rows = [...box.querySelectorAll('button')], on = new Set();
      if (rows.length < 2) return;
      const foot = el('div', 'refs_'), go = el('button', 'go_');
      go.type = 'button';
      go.onclick = () => { box.hidePopover(); put_refs(all.filter(x => on.has(x))); };
      go.textContent = 'Insert';
      go.disabled = true;
      foot.append(go);
      rows.forEach((b, i) => {
        const t = el('i', 'check_'), one = b.onclick, flip = () => { on.has(all[i]) ? on.delete(all[i]) : on.add(all[i]); b.setAttribute('aria-checked', on.has(all[i])); go.disabled = !on.size; go.textContent = on.size ? `Insert ${refs_text(all.filter(x => on.has(x)))}` : 'Insert'; };
        b.setAttribute('role', 'menuitemcheckbox');
        b.prepend(t);
        b.onclick = flip;
        b.ondblclick = one;
        b.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); flip(); } else if (e.key === 'Enter') { e.preventDefault(); on.size ? go.click() : one(); } });
      });
      box.append(foot);
      place_at(box, $('p-insert'));
    };
    if (kinds.length === 1) return which(kinds[0][0]);
    menu($('p-insert'), 'Refer to', kinds.map(([k, one, many]) => [k, `${one}…`, `${of(k).length} ${of(k).length === 1 ? one.toLowerCase() : many}`]), '', k => setTimeout(which, 0, k));
  }
  // ---- Which series a figure or table belongs to: the paper's own, Extended Data, the supplement, or one with a name of the person's own.
  // The figure or table of a number that Scholia made, or of a caption whose number is written in its text, as in files from Word.
  const captioned_ = e => known_.find(x => x.own === e || !x.own && x.el === e && x.kind !== 'eq');
  function series_menu(from, kind, num, pick) {
    const it = num && captioned_(num), first = doc.main ? 'S' : '', now_ = num ? (num.dataset.series ?? it?.series) || first : null;
    const own = [...own_words()].filter(([, k]) => k === kind).map(([w]) => w);
    // Each kind is shown with the name that the next one would get.
    const line = s => { const n = known_.filter(x => x.kind === kind && (!it || x !== it) && (doc.main ? series_of(x) === s : (x.series || '') === s)).length + base_(`${kind}|${s}`); return label_(kind, n + 1, s).replace(/\s*[|.:]?\s*$/, ''); };
    const name = s => ({ '': 'Main text', E: 'Extended Data', S: 'Supplementary' })[s] || s;
    menu(from, kind === 'tab' ? 'Kind of table' : 'Kind of figure', [...[...new Set([first, 'E', 'S'])].map(s => ['=' + s, name(s), line(s)]), ...own.map(s => ['=' + s, s, line(s)]), null, ['+', 'Another name…', kind === 'tab' ? 'Such as Appendix Table' : 'Such as Scheme or Appendix Fig.'], ...(num && may_move(item_at(num)) ? [['>', 'Move to the supplement', 'The text follows with its new number']] : []), ...(num ? order_entry(it) : [])], now_ === null ? '' : '=' + now_, k => k === 'order_' ? setTimeout(in_order, 0, captioned_(num)) : k === '>' ? setTimeout(to_supp, 0, num) : k === '+' ? setTimeout(own_name, 0, kind, pick) : setTimeout(pick, 0, k.slice(1)));
  }
  function own_name(kind, pick) {
    const d = $('seried'), i = $('y-name'), read = () => i.value.replace(/\s+/g, ' ').replace(/\s*\d+\s*[.:|]?$/, '').trim();
    i.value = '';
    i.placeholder = kind === 'tab' ? 'Appendix Table' : 'Scheme';
    const show_ = () => {
      const w = read(), taken = own_words().get(w);
      const bad = /["<>|\\]/.test(w) ? 'Use letters, spaces and points.' : taken && taken !== kind ? `This name is already used for ${taken === 'tab' ? 'tables' : 'figures'}.` : '';
      $('y-try').textContent = bad || `${w || i.placeholder} 1, ${w || i.placeholder} 2 and so on. The text can refer to them in the same way.`;
      $('y-yes').disabled = !w || !!bad;
    };
    i.oninput = show_;
    show_();
    $('y-no').onclick = () => d.close();
    $('y-form').onsubmit = e => {
      e.preventDefault();
      const w = read();
      if ($('y-yes').disabled) return;
      d.close();
      // The usual names are the usual series.
      const m = w.match(/^(Supplementary |Extended Data )?(Fig\.?|Figure|Table)$/i);
      if (m) return pick(/^s/i.test(m[1] || '') ? 'S' : m[1] ? 'E' : doc.main ? 'S' : '');
      localStorage.series = JSON.stringify([[w, kind], ...kept_words().filter(([x]) => x !== w)].slice(0, 5));
      pick(w);
    };
    d.showModal();
    i.focus();
  }
  // While a figure changes its name, the places in the text that name it hold a sign. The next one of a list, as in "Figs. 3 and 4", gets a name of its own.
  const HOLD = '\uE001';
  function hold_names(is, root = page_, of = facts, sign = HOLD) {
    const by = new Map();
    for (const r of NUMBERS.names(root, of)) if (!r.gone) by.set(r.el, [...(by.get(r.el) || []), r]);
    let n = 0;
    for (const [e, l] of by) {
      l.sort((a, b) => a.a - b.a);
      const hit = l.map(is), next = (i, j) => l[j] && l[j].word === l[i].word && l[j].a - l[i].z < 8 && !/fig|tab|eq/i.test(NUMBERS.read(e).text.slice(l[j].a, l[j].from));
      if (!hit.includes(true)) continue;
      n++;
      // "Figs. 1 and 2" without the second one is "Fig. 1".
      const one = s => s.replace(/(fig|figure|table|equation|eq)s(\.?)/i, '$1$2');
      for (let i = l.length - 1; i >= 0; i--) {
        if (!hit[i] && hit[i + 1] && next(i, i + 1) && !(i && next(i - 1, i)) && l[i].from > l[i].a) { let j = i + 1, more = false; for (; next(j - 1, j); j++) more ||= !hit[j]; if (!more || hit[i + 1]) { const t = NUMBERS.read(e).text.slice(l[i].a, l[i].from); if (one(t) !== t) NUMBERS.put(NUMBERS.read(e), l[i].a, l[i].from, one(t)); } }
        if (hit[i]) NUMBERS.put(NUMBERS.read(e), l[i].a, l[i].z, sign + l[i].part);
        else if (i && hit[i - 1] && next(i - 1, i)) { const t = NUMBERS.read(e).text.slice(l[i].a, l[i].z); NUMBERS.put(NUMBERS.read(e), l[i].a, l[i].z, `${l[i + 1] && !hit[i + 1] && next(i, i + 1) ? l[i].word : one(l[i].word)}\u00a0${t}`); }
      }
    }
    return n;
  }
  function give_names(t, root = page_, sign = HOLD) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) if (n.data.includes(sign)) n.data = n.data.replaceAll(sign, t);
  }
  // A number that is written in the text of a caption, under the pointer.
  function label_at(e) {
    const c = e.target.closest?.('p,h2,h3,h4,figcaption'), x = c && !final_ && captioned_(c);
    if (!x || x.own || !x.to || c.closest('del')) return null;
    const r = NUMBERS.range(NUMBERS.read(c), 0, x.to);
    return [...r.getClientRects()].map(in_window).some(q => e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top && e.clientY <= q.bottom) ? { c, x, r } : null;
  }
  // A press on it offers the other kinds.
  function typed_label(e) {
    const l = e.detail === 1 && getSelection().isCollapsed && label_at(e);
    if (!l) return false;
    const at = { getBoundingClientRect: () => in_window(l.r.getBoundingClientRect()), closest: () => null, focus: () => page_.focus({ preventScroll: true }), dataset: {} };
    series_menu(at, l.x.kind, l.c, s => change_series(l.c, s));
    return true;
  }
  // A figure moves to another series. The places in the text that name it follow.
  function change_series(num, s) {
    const x = captioned_(num);
    if (x && !x.own && (x.series || (doc.main ? 'S' : '')) === s) return;
    mark(true);
    const far = x?.n && (doc.main || BESIDE) ? { kind: x.kind, series: series_of(x), n: x.n } : null;
    if (x) hold_names(r => r.kind === x.kind && r.n === x.n && own_item(r) === x);
    if (far) told_kind(far);
    if (x && !x.own) {
      // Only the name changes. What stands after the number, and the look of it all, stay.
      const was = NUMBERS.read(num).text, a = was.length - was.trimStart().length;
      NUMBERS.put(NUMBERS.read(num), a, x.to, label_(x.kind, 0, s).replace(/\s*[|.:]?\s*$/, ''));
      if (NUMBERS.custom(s)) own_words();
      fresh_();
    } else { num.dataset.series = s; num.textContent = ''; }
    renumber();
    const y = captioned_(num);
    give_names(y ? ref_text(y).replace(' ', '\u00a0') : '?');
    if (far) told_kind(null, y && item_of_(y));
    touched();
    renumber();
  }
  // ---- Supplements: documents of their own that belong to a paper. One can be open beside it.
  const BESIDE = new URLSearchParams(location.search).has('beside');
  let beside_id = null;
  const asides_ = new Map(), frame_ = () => $('p-beside').contentWindow;
  async function peek(id) {
    const d = newest_(await invoke('paper_load', { kind: 'papers', id })), box = document.createElement('div');
    box.innerHTML = clean(d.html);
    return { d, box };
  }
  async function items_of(id) {
    if (beside_id === id && frame_()?.Papers?.items) return frame_().Papers.items();
    if (!asides_.has(id)) try { asides_.set(id, NUMBERS.items((await peek(id)).box).map(x => ({ kind: x.kind, series: x.series, n: x.n, rest: x.rest }))); } catch { asides_.set(id, []); }
    return asides_.get(id);
  }
  const supp_items = async () => (await Promise.all((doc.supp || []).map(items_of))).flat().filter(x => x.n && x.kind !== 'eq' || x.series === 'S').map(x => ({ ...x, series: series_of(x) }));
  async function in_supp(r) { for (const id of doc.supp || []) if ((await items_of(id)).some(x => x.kind === r.kind && x.n === r.n && series_of(x) === series_of(r))) return id; return null; }
  // New numbers in a supplement also change the text of the paper, whether that is open or not.
  let moved_ = [];
  const far_key = k => k.replace(/^(\w+)\|S?\|/, '$1|S|');
  function told_numbers(to, nos) {
    const far = new Map([...to].map(([k, n]) => [far_key(k), n]));
    if (BESIDE) parent.Papers.rename(far, nos); else moved_.push(Object.assign(far, { nos }));
  }
  // A figure of the supplement gets another kind. Its names in the paper are held while the numbers change, and then get the new one.
  // What the paper itself has under a name does not belong to the supplement: these names stay as they are.
  const owned_ = root => new Set((root === page_ ? NUMBERS.items(page_, facts) : NUMBERS.items(root)).filter(x => x.n).map(x => `${NUMBERS.key(x)}|${x.n}`));
  const theirs_ = (to, root) => { const own = owned_(root); return new Map([...to].filter(([k]) => !own.has(k))); };
  const of_supp = (x, root) => { const own = owned_(root).has(`${x.kind}|${x.series}|${x.n}`); return r => !own && r.kind === x.kind && r.n === x.n && r.series === x.series; };
  const told_kind = (x, y) => { const f = (root, look) => x ? hold_names(of_supp(x, root), root, undefined) : (give_names(y ? tie_(ref_text(y, root, look)) : '?', root), 0); if (BESIDE) parent.Papers.kind_of(x, y); else moved_.push(f); };
  // Undo in a supplement takes the names in the paper back too.
  const same_as = (x, l) => l.find(y => y.kind === x.kind && y.rest === x.rest);
  function told_gone(was, now_) {
    const to = new Map(), nos = new Map();
    for (const x of was) if (x.n && x.kind !== 'eq' && x.rest && !same_as(x, now_)) { const k = `${NUMBERS.key(x)}|${x.n}`, no = Math.random(); to.set(k, 0); nos.set(far_key(k), no); lost_.push({ no, key: k, body: body_(x), rest: x.rest, eq: false, places: [] }); }
    if (to.size) told_numbers(to, nos);
  }
  function told_again(was, now_) {
    for (const x of now_) {
      if (!x.n || x.kind === 'eq' || !x.rest || same_as(x, was)) continue;
      const l = lost_.filter(l => l.body === body_(x));
      if (l.length !== 1) continue;
      lost_.splice(lost_.indexOf(l[0]), 1);
      if (BESIDE) parent.Papers.found_again(l[0].no, item_of_(x)); else moved_.push((root, look) => back_again(l[0].no, item_of_(x), root, look));
    }
  }
  // The paper is not open: the places that lost a number are kept with the words around them.
  const masked_ = e => NUMBERS.read(e).text.replace(/[\u200b\u2060]/g, '').replace(/\s+/g, ' ').replace(/[\d?]+/g, '#');
  const left_ = new Map();
  function leave_(far, root) {
    if (!far.nos) return;
    const all = NUMBERS.names(root, facts_in(root));
    for (const [k, n] of far) if (!n && far.nos.has(k)) left_.set(far.nos.get(k), all.filter(r => `${r.kind}|${r.series || ''}|${r.n}` === k).map(r => ({ text: masked_(r.el), i: all.filter(y => y.el === r.el).indexOf(r) })));
  }
  function back_again(no, x, root, look) {
    const l = left_.get(no) || [], all = NUMBERS.names(root, facts_in(root)), hit = [];
    left_.delete(no);
    for (const p of l) { const es = [...new Set(all.map(r => r.el))].filter(e => masked_(e) === p.text), r = es.length === 1 && all.filter(y => y.el === es[0])[p.i]; if (r && !r.n && r.kind === x.kind) hit.push(r); }
    if (!hit.length) return 0;
    const n = hold_names(r => hit.some(h => h.el === r.el && h.a === r.a), root, facts_in(root));
    give_names(tie_(ref_text(x, root, look)), root);
    return n;
  }
  function told_back(was, now_) {
    const l = [];
    for (const x of was) { const same = now_.filter(y => x.rest && y.kind === x.kind && y.rest === x.rest); if (x.n && x.kind !== 'eq' && same.length === 1 && (same[0].n !== x.n || series_of(same[0]) !== series_of(x))) l.push({ kind: x.kind, series: series_of(x), n: x.n, to: item_of_(same[0]) }); }
    if (!l.length) return;
    if (BESIDE) parent.Papers.names_back(l); else moved_.push((root, look) => back_names(l, root, undefined, look));
  }
  function back_names(l, root, of, look) {
    let n = 0;
    const sign = i => String.fromCharCode(0xE010 + i);
    l.forEach((x, i) => { n += hold_names(of_supp(x, root), root, of, sign(i)); if (root === page_) fresh_(); else root.innerHTML = root.innerHTML; });
    l.forEach((x, i) => give_names(tie_(ref_text(x.to, root, look)), root, sign(i)));
    return n;
  }
  function names_back(l) { mark(true); if (back_names(l, page_, facts)) { fresh_(); touched(); marks_of(); } else past.pop(); }
  function kind_of(x, y) {
    if (x) { mark(true); hold_names(of_supp(x, page_)); fresh_(); }
    else { give_names(y ? tie_(ref_text(y)) : '?'); fresh_(); touched(); marks_of(); }
  }
  // `n` is how many of them stand in what was just saved.
  async function pass_on(n = moved_.length) {
    const l = moved_.splice(0, n), id = doc.main;
    if (!l.length) return;
    try { const { d, box } = await peek(id); let n = 0; for (const to of l) { if (typeof to !== 'function') leave_(Object.assign(theirs_(to, box), { nos: to.nos }), box); const k = typeof to === 'function' ? to(box, d.look) : NUMBERS.rename(box, theirs_(to, box)); n += k; box.innerHTML = box.innerHTML; if (k && typeof to !== 'function') long_names_(box, d.look); } if (n) { d.html = box.innerHTML; d.changed = now(); await put_paper(d); } } catch (e) { say(`The numbers in the main paper could not be changed. ${e}`, true); }
  }
  async function bind_(id) {
    if (id === doc.id) return;
    const { d } = await peek(id);
    if (d.main && d.main !== doc.id) return say('This document is already the supplement of another paper.', true);
    d.main = doc.id;
    await put_paper(d);
    if (doc.shared && !shares.get(doc.shared)?.one && !d.shared && d.folder === doc.folder) await hold_(d, shares.get(doc.shared));
    doc.supp = [...new Set([...(doc.supp || []), id])];
    asides_.delete(id);
    dirty = true;
    await save();
    await lists();
  }
  async function add_supp(files) {
    let last = null;
    for (const f of files) {
      const data = await read64(f), id = await id_of(data);
      if (!list.some(p => p.id === id)) { const d = await imported({ name: f.name, data }); await invoke('paper_save', { kind: 'papers', doc: { id, changed: now(), track: false, folder: doc.folder, ...d } }); await lists(); }
      await bind_(id);
      last = id;
    }
    if (last) beside(last);
  }
  // The journal's own file for supplements, where there is one.
  async function own_supp() { const t = TEMPLATES.find(t => t.supp && t.family === doc.look.family); if (!t || WEB) return {}; try { return { ...await official(t), title: 'Supplementary materials' }; } catch (e) { say(String(e), true); return {}; } }
  function supp_menu() {
    if (loose_) return say('Save this document first. Then it can have a supplement.');
    const l = (doc.supp || []).map(id => list.find(p => p.id === id)).filter(Boolean);
    menu($('p-supp'), 'Supplementary materials', [...l.map(p => ['o:' + p.id, named_(p), beside_id === p.id ? 'Open beside the paper' : 'Press to open it beside the paper']), ...(l.length ? [null] : []), ['word', 'Add Word documents…'], ['new', 'New supplement'], ['pick', 'Add from Papers…'], ...(beside_id ? [null, ['close', 'Close the supplement']] : []), ...(l.length ? [['off', 'Take one off this paper…']] : [])], '', async k => {
      try {
        if (k.startsWith('o:')) return beside(k.slice(2));
        if (k === 'word') return choose_word('supp');
        if (k === 'close') return beside(null);
        if (k === 'new') return beside(await new_supp());
        if (k === 'pick') { const free = list.filter(p => p.id !== doc.id && !(doc.supp || []).includes(p.id)); if (!free.length) return say('There is no other document in Papers yet.'); return setTimeout(() => menu($('p-supp'), 'Add as a supplement', free.slice(0, 20).map(p => [p.id, named_(p) + apart(p)]), '', async id => { try { await bind_(id); beside(id); } catch (e) { say(String(e), true); } })); }
        setTimeout(() => menu($('p-supp'), 'Take off this paper', l.map(p => [p.id, named_(p), 'The document stays in Papers']), '', async id => { try { if (beside_id === id) await beside(null); const { d } = await peek(id); delete d.main; await put_paper(d); doc.supp = doc.supp.filter(x => x !== id); dirty = true; await save(); await lists(); } catch (e) { say(String(e), true); } }));
      } catch (e) { say(String(e), true); }
    });
  }
  // ---- A figure or table moves to the supplement. The text of the paper names it by its number there.
  // The blocks that belong to an item: a figure with its caption, or a caption and the picture or table beside it.
  function set_of_(x, all = known_, root = page_) {
    const f = x.el.closest('figure'), what = x.kind === 'tab' ? 'table' : 'img';
    // A caption can stand in a box of its own, with the table or picture beside it.
    if (f && (f.querySelector(what) || f.parentElement !== root)) return [f];
    let c = x.el; while (c.parentElement && c.parentElement !== root) c = c.parentElement;
    const is = e => e && !all.some(y => y !== x && e.contains(y.el)) && (e.matches(what) || e.querySelector(what)), a = c.previousElementSibling, b = c.nextElementSibling, l = x.kind === 'tab' ? [b, a] : [a, b], o = l.find(is);
    return is(c) ? [c] : o ? (o === a ? [o, c] : [c, o]) : f ? [f] : null;
  }
  // The picture or table of each caption, so that a new caption for it is known as the old one's.
  const thing_ = new WeakMap(), thing_of = (x, all, root) => x.kind === 'eq' ? null : set_of_(x, all, root)?.map(b => b.matches('img,table') ? b : b.querySelector(x.kind === 'tab' ? 'table' : 'img')).find(Boolean) || null;
  const things_ = () => { for (const x of known_) { const o = thing_of(x); if (o) thing_.set(x.el, o); } };
  const item_at = e => known_.find(x => x.kind !== 'eq' && set_of_(x)?.some(b => b.contains(e)) && !!NUMBERS.caption(x.el));
  const may_move = x => !!x && !!x.n && !BESIDE && !WEB && !loose_ && !final_ && !doc.main && !doc.shared && !!set_of_(x);
  async function new_supp() {
    const id = crypto.randomUUID();
    await invoke('paper_save', { kind: 'papers', doc: { id, kind: 'paper', refs: {}, changed: now(), track: false, template: doc.template, look: { ...doc.look, numbered: false }, folder: doc.folder, title: 'Supplementary materials', html: '<h1>Supplementary materials</h1><p><br></p>', ...(await own_supp()) } });
    await lists();
    await bind_(id);
    return id;
  }
  async function to_supp(e) {
    try {
      renumber();
      if (!may_move(item_at(e))) return;
      const here = doc.id;
      if (!beside_id) await beside(doc.supp?.[0] || await new_supp());
      const far = beside_id && frame_()?.Papers, x = item_at(e), l = x && set_of_(x);
      if (!far?.receive || !l || doc.id !== here) return say('The supplement could not be opened.', true);
      const box = el('div'), refs = {};
      box.append(...l.map(b => b.cloneNode(true)));
      box.querySelectorAll('del').forEach(d => d.remove());
      box.querySelectorAll('ins').forEach(i => i.replaceWith(...i.childNodes));
      for (const c of box.querySelectorAll('.cite')) for (const k of (c.dataset.keys || '').split(' ')) if (doc.refs?.[k]) refs[k] = doc.refs[k];
      const piece = { html: bare_html(box.innerHTML), refs, from: here }, y = far.receive(JSON.parse(JSON.stringify(piece)));
      if (!y) return say('The supplement could not take it.', true);
      mark(true);
      past.at(-1).sent = { id: beside_id, kind: y.kind, rest: y.rest, piece };
      hold_names(r => r.kind === x.kind && r.n === x.n && own_item(r) === x);
      const by = l.at(-1).nextElementSibling || l[0].previousElementSibling;
      l.forEach(b => b.remove());
      if (!page_.firstElementChild) page_.append(Object.assign(el('p'), { innerHTML: '<br>' }));
      else if (by) getSelection().collapse(by, 0);
      give_names(tied_(ref_text(y)));
      touched();
      renumber();
      panel();
      say(`Moved to the supplement as ${ref_text(y)}. The text follows.`);
    } catch (e) { say(String(e), true); }
  }
  // In the supplement: blocks from the paper go to its end, before the references.
  function receive_(piece) {
    const list = piece_(piece);
    if (!list.length) return null;
    mark(true);
    const r = page_.querySelector(':scope>.refs');
    let p = r ? r.previousElementSibling : page_.lastElementChild;
    if (r && p?.matches('h2,h3')) p = p.previousElementSibling;
    if (!p || !p.matches('p') || !empty_(p)) { const n = el('p'); n.append(el('br')); p ? p.after(n) : page_.prepend(n); p = n; }
    getSelection().collapse(p, 0);
    lay_in(list);
    as_supp_(list);
    DOCX.signs(page_);
    marks();
    touched();
    renumber();
    panel();
    const x = known_.find(x => x.kind !== 'eq' && list.some(b => b.contains(x.el))) || known_.filter(x => x.kind !== 'eq').at(-1);
    if (x) jump(x);
    return x && { kind: x.kind, series: series_of(x), n: x.n, rest: x.rest };
  }
  // The paper took its move back. The copy here goes, as long as nobody changed its words.
  function give_back_(kind, rest) {
    renumber();
    const x = known_.filter(x => x.kind === kind && x.rest === rest).at(-1), l = x && set_of_(x);
    if (!l) return false;
    mark(true);
    l.forEach(b => b.remove());
    if (!page_.firstElementChild) page_.append(Object.assign(el('p'), { innerHTML: '<br>' }));
    touched();
    renumber();
    panel();
    return true;
  }
  // A figure of the paper is a supplementary one in the supplement.
  function as_supp_(list) {
    if (!doc.main) return;
    for (const b of list) for (const e of b.matches('p,figcaption') ? [b] : b.querySelectorAll('p,figcaption')) {
      const c = NUMBERS.caption(e);
      if (!c || c.series) continue;
      if (c.own) { c.own.dataset.series = 'S'; c.own.textContent = ''; }
      else NUMBERS.put(NUMBERS.read(e), 0, c.to, label_(c.kind, c.n || 1, 'S').replace(/\s*[|.:]?\s*$/, ''));
    }
  }
  // What was cut out of the paper and put into the supplement: the places that lost their number get the new name.
  function found_(y) {
    renumber();
    const i = lost_.findIndex(l => l.rest && l.body === body_(y));
    if (i < 0) return;
    const at = lost_[i].places.filter(g => g.startContainer.isConnected);
    lost_.splice(i, 1);
    if (!at.length) return;
    hold_names(r => !r.n && r.kind === y.kind && at.some(g => r.range.compareBoundaryPoints(Range.START_TO_START, g) === 0));
    give_names(tied_(ref_text(y)));
    touched();
    renumber();
  }
  // The right half holds the same editor again, in a frame, so that the supplement can be changed too.
  async function beside(id) {
    const f = $('p-beside');
    if (beside_id === id) return;
    if (id && list.find(p => p.id === id)?.shared) { say('A shared document opens in a tab of its own.'); await openId(id); return; }
    if (beside_id) { try { if (await frame_().Papers.leave() === false) return false; } catch {} f.src = 'about:blank'; await lists(); asides_.delete(beside_id); }
    beside_id = id;
    f.hidden = $('g-beside').hidden = !id;
    $('p-body').classList.toggle('split', !!id);
    if (!scale && doc) zoom();
    $('paper').classList.toggle('split', !!id);
    front_(true);
    if (!id) return;
    level_();
    await new Promise(ok => { const t = setTimeout(ok, 8000); window.beside_ready = () => { clearTimeout(t); ok(); }; f.src = `index.html?beside=${encodeURIComponent(id)}`; });
  }
  // The right half has two tabs: the supplement, with its own tools at its foot, and the tools of the main paper, such as comments and Zotero.
  function front_(other) {
    if (BESIDE) return parent.Papers.front(true);
    const far = other && !!beside_id, n = $('p-nchanges').textContent;
    $('p-body').classList.toggle('far_', far);
    $('p-halves').hidden = !beside_id;
    $('h-supp').setAttribute('aria-pressed', String(far)); $('h-tools').setAttribute('aria-pressed', String(!far));
    $('h-supp').title = list.find(p => p.id === beside_id)?.title || '';
    $('h-n').textContent = n;
  }
  let low_at = +localStorage.low || 230;
  const LOW = 41, lows_ = () => document.documentElement.style.setProperty('--low', `${localStorage.lowshut === 'yes' ? LOW : low_at}px`);
  function low_(h, shut, told) {
    low_at = Math.max(120, Math.min($('p-body').clientHeight * .7 || 700, h));
    localStorage.low = Math.round(low_at); localStorage.lowshut = shut ? 'yes' : '';
    lows_();
    $('p-low').classList.toggle('shut_', !!shut);
    $('p-low').setAttribute('aria-label', $('p-low').title = shut ? 'Show the tools' : 'Fold the tools away');
    if (!told) try { (BESIDE ? parent : beside_id && frame_())?.Papers?.low(low_at, shut); } catch {}
  }
  // What was asked for is seen, also where the panel was folded away.
  const low_open = () => { const g = $('g-side'); if (!BESIDE && g?.classList.contains('shut')) g.fold(false); if (beside_id) { if ($('p-beside').classList.contains('shut')) $('g-beside').fold(false); front_(false); } if (BESIDE && localStorage.lowshut === 'yes') low_(low_at, false); };
  // The second paper begins beside the title of the first, so that both rows of tools stand in one line.
  function level_() {
    if (!beside_id) return;
    $('paper').classList.toggle('tight', $('p-body').clientWidth - $('p-beside').offsetWidth < 700);
    $('paper').style.setProperty('--wide', `${$('p-beside').offsetWidth}px`);
    $('paper').style.setProperty('--head', `${$('paper').querySelector('header').offsetHeight}px`);
    $('paper').style.setProperty('--up', `${$('p-body').getBoundingClientRect().top - $('paper').querySelector('header').getBoundingClientRect().top}px`);
  }
  let composing = false;
  // ---- Shared folders. Each block of a page is a piece with a name and a place; shared.js brings the pieces of all people together.
  const shares = new Map(), wires = new Map(), held = new Map(), home_ = new Map(), bids = new WeakMap(), others_ = new Map(), spot_ = new Map(), seeking_ = new Set();
  const REFS = '<div class="refs" contenteditable="false"></div>', ALIKE = ['title', 'label', 'template', 'kind', 'look', 'refs', 'sheet', 'map', 'base', 'feet', 'main', 'supp'];
  const canon = x => Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().filter(k => x[k] !== undefined).map(k => [k, canon(x[k])])) : x;
  const about_ = d => JSON.stringify(canon(Object.fromEntries(ALIKE.filter(k => d[k] !== undefined && d[k] !== null).map(k => [k, d[k]]))));
  const share_of = name => [...shares.values()].find(f => f.name === name && !f.one && !f.over);
  // What is shared: a folder, or one paper, which goes by its own name.
  const title_of = f => f.one ? named_((doc?.shared === f.id && doc) || list.find(p => p.shared === f.id) || { title: f.called || f.name }) : f.called || f.name;
  const plain_ = h => /^<div[^>]*class="refs/.test(h) ? REFS : bare_html(SHARE.even(stored_(h))).replace(/^(<[^>]*class="[^"]*?)\s?\blit\b/, '$1');
  const by_place = m => [...m].filter(([b]) => b).sort((x, y) => x[1].p < y[1].p ? -1 : x[1].p > y[1].p ? 1 : x[0] < y[0] ? -1 : 1);
  const live_ = d => !!doc && doc.id === d && !!doc.shared && page_.dataset.of === d;
  // Places that already stand in order are kept; the others get a new place between their neighbours.
  function places_(ids, p) {
    const tails = [], back = new Array(ids.length).fill(-1), at = [];
    ids.forEach((b, i) => { const x = p.get(b); if (!x) return; const key = x + ' ' + b; let lo = 0, hi = tails.length; while (lo < hi) { const m = (lo + hi) >> 1; tails[m] < key ? lo = m + 1 : hi = m; } tails[lo] = key; at[lo] = i; back[i] = lo ? at[lo - 1] : -1; });
    const keep = new Set(); for (let i = tails.length ? at[tails.length - 1] : -1; i >= 0; i = back[i]) keep.add(i);
    let last = '', next = 0;
    ids.forEach((b, i) => { if (keep.has(i)) { last = p.get(b); return; } next = i + 1; while (next < ids.length && !keep.has(next)) next++; const z = next < ids.length ? p.get(ids[next]) : null; last = SHARE.between(last, z !== null && z > last ? z : null); p.set(b, last); });
  }
  function pieces_here() {
    fresh_();
    if (loose()) for (const n of [...page_.childNodes]) if (n.nodeType !== 1) { if (!n.data?.trim()) { n.remove(); continue; } const s = getSelection(), o = s.anchorNode === n ? s.anchorOffset : -1, e = el('p'); n.replaceWith(e); e.append(n); if (o >= 0) s.collapse(n, o); }
    const kids = [...page_.children], used = new Set(), was = spot_.get(doc.id) || spot_.set(doc.id, new Map()).get(doc.id), order = [...was.keys()], at = new Map(order.map((b, i) => [b, i]));
    for (const e of kids) { const b = bids.get(e); if (b && used.has(b)) bids.delete(e); else if (b) used.add(b); }
    // A block that was drawn again, as undo does, keeps its name.
    kids.forEach((e, i) => {
      if (bids.has(e)) return;
      const a = kids[i - 1] && at.get(bids.get(kids[i - 1])), z = kids[i + 1] && at.get(bids.get(kids[i + 1]));
      let b = i === 0 ? order[0] : a !== undefined ? order[a + 1] : undefined;
      if (!b || used.has(b)) b = z !== undefined ? order[z - 1] : undefined;
      if (!b || used.has(b)) b = crypto.randomUUID().slice(0, 13);
      bids.set(e, b); used.add(b);
    });
    const ids = kids.map(e => bids.get(e)), p = new Map(ids.map(b => [b, was.get(b)]));
    places_(ids, p);
    spot_.set(doc.id, p);
    pieces();
    return new Map([['', { h: about_(doc), p: '' }], ...kids.map(e => [bids.get(e), { h: facts(e).sync ??= plain_(facts(e).html), p: p.get(bids.get(e)) }])]);
  }
  // A paper that is not on the page, as pieces.
  function pieces_of(d) {
    const t = document.createElement('template'); t.innerHTML = stored_(d.html);
    const kids = [...t.content.children], order = d.order?.length === kids.length ? d.order : kids.map(() => [crypto.randomUUID().slice(0, 13), undefined]), p = new Map(order);
    places_(order.map(o => o[0]), p);
    return new Map([['', { h: about_(d), p: '' }], ...kids.map((e, i) => [order[i][0], { h: plain_(e.outerHTML), p: p.get(order[i][0]) }])]);
  }
  const text_at = (e, n, o) => { const r = document.createRange(); r.setStart(e, 0); r.setEnd(n, o); return r.toString().length; };
  function point_at(e, i) { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n, last = null; while ((n = w.nextNode())) { if (i <= n.length) return [n, i]; i -= n.length; last = n; } return last ? [last, last.length] : [e, 0]; }
  // Undo must not take back what others wrote.
  // `b` is the name of the paragraph, `x` the paragraph as it stands now. In an older step it can have other words of the person, which stay.
  function past_(b, was, is, x, moved) {
    let before = null;
    for (const s of [...past, ...ahead]) {
      const { list, ids } = s;
      if (ids.length !== list.length) continue;
      let h = is, i = ids.indexOf(b);
      if (i < 0 && was !== null) i = list.findIndex((t, n) => t === was && !ids[n]);
      if (is === null) { if (i >= 0) { list.splice(i, 1); ids.splice(i, 1); } continue; }
      if (i >= 0) {
        if (was !== null && list[i] !== was) h = was === is ? list[i] : SHARE.merge(was, list[i], is);
        if (!moved) { list[i] = h; continue; }
        list.splice(i, 1); ids.splice(i, 1);
      } else if (was !== null) continue; // It was written here after this step.
      if (!before) { before = []; for (let q = x.previousElementSibling; q; q = q.previousElementSibling) before.push(bids.get(q)); }
      const j = before.map(q => q ? ids.indexOf(q) : -1).find(j => j >= 0) ?? -1;
      list.splice(j + 1, 0, h); ids.splice(j + 1, 0, b);
    }
  }
  function show_piece(b, is) {
    if (!b) { const o = JSON.parse(is.h); for (const k of ALIKE) if (k in o) doc[k] = o[k]; else delete doc[k]; const s = $('p-scroll').scrollTop; dress(); format(); $('p-scroll').scrollTop = s; if (doc.base) need_(doc.base); return; }
    const kids = [...page_.children], e = kids.find(e => bids.get(e) === b), was = e ? (pieces(), facts(e).html) : null, p = spot_.get(doc.id) || spot_.set(doc.id, new Map()).get(doc.id);
    if (is.h === null) {
      if (!e) return;
      const s = getSelection(), in_ = e.contains(s.anchorNode), to = e.nextElementSibling || e.previousElementSibling;
      e.remove(); p.delete(b); past_(b, was, null);
      if (in_ && to) s.collapse(...point_at(to, 0));
      return;
    }
    let x = e;
    if (!e || plain_(was) !== is.h) {
      const t = document.createElement('template');
      t.innerHTML = clean(is.h);
      DOCX.signs(t.content || t);
      x = t.content.firstElementChild || el('p');
      for (const i of x.querySelectorAll('img[src^="pic:"]')) { const id = i.getAttribute('src').slice(4); if (pics.has(id)) i.src = pics.get(id); else need_(id); }
      bids.set(x, b);
      if (e) {
        const s = getSelection(), in_ = s.rangeCount && e.contains(s.anchorNode) && e.contains(s.focusNode), a = in_ && text_at(e, s.anchorNode, s.anchorOffset), f = in_ && text_at(e, s.focusNode, s.focusOffset), old = in_ && document.createRange(), T = in_ ? (old.selectNodeContents(e), old.toString()) : '';
        e.replaceWith(x);
        if (in_) {
          const N = x.textContent; let i = 0, j = 0;
          while (i < T.length && T[i] === N[i]) i++;
          while (j < T.length - i && j < N.length - i && T.at(-1 - j) === N.at(-1 - j)) j++;
          const go_ = o => o <= i ? o : o >= T.length - j ? N.length - (T.length - o) : Math.min(o, N.length);
          s.setBaseAndExtent(...point_at(x, go_(a)), ...point_at(x, go_(f)));
        }
      }
    }
    p.set(b, is.p);
    let moved = false;
    const key = is.p + ' ' + b, after = [...page_.children].find(o => o !== x && bids.has(o) && p.get(bids.get(o)) + ' ' + bids.get(o) > key) || null;
    if (!x.isConnected || (x.nextElementSibling !== after)) { moved = true; const s = getSelection(), in_ = x.contains(s.anchorNode) && [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset]; page_.insertBefore(x, after); if (in_) s.setBaseAndExtent(...in_); }
    spot_.set(doc.id, new Map([...page_.children].filter(o => bids.has(o)).map(o => [bids.get(o), p.get(bids.get(o))])));
    if (x !== e && looking_) near_.observe(x);
    if (x !== e || moved) { pieces(); past_(b, was, facts(x).html, x, moved); }
  }
  // Pictures and Word files that the text needs, and that others have.
  async function need_(id) {
    if (seeking_.has(id) || pics.has(id)) return;
    seeking_.add(id);
    try {
      if ((await invoke('paper_load', { kind: 'files', id }).catch(() => null))?.data) return;
      for (let i = 0; i < 40; i++) {
        for (const [f, w] of wires) if (w.up) try {
          const data = await w.want(id);
          await invoke('paper_save', { kind: 'files', doc: { id, title: 'shared', changed: now(), data } });
          shares.get(f).have = [...new Set([...(shares.get(f).have || []), id])];
          return;
        } catch {}
        await new Promise(r => setTimeout(r, 2000 + i * 500));
      }
    } finally {
      seeking_.delete(id);
      const got = !pics.has(id) && (await invoke('paper_load', { kind: 'files', id }).catch(() => null))?.data;
      if (got && /^data:/.test(got)) link_(got, id);
      if (pics.has(id)) for (const i of page_.querySelectorAll(`img[src="pic:${CSS.escape(id)}"]`)) i.src = pics.get(id);
    }
  }
  async function give_(f) {
    const w = wires.get(f.id);
    if (!w?.up || w.giving || wires.get(f.id)?.full > Date.now()) return;
    w.giving = true;
    try {
      f.have ||= [];
      for (const [d, m] of held) if (home_.get(d) === f.id) {
        const need = new Set([...m.values()].flatMap(x => [...(x.h || '').matchAll(/src="pic:([\w-]+)"/g)].map(m => m[1]))), base = m.get('') && JSON.parse(m.get('').h || '{}').base;
        if (base) need.add(base);
        for (const id of need) if (!f.have.includes(id)) { const x = await invoke('paper_load', { kind: 'files', id }).catch(() => null); if (x?.data && await w.give(id, x.data)) { f.have.push(id); keep_share(f); } }
      }
    } catch (e) { if (!(wires.get(f.id)?.full > Date.now())) say(String(e), true); } finally { w.giving = false; }
  }
  // A shared paper is newest in memory, not in its file.
  function newest_(d) {
    const m = d.shared && held.get(d.id);
    if (!m?.get('')?.h) return d;
    const l = by_place(m).filter(([, x]) => x.h !== null), o = JSON.parse(m.get('').h);
    for (const k of ALIKE) if (k in o) d[k] = o[k]; else delete d[k];
    d.html = l.map(([, x]) => x.h).join(''); d.order = l.map(([b, x]) => [b, x.p]);
    return d;
  }
  // Writes a paper that is not on the page, and tells the others when it is shared.
  async function put_paper(d) {
    if (d.shared && shares.has(d.shared)) { const m = pieces_of(d); held.set(d.id, m); home_.set(d.id, d.shared); d.html = stored_(d.html); d.order = by_place(m).map(([b, x]) => [b, x.p]); }
    await invoke('paper_save', { kind: 'papers', doc: d });
    if (d.shared) wires.get(d.shared)?.flush();
  }
  // What was agreed is written down after the papers themselves, so that nothing is taken for deleted after a crash.
  const writing_ = new Map(), stale_ = new Set();
  function keep_share(f) {
    clearTimeout(writing_.get(f.id));
    writing_.set(f.id, setTimeout(async () => {
      try {
        if (doc?.shared === f.id) await save();
        const truth = wires.get(f.id)?.truth.save() || f.truth;
        for (const d of [...stale_]) if (home_.get(d) === f.id) { stale_.delete(d); await store_held(d, f); }
        f.truth = truth;
        await invoke('paper_save', { kind: 'shared', doc: { ...f, title: f.name, changed: now() } });
      } catch (e) { say(String(e), true); }
    }, 1500));
  }
  // Whoever was invited starts with their changes marked. Each person can choose another way of writing, for themselves.
  async function store_held(d, f) {
    if (live_(d)) return;
    const m = held.get(d), o = JSON.parse(m?.get('')?.h || '{}');
    if (!m?.get('')?.h) return;
    const old = await invoke('paper_load', { kind: 'papers', id: d }).catch(() => null) || { id: d, track: !f.owner }, list_ = by_place(m).filter(([, x]) => x.h !== null);
    for (const k of ALIKE) if (k in o) old[k] = o[k]; else delete old[k];
    Object.assign(old, { shared: f.id, folder: f.one ? old.folder || '' : f.name, html: list_.map(([, x]) => x.h).join(''), order: list_.map(([b, x]) => [b, x.p]), changed: now() });
    old.refs ||= {}; old.look ||= {}; old.kind ||= 'paper';
    await invoke('paper_save', { kind: 'papers', doc: old });
    if (o.base) need_(o.base);
    asides_.delete(d);
    await lists();
    if (!doc) draw(); else { nav(); strip_tabs(); }
  }
  function wire(f) {
    if (wires.has(f.id) || f.over) return;
    const w = new SHARE.Line(f, {
      name: me,
      // The server has a new address. New links and codes use it, and so does the next connection.
      home: async at => {
        const was = f.server;
        f.server = at; keep_share(f);
        if (!WEB && prefs.share?.[0] === was) await set_prefs('set_share', { server: at, code: prefs.share[1] });
      },
      papers: () => ['_', ...[...held.keys()].filter(d => home_.get(d) === f.id)],
      mine: d => {
        if (d === '_') return f.name ? new Map([['', { h: JSON.stringify({ name: f.called || f.name, ...(f.one ? { one: true } : {}) }), p: '' }]]) : null;
        if (live_(d)) return pieces_here();
        if (!held.has(d)) { held.set(d, new Map()); home_.set(d, f.id); }
        return held.get(d);
      },
      quiet: (d, b, is) => { if (d === '_' && is.h) named_share(f, JSON.parse(is.h)); },
      show: (d, b, is) => {
        if (d === '_') { if (is.h) named_share(f, JSON.parse(is.h)); return; }
        if (!b && is.h === null) return out_(d, f);
        if (live_(d)) { show_piece(b, is); held.get(d)?.set(b, is); return; }
        const m = held.get(d); is.h === null ? m.delete(b) : m.set(b, { h: is.h, p: is.p }); stale_.add(d);
      },
      shown: set => {
        if (doc && set.has(doc.id)) { tidy(); dirty = true; save_soon(); clearTimeout(later_); later_ = setTimeout(settle_down, 700); clearTimeout(w.panel); w.panel = setTimeout(() => { if (doc) { format(); panel(); feet_(); } }, 900); count_(); }
        keep_share(f);
      },
      kept: () => { keep_share(f); give_(f); shown_state(); },
      state: () => { shown_state(); if (page === 'papers' && !doc && !$('menu').matches(':popover-open')) draw(); },
      calm: () => composing ? new Promise(r => { const t = setInterval(() => { if (!composing) { clearInterval(t); r(); } }, 60); }) : null,
      here: (who, x) => { others_.set(who, { ...x, f: f.id, at: Date.now() }); who_(); },
      left: who => { others_.delete(who); who_(); },
      come: () => here_(true),
      // Somebody looks for a picture that the server does not have any more.
      lack: async id => { await new Promise(r => setTimeout(r, Math.random() * 3000)); const x = await invoke('paper_load', { kind: 'files', id }).catch(() => null); if (x?.data) await w.give(id, x.data).catch(() => {}); },
      ended: () => { over_(f, 'The person who shared it has stopped sharing.'); },
      no: why => { if (why === 'full') say(`${f.name} is full. Remove pictures you do not need.`, true); else if (why === 'large') say('A paragraph is too large to share.', true); else if (why === 'code' || why === 'most') over_(f, '').then(() => say(why === 'most' ? 'Your code allows no more shares at the same time. Stop one of them first.' : 'The sharing server does not take your code. You can change it under Settings.', true)); else over_(f, why === 'none' ? (f.owner ? 'The sharing server did not accept its code.' : 'It is not there any more.') : 'The link is not right.'); },
      trouble: e => say(`Sharing had a problem: ${e?.message || e}`, true),
    });
    wires.set(f.id, w);
    w.start();
  }
  function named_share(f, { name, one }) {
    if (one) { if (!f.one) { f.one = true; f.name = f.called = name; for (const [d, h] of home_) if (h === f.id) stale_.add(d); keep_share(f); } return; }
    if (f.called === name && f.name) return;
    const was = f.name;
    f.called = name;
    let n = name; for (let i = 2; folders_().includes(n) && n !== was; i++) n = `${name} (${i})`;
    f.name = n;
    const names = [...new Set([...folders_().filter(x => x !== was), n])];
    set_prefs('set_folders', { folders: names }).then(() => { for (const [d, h] of home_) if (h === f.id) stale_.add(d); if (doc?.shared === f.id) doc.folder = n; keep_share(f); });
  }
  // A paper leaves the shared project. Everyone keeps a copy of their own.
  async function out_(d, f) {
    held.delete(d); home_.delete(d); spot_.delete(d); stale_.delete(d);
    if (doc?.id === d) { delete doc.shared; doc.folder = ''; dirty = true; await save(); shown_state(); who_(); say(`${named_(doc)} was taken out of ${title_of(f)}. Your copy stays here.`); }
    else { const p = await invoke('paper_load', { kind: 'papers', id: d }).catch(() => null); if (p) { delete p.shared; delete p.order; p.folder = ''; await invoke('paper_save', { kind: 'papers', doc: p }).catch(() => {}); } }
    await lists(); draw();
  }
  async function over_(f, why) {
    const title = title_of(f);
    wires.get(f.id)?.stop(); wires.delete(f.id);
    shares.delete(f.id);
    for (const [d, h] of [...home_]) if (h === f.id) { held.delete(d); home_.delete(d); if (doc?.id === d) { delete doc.shared; dirty = true; await save(); } else { const p = await invoke('paper_load', { kind: 'papers', id: d }).catch(() => null); if (p) { delete p.shared; delete p.order; await invoke('paper_save', { kind: 'papers', doc: p }).catch(() => {}); } } }
    await invoke('paper_drop', { kind: 'shared', id: f.id }).catch(() => {});
    for (const [k, o] of others_) if (o.f === f.id) others_.delete(k);
    await lists(); shown_state(); who_(); if (!doc) draw();
    if (why) say(`${title || 'The project'} is not shared any more. ${why} ${f.one ? 'Your copy stays' : 'Your copies stay'} here.`);
  }
  async function hold_(p, f) {
    const d = doc?.id === p.id ? (await save(), doc) : await invoke('paper_load', { kind: 'papers', id: p.id });
    // Pictures inside the text become files, which can be sent on their own.
    if (doc !== d && /src="data:image/.test(d.html)) d.html = stored_(await pictures(d.html, d.shared));
    d.shared = f.id; if (!f.one) d.folder = f.name;
    f.out = (f.out || []).filter(x => x !== d.id);
    home_.set(d.id, f.id);
    held.set(d.id, doc === d ? (page_.dataset.of = d.id, pieces_here()) : pieces_of(d));
    if (doc === d) { dirty = true; await save(); } else { d.order = by_place(held.get(d.id)).map(([b, x]) => [b, x.p]); await invoke('paper_save', { kind: 'papers', doc: d }); }
    wires.get(f.id)?.flush(); give_(f); keep_share(f);
  }
  async function wake_shares() {
    for (const s of await invoke('papers_list', { kind: 'shared' }).catch(() => [])) {
      const f = await invoke('paper_load', { kind: 'shared', id: s.id }).catch(() => null);
      if (!f) continue;
      shares.set(f.id, f);
      for (const p of list.filter(p => p.shared === f.id)) { const d = await invoke('paper_load', { kind: 'papers', id: p.id }).catch(() => null); if (d) { held.set(d.id, pieces_of(d)); home_.set(d.id, f.id); } }
      // Papers that are agreed on but were not written here yet.
      if (f.truth) { const t = SHARE.Truth.load(f.truth); for (const [d, m] of t.docs) if (d !== '_' && m.get('')?.h && !held.has(d) && !(f.out || []).includes(d)) { held.set(d, new Map([...m].filter(([, x]) => x.h !== null).map(([b, x]) => [b, { h: x.h, p: x.p }]))); home_.set(d, f.id); stale_.add(d); } }
      for (const d of f.out || []) { held.set(d, new Map()); home_.set(d, f.id); }
      wire(f);
    }
    draw();
  }
  let telling_ = 0, told_at = 0;
  function here_(now_) {
    const w = doc?.shared && wires.get(doc.shared);
    if (!w?.up || (!now_ && telling_)) return;
    const go_ = () => { telling_ = 0; told_at = Date.now(); if (!doc?.shared) return; const s = getSelection(); let e = s.rangeCount && page_.contains(s.anchorNode) ? s.anchorNode : null; while (e && e.parentNode !== page_) e = e.parentNode; w.here({ name: me(), d: doc.id, b: e && bids.get(e) }); };
    telling_ = setTimeout(go_, now_ ? 50 : Math.max(0, 700 - (Date.now() - told_at)));
  }
  document.addEventListener('selectionchange', () => { if (doc?.shared) here_(); });
  setInterval(() => { for (const [k, o] of others_) if (Date.now() - o.at > 70000) others_.delete(k); if (doc?.shared) here_(); who_(); }, 25000);
  // Who else is here, and the paragraph each one is in.
  function who_() {
    const box = $('p-who'), top = $('p-people'), all = doc?.shared ? [...others_.values()].filter(o => o.f === doc.shared && o.d === doc.id) : [];
    top.replaceChildren(...all.slice(0, 5).map(o => { const f = el('span', 'face', o.name.split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase()); f.dataset.hue = hue(o.name); f.title = `${o.name} is here`; return f; }));
    if (!doc || !all.length) return box.replaceChildren();
    Object.assign(box.style, { width: page_.style.width, zoom: page_.style.zoom });
    const p = page_.getBoundingClientRect(), unit = page_.offsetHeight / (p.height || 1);
    box.style.setProperty('--pad', page_.style.paddingRight);
    box.replaceChildren(...all.map(o => { const e = o.b && [...page_.children].find(e => bids.get(e) === o.b); if (!e) return ''; const r = e.getBoundingClientRect(), x = el('i'); x.append(el('span', '', o.name)); x.dataset.hue = hue(o.name); x.style.top = `${(r.top - p.top) * unit}px`; x.style.height = `${r.height * unit}px`; return x; }).filter(Boolean));
  }
  function shown_state() {
    const f = doc?.shared && shares.get(doc.shared), b = $('p-live'), w = f && wires.get(f.id);
    b.hidden = !f;
    if (f) { b.textContent = w?.up ? 'Shared' : 'Offline'; b.classList.toggle('off', !w?.up); b.title = w?.up ? `${f.one ? 'Shared by a link' : `In the shared project ${f.name}`}. Changes appear for everyone at once.` : 'Not connected. What you write is kept here and sent when the connection is back.'; }
  }

  // ---- Sharing a folder, and accepting one
  // The server and the code for it are kept in the settings, and typed once, as one piece.
  async function server_(again) {
    if (WEB) { if (localStorage.shareServer) return [localStorage.shareServer, localStorage.shareCode]; say('To share your own papers, use the Scholia app. What others share with you opens here.'); return null; }
    if (prefs.share && !again) return prefs.share;
    const c = await ask_name('Sharing needs a code', 'Paste the code you were given. Links from others open without one.', '', 'Save');
    if (!c) return null;
    const p = SHARE.unpass(c);
    if (!p) { say('That is not a sharing code. It looks like name-of-the-server/letters-and-numbers.', true); return null; }
    if (!await set_prefs('set_share', { server: p[0], code: p[1] })) return null;
    return prefs.share;
  }
  // One dialog for all: a paper or a folder, from a list. `first` is "p:" and an id, or "f:" and a name.
  async function share_what(first) {
    const at_ = await server_();
    if (!at_) return;
    const pick = $('h-what'), group = (name, l) => { if (!l.length) return ''; const g = document.createElement('optgroup'); g.label = name; g.append(...l.map(([v, n]) => new Option(n, v))); return g; };
    const now_ = doc && !loose_ ? list.find(p => p.id === doc.id) || doc : null, papers = [...(now_ ? [now_] : []), ...list.filter(p => p.id !== now_?.id)];
    pick.replaceChildren(group('Papers', papers.map(p => ['p:' + p.id, named_(p) + apart(p)])), group('Projects', folders_().map(f => { const n = list.filter(p => p.folder === f).length; return ['f:' + f, `${f} (${n} ${n === 1 ? 'paper' : 'papers'})`]; })));
    if (!pick.options.length) return say('There is nothing to share yet.');
    if (first) pick.value = first;
    const of_ = v => v.startsWith('f:') ? share_of(v.slice(2)) : shares.get(papers.find(p => p.id === v.slice(2))?.shared);
    const told = () => { const v = pick.value, f = of_(v), one = v.startsWith('p:'); $('h-yes').textContent = f ? 'Copy the link' : 'Share'; $('h-text').textContent = f ? (one && !f.one ? `This paper is in the shared project ${f.name}. The link opens the whole project.` : 'It is shared already.') : `Everyone who has the link can read, change and comment on ${one ? 'this paper' : 'all papers in this project'}, in a browser or in Scholia. ${one ? 'Other papers stay private. ' : ''}Nobody gets a message until you send the link yourself.`; };
    pick.onchange = told; told();
    $('shr').showModal(); pick.focus();
    const v = await new Promise(done => { $('shr').querySelector('form').onsubmit = e => { e.preventDefault(); $('shr').close(); done(pick.value); }; $('h-no').onclick = () => { $('shr').close(); done(''); }; $('shr').oncancel = $('shr').onclose = () => done(''); });
    if (!v) return;
    if (of_(v)) return copy_link(of_(v));
    const one = v.startsWith('p:'), id = v.slice(2), mine_ = one ? papers.filter(p => p.id === id) : list.filter(p => p.folder === id), name = one ? named_(mine_[0]) : id;
    // A paper that is shared alone cannot be in a shared project as well.
    const alone = one ? null : mine_.find(p => shares.get(p.shared)?.one);
    if (alone) return say(`${named_(alone)} is shared on its own. Stop sharing it first, or take it out of this project.`, true);
    const f = { ...SHARE.make(...at_), name, called: name, changed: now(), ...(one ? { one: true } : {}) };
    shares.set(f.id, f);
    for (const p of mine_) await hold_(p, f);
    await invoke('paper_save', { kind: 'shared', doc: { ...f, title: name } });
    wire(f);
    // The link is given out once the server has taken it.
    for (let i = 0; i < 80 && shares.has(f.id) && !wires.get(f.id)?.up; i++) await new Promise(r => setTimeout(r, 100));
    await lists(); draw(); shown_state();
    if (!shares.has(f.id)) return;
    if (!wires.get(f.id)?.up) return say('The sharing server does not answer now. The link works as soon as the paper shows “Shared”.', true);
    copy_link(f);
  }
  async function copy_link(f) { try { await navigator.clipboard.writeText(SHARE.link(f)); say(`The link to ${title_of(f)} is copied. Whoever has it can read and change ${f.one ? 'this paper' : 'the papers'}.`); } catch { ask_name(f.one ? 'Link to the paper' : 'Link to the project', 'Copy this link', SHARE.link(f), 'Done'); } }
  // Opens a new message with the link. The person sends it.
  function invite(f) { const n = title_of(f), it = f.one ? 'paper' : 'project'; write({ subject: `${n}: shared ${it}`, body: `\n\nI would like to share the ${it} "${n}" with you. You can read, change and comment on ${f.one ? 'it' : 'the papers in it'} at this link, in the browser or in Scholia:\n\n${SHARE.link(f)}\n\nPlease keep the link to yourself: whoever has it can change ${f.one ? 'the paper' : 'the papers'}.` }); }
  async function join_folder(text) {
    const link = text || await ask_name('Open a shared project', 'Link you received', '', 'Open');
    if (!link) return;
    const f = SHARE.read(link);
    if (!f) return say('This is not a link to a shared project.', true);
    await waking_;
    if (shares.has(f.id)) {
      // A newer link can have a new address of the server, for people who cannot reach the old one.
      const old = shares.get(f.id), w = wires.get(f.id);
      if (f.server !== old.server && !w?.up) { w?.stop(); wires.delete(f.id); old.server = f.server; await invoke('paper_save', { kind: 'shared', doc: old }); wire(old); }
      // A link that was opened before, for example after the page was loaded again, leads to its paper.
      const had = shares.get(f.id).one && list.find(p => p.shared === f.id);
      if (had) await openId(had.id); else if (!text) say(`You already have ${shares.get(f.id).name}.`);
      return f.id;
    }
    shares.set(f.id, { ...f, name: '', changed: now() });
    await invoke('paper_save', { kind: 'shared', doc: { ...f, title: '', changed: now() } });
    say('Opening the shared project.');
    wire(shares.get(f.id));
    for (let i = 0; i < 40 && !list.some(p => p.shared === f.id); i++) await new Promise(r => setTimeout(r, 300));
    const p = shares.get(f.id)?.one && list.find(p => p.shared === f.id);
    if (p) await openId(p.id);
    return f.id;
  }
  async function stop_share(f) {
    if (f.owner) {
      if (!await ask(`Stop sharing ${title_of(f)}?`, `The link stops working and the ${f.one ? 'paper is' : 'papers are'} deleted from the server. Everyone keeps the copy they have now.`, 'Stop sharing')) return;
      if (!wires.get(f.id)?.up || !wires.get(f.id).end()) return say('There is no connection to the server now. Try again when it is back.', true);
      await over_(f, ''); return true;
    }
    if (await ask(`Leave ${title_of(f)}?`, 'You no longer get the changes of others. What you have now stays here.', 'Leave')) { await over_(f, ''); return true; }
  }
  // Moving a paper into or out of a shared folder.
  async function moved_share(p, folder) {
    const from = p.shared && shares.get(p.shared), to = share_of(folder);
    if (from === to) return true;
    if (from?.one) { if (!to) return true; say(`${named_(p)} is shared on its own. Stop sharing it before it goes into a shared project.`, true); return false; }
    if (from) {
      if (!await ask(`Take ${named_(p)} out of ${from.name}?`, 'It is no longer shared. The others keep the copy they have now.', 'Take it out')) return false;
      await take_out(p, from);
    }
    if (to) { if (!await ask(`Put ${named_(p)} in ${to.name}?`, 'Everyone who has the link to this project can read and change it.', 'Put it in')) return false; await hold_(p, to); }
    return true;
  }
  async function take_out(p, f) {
    f.out = [...new Set([...(f.out || []), p.id])];
    const d = doc?.id === p.id ? doc : await invoke('paper_load', { kind: 'papers', id: p.id });
    delete d.shared; delete d.order;
    if (d === doc) { dirty = true; await save(); } else await invoke('paper_save', { kind: 'papers', doc: d });
    delete p.shared;
    held.set(p.id, new Map());
    wires.get(f.id)?.flush(); keep_share(f); shown_state();
  }

  function settle_down() {
    if (!doc) return;
    // Letters that are still being put together with an input method are left alone.
    if (composing) { later_ = setTimeout(settle_down, 500); return; }
    if (doc.track) { const b = getSelection().anchorNode; if (b && page_.contains(b) && b !== page_) join_(blockAt()); }
    renumber();
    format();
    feet_();
    count_();
    // A comment that is being written stays as it is.
    if (!$('n-text')) panel();
  }
  // Why the last try to save did not work.
  let failed_ = '';
  async function save() {
    clearTimeout(saving_);
    unsaved_at = 0;
    if (!doc || !dirty) return;
    const d = doc;
    adopt_();
    if (d.shared && shares.has(d.shared)) { const m = pieces_here(); held.set(d.id, m); d.order = [...m].slice(1).map(([b, x]) => [b, x.p]); wires.get(d.shared)?.flush(); }
    d.html = stored_(whole());
    d.changed = now();
    dirty = false; failed_ = '';
    const moves = moved_.length;
    flying_++;
    try {
    // Only a safety copy, in case the app closes. It is not in the list of papers.
    if (loose_) { saved_($('p-saved'), 'Not saved', 0); if (changedNow) try { await invoke('paper_save', { kind: 'unsaved', doc: d }); } catch (e) { dirty = true; failed_ = String(e?.message || e); say(failed_, true); } return; }
    try { await invoke('paper_save', { kind: 'papers', doc: d }); if (doc === d) saved_($('p-saved'), dirty ? 'Saving…' : 'Saved', now()); const top = { id: d.id, title: d.title, changed: d.changed, template: d.template, kind: d.kind, label: d.label, folder: d.folder, main: d.main, shared: d.shared }, same_ = list[0]?.id === d.id && list[0].title === d.title; list = [top, ...list.filter(p => p.id !== d.id)]; if (!same_) strip_tabs(); if (!same_ || sign_(recent_()) !== shown_) nav(); if (!BESIDE && doc === d) await pass_on(moves); } catch (e) { if (e?.taken) return await apart_(d); dirty = true; failed_ = String(e?.message || e); if (doc === d) saved_($('p-saved'), 'Not saved'); say(String(e), true); }
    } finally { flying_--; }
  }
  // Everything is on the disk, or why not. The supplement beside the paper comes first, as it may change the paper.
  let flying_ = 0;
  async function settle() {
    if (!doc) return '';
    const why = beside_id && await frame_()?.Papers?.settle?.();
    if (why) return why;
    for (let n = 0; n < 300 && flying_; n++) await new Promise(r => setTimeout(r, 50));
    for (let n = 0; doc && dirty && n < 20; n++) { await save(); if (failed_) return failed_; }
    if (doc && !BESIDE) await pass_on();
    return '';
  }
  // The text closes as it was saved before. What its changes did to the numbers in the main paper goes back too.
  async function as_saved_() {
    moved_ = [];
    if (!BESIDE) return;
    try {
      const was = known_, now_ = NUMBERS.items((await peek(doc.id)).box);
      told_gone(was, now_); told_back(was, now_); told_again(was, now_);
    } catch (e) { say(String(e), true); }
  }
  // In the browser the same paper can be open in two tabs. Nothing is written over what the other one saved: this one goes on as a paper of its own.
  async function apart_(d) {
    const old = d.id;
    d.id = crypto.randomUUID();
    d.label = `${named_(d)} (second tab)`;
    for (const t of tabs_) if (t.id === old) Object.assign(t, { id: d.id, name: d.label });
    if (doc === d) { page_.dataset.of = d.id; dirty = true; }
    try { await invoke('paper_save', { kind: 'papers', doc: d }); if (doc === d) { dirty = false; saved_($('p-saved'), 'Saved', now()); } } catch (e) { failed_ = String(e?.message || e); return say(failed_, true); }
    keep_tabs();
    await lists();
    if (doc === d) dress();
    say('This paper was also changed in another tab. What you wrote here is kept as a paper of its own: ' + d.label, true);
  }
  // The other tab saved. Without changes of its own this one shows the new state.
  async function elsewhere_(id) {
    if (!doc || doc.id !== id || dirty || loose_ || doc.shared || BESIDE || beside_id) return;
    spots_.set(id, $('p-scroll').scrollTop);
    await openId(id, true);
  }
  // ---- Several documents can be open. Only the one in front is on the page; the others wait as tabs and come back at the same place, with their history.
  let tabs_ = (() => { try { return JSON.parse(localStorage.tabs || '[]'); } catch { return []; } })();
  const spots_ = new Map(), steps_ = new Map();
  function tab_(d, loose) {
    const t = tabs_.find(t => t.id === d.id), name = d.label || d.title || d.name || 'Untitled';
    if (t) Object.assign(t, { name, loose }); else tabs_.push({ id: d.id, name, loose });
    keep_tabs();
  }
  // A drawn figure has a tab in the same row.
  function tab_figure(d) { if (BESIDE) return; const t = tabs_.find(t => t.id === d.id); if (t) t.name = d.title; else tabs_.push({ id: d.id, name: d.title, figure: true }); keep_tabs(); }
  const front_tab = () => Figures.doc ? Figures.doc.id : doc?.id;
  function keep_tabs() { if (!BESIDE) localStorage.tabs = JSON.stringify(tabs_); strip_tabs(); }
  function strip_tabs() {
    if (drag_) return void (drag_.redraw = true);
    const box = $('p-open-tabs');
    box.hidden = BESIDE || tabs_.length < 2;
    if (box.hidden) return;
    const plus = el('button', 'plus', '+');
    plus.title = 'Open another document';
    plus.setAttribute('aria-label', plus.title);
    plus.onclick = () => menu(plus, '', [['new', 'New paper…'], ...(WEB ? [] : [['draw', 'New figure']]), ['word', 'Open a Word document…'], ...list.filter(p => !tabs_.some(t => t.id === p.id)).slice(0, 8).map(p => ['p:' + p.id, named_(p) + apart(p)])], '', k => k === 'new' ? start_in(doc?.folder || '') : k === 'draw' ? Figures.open() : k === 'word' ? setTimeout(() => open_where(plus)) : openId(k.slice(2)));
    box.replaceChildren(...tabs_.map(t => {
      const p = list.find(p => p.id === t.id), on = front_tab() === t.id, k = el('div', 'tab_' + (on ? ' on' : '')), b = el('button', 'theirs', (doc?.id === t.id ? named_(doc) : p ? named_(p) : t.name) + (p ? apart(p) : '')), x = el('button', 'x_', '×');
      k.dataset.id = t.id;
      b.title = b.textContent;
      if (t.loose) b.append(el('i', '', ' not saved'));
      if (t.figure) { k.classList.add('fig_'); b.prepend(icon('figure')); }
      b.setAttribute('aria-current', String(on));
      b.onclick = () => { if (front_tab() !== t.id) goto_(t); };
      x.setAttribute('aria-label', `Close ${b.title}`);
      x.onclick = () => close_(t);
      k.onauxclick = e => { if (e.button === 1) close_(t); };
      k.append(b, x);
      k.onpointerdown = e => { if (e.button === 0 && !drag_ && !x.contains(e.target)) hold_tab(e, k, t); };
      return k;
    }), plus);
  }
  // A tab that is held and moved takes a new place in the row. With a finger it has to be held for a moment first, since a quick move scrolls the row.
  let drag_ = null;
  function hold_tab(e, k, t) {
    const box = $('p-open-tabs'), all = [...box.querySelectorAll('.tab_')], from = all.indexOf(k), touch = e.pointerType === 'touch';
    const unit = k.offsetWidth / (k.getBoundingClientRect().width || 1), start = e.clientX, scrolled = box.scrollLeft;
    const places = all.map(o => [o.offsetLeft, o.offsetWidth]), step = places.length > 1 ? places[1][0] - places[0][0] - places[0][1] : 0;
    let x = start, to = from, pull = 0, timer = 0;
    const move = () => {
      const [left, width] = places[from], end = places.at(-1), way = (x - start) * unit + box.scrollLeft - scrolled;
      const at = Math.max(places[0][0], Math.min(end[0] + end[1] - width, left + way));
      const past_ = ([l, w]) => l + w / 2;
      to = from;
      for (let i = from - 1; i >= 0 && at < past_(places[i]); i--) to = i;
      for (let i = from + 1; i < places.length && at + width > past_(places[i]); i++) to = i;
      all.forEach((o, i) => { o.style.transform = i === from ? `translateX(${at - left}px)` : i > from && i <= to ? `translateX(${-width - step}px)` : i < from && i >= to ? `translateX(${width + step}px)` : ''; });
    };
    // Near an end of the row the rest of it comes into view.
    const roll = () => { const r = box.getBoundingClientRect(), d = x < r.left + 30 ? -8 : x > r.right - 30 ? 8 : 0; if (d) { box.scrollLeft += d; move(); } pull = requestAnimationFrame(roll); };
    const begin = () => { drag_ = { redraw: false }; box.classList.add('moving'); k.classList.add('held'); move(); roll(); };
    const go = e => { if (e.pointerId !== id) return; x = e.clientX; if (drag_) move(); else if (Math.abs(x - start) > 5) touch ? stop() : begin(); };
    const still = e => { if (drag_) e.preventDefault(); };
    const key = e => { if (e.key === 'Escape' && drag_) { e.preventDefault(); e.stopPropagation(); to = from; stop(); } };
    const id = e.pointerId;
    function stop(e) {
      if (e?.pointerId !== undefined && e.pointerId !== id) return;
      if (e?.type === 'pointercancel') to = from;
      clearTimeout(timer); cancelAnimationFrame(pull);
      removeEventListener('pointermove', go); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); removeEventListener('blur', stop); removeEventListener('keydown', key, true); box.removeEventListener('touchmove', still);
      if (!drag_) return;
      // Letting go is not a press on the tab.
      const quiet = e => { e.preventDefault(); e.stopPropagation(); };
      addEventListener('click', quiet, true); setTimeout(() => removeEventListener('click', quiet, true));
      const { redraw } = drag_;
      drag_ = null;
      box.classList.remove('moving'); k.classList.remove('held');
      all.forEach(o => { o.style.transform = ''; });
      const order = all.map((_, i) => i).filter(i => i !== from); order.splice(to, 0, from);
      if (to !== from) { const ids = all.map(o => o.dataset.id), next = order.map(i => tabs_.find(t => t.id === ids[i])).filter(Boolean); tabs_ = [...next, ...tabs_.filter(t => !next.includes(t))]; keep_tabs(); } else if (redraw) strip_tabs();
    }
    addEventListener('pointermove', go); addEventListener('pointerup', stop); addEventListener('pointercancel', stop); addEventListener('blur', stop); addEventListener('keydown', key, true); box.addEventListener('touchmove', still, { passive: false });
    if (touch) timer = setTimeout(begin, 350);
  }
  async function goto_(t) {
    if (t.figure) return Figures.open(t.id);
    // The paper behind a figure only comes to the front again.
    if (Figures.doc) { if (await Figures.shut() === false) return; if (doc?.id === t.id) return; }
    if (t.loose && !list.some(p => p.id === t.id)) { await lists(); if (!waiting_.some(p => p.id === t.id)) { drop_tab(t.id); return say('This document was not saved.', true); } return openWaiting(t.id); }
    if (await openId(t.id) === undefined && doc?.id !== t.id) drop_tab(t.id);
  }
  function drop_tab(id) { tabs_ = tabs_.filter(t => t.id !== id); spots_.delete(id); steps_.delete(id); keep_tabs(); }
  async function close_(t) {
    const i = tabs_.findIndex(x => x.id === t.id), next = tabs_[i + 1] || tabs_[i - 1];
    if (t.figure) {
      const front = Figures.doc?.id === t.id;
      if (front && await Figures.shut() === false) return;
      drop_tab(t.id);
      if (front && !doc) return next ? goto_(next) : go('papers');
      return;
    }
    if (doc?.id === t.id) {
      if (await leave() === false) return;
      drop_tab(t.id);
      return next ? goto_(next) : go('papers');
    }
    if (t.loose && waiting_.some(p => p.id === t.id) && !await ask(`Close ${t.name}?`, 'Its changes were not saved and will be lost. The file in your mail stays as it is.', 'Close')) return;
    if (t.loose) { await invoke('unsaved_drop', { id: t.id }).catch(() => {}); await lists(); }
    drop_tab(t.id);
  }
  // Leaving a paper that belongs to a group puts the changed file there as its newest version.
  // `stay` keeps the tab: the document is only put behind another one, so nothing is asked.
  async function leave(stay) {
    if (!doc) return;
    if (await beside(null) === false) return false;
    spots_.set(doc.id, $('p-scroll').scrollTop);
    if (stay) steps_.set(doc.id, [past, ahead]);
    if (loose_ && stay) {
      clearTimeout(saving_);
      doc.html = stored_(whole());
      try { await invoke('paper_save', { kind: 'unsaved', doc }); } catch (e) { say(String(e), true); return false; }
      doc = null; loose_ = changedNow = dirty = false;
      await lists();
      return;
    }
    if (loose_) {
      if (changedNow) {
        const yes = await ask(`Save ${doc.name || named_(doc)}?`, 'It came with a message and has changes that are not saved yet.', 'Save', 'Don’t save');
        if (!yes) return false;
        if (yes === true) { await store_(); if (loose_) return false; }
      }
      if (loose_) { clearTimeout(saving_); await invoke('unsaved_drop', { id: doc.id }).catch(e => say(String(e), true)); drop_tab(doc.id); doc = null; loose_ = changedNow = dirty = false; await lists(); return; }
    }
    await save();
    // What is not saved yet is not closed without a word.
    for (let n = 0; dirty && doc && n < 50; n++) {
      if (failed_) { const yes = await ask('The last changes are not saved', `${failed_} Without them the paper closes as it was saved before.`, 'Try again', 'Close anyway'); if (!yes) return false; if (yes !== true) { clearTimeout(saving_); dirty = false; await as_saved_(); break; } }
      await save();
    }
    if (!doc) return;
    if (changedNow && doc.link) await version(true);
    await pass_on();
    doc = null;
    changedNow = false;
  }
  async function version(quiet) {
    const g = groups.find(g => g.id === doc.link?.group);
    if (!g) return;
    try {
      const name = fileName('docx'), data = await word(), top = library(g).find(f => f.key === doc.link.file)?.list[0];
      // Several sittings on one version replace each other until the file was sent or somebody else wrote.
      if (top?.edited && top.paper === doc.id) g.files = g.files.filter(f => f.id !== top.id);
      await add_version(g, name, data, true);
      g.files.at(-1).paper = doc.id;
      doc.link.file = stem(name);
      await store(g);
      changedNow = false;
      if (!quiet) say(`${name} is the newest version in ${g.title}.`);
      else say(`Your changes are the newest version in ${g.title}.`);
    } catch (e) { say(String(e), true); }
  }

  // ---- Tracked changes
  const mineTag = t => `${t}[data-by="${CSS.escape(me())}"]`;
  const fresh = t => { const e = document.createElement(t); e.dataset.by = me(); e.dataset.at = new Date().toISOString().slice(0, 19) + 'Z'; if (refining_) e.dataset.ai = '1'; return e; };
  // What the model suggests stays apart from what the person writes, also where both are side by side.
  let refining_ = false;
  const kin_ = t => mineTag(t) + (refining_ ? '[data-ai]' : ':not([data-ai])'), held_ = t => refining_ ? kin_(t) : mineTag(t);
  function strike_(range) {
    // Text of the person's own insertion simply goes. Everything else is marked.
    const nodes = [], struck = [], walk = document.createTreeWalker(range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walk.currentNode; n; n = walk.nextNode()) {
      if (!range.intersectsNode(n) || n.parentElement?.closest('.cite,.eq,.raw,.refs')) continue;
      if (n.nodeType === 3 || n.matches('.cite,.eq,img,.raw.seen')) nodes.push(n);
    }
    const { startContainer: a, startOffset: i, endContainer: b, endOffset: j } = range;
    for (let n of nodes) {
      if (n.nodeType === 3) {
        const from = n === a ? i : 0, to = n === b ? j : n.length;
        if (from >= to) continue;
        if (to < n.length) n.splitText(to);
        if (from) n = n.splitText(from);
      }
      const was = n.parentElement.closest('del');
      if (was) { struck.push(was); continue; }
      if (n.parentElement.closest(held_('ins'))) { n.remove(); continue; }
      const prev = n.previousSibling;
      if (prev?.nodeType === 1 && prev.matches(kin_('del'))) prev.append(n);
      else { const d = fresh('del'); n.before(d); d.append(n); }
      struck.push(n.parentElement);
    }
    page_.querySelectorAll('ins:empty,del:empty').forEach(e => e.remove());
    return struck.filter(d => d.isConnected);
  }
  const hollow = n => n?.nodeType === 3 && !n.data.replace(/[\u200b\u2060]/g, '');
  const next_ = (n, k) => { do n = n[k]; while (hollow(n)); return n; };
  const isOwn = n => n?.nodeType === 1 && n.matches(kin_('ins'));
  // Puts the caret into an insertion of the person's own: the one it is in or beside, or a new one.
  function intoOwn() {
    const s = getSelection(), n = s.anchorNode, o = s.anchorOffset, e = n?.nodeType === 3 ? n.parentElement : n;
    if (!e || !page_.contains(e)) return;
    const end = x => { let t = x; while (t.lastChild) t = t.lastChild; if (t.nodeType !== 3) { t = document.createTextNode('\u2060'); x.append(t); } s.collapse(t, t.length); }, start = x => { let t = x; while (t.firstChild) t = t.firstChild; if (t.nodeType !== 3) { t = document.createTextNode('\u2060'); x.prepend(t); } s.collapse(t, 0); };
    if (e.closest(held_('ins'))) {
      if (n.nodeType !== 3) { const t = document.createTextNode('\u2060'); n.insertBefore(t, n.childNodes[o] || null); s.collapse(t, 1); }
      return;
    }
    // Right behind plain words in a bold paragraph, as the abstract of some journals, what is written is plain too.
    if (!e.closest('del')) {
      const x = n.nodeType === 3 ? !n.data.slice(0, o).replace(/[\u200b\u2060]/g, '') && next_(n, 'previousSibling') : n.childNodes[o - 1], up = hollow(x) ? next_(x, 'previousSibling') : x;
      if (up?.nodeName === 'SPAN' && !up.className && !Object.keys(up.dataset).length && /normal/.test(up.style.fontWeight + up.style.fontStyle) && up.textContent) { if (up.lastChild.matches?.(LOCKED)) up.append('\u2060'); end(up); return intoOwn(); }
    }
    const gone = e.closest('del');
    let before, after;
    if (gone) after = next_(gone, 'nextSibling');
    else if (n.nodeType === 3) { if (!n.data.slice(0, o).replace(/[\u200b\u2060]/g, '')) before = next_(n, 'previousSibling'); if (!n.data.slice(o).replace(/[\u200b\u2060]/g, '')) after = next_(n, 'nextSibling'); }
    else { after = n.childNodes[o]; if (hollow(after)) after = next_(after, 'nextSibling'); before = n.childNodes[o - 1]; if (hollow(before)) before = next_(before, 'previousSibling'); }
    if (isOwn(before)) return end(before);
    if (isOwn(after)) return start(after);
    const ins = fresh('ins');
    ins.append('\u2060');
    if (gone) gone.after(ins);
    else {
      const other = e.closest('ins'), r = s.getRangeAt(0);
      // A suggestion stands inside the insertion of a person, which stays one change.
      if (other && !refining_) { const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEndAfter(other.lastChild); const rest = other.cloneNode(false); rest.append(tail.extractContents()); other.after(ins); if (rest.textContent) ins.after(rest); } else r.insertNode(ins);
    }
    s.collapse(ins.firstChild, 1);
  }
  // ---- Text in color. It stays in the Word file as the color of the words.
  function rev_(c) { const e = el('span', 'rev'); e.dataset.ink = c; e.dataset.rpr = `<w:rPr><w:color w:val="${c === 'black' ? 'auto' : hex_(c).slice(1)}"/></w:rPr>`; e.style.color = c === 'black' ? '#1D2022' : hex_(c); return e; }
  // The caret goes into text of this color: the piece it is in or beside, or a new one.
  function intoInk(c) {
    const s = getSelection(), n = s.anchorNode, o = s.anchorOffset, e = n?.nodeType === 3 ? n.parentElement : n;
    if (!e || !page_.contains(e)) return;
    const is = x => x?.nodeType === 1 && x.matches(`.rev[data-ink="${c}"]`), end = (x, last) => { let t = x; while (last ? t.lastChild : t.firstChild) t = last ? t.lastChild : t.firstChild; if (t.nodeType !== 3) { t = document.createTextNode('\u2060'); last ? x.append(t) : x.prepend(t); } s.collapse(t, last ? t.length : 0); };
    const over = e.closest('.rev');
    if (over && is(over)) { if (n.nodeType !== 3) { const t = document.createTextNode('\u2060'); n.insertBefore(t, n.childNodes[o] || null); s.collapse(t, 1); } return; }
    let before, after;
    if (n.nodeType === 3) { if (!n.data.slice(0, o).replace(/[\u200b\u2060]/g, '')) before = next_(n, 'previousSibling'); if (!n.data.slice(o).replace(/[\u200b\u2060]/g, '')) after = next_(n, 'nextSibling'); } else { before = n.childNodes[o - 1]; after = n.childNodes[o]; }
    if (is(before)) return end(before, true);
    if (is(after)) return end(after, false);
    const x = rev_(c);
    x.append('\u2060');
    s.getRangeAt(0).insertNode(x);
    s.collapse(x.firstChild, 1);
  }
  const chosen_ink = () => { const s = getSelection(); return !!s.rangeCount && !s.isCollapsed && page_.contains(s.anchorNode) && page_.contains(s.focusNode); };
  // A piece of text gets a color. Citations get it as a whole.
  function tint_(n, from, to, c) {
    if (from >= to || !n.data.slice(from, to)) return [];
    const cite = n.parentElement.closest('.cite');
    if (cite) { if (cite.parentElement.closest('.rev')?.dataset.ink !== c) { const x = rev_(c); cite.replaceWith(x); x.append(cite); } return []; }
    if (to < n.length) n.splitText(to);
    if (from) n = n.splitText(from);
    const x = rev_(c), over = n.parentElement.closest('.rev');
    // A piece that is wholly chosen just changes its color.
    if (over && over.childNodes.length === 1 && over.firstChild === n) { Object.assign(over.dataset, { ink: c, rpr: x.dataset.rpr }); over.style.color = x.style.color; return [over]; }
    // Words that have a color from their Word file are not black yet.
    if (!over && c === 'black' && getComputedStyle(n.parentElement).color === getComputedStyle(page_).color) return [n];
    n.replaceWith(x); x.append(n);
    return [x];
  }
  // The color that a piece of text was given, in its file or here. Without one it is black.
  function own_color(n) {
    for (let e = n?.nodeType === 1 ? n : n?.parentElement; e && e !== page_; e = e.parentElement) {
      if (e.matches('.rev')) return e.dataset.ink === 'black' ? '#000000' : hex_(e.dataset.ink);
      const m = e.style.color && e.style.color.match(/\d+(\.\d+)?/g);
      if (m) return '#' + m.slice(0, 3).map(x => (+x).toString(16).padStart(2, '0')).join('').toUpperCase();
    }
    return '';
  }
  function ink_(c) {
    back_();
    if (!chosen_ink()) return;
    const r = getSelection().getRangeAt(0).cloneRange(), all = [], w = document.createTreeWalker(page_, NodeFilter.SHOW_TEXT);
    mark(true);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (r.intersectsNode(n) && !n.parentElement.closest('.raw,.num,.eq,.refs')) all.push(n);
    const [a, i, b, j] = [r.startContainer, r.startOffset, r.endContainer, r.endOffset], made = [];
    for (const n of all) made.push(...tint_(n, n === a ? i : 0, n === b ? j : n.length, c));
    if (made.length) { const s = getSelection(), q = document.createRange(); q.setStartBefore(made[0]); q.setEndAfter(made.at(-1)); s.removeAllRanges(); s.addRange(q); }
    touched();
  }
  // ---- Highlights: a color behind the words. Word has names for its own few; any other color goes into its file as the shade of the words.
  const GLOWS = { yellow: ['Yellow', '#FFF2A8'], green: ['Green', '#CBEFC4'], cyan: ['Blue', '#C5EEF2'] };
  const glow_hex = c => GLOWS[c]?.[1] || '#' + c.slice(1).toUpperCase(), is_glow = c => !!GLOWS[c] || /^x[0-9a-f]{6}$/.test(c || '');
  const last_glow = () => is_glow(localStorage.glow) ? localStorage.glow : 'yellow';
  const own_glows = () => { try { return JSON.parse(localStorage.glows || '[]').filter(c => /^x[0-9a-f]{6}$/.test(c)); } catch { return []; } };
  function glow_pen() {
    const c = last_glow(), b = $('p-glow');
    b.style.setProperty('--glow', glow_hex(c));
    b.title = `Highlight: ${GLOWS[c]?.[0] || glow_hex(c)} (${keyed('⇧⌘H')})`;
    b.setAttribute('aria-label', b.title);
  }
  // What gives a piece of text its highlight, here or in its Word file, from the inside out.
  function lit_by(x) {
    const out = [];
    for (let e = x.nodeType === 1 ? x : x.parentElement; e && e !== page_ && !e.matches('p,li,td,th,h1,h2,h3,h4,figcaption'); e = e.parentElement) if (e.matches('span') && !e.matches('.cite,.raw,.num,.eq') && (e.style.backgroundColor || /<w:(highlight|shd)\b/.test(e.dataset.rpr || ''))) out.push(e);
    return out;
  }
  function glow_(c) {
    back_();
    if (final_) return;
    if (!chosen_ink()) return say('Select the text first.');
    const r = getSelection().getRangeAt(0).cloneRange(), [a, i, b, j] = [r.startContainer, r.startOffset, r.endContainer, r.endOffset], all = [], made = [], w = document.createTreeWalker(page_, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (r.intersectsNode(n) && !n.parentElement.closest('.raw,.num,.eq.wide,.refs') && (n === b ? j : n.length) > (n === a ? i : 0) && (n.data.trim() || n.parentElement.closest('.eq') || n.parentElement.closest('p,li,td,th,h1,h2,h3,h4,figcaption'))) all.push(n);
    if (!all.length) return;
    // The same color once more takes it away.
    const rgb = x => { const t = el('i'); t.style.color = x; return t.style.color; };
    if (c && all.every(n => { const l = lit_by(n)[0]; return l && l.style.backgroundColor === rgb(glow_hex(c)); })) c = '';
    mark(true);
    for (let n of all) {
      const to = n === b ? j : n.length, from = n === a ? i : 0;
      let x = n.parentElement.closest('.cite,.eq');
      if (x && made.includes(x)) continue;
      if (!x) { if (to < n.length) n.splitText(to); if (from) n = n.splitText(from); x = n; }
      const lit = lit_by(x), top = lit.at(-1);
      // The piece is parted from the rest of what lights it, so that the words beside it keep their color.
      if (top) for (let k = x; k !== top; k = k.parentNode) {
        const p = k.parentNode, q = p.cloneNode(false), t = p.cloneNode(false);
        while (k.previousSibling) q.prepend(k.previousSibling);
        while (k.nextSibling) t.append(k.nextSibling);
        if (q.firstChild) p.before(q);
        if (t.firstChild) p.after(t);
      }
      for (const e of lit) {
        if (e.matches('.glow_')) { e.replaceWith(...e.childNodes); continue; }
        e.style.background = ''; if (!e.style.cssText) e.removeAttribute('style');
        if (e.dataset.rpr) e.dataset.rpr = e.dataset.rpr.replace(/<w:(highlight|shd)\b[^>]*?(\/>|><\/w:\1>)/g, '');
      }
      if (c) {
        const e = el('span', 'glow_');
        e.dataset.rpr = `<w:rPr>${GLOWS[c] ? `<w:highlight w:val="${c}"/>` : `<w:shd w:val="clear" w:color="auto" w:fill="${glow_hex(c).slice(1)}"/>`}</w:rPr>`;
        e.style.backgroundColor = glow_hex(c);
        x.replaceWith(e); e.append(x);
      }
      made.push(x);
    }
    const s = getSelection(), q = document.createRange(), z = made.at(-1);
    q.setStartBefore(made[0]); q.setEndAfter(z); s.removeAllRanges(); s.addRange(q);
    touched();
  }
  // ---- The few fonts that papers and slides are written in. Words that are chosen get the font, or else the whole paper.
  const FACES = [['Times New Roman', 'Papers'], ['Georgia', 'Papers and books'], [['Cambria', 'Palatino'].find(f => installed.includes(f)), 'Papers and reports'], ['Arial', 'Figures, posters and slides'], [['Calibri', 'Helvetica Neue'].find(f => installed.includes(f)), 'Slides and reports']].filter(([f]) => installed.includes(f));
  const first_ = s => (s || '').split(',')[0].replace(/["']/g, '').replace(/^Spaces of /, '').trim();
  function face_(f) {
    back_();
    const some = chosen_ink();
    mark(true);
    if (!some) {
      for (const e of page_.querySelectorAll('.face_')) e.replaceWith(...e.childNodes);
      page_.normalize();
      for (const e of page_.querySelectorAll('[data-rpr*=\'hint="default"\']')) e.dataset.rpr = e.dataset.rpr.replace(' w:hint="default"', '');
      // A Word file or a journal's file has fonts in its styles. They stay in it, and this font goes over them.
      Object.assign(doc.look, { font: f, face: !!doc.sheet });
      dress(); marks(); touched();
      return;
    }
    const r = getSelection().getRangeAt(0).cloneRange(), [a, i, b, j] = [r.startContainer, r.startOffset, r.endContainer, r.endOffset], all = [], made = [], w = document.createTreeWalker(page_, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (r.intersectsNode(n) && !n.parentElement.closest('.raw,.num,.eq,.refs')) all.push(n);
    const dressed = e => { e.dataset.rpr = `<w:rPr><w:rFonts w:hint="default" w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/></w:rPr>`; e.style.fontFamily = `"${f}", "Times New Roman", "Songti SC", serif`; return e; };
    for (let n of all) {
      const to = n === b ? j : n.length, from = n === a ? i : 0;
      if (from >= to) continue;
      let x = n.parentElement.closest('.cite');
      if (!x) { if (to < n.length) n.splitText(to); if (from) n = n.splitText(from); x = n; }
      const over = x.parentElement;
      if (over.matches('.face_') && over.childNodes.length === 1) { made.push(dressed(over)); continue; }
      if (made.includes(over)) continue;
      const e = dressed(el('span', 'face_'));
      x.replaceWith(e); e.append(x); made.push(e);
    }
    if (made.length) { const s = getSelection(), q = document.createRange(); q.setStartBefore(made[0]); q.setEndAfter(made.at(-1)); s.removeAllRanges(); s.addRange(q); }
    marks(); touched();
  }
  // ---- The size of words and the space between lines: of what is chosen, or else of the whole paper. A new size for the whole moves everything by as much, so that
  // headings stay larger and captions smaller. In a Word file the styles move along, when it is written.
  const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18], ROWS = [[1, 'Single'], [1.15, '1.15'], [1.5, 'One and a half'], [2, 'Double']];
  const size_at = n => {
    let e = n?.nodeType === 3 ? n.parentElement : n;
    while (e?.closest?.('sup,sub,.cite,.num,.eq')) e = e.closest('sup,sub,.cite,.num,.eq').parentElement;
    return e && page_.contains(e) ? Math.round(parseFloat(getComputedStyle(e).fontSize) / parseFloat(getComputedStyle(page_).fontSize) * doc.look.size * 2) / 2 : doc.look.size;
  };
  const rows_at = b => { const c = b && getComputedStyle(b); return c ? Math.round(parseFloat(c.lineHeight) / parseFloat(c.fontSize) / 1.17 * 20) / 20 : doc.look.spacing; };
  const sizes_ = (s, by) => s.replace(/<w:(sz|szCs)(\s+w:val=")(\d+)"/g, (m, k, v, n) => `<w:${k}${v}${Math.max(2, +n + by * 2)}"`);
  const sheet_by = f => { const s = doc.sheet, of = o => f({ ...o }); return { ...s, normal: of(s.normal), styles: Object.fromEntries(Object.entries(s.styles).map(([k, o]) => [k, of(o)])) }; };
  const no_rows = s => s.replace(/<w:spacing(?=[\s/>])[^>]*>/g, x => { const y = x.replace(/\s+w:(line|lineRule)="[^"]*"/g, ''); return /^<w:spacing\s*\/>$/.test(y) ? '' : y; });
  function sizing_(to) {
    back_();
    if (final_) return;
    const some = chosen_ink();
    mark(true);
    if (!some) {
      const by = to - (doc.sheet?.normal.size || doc.look.size);
      for (const e of page_.querySelectorAll('[data-rpr],[data-ppr]')) for (const k of ['rpr', 'ppr']) if (/<w:sz/.test(e.dataset[k] || '')) { e.dataset[k] = sizes_(e.dataset[k], by); if (k === 'rpr' && e.style.fontSize) e.style.fontSize = `${e.dataset.rpr.match(/<w:sz\s+w:val="(\d+)"/)?.[1] / 2}pt`; }
      if (doc.sheet) { doc.sheet = sheet_by(o => { if (o.size) o.size = Math.max(1, o.size + by); return o; }); doc.look.shift = (doc.look.shift || 0) + by; WORDLOOK.dress(page_, doc.sheet); }
      doc.look.size = to;
      dress(); marks(); touched(); where();
      return;
    }
    const r = getSelection().getRangeAt(0).cloneRange(), [a, i, b, j] = [r.startContainer, r.startOffset, r.endContainer, r.endOffset], all = [], made = [], w = document.createTreeWalker(page_, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (r.intersectsNode(n) && !n.parentElement.closest('.raw,.num,.eq,.refs')) all.push(n);
    const dressed = e => { e.dataset.rpr = `<w:rPr><w:sz w:val="${to * 2}"/><w:szCs w:val="${to * 2}"/></w:rPr>`; e.style.fontSize = `${to}pt`; return e; };
    for (let n of all) {
      const z = n === b ? j : n.length, from = n === a ? i : 0;
      if (from >= z) continue;
      // A raised or lowered piece is taken whole, so that it stays small beside its word.
      let x = n.parentElement.closest('.cite') || (!from && z === n.length && n.parentElement.closest('sup,sub'));
      if (x && x.textContent !== n.data && !x.matches('.cite')) x = null;
      if (!x) { if (n.parentElement.closest('sup,sub')) continue; if (z < n.length) n.splitText(z); if (from) n = n.splitText(from); x = n; }
      const over = x.parentElement;
      if (made.includes(over)) continue;
      if (over.matches('.size_') && over.childNodes.length === 1) { made.push(dressed(over)); continue; }
      const e = dressed(el('span', 'size_'));
      x.replaceWith(e); e.append(x); made.push(e);
    }
    if (made.length) { const s = getSelection(), q = document.createRange(); q.setStartBefore(made[0]); q.setEndAfter(made.at(-1)); s.removeAllRanges(); s.addRange(q); }
    marks(); touched(); where();
  }
  function rows_of_(to) {
    back_();
    if (final_) return;
    const some = chosen_ink(), all = some ? chosen_blocks() : [...page_.querySelectorAll('p,h1,h2,h3,h4,li,figcaption')].filter(b => !b.closest('td,th'));
    if (some && !all.length) return;
    mark(true);
    for (const b of all) {
      const old = b.dataset.ppr || '';
      if (!some) { if (b.style.lineHeight) b.style.lineHeight = ''; if (/w:line(Rule)?="/.test(old)) { const p = no_rows(old); if (p === '<w:pPr></w:pPr>' && !doc.sheet) delete b.dataset.ppr; else b.dataset.ppr = p; } continue; }
      b.style.lineHeight = (1.17 * to).toFixed(3);
      if (b.matches('td,th')) continue;
      const body = old.replace(/^<w:pPr[^>]*?(\/>|>)|<\/w:pPr>$/g, ''), cut = body.search(/<w:(ind|contextualSpacing|mirrorIndents|suppressOverlap|jc|textDirection|textAlignment|textboxTightWrap|outlineLvl|divId|cnfStyle|rPr|sectPr|pPrChange)(?=[\s/>])/), head = cut < 0 ? body : body.slice(0, cut), tail = cut < 0 ? '' : body.slice(cut);
      const kept = (head.match(/<w:spacing(?=[\s/>])[^>]*>/)?.[0] || '').match(/w:(?!line)\w+="[^"]*"/g) || [];
      b.dataset.ppr = `<w:pPr>${head.replace(/<w:spacing(?=[\s/>])[^>]*>/, '')}<w:spacing ${[...kept, `w:line="${Math.round(to * 240)}" w:lineRule="auto"`].join(' ')}/>${tail}</w:pPr>`;
    }
    if (!some) {
      doc.look.spacing = to;
      if (doc.sheet) { doc.sheet = sheet_by(o => ({ ...o, line: to })); doc.look.even = to; WORDLOOK.dress(page_, doc.sheet); }
      dress(); marks();
    }
    touched();
  }
  // Typed text goes into the insertion directly, so that one sentence is one change whatever the browser does with spaces.
  function typed_(text) {
    doc.track ? intoOwn() : intoInk(doc.pen);
    const s = getSelection(), n = s.anchorNode, o = s.anchorOffset;
    if (n?.nodeType !== 3) return false;
    n.insertData(o, text);
    const z = n.data.slice(0, o).split(/[\u200b\u2060]/).length - 1;
    if (/[\u200b\u2060]/.test(n.data)) n.data = n.data.replace(/[\u200b\u2060]/g, '');
    s.collapse(n, o - z + text.length);
    if (typeof s.anchorNode?.parentElement?.scrollIntoViewIfNeeded === 'function') { const r = in_window(s.getRangeAt(0).getBoundingClientRect()), b = $('p-scroll').getBoundingClientRect(); if (r.height && (r.bottom > b.bottom || r.top < b.top)) s.anchorNode.parentElement.scrollIntoViewIfNeeded(false); }
    return true;
  }
  // Neighbouring insertions, or deletions, of one person become one.
  function join_(box) {
    const s = getSelection(), a = s.anchorNode, o = s.anchorOffset, held = a?.nodeType === 3 && s.isCollapsed && box.contains(a);
    let did = false;
    for (const e of box.querySelectorAll('ins,del')) {
      if (!e.isConnected || e.dataset.xml) continue;
      for (let n; (n = next_(e, 'nextSibling')) && n.nodeType === 1 && n.tagName === e.tagName && n.dataset.by === e.dataset.by && n.dataset.ai === e.dataset.ai && !n.dataset.xml;) { while (e.nextSibling !== n) e.nextSibling.remove(); e.append(...n.childNodes); n.remove(); did = true; }
    }
    if (did && held && a.isConnected) s.collapse(a, Math.min(o, a.length));
  }
  // One press of a delete key does not carry a picture into the next paragraph. The caret moves there, and the figure stays as it is.
  function beside_pic_(range, back) {
    const f = n => (n.nodeType === 3 ? n.parentElement : n).closest('figure'), a = f(range.startContainer), z = f(range.endContainer);
    // Between the picture and its caption: the caption stays one.
    if (a && a === z) { getSelection().collapse(...(back ? [range.startContainer, range.startOffset] : [range.endContainer, range.endOffset])); past_no(); return true; }
    if (a === z || !(a || z)?.querySelector('img,table')) return false;
    getSelection().collapse(...(back ? [range.startContainer, range.startOffset] : [range.endContainer, range.endOffset]));
    return true;
  }
  function erase(e, anew) {
    const s = getSelection(), r = !anew && e.getTargetRanges?.()[0], back = !/Forward/.test(e.inputType), range = document.createRange();
    if (!s.isCollapsed) { const x = s.getRangeAt(0); range.setStart(x.startContainer, x.startOffset); range.setEnd(x.endContainer, x.endOffset); }
    else if (r) { range.setStart(r.startContainer, r.startOffset); range.setEnd(r.endContainer, r.endOffset); }
    else { s.modify('extend', back ? 'backward' : 'forward', 'character'); const x = s.getRangeAt(0); range.setStart(x.startContainer, x.startOffset); range.setEnd(x.endContainer, x.endOffset); }
    const block = n => (n.nodeType === 3 ? n.parentElement : n).closest('p,li,h1,h2,h3,h4,td,figcaption');
    // Joining two paragraphs is not tracked, as the page shows no paragraph marks.
    if (s.isCollapsed && block(range.startContainer) !== block(range.endContainer)) return beside_pic_(range, back);
    // The number of a caption is not taken apart.
    if (s.isCollapsed && (no_of(range.startContainer) || no_of(range.endContainer))) { const no = no_of(range.startContainer) || no_of(range.endContainer); if (!back) { s.collapse(no.firstChild || no, 0); past_no(); } return true; }
    const [n, o] = back ? [range.startContainer, range.startOffset] : [range.endContainer, range.endOffset], pin = document.createTextNode('\u2060'), at = document.createRange();
    const all = range.cloneRange();
    at.setStart(n, o);
    // The caret stays on the side it moves to.
    const dels = strike_(all);
    if (dels.length) back ? dels[0].before(pin) : dels.at(-1).after(pin);
    if (pin.isConnected) { s.collapse(pin, back ? 0 : 1); } else if (n.isConnected) s.collapse(n, Math.min(o, n.nodeType === 3 ? n.length : n.childNodes.length));
    return true;
  }
  const cut_ = () => { const s = getSelection(); if (s.isCollapsed) return; const r = s.getRangeAt(0).cloneRange(); strike_(r); s.collapse(r.endContainer, r.endOffset); const d = (s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode).closest('del'); if (d && page_.contains(d)) { const t = document.createTextNode('\u2060'); d.after(t); s.collapse(t, 1); } };
  // ---- An equation on a line of its own. WebKit does not know how to delete beside one: it joins the paragraphs around it and takes other equations with it.
  const para_ = n => (n.nodeType === 3 ? n.parentElement : n).closest('p,li,h1,h2,h3,h4,td,th,figcaption');
  const bare_eq = b => { const q = b?.matches('p') && b.querySelector('.eq.wide'); if (!q || b.querySelector('img') || b.querySelectorAll('.eq').length > 1) return null; const r = document.createRange(); r.setStart(b, 0); r.setEndBefore(q); let t = r.toString(); r.setStartAfter(q); r.setEnd(b, b.childNodes.length); t += r.toString(); return t.replace(/[\u200b\u2060\s]/g, '') ? null : q; };
  const vacant_ = b => b.matches('p') && !b.textContent.replace(/[\u200b\u2060\s]/g, '') && !b.querySelector('img,.eq,.cite,.raw,table');
  const clear_eq = (b, q) => { q.remove(); if (!b.textContent.replace(/[\u200b\u2060]/g, '') && !b.querySelector('br')) b.append(el('br')); getSelection().collapse(b, 0); };
  // Selected text that begins or ends at such an equation is made ready for WebKit. 'done': the equation was all there was.
  function whole_() {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed || !page_.contains(s.anchorNode)) return '';
    const r = s.getRangeAt(0), from = r.startContainer === page_ ? page_.children[r.startOffset] : para_(r.startContainer), to = r.endContainer === page_ ? page_.children[r.endOffset - 1] : para_(r.endContainer);
    if (!from || !to) return '';
    const a = bare_eq(from), z = bare_eq(to), has = q => r.intersectsNode(q);
    if (from === to) { if (!a || !has(a)) return ''; clear_eq(from, a); return 'done'; }
    if (!a && !z) return '';
    const n = document.createRange(), put = q => { const t = document.createTextNode('\u2060'); q.replaceWith(t); return t; };
    n.setStart(r.startContainer, r.startOffset); n.setEnd(r.endContainer, r.endOffset);
    const in_a = a && has(a), in_z = z && has(z);
    if (a) { if (in_a) n.setStart(put(a), 0); else if (from.nextElementSibling) n.setStart(from.nextElementSibling, 0); }
    if (z) { if (in_z) n.setEnd(put(z), 1); else if (to.previousElementSibling) n.setEnd(to.previousElementSibling, to.previousElementSibling.childNodes.length); }
    s.removeAllRanges(); s.addRange(n);
    return 'ready';
  }
  // One press of a delete key beside such an equation. Next to it only an empty line goes, or the caret moves. At the equation itself it goes, and its line stays.
  function by_eq_(back) {
    const s = getSelection(), b = s.rangeCount && s.isCollapsed && page_.contains(s.anchorNode) && para_(s.anchorNode);
    if (!b) return false;
    const r = document.createRange(), own = bare_eq(b);
    r.selectNodeContents(b);
    back ? r.setEnd(s.anchorNode, s.anchorOffset) : r.setStart(s.anchorNode, s.anchorOffset);
    if (own && r.intersectsNode(own) && r.comparePoint(own.parentNode, [...own.parentNode.childNodes].indexOf(own)) === 0 && r.comparePoint(own.parentNode, [...own.parentNode.childNodes].indexOf(own) + 1) === 0) { if (doc.track) { r.selectNode(own); s.removeAllRanges(); s.addRange(r); cut_(); } else clear_eq(b, own); return true; }
    const left = r.cloneContents();
    if (left.textContent.replace(/[\u200b\u2060]/g, '') || left.querySelector('img,.eq,.cite')) return false;
    let t = back ? b.previousElementSibling : b.nextElementSibling;
    while (t && !t.getClientRects().length) t = back ? t.previousElementSibling : t.nextElementSibling;
    if (!t) return false;
    const q = bare_eq(t);
    if (!own && !q) return false;
    if (vacant_(t)) { t.remove(); return true; }
    if (vacant_(b)) b.remove();
    if (q) s.collapse(t, [...t.childNodes].indexOf(q) + (back ? 1 : 0));
    else { const x = document.createRange(); x.selectNodeContents(t); x.collapse(!back); s.collapse(x.startContainer, x.startOffset); }
    return true;
  }
  // ---- A page break. WebKit joins the paragraphs on both sides when one is deleted, and the text below it takes its look along.
  const words_in = r => { const c = r.cloneContents(); return !!c.textContent.replace(/[\u200b\u2060\s]/g, '') || !!c.querySelector('img,.eq,.cite,table'); };
  // The page break that is selected, when nothing else is.
  function break_on() {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed || !page_.contains(s.anchorNode)) return null;
    const r = s.getRangeAt(0), on = [...page_.querySelectorAll('.brk')].filter(q => r.intersectsNode(q));
    if (on.length !== 1) return null;
    const q = on[0], a = r.cloneRange(), z = r.cloneRange();
    if (q.contains(r.startContainer) || q.contains(r.endContainer)) { if (q.contains(r.startContainer) && q.contains(r.endContainer)) return q; return null; }
    a.setEndBefore(q); z.setStartAfter(q);
    return a.comparePoint(q.parentNode, [...q.parentNode.childNodes].indexOf(q)) || words_in(a) || words_in(z) ? null : q;
  }
  // The page break right before or after the caret, with nothing between them but the end of a paragraph.
  function break_by(back) {
    const s = getSelection();
    if (!s.rangeCount || !s.isCollapsed || !page_.contains(s.anchorNode)) return null;
    const at = s.getRangeAt(0), b = para_(s.anchorNode), all = [...page_.querySelectorAll('.brk')].filter(q => q.getClientRects().length);
    const side = q => at.comparePoint(q.parentNode, [...q.parentNode.childNodes].indexOf(q)) < 0;
    const q = back ? all.findLast(side) : all.find(q => !side(q));
    if (!q || !b) return null;
    const r = at.cloneRange();
    back ? r.setStartAfter(q) : r.setEndBefore(q);
    if (words_in(r)) return null;
    if (b.contains(q)) return q;
    let t = back ? b.previousElementSibling : b.nextElementSibling;
    while (t && !t.getClientRects().length) t = back ? t.previousElementSibling : t.nextElementSibling;
    return t?.contains(q) ? q : null;
  }
  // Only the break goes. The text on both sides stays as it is, and so does the caret.
  function drop_break(q, back) {
    const s = getSelection(), on = !s.isCollapsed, p = para_(q), r = document.createRange();
    const beside = before => { const b = before ? p.previousElementSibling : p.nextElementSibling; r.selectNodeContents(b || p); r.collapse(!before); s.collapse(r.startContainer, r.startOffset); };
    if (q.closest('del')) {
      // It is marked as deleted already. The caret goes over it, as it does over deleted letters.
      r.selectNodeContents(p);
      back ? r.setEndBefore(q.closest('del')) : r.setStartAfter(q.closest('del'));
      if (!words_in(r)) return beside(back);
      r.collapse(!back);
      return s.collapse(r.startContainer, r.startOffset);
    }
    if (doc.track && !q.closest(`${held_('ins')},[data-new]${mineTag('')}`)) { r.selectNode(q); strike_(r); if (on) beside(false); return; }
    const hold = q.parentNode;
    q.remove();
    for (let e = hold; e && e !== p && !e.textContent && !e.firstElementChild;) { const up = e.parentNode; e.remove(); e = up; }
    r.selectNodeContents(p);
    if (!words_in(r) && p.matches('p') && p.parentNode === page_ && page_.children.length > 1) {
      // The paragraph that held only the break goes with it.
      if (on || p.contains(s.anchorNode)) beside(!p.nextElementSibling);
      p.remove();
    } else if (!p.textContent && !p.querySelector('br')) { p.append(el('br')); s.collapse(p, 0); }
  }
  const choose_one = i => { page_.focus({ preventScroll: true }); const r = document.createRange(); r.selectNode(i); const s = getSelection(); s.removeAllRanges(); s.addRange(r); caret = r.cloneRange(); };
  const break_at = e => { const q = e.target.closest?.('#p-page .brk'); return q && !final_ && page_.isContentEditable ? q : null; };
  page_.addEventListener('mousedown', e => { const q = !e.shiftKey && e.button !== 1 && break_at(e); if (q) { e.preventDefault(); choose_one(q); } });
  // Three presses take the whole paragraph, with its equations and citations.
  page_.addEventListener('mousedown', e => {
    if (e.detail !== 3 || e.button || e.shiftKey || e.defaultPrevented || beside_line(e) || e.target.closest?.('img,.eq,.cite,.num,.brk')) return;
    const b = e.target.closest?.('p,li,h1,h2,h3,h4,figcaption,td,th,blockquote');
    if (!b || !page_.contains(b) || b.matches('.refs')) return;
    e.preventDefault();
    const r = document.createRange(), under = b.matches('li') && [...b.children].find(x => x.matches('ul,ol'));
    r.selectNodeContents(b);
    if (under) r.setEndBefore(under);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  });
  // A press on a picture chooses it, so that the next key is about the picture and not about the place where the cursor was.
  page_.addEventListener('click', e => { const i = e.detail === 1 && !e.shiftKey && pic_(e); if (i && page_.isContentEditable) choose_one(i); });
  // A box for a figure or table whose picture or table is gone goes too, unless it still has words.
  const hollow_ = () => { for (const f of page_.querySelectorAll('figure')) { if (f.querySelector('img,table,.eq,.raw')) continue; const words = f.querySelector('figcaption'), t = f.textContent.replace(words?.querySelector('.num')?.textContent || '', '').replace(/[\u200b\u2060]/g, '').trim(); if (t) continue; const p = el('p'), here = f.contains(getSelection().anchorNode) || getSelection().anchorNode === page_; p.innerHTML = '<br>'; f.replaceWith(p); if (here) getSelection().collapse(p, 0); } };
  // What is typed while a picture is chosen goes to a new line below it and its caption. The picture stays.
  function below_pic() {
    const i = !final_ && pic_chosen();
    if (!i) return false;
    mark(true);
    const x = item_at(i);
    let b = x && set_of_(x)?.at(-1) || i;
    while (b.parentElement && b.parentElement !== page_ && !b.parentElement.matches('td,th,li')) b = b.parentElement;
    const p = el('p');
    p.innerHTML = '<br>';
    b.after(p);
    getSelection().collapse(p, 0);
    return true;
  }
  // A selection from the start of one block to the start or the end of another, with a figure in it, takes out just these blocks. WebKit would put the next picture in the place of the first, apart from its own caption.
  function whole_figs_(r) {
    const top = n => { while (n && n.parentElement !== page_) n = n.parentElement; return n; }, bare = q => !q.toString().replace(/[\u200b\u2060]/g, '').trim() && !q.cloneContents().querySelector('img,table,.eq,.cite,.raw'), at = (n, o) => n === page_ ? page_.children[o] : top(n);
    const a = at(r.startContainer, r.startOffset), q = document.createRange();
    if (!a) return false;
    q.setStart(a, 0);
    if (r.startContainer !== page_) { q.setEnd(r.startContainer, r.startOffset); if (!bare(q)) return false; }
    let z = r.endContainer === page_ ? page_.children[r.endOffset - 1] : top(r.endContainer), next = null;
    if (!z) return false;
    if (r.endContainer !== page_) {
      q.selectNodeContents(z); q.setStart(r.endContainer, r.endOffset);
      if (!bare(q)) { q.selectNodeContents(z); q.setEnd(r.endContainer, r.endOffset); if (z === a || !bare(q)) return false; next = z; z = z.previousElementSibling; }
    }
    const list = [];
    for (let b = a; b; b = b.nextElementSibling) { list.push(b); if (b === z) break; }
    if (list.at(-1) !== z || !list.some(b => b.matches('figure') || b.matches('p') && b.querySelector('img')) || !next && list.length === 1 && !a.matches('figure')) return false;
    mark(true);
    if (!next) { next = el('p'); next.innerHTML = '<br>'; z.after(next); }
    list.forEach(b => b.remove());
    getSelection().collapse(next, 0);
    renumber();
    return true;
  }
  // Backspace right before a picture, and Delete at the end of the line above it, go to the other side or take out an empty line. WebKit would put the picture into that line, away from its caption.
  function near_pic_(back) {
    const s = getSelection();
    if (!s.rangeCount || !s.isCollapsed || !page_.contains(s.anchorNode)) return false;
    const n = s.anchorNode, o = s.anchorOffset, up = n.nodeType === 3 ? n.parentElement : n, r = document.createRange();
    let b = n === page_ ? page_.children[back ? o : o - 1] : n;
    while (b && b.parentElement !== page_) b = b.parentElement;
    const pic = x => { const i = x?.matches('figure,p') && x.querySelector('img,table'); return i && (x.matches('figure') || !x.textContent.replace(/[\u200b\u2060]/g, '').trim() && !!item_at(i)); };
    if (!b || back && (!pic(b) || up.closest('figcaption'))) return false;
    if (n !== page_) { r.selectNodeContents(b); back ? r.setEnd(n, o) : r.setStart(n, o); if (r.toString().replace(/[\u200b\u2060]/g, '') || r.cloneContents().querySelector('img,table,.eq,.cite,.raw.seen')) return false; }
    const line = back ? b.previousElementSibling : b, to = back ? b : b.nextElementSibling;
    if (!back && !pic(to)) return false;
    if (!line) return true;
    if (line.matches('p') && empty_(line) && !sect_(line)) { mark(true); line.remove(); s.collapse(to, 0); touched(); } else if (back) { const q = line.querySelector('figcaption') || line; r.selectNodeContents(q); r.collapse(false); s.removeAllRanges(); s.addRange(r); } else { const i = to.querySelector('img'); i && !to.querySelector('table') ? choose_one(i) : s.collapse(to, 0); }
    return true;
  }
  // A plain paragraph that is about to join a bold one, as the abstract of some journals, stays plain. WebKit would let it take the look of the other.
  function stay_plain(forward) {
    const s = getSelection();
    if (!s.rangeCount || !page_.contains(s.anchorNode)) return;
    const r = s.getRangeAt(0), a = blockAt_(r.startContainer), z = blockAt_(r.endContainer), d = document.createRange(), bare = () => !d.toString().replace(/[\u200b\u2060]/g, '') && !d.cloneContents().querySelector('img,.eq,.cite,.raw.seen');
    let to = a, from = z;
    if (r.collapsed) {
      if (!a) return;
      d.selectNodeContents(a);
      forward ? d.setStart(r.endContainer, r.endOffset) : d.setEnd(r.startContainer, r.startOffset);
      if (!bare()) return;
      [to, from] = forward ? [a, a.nextElementSibling] : [a.previousElementSibling, a];
    }
    if (!to?.matches('p') || !from?.matches('p') || to === from || empty_(from) || empty_(to)) return;
    const t = getComputedStyle(to), f = getComputedStyle(from), bold = +t.fontWeight >= 600 && +f.fontWeight < 600, slant = t.fontStyle === 'italic' && f.fontStyle !== 'italic';
    if (!bold && !slant) return;
    const q = el('span'), at = [[s.anchorNode, s.anchorOffset], [s.focusNode, s.focusOffset]].map(([n, o]) => [n === from ? q : n, o]);
    if (bold) q.style.fontWeight = 'normal';
    if (slant) q.style.fontStyle = 'normal';
    q.append(...from.childNodes);
    from.append(q);
    s.setBaseAndExtent(...at[0], ...at[1]);
    looks_.add(q.getAttribute('style'));
  }
  // ---- Joining paragraphs is done here. WebKit drops a whole paragraph that begins with a citation, an equation or a mark of a comment, and all engines take paragraphs that are out of sight for empty ones.
  const INLINE_ = 'img,table,.eq,.cite,.raw.seen,.brk';
  // What stands around the caret is laid out again before a key is at work on it.
  function wake_() {
    const s = getSelection();
    if (!s.rangeCount || !page_.contains(s.anchorNode)) return;
    for (const [n, o] of [[s.anchorNode, s.anchorOffset], [s.focusNode, s.focusOffset]]) {
      let b = n === page_ ? page_.children[o] || page_.lastElementChild : n;
      while (b && b.parentElement !== page_) b = b.parentElement;
      if (b) for (const x of [b.previousElementSibling?.previousElementSibling, b.previousElementSibling, b, b.nextElementSibling, b.nextElementSibling?.nextElementSibling]) if (x?.dataset?.far) delete x.dataset.far;
    }
  }
  // The words of a block itself: those of the lists under a line are not among them.
  const own_nodes = b => b.matches('li') ? [...b.childNodes].filter(n => !n.matches?.('ul,ol')) : [...b.childNodes];
  const sub_of = b => b.matches('li') ? [...b.children].filter(n => n.matches('ul,ol')) : [];
  const void_ = b => own_nodes(b).every(n => n.nodeType === 3 ? !n.data.replace(/[\u200b\u2060\s]/g, '') : n.nodeType !== 1 || !(n.matches(INLINE_) || n.querySelector(INLINE_)) && (n.matches('.raw') || !n.textContent.replace(/[\u200b\u2060\s]/g, '')));
  // Nothing that can be seen stands between this place and the start, or the end, of its block.
  function rim_(b, n, o, back) {
    const r = document.createRange(), sub = sub_of(b)[0];
    r.selectNodeContents(b);
    if (sub) r.setEndBefore(sub);
    if (sub && r.comparePoint(n, o) > 0) return false;
    back ? r.setEnd(n, o) : r.setStart(n, o);
    const c = r.cloneContents(), del = page_.querySelector('del');
    if (del && getComputedStyle(del).display === 'none') c.querySelectorAll('del').forEach(x => x.remove());
    c.querySelectorAll('.raw:not(.seen):not(.brk)').forEach(x => x.remove());
    return !c.textContent.replace(/[\u200b\u2060]/g, '') && !c.querySelector(INLINE_) && c.querySelectorAll('br').length <= (back ? 0 : 1);
  }
  // The block before or after this one, as it is read. A line of a list goes before the lists under it.
  function nigh_(b, back) {
    const shown = (x, k) => { do x = x[k]; while (x && !x.matches('ul,ol') && getComputedStyle(x).display === 'none'); return x; };
    const into = x => { for (;;) { if (x?.matches('ul,ol')) x = back ? x.lastElementChild : x.firstElementChild; else if (back && x && sub_of(x).length) x = sub_of(x).at(-1); else return x; } };
    if (!back && sub_of(b).length) return into(sub_of(b)[0]);
    for (let x = b; x && x !== page_; x = x.parentElement) {
      if (x.matches('td,th,figure')) return null;
      const t = shown(x, back ? 'previousElementSibling' : 'nextElementSibling');
      if (t) return into(t);
      // The first line of a list under another line follows the words of that line.
      if (back && x.matches('ul,ol') && x.parentElement.matches('li')) return x.parentElement;
    }
    return null;
  }
  const text_row = b => !!b?.matches('p,h1,h2,h3,h4,li') && !b.closest('figure,.refs') && (b.matches('li') ? b.parentElement.matches('ul,ol') && !b.querySelector(':scope>p') : b.parentElement === page_ || b.parentElement.matches('td,th'));
  const no_lists = l => { while (l?.matches?.('ul,ol') && !l.children.length) { const up = l.parentElement; l.remove(); l = up; } };
  function caret_in(b, end) {
    const l = own_nodes(b), n = end ? l.at(-1) : l[0], s = getSelection();
    if (n?.nodeType === 3) return s.collapse(n, end ? n.length : 0);
    s.collapse(b, n ? [...b.childNodes].indexOf(n) + (end && n.nodeName !== 'BR' ? 1 : 0) : 0);
  }
  // The end of a part of the document, as Word keeps it in the last paragraph of that part. It stays when the paragraph goes.
  const SECT_ = /<w:sectPr\b[^>]*\/>|<w:sectPr\b[\s\S]*<\/w:sectPr>/, sect_ = b => b?.dataset?.ppr?.match(SECT_)?.[0] || '';
  const take_sect = b => { const x = sect_(b); if (x) { b.dataset.ppr = b.dataset.ppr.replace(SECT_, ''); if (b.dataset.ppr === '<w:pPr></w:pPr>') delete b.dataset.ppr; } return x; };
  const give_sect = (b, x) => { if (!x) return; take_sect(b); const p = b.dataset.ppr || ''; b.dataset.ppr = !/<\/w:pPr>$/.test(p) ? `<w:pPr>${x}</w:pPr>` : /<w:pPrChange\b/.test(p) ? p.replace(/<w:pPrChange\b/, m => x + m) : p.replace(/<\/w:pPr>$/, () => x + '</w:pPr>'); };
  // The lists under a line that goes stay at their level.
  function hand_lists(from, to, sub) {
    const up = from.previousElementSibling, last = up?.matches('li') && up !== to && up.contains(to) && sub_of(up).at(-1);
    last ? last.append(...sub.flatMap(u => [...u.children])) : to.append(...sub);
  }
  // Takes a block out. The marks that are not seen stay with its neighbour, and so do the lists under it.
  function out_of(b, to, end) {
    const marks_in = own_nodes(b).flatMap(n => n.nodeType !== 1 ? [] : n.matches('.raw') ? [n] : [...n.querySelectorAll('.raw')]), sub = sub_of(b), l = b.parentElement;
    if (marks_in.length) { const first = sub_of(to)[0]; end ? first ? first.before(...marks_in) : to.append(...marks_in) : to.prepend(...marks_in); }
    if (end) give_sect(to, sect_(b));
    if (sub.length && !b.contains(to) && to.matches('li') && end) hand_lists(b, to, sub);
    else if (sub.length) b.before(...sub.flatMap(u => [...u.children]));
    b.remove();
    no_lists(l);
  }
  // Puts the words of the second block behind those of the first. Each keeps what it has of its own, and the first gives the format.
  function merge_(to, from) {
    const keeps = b => b.matches('h1,h2,h3,h4') || b.dataset.hint !== undefined;
    if (void_(from) && !(void_(to) && keeps(from) && !keeps(to))) {
      const l = own_nodes(to), br = l.at(-1);
      out_of(from, to, true);
      if (void_(to) && !to.querySelector('br')) to.prepend(el('br'));
      const last = own_nodes(to).findLast(n => n.nodeType === 3 ? n.data : !n.matches?.('.raw:not(.seen)'));
      if (!last || last === br && br?.nodeName === 'BR') caret_in(to, !void_(to)); else if (last.nodeType === 3) getSelection().collapse(last, last.length); else { let x = last; while (x.lastChild && !x.matches(INLINE_)) x = x.lastChild; x.nodeType === 3 && !x.parentElement.closest('.cite,.eq,.raw') ? getSelection().collapse(x, x.length) : getSelection().collapse(to, [...to.childNodes].indexOf(last) + 1); }
      return;
    }
    // An empty line goes, and what stands below it stays as it is.
    if (void_(to)) { const x = sect_(to), up = to.previousElementSibling; if (x) give_sect(up?.matches('p,h1,h2,h3,h4') && !sect_(up) ? up : from, up?.matches('p,h1,h2,h3,h4') && !sect_(up) || !sect_(from) ? x : sect_(from)); out_of(to, from, false); return caret_in(from, false); }
    let last = own_nodes(to).at(-1);
    while (last && (last.nodeType === 3 && !last.data.replace(/[\u200b\u2060]/g, '') || last.nodeName === 'BR')) { const was = last, br = last.nodeName === 'BR'; last = last.previousSibling; was.remove(); if (br) break; }
    const words = own_nodes(from), sub = sub_of(from), under = sub_of(to)[0], l = from.parentElement;
    while (words[0]?.nodeType === 3 && !words[0].data.replace(/[\u200b\u2060]/g, '')) words.shift().remove();
    under ? under.before(...words) : to.append(...words);
    give_sect(to, sect_(from));
    if (to.contains(from)) { if (sub.length) from.replaceWith(...sub.flatMap(u => [...u.children])); else from.remove(); }
    else if (to.matches('li') && from.matches('li')) { hand_lists(from, to, sub); from.remove(); }
    else if (sub.length) from.replaceWith(...sub.flatMap(u => [...u.children])); else from.remove();
    no_lists(l);
    const s = getSelection(), t = last?.nodeType === 3 ? last : null;
    if (t) s.collapse(t, t.length); else if (words[0]?.nodeType === 3) s.collapse(words[0], 0); else s.collapse(to, last ? [...to.childNodes].indexOf(last) + 1 : 0);
  }
  // One press of a delete key at the edge of a block.
  function weld_(back) {
    const s = getSelection(), n = s.anchorNode, b = s.rangeCount && s.isCollapsed && n !== page_ && page_.contains(n) && para_(n);
    if (!b || !text_row(b) || !rim_(b, n, s.anchorOffset, back)) return false;
    const t = nigh_(b, back);
    if (!t) return false;
    // A table is no text. An empty line beside it goes, and words do not run into its cells.
    if (t.matches('table')) {
      if (!void_(b) || b.parentElement !== page_ || back && !b.nextElementSibling) return true;
      const cells = t.querySelectorAll('td,th'), c = back ? cells[cells.length - 1] : cells[0];
      if (!sect_(b)) b.remove();
      if (c) { const r = document.createRange(); r.selectNodeContents(c); r.collapse(!back); s.removeAllRanges(); s.addRange(r); }
      return true;
    }
    if (!text_row(t) || t.querySelector('.brk') || b.querySelector('.brk')) return false;
    // The words of a picture stay below it.
    if (back && t.querySelector('img') && !t.textContent.replace(/[\u200b\u2060]/g, '').trim() && captioned_(b)) return true;
    // An empty place of a template stays for its words.
    if (back && void_(t) && t.dataset.hint !== undefined && !void_(b)) { caret_in(t, false); return true; }
    back ? merge_(t, b) : merge_(b, t);
    return true;
  }
  // Takes out a selection that goes from one block into another, and joins what is left of the two.
  function pull_across() {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed) return false;
    const r = s.getRangeAt(0).cloneRange();
    if (!page_.contains(r.startContainer) || !page_.contains(r.endContainer)) return false;
    for (const end of [false, true]) {
      const n = end ? r.endContainer : r.startContainer, o = end ? r.endOffset : r.startOffset, e = n.nodeType === 3 ? n.parentElement : n;
      if (n === page_) { const b = page_.children[end ? o - 1 : o]; if (!b || !text_row(b)) return false; end ? r.setEnd(b, b.childNodes.length) : r.setStart(b, 0); }
      else { const fixed = e.closest('.cite,.eq,.raw'); if (fixed) end ? r.setEndAfter(fixed) : r.setStartBefore(fixed); }
    }
    const a = para_(r.startContainer), z = para_(r.endContainer);
    if (a && z && a !== z && a.closest('td,th') && !z.closest('table')) return cells_apart(r, a.closest('td,th'), z);
    if (!a || !z || a === z || !text_row(a) || !text_row(z) || a.parentElement.matches('td,th') || z.parentElement.matches('td,th') || a.querySelector('.brk') || z.querySelector('.brk')) return false;
    const first = rim_(a, r.startContainer, r.startOffset, true), none = rim_(z, r.endContainer, r.endOffset, false), l = z.parentElement, lines = [a, z].flatMap(b => { const q = []; for (let x = b; x && x !== page_; x = x.parentElement) if (x.matches('li')) q.push(x); return q; });
    r.deleteContents();
    if (!a.isConnected || !z.isConnected) return true;
    // Whole paragraphs went: the next one keeps its own format.
    if (first && !none) { out_of(a, z, false); caret_in(z, false); }
    else {
      if (none) { z.querySelectorAll(':scope>br').forEach(x => x.remove()); }
      if (first) { if (!a.querySelector('br')) a.prepend(el('br')); out_of(z, a, true); caret_in(a, false); } else merge_(a, z);
    }
    for (const x of page_.querySelectorAll('li')) if (void_(x) && !x.querySelector('li,br')) { const up = x.parentElement; x.remove(); no_lists(up); }
    // A line that went while lines under it stay: these come up in its place.
    for (const x of lines) if (x.isConnected && void_(x) && sub_of(x).length && !own_nodes(x).some(n => n.nodeName === 'BR' || n.nodeType === 1 && n.querySelector('br'))) x.replaceWith(...sub_of(x).flatMap(u => [...u.children]));
    no_lists(l);
    return true;
  }
  // From a cell of a table into the text below: each side loses its own words, and the text does not come into the cell.
  function cells_apart(r, cell, z) {
    const table = cell.closest('table'), s = getSelection(), q = document.createRange(), at = [r.startContainer, r.startOffset], end = [r.endContainer, r.endOffset], bare = c => { if (!c.textContent.replace(/[\u200b\u2060]/g, '') && !c.querySelector('br,' + INLINE_)) (c.querySelector('p') || c).append(el('br')); };
    let top = table;
    while (top.parentElement !== page_) top = top.parentElement;
    if (top.contains(z) && !(z.matches('figcaption') && table.compareDocumentPosition(z) & 4)) return false;
    for (const c of table.querySelectorAll('td,th')) if (c !== cell && cell.compareDocumentPosition(c) & 4 && !c.contains(cell)) { c.querySelectorAll('p~*').forEach(x => x.remove()); (c.querySelector('p') || c).replaceChildren(); bare(c); }
    if (top.contains(z)) { const no = z.querySelector('.num'); no ? q.setStartAfter(no) : q.setStart(z, 0); if (q.comparePoint(...end) > 0) q.setEnd(...end); else q.collapse(true); } else { q.setStartAfter(top); q.setEnd(...end); }
    const num = z.matches('figcaption') && z.querySelector('.num');
    q.deleteContents();
    if (num && !num.isConnected && z.isConnected) z.prepend(num);
    if (z.isConnected && void_(z) && !z.querySelector('br')) z.prepend(el('br'));
    q.setStart(...at); q.setEnd(cell, cell.childNodes.length);
    q.deleteContents();
    bare(cell);
    at[0].isConnected ? s.collapse(at[0], Math.min(at[1], at[0].nodeType === 3 ? at[0].length : at[0].childNodes.length)) : s.collapse(cell, 0);
    return true;
  }
  // Enter right after the last letter of a heading: the ends of bookmarks and comments, which are not seen, belong to the words before them.
  function past_ends() {
    const s = getSelection(), b = s.rangeCount && s.isCollapsed && s.anchorNode !== page_ && page_.contains(s.anchorNode) && para_(s.anchorNode);
    if (!b || !text_row(b) || b.parentElement.matches('td,th')) return;
    for (let k = 0; k < 20; k++) {
      const n = s.anchorNode, o = s.anchorOffset;
      if (n.nodeType === 3 && n.data.slice(o).replace(/[\u200b\u2060]/g, '')) return;
      let x = n.nodeType === 3 ? next_(n, 'nextSibling') : n.childNodes[o];
      if (hollow(x)) x = next_(x, 'nextSibling');
      if (!x && n !== b && (n.nodeType === 3 ? n.parentElement : n) !== b) { const up = n.nodeType === 3 ? n.parentElement : n; s.collapse(up.parentNode, [...up.parentNode.childNodes].indexOf(up) + 1); continue; }
      if (x?.nodeType !== 1 || !x.matches('.raw') || !/^<w:(bookmarkEnd|commentRangeEnd|permEnd|proofErr)\b|<w:commentReference\b/.test(x.dataset.xml || '')) return;
      s.collapse(x.parentNode, [...x.parentNode.childNodes].indexOf(x) + 1);
    }
  }
  // The caret can come to stand between the blocks, as after the last cell of a table. What is typed there gets a line of its own.
  function own_line() {
    const s = getSelection(), n = s.anchorNode;
    if (!s.rangeCount || !s.isCollapsed || n !== page_ && !(n?.nodeType === 3 && n.parentNode === page_ && hollow(n))) return false;
    const p = el('p'), next = n === page_ ? page_.childNodes[s.anchorOffset] : n.nextSibling, last = next ? next.previousSibling : page_.lastChild, by = x => { while (x && x !== n && hollow(x)) x = x.previousSibling; return x?.nodeType === 1 && x.matches('table,figure'); };
    if (!by(last) && !(next?.nodeType === 1 && next.matches('table,figure'))) return false;
    p.append(el('br'));
    page_.insertBefore(p, next || null);
    s.collapse(p, 0);
    return true;
  }
  // Enter right behind an equation or a citation. WebKit would put the new paragraph inside the old one.
  function split_line() {
    const s = getSelection(), n = s.anchorNode, o = s.anchorOffset, b = s.rangeCount && s.isCollapsed && n !== page_ && page_.contains(n) && para_(n);
    if (!b || !text_row(b) || b.parentElement.matches('td,th') || b.matches('.refs,.ref')) return false;
    let x = n.nodeType === 3 ? n : n.childNodes[o - 1];
    if (n.nodeType === 3) { if (n.data.slice(0, o).replace(/[\u200b\u2060]/g, '')) return false; x = next_(n, 'previousSibling'); } else if (hollow(x)) x = next_(x, 'previousSibling');
    if (!x || x.nodeType !== 1 || !x.matches('.eq,.cite,.raw')) return false;
    const r = document.createRange(), p = b.cloneNode(false);
    r.setStart(n, o); r.setEnd(b, b.childNodes.length);
    p.append(r.extractContents());
    delete p.dataset.hint; p.classList.remove('blank'); p.removeAttribute('id');
    let to = p;
    if (void_(p)) { if (b.matches('h1,h2,h3,h4')) to = el('p'); to.append(...p.childNodes); if (!to.querySelector('br')) to.prepend(el('br')); }
    b.after(to);
    give_sect(to, take_sect(b));
    if (void_(b) && !b.querySelector('br')) b.append(el('br'));
    caret_in(to, false);
    to.scrollIntoView({ block: 'nearest' });
    return true;
  }
  const parted_ = () => { const s = getSelection(); past_ends(); sect_row = s.rangeCount && page_.contains(s.anchorNode) && s.anchorNode !== page_ ? para_(s.anchorNode) : null; sect_up = sect_(sect_row); return split_line(); };
  // Writes at the caret without the help of the engine.
  function write_at(text) {
    const s = getSelection();
    let n = s.anchorNode, o = s.anchorOffset;
    if (n.nodeType !== 3) { const t = document.createTextNode(''); if (n.childNodes[o]?.nodeName === 'BR' && !n.childNodes[o].nextSibling) n.childNodes[o].remove(); n.insertBefore(t, n.childNodes[o] || null); [n, o] = [t, 0]; }
    n.insertData(o, text);
    s.collapse(n, o + text.length);
  }
  // Selected words right beside a citation or an equation. Chromium loses the first letter that is written in their place.
  function drop_in_() {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed) return false;
    const r = s.getRangeAt(0), b = para_(r.startContainer), fixed = n => n?.nodeType === 1 && n.matches('.cite,.eq,.raw');
    if (!b || !page_.contains(b) || para_(r.endContainer) !== b || no_of(r.startContainer) || no_of(r.endContainer)) return false;
    const n = r.endContainer, next = n.nodeType === 3 ? r.endOffset === n.length && next_(n, 'nextSibling') : n.childNodes[r.endOffset];
    if (!fixed(next) || (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer).closest('.cite,.eq,.raw')) return false;
    r.deleteContents();
    const t = document.createTextNode('');
    if (s.anchorNode.nodeType !== 3) { s.anchorNode.insertBefore(t, s.anchorNode.childNodes[s.anchorOffset] || null); s.collapse(t, 0); }
    return true;
  }
  // The marks of comments and bookmarks are not seen, so a key goes past them to the letter behind.
  function past_raw(back) {
    const s = getSelection();
    let did = false;
    for (let k = 0; k < 20 && s.rangeCount && s.isCollapsed; k++) {
      const n = s.anchorNode, o = s.anchorOffset;
      let x;
      if (n.nodeType === 3) { if ((back ? n.data.slice(0, o) : n.data.slice(o)).replace(/[\u200b\u2060]/g, '')) return did; x = next_(n, back ? 'previousSibling' : 'nextSibling'); }
      else { x = n.childNodes[back ? o - 1 : o]; if (hollow(x)) x = next_(x, back ? 'previousSibling' : 'nextSibling'); }
      if (x?.nodeType !== 1 || !x.matches('.raw:not(.seen):not(.brk)')) return did;
      did = true;
      const y = back ? x.previousSibling : x.nextSibling;
      if (y?.nodeType === 3) s.collapse(y, back ? y.length : 0); else s.collapse(x.parentNode, [...x.parentNode.childNodes].indexOf(x) + (back ? 0 : 1));
    }
    return did;
  }
  // The number of a caption is written by the app. What is typed in it or right beside it goes behind it.
  function past_no() {
    const s = getSelection(), n = s.rangeCount && s.isCollapsed && page_.contains(s.anchorNode) && s.anchorNode, c = n ? (n.nodeType === 3 ? n.parentElement : n).closest('figcaption,p,td,th') : null, no = c?.querySelector('.num');
    if (!no || no.dataset.kind === 'eq') return false;
    const r = document.createRange();
    r.selectNodeContents(c); r.setEnd(n, s.anchorOffset);
    const behind = document.createRange();
    behind.setStartAfter(no); behind.setEnd(c, c.childNodes.length);
    const inside = no.contains(n), before = !inside && behind.comparePoint(n, s.anchorOffset) < 0;
    if (before && !c.matches('figcaption')) return false;
    if (!inside && !before) { behind.setEnd(n, s.anchorOffset); if (behind.toString().replace(/[\u200b\u2060]/g, '')|| behind.cloneContents().querySelector(INLINE_)) return false; }
    let top = no;
    while (top.parentElement !== c && top.parentElement.textContent === no.textContent) top = top.parentElement;
    let t = top.nextSibling;
    if (t?.nodeType !== 3) { const x = document.createTextNode('\u200b'); top.after(x); t = x; }
    const gap = t.data.match(/^[\u200b\u2060]*[\s.:|–—]*/)[0].length;
    if (!gap) t.insertData(0, '\u200b');
    s.collapse(t, gap || 1);
    return true;
  }
  // Between the edge of a figure and its picture there is no place for words: they get a line of their own.
  function out_fig() {
    const s = getSelection(), n = s.rangeCount && s.isCollapsed && page_.contains(s.anchorNode) && s.anchorNode, e = n && (n.nodeType === 3 ? n.parentElement : n), f = e?.closest('figure');
    if (!f || e.closest('figcaption,td,th,p,li') || !f.querySelector('img,table')) return false;
    const r = document.createRange(), p = el('p');
    r.selectNode(f.querySelector('img,table'));
    p.innerHTML = '<br>';
    r.collapse(true);
    r.comparePoint(n, s.anchorOffset) <= 0 ? f.before(p) : f.after(p);
    s.collapse(p, 0);
    return true;
  }
  // Captions of figures that follow each other are not joined, so that no picture comes under the words of another.
  function caption_edge(e) {
    const s = getSelection(), up = n => (n?.nodeType === 3 ? n.parentElement : n)?.closest?.('figcaption'), bare = r => !r.toString().replace(/[\u200b\u2060]/g, '') && !r.cloneContents().querySelector('img,.eq,.cite,.raw');
    if (!s.rangeCount) return false;
    const r = s.getRangeAt(0), a = up(r.startContainer), z = up(r.endContainer), d = document.createRange();
    if (r.collapsed) {
      if (!a || !page_.contains(a)) return false;
      const back = !/Forward/.test(e.inputType), f = a.closest('figure') || a;
      d.selectNodeContents(a);
      back ? d.setEnd(r.startContainer, r.startOffset) : d.setStart(r.startContainer, r.startOffset);
      if (!/^delete(Content|Word|SoftLine|HardLine)/.test(e.inputType) || !bare(d)) return false;
      const next = !back && f.nextElementSibling;
      if (next && next.matches('p') && empty_(next) && !sect_(next)) { mark(true); next.remove(); }
      return true;
    }
    if (doc.track || a && a === z || !page_.contains(r.commonAncestorContainer)) return false;
    // An end beside a picture, and not in its caption, belongs to the figure.
    const in_ = n => blockAt_(n) || (n.nodeType === 3 ? n.parentElement : n).closest?.('figure'), fig = b => b.matches('figure'), pictured = b => fig(b) || b.matches('p') && !!b.querySelector('img');
    const cell = z && (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer).closest?.('td,th');
    if (cell && !cell.closest('table').contains(z)) { mark(true); if (cells_apart(r.cloneRange(), cell, z)) return true; }
    if (whole_figs_(r)) return true;
    const first = in_(r.startContainer), last = in_(r.endContainer);
    if (!first || !last || first === last || first.contains(last) || last.contains(first) || !(a || z || pictured(first) || pictured(last))) return false;
    mark(true);
    const from = [r.startContainer, r.startOffset], rest = document.createRange(), box = last.closest('figure'), pic = box && box.querySelector('img,table');
    rest.selectNodeContents(last);
    rest.setStart(r.endContainer, r.endOffset);
    // A picture that stays keeps its own line.
    const stays = fig(last) || !z && !!rest.cloneContents().querySelector('img'), words = stays ? null : rest.extractContents();
    words?.querySelectorAll('.num').forEach(x => x.remove());
    const gone = !pic || r.intersectsNode(pic), no_ = fig(first) && first.querySelector('figcaption .num')?.cloneNode(true);
    r.deleteContents();
    // A heading or caption that was reached only in part goes on after the place where the selection began.
    if (words) {
      const to = !fig(first) ? first : first.querySelector('figcaption') || first.querySelector('img,table') && first.appendChild(el('figcaption'));
      // The picture that stays keeps its number.
      if (to && no_ && !to.querySelector('.num')) to.prepend(no_);
      if (to) { to.append(...words.childNodes); if (last.isConnected && last !== to) last.remove(); } else last.append(...words.childNodes);
    }
    for (const f of page_.querySelectorAll('figure')) if (f !== a?.closest('figure') && !f.querySelector('img,table,.eq,.raw') && !f.textContent.replace(/[\u200b\u2060]/g, '').trim()) f.remove();
    if (!gone && box?.isConnected && !box.querySelector('figcaption')) box.append(el('figcaption'));
    // Right behind the number the cursor would count as inside it, and what is typed there is lost.
    if (!from[1] && from[0].isConnected && from[0].nodeType === 3 && from[0].previousSibling?.matches?.('.num')) { from[0].insertData(0, '\u200b'); from[1] = 1; }
    if (from[0].isConnected) s.collapse(from[0], Math.min(from[1], from[0].nodeType === 3 ? from[0].length : from[0].childNodes.length));
    renumber();
    return true;
  }
  // The same before something is written or pasted in place of such a selection.
  const over_captions = () => !getSelection().isCollapsed && caption_edge({ inputType: 'deleteContent' });
  // The number of a caption is not part of its words: who chooses the whole caption and writes, writes new words behind the number. The number goes when nothing else is chosen.
  // With `only` nothing is taken out yet: it gives what does that.
  function spare_no(only) {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0), b = blockAt_(r.startContainer), z = blockAt_(r.endContainer), d = document.createRange();
    if (!b || !page_.contains(b) || z !== b && !(b.matches('figcaption') && z?.matches('figcaption'))) return;
    const no = b.querySelector('.num');
    let n, o = 0;
    if (no) {
      let top = no;
      while (top.parentElement !== b && top.parentElement.textContent === no.textContent) top = top.parentElement;
      n = top.nextSibling;
      if (n?.nodeType !== 3) { n = top.parentElement; o = [...n.childNodes].indexOf(top) + 1; }
    } else {
      if (!/^[\s\u200b\u2060]*\p{L}/u.test(b.textContent) || b.matches('li,td,th')) return;
      fresh_();
      const x = captioned_(b);
      if (!x?.to) return;
      const t = NUMBERS.read(b);
      // After a quick press before, its words can be others than those that were numbered.
      if (!/(\d|\?)$/.test(t.text.slice(0, x.to))) return;
      const l = NUMBERS.range(t, 0, x.to + (t.text.slice(x.to).match(/^[\s.:|–—]+/)?.[0].length || 0));
      [n, o] = [l.endContainer, l.endOffset];
    }
    d.setStart(n, o); d.collapse(true);
    if (r.compareBoundaryPoints(Range.START_TO_START, d) >= 0 || r.comparePoint(n, o) !== 0) return;
    d.setEnd(r.endContainer, r.endOffset);
    if (!d.toString().replace(/[\u200b\u2060]/g, '').trim() && !d.cloneContents().querySelector('img,.eq,.cite,.raw')) return;
    s.setBaseAndExtent(n, o, r.endContainer, r.endOffset);
    if (doc.track || z !== b) return false;
    // WebKit takes the number along when the words right behind it are replaced, so they are taken out here.
    const take = () => {
      d.deleteContents();
      const t = n.nodeType === 3 ? n : document.createTextNode('');
      if (t !== n) n.insertBefore(t, n.childNodes[o] || null);
      if (!t.data) t.data = '\u200b';
      s.collapse(t, t.length);
      return true;
    };
    if (only) return take;
    mark(true);
    return take();
  }
  const blockAt_ = n => { const e = n.nodeType === 3 ? n.parentElement : n; return e.closest?.('figcaption,p,h1,h2,h3,h4,li,td,th'); };
  page_.addEventListener('beforeinput', e => {
    lax_();
    wake_();
    note_looks();
    if (e.inputType === 'historyUndo') { e.preventDefault(); return step(past, ahead); }
    if (e.inputType === 'historyRedo') { e.preventDefault(); return step(ahead, past); }
    if (/^insert(Text|Paragraph|LineBreak)$/.test(e.inputType) && !e.isComposing && !composing && below_pic()) { e.preventDefault(); if (e.inputType === 'insertText' && e.data && !((doc.track || doc.pen) && typed_(e.data))) exec_('insertText', false, e.data); return touched(); }
    let noted = false;
    const typing = /^insert(Text|Paragraph|LineBreak)$/.test(e.inputType) && !e.isComposing && !composing, single = /^delete(Content|Word|SoftLine|HardLine)/.test(e.inputType) && !e.isComposing && !composing, back_ = !/Forward/.test(e.inputType);
    // The engine has chosen its place before this is heard, so what is moved here is also written here.
    let moved = typing && e.inputType === 'insertText' && past_no();
    if (typing && getSelection().isCollapsed) { const was = shot(); if (out_fig() || own_line()) { past.push(was); ahead = []; stamp = typed_since = Date.now(); noted = moved = true; if (e.inputType !== 'insertText') { e.preventDefault(); return touched(); } } }
    const over = single && past_raw(back_);
    if (/^(delete|insert(Text|Paragraph|LineBreak)$)/.test(e.inputType) && !e.isComposing && !composing && (noted = spare_no()) && !/Paragraph|Break/.test(e.inputType)) {
      e.preventDefault();
      const s = getSelection(), n = s.anchorNode;
      if (e.inputType === 'insertText' && e.data) { n.data = n.data.replace(/^\u200b$/, '') + e.data; s.collapse(n, n.length); }
      return touched();
    }
    if (/^delete(Content|Word|SoftLine|HardLine)/.test(e.inputType) && !e.isComposing && !composing && near_pic_(!/Forward/.test(e.inputType))) { e.preventDefault(); return; }
    if (/^delete/.test(e.inputType) && !e.isComposing && !composing && caption_edge(e)) { e.preventDefault(); return touched(); }
    if (/^insert(Text|Paragraph|LineBreak)$/.test(e.inputType) && !e.isComposing && !composing && over_captions()) { e.preventDefault(); const n = past.length; if (e.inputType !== 'insertText') exec_(e.inputType); else if (e.data) exec_('insertText', false, e.data); if (past.length > n) past.length = n; return touched(); }
    // One step back is kept for each thing that is done, and none of what stands there while a word is being put together.
    const steps_ = past.length;
    if (!noted && !e.isComposing && !composing && !/Composition/.test(e.inputType)) mark(!getSelection().isCollapsed || !/^insertText|^deleteContentBackward/.test(e.inputType));
    pic_in = /^delete/.test(e.inputType) && getSelection().rangeCount && !!blockAt()?.querySelector('img');
    if (/^(delete|insert)/.test(e.inputType) && !e.isComposing && !composing) stay_plain(/Forward/.test(e.inputType));
    if (e.inputType === 'insertParagraph') { const s = getSelection(), n = s.focusNode, x = n?.nodeType === 3 ? s.focusOffset === n.length && next_(n, 'nextSibling') : n?.childNodes[s.focusOffset]; break_ahead = x?.nodeName === 'BR'; }
    if (e.inputType === 'insertParagraph' && !e.isComposing && !composing && parted_()) { e.preventDefault(); return touched(); }
    // Enter in a caption goes on below the figure. A figure has one caption.
    if (e.inputType === 'insertParagraph' && !e.isComposing) {
      const s = getSelection(), n = s.anchorNode, cap = (n?.nodeType === 3 ? n.parentElement : n)?.closest('figcaption');
      if (cap && page_.contains(cap)) {
        e.preventDefault();
        if (!s.isCollapsed) doc.track ? cut_() : exec_('delete');
        if (!cap.isConnected) return touched();
        const r = document.createRange(), p = el('p'), f = cap.closest('figure') || cap, c = getSelection();
        r.selectNodeContents(cap);
        if (cap.contains(c.anchorNode) && !no_of(c.anchorNode)) { r.setStart(c.anchorNode, c.anchorOffset); if (r.toString().replace(/[\u200b\u2060]/g, '').trim() && cap.textContent.length > r.toString().length) { p.append(r.extractContents()); from_cap = p; } }
        if (!p.textContent.replace(/[\u200b\u2060]/g, '').trim() && !p.querySelector('.eq,.cite')) p.innerHTML = '<br>';
        f.after(p); c.collapse(p, 0);
        p.scrollIntoView({ block: 'nearest' });
        return touched();
      }
    }
    // At the start of the text below a figure Backspace goes to the end of its caption. The text does not become part of the caption.
    if (/^delete.*Backward$/.test(e.inputType) && !e.isComposing && getSelection().isCollapsed) {
      const s = getSelection(), b = blockAt(), f = b?.parentElement === page_ && b.matches('p,h2,h3,h4') && b.previousElementSibling, cap = f?.matches?.('figure') && f.querySelector('figcaption'), r = cap && document.createRange();
      if (r) { r.selectNodeContents(b); r.setEnd(s.anchorNode, s.anchorOffset); if (!r.toString().replace(/[\u200b\u2060]/g, '') && !r.cloneContents().querySelector('img,.eq,.cite,.raw')) { e.preventDefault(); if (past.length > steps_) { past.pop(); stamp = 0; } if (b === from_cap) { mark(true); const x = b.firstChild; cap.append(...b.childNodes); b.remove(); from_cap = null; x ? x.nodeType === 3 ? s.collapse(x, 0) : s.collapse(cap, [...cap.childNodes].indexOf(x)) : 0; return touched(); } if (!sect_(b) && !b.textContent.replace(/[\u200b\u2060]/g, '').trim() && !b.querySelector('img,.eq,.cite,.raw')) { mark(true); b.remove(); touched(); } s.selectAllChildren(cap); s.collapseToEnd(); return; } }
    }
    if (!e.isComposing && !composing) {
      if (/^delete/.test(e.inputType)) { const back = !/Forward/.test(e.inputType), q = break_on() || /^delete(Content|Word|SoftLine|HardLine)/.test(e.inputType) && break_by(back); if (q) { e.preventDefault(); drop_break(q, back); return touched(); } }
      if (/^delete(Content|Word|SoftLine|HardLine)/.test(e.inputType) && by_eq_(!/Forward/.test(e.inputType))) { e.preventDefault(); return touched(); }
      if (single && weld_(back_)) { e.preventDefault(); return touched(); }
      // A word or a line that is taken out ends with its paragraph, also where a citation stands at the edge.
      if (single && getSelection().isCollapsed) {
        const s = getSelection(), q = e.getTargetRanges?.()[0], b = para_(s.anchorNode);
        if (q && b && page_.contains(b) && (para_(q.startContainer) !== b || para_(q.endContainer) !== b) && text_row(b)) {
          const r = document.createRange(), sub = sub_of(b)[0];
          r.selectNodeContents(b);
          if (sub) r.setEndBefore(sub);
          back_ ? r.setEnd(s.anchorNode, s.anchorOffset) : r.setStart(s.anchorNode, s.anchorOffset);
          if (!r.collapsed) {
            e.preventDefault();
            s.removeAllRanges(); s.addRange(r);
            doc.track ? erase(e) : exec_('delete');
            return touched();
          }
        }
      }
      if (over && !doc.track && /^deleteContent/.test(e.inputType)) { e.preventDefault(); return void exec_(back_ ? 'delete' : 'forwardDelete'); }
      if (moved) { e.preventDefault(); if (e.data && !((doc.track || doc.pen) && typed_(e.data))) write_at(e.data); return touched(); }
      if (!doc.track && /^delete/.test(e.inputType)) { const w = whole_(); if (w) { e.preventDefault(); if (w === 'ready') exec_('delete'); return touched(); } }
      else if (!doc.track && !doc.pen && /^insert(Text|Paragraph|LineBreak)$/.test(e.inputType) && whole_()) { e.preventDefault(); if (!getSelection().isCollapsed) exec_('delete'); exec_(e.inputType, false, e.data ?? undefined); return; }
    }
    // In place of a selection over more than one paragraph, or right up to a citation.
    if (!doc.track && !getSelection().isCollapsed && (typing || /^delete/.test(e.inputType) && !e.isComposing && !composing) && (pull_across() || e.inputType === 'insertText' && drop_in_())) {
      e.preventDefault();
      if (e.inputType === 'insertText') { if (e.data && !(doc.pen && typed_(e.data))) write_at(e.data); } else if (typing) { const n = past.length; exec_(e.inputType); if (past.length > n) past.length = n; return; }
      return touched();
    }
    if (!(doc.track || doc.pen) || e.isComposing || composing) return;
    if (doc.track && /^delete/.test(e.inputType) && !/Composition/.test(e.inputType)) { if (erase(e, over)) { e.preventDefault(); touched(); } return; }
    // Enter in place of selected text: the text is marked as deleted, then the line is broken.
    if (doc.track && /^insert(Paragraph|LineBreak)$/.test(e.inputType) && !getSelection().isCollapsed) { e.preventDefault(); const n = past.length; cut_(); exec_(e.inputType); if (past.length > n) past.length = n; return; }
    if (/^insert(Text|ReplacementText)$/.test(e.inputType)) {
      const text = e.data ?? e.dataTransfer?.getData('text/plain'), s = getSelection(), t = e.inputType === 'insertReplacementText' && e.getTargetRanges?.()[0];
      if (t) s.setBaseAndExtent(t.startContainer, t.startOffset, t.endContainer, t.endOffset);
      doc.track ? cut_() : getSelection().isCollapsed || exec_('delete');
      if (text && typed_(text)) { e.preventDefault(); touched(); }
    }
  });
  page_.addEventListener('compositionstart', () => { wake_(); past_no(); below_pic() || spare_no() || over_captions() || mark(!getSelection().isCollapsed); if (!doc.track && getSelection().isCollapsed) out_fig(); if (!doc.track) pull_across(); composing = true; if (doc.track) { cut_(); intoOwn(); } else if (doc.pen) { if (!getSelection().isCollapsed) exec_('delete'); intoInk(doc.pen); } });
  page_.addEventListener('compositionend', () => { composing = false; ends_here(); });
  // What is written in a place has the look of the template there: no leftovers of other text, and text after a heading is text.
  // A line that was centered for its picture is a normal line when the picture is gone.
  let pic_in = false, break_ahead = false, sect_up = '', sect_row = null, from_cap = null;
  function neat(kind) {
    if (pic_in && /^delete/.test(kind || '')) { const b = blockAt(); if (b?.matches('p') && !b.textContent.replace(/[\u200b\u2060]/g, '').trim() && !b.querySelector('img,.eq,.raw')) { if (b.dataset.ppr) b.dataset.ppr = b.dataset.ppr.replace(/<w:jc\b[^>]*\/>|<w:keepNext\s*\/>/g, ''); b.style.textAlign = ''; if (!b.querySelector('br')) b.append(el('br')); getSelection().collapse(b, 0); } }
    pic_in = false;
    if (!/^(insertParagraph|delete|insertFromDrop)/.test(kind || '') || composing) return;
    const s = getSelection(), n = s.anchorNode, o = s.anchorOffset;
    if (!n || !page_.contains(n)) return;
    const b = blockAt();
    let moved = false;
    // Slanted or bold words that came along keep being slanted or bold, in the size of their new place.
    for (const e of b.querySelectorAll('b[style],i[style],u[style],s[style],em[style],strong[style],sub[style],sup[style],a[style],mark[style]')) if (!e.className && !Object.keys(e.dataset).length && !looks_.has(e.getAttribute('style'))) e.removeAttribute('style');
    for (const e of b.querySelectorAll('font,span[style]')) {
      if (e.tagName !== 'FONT' && (e.className || Object.keys(e.dataset).length || looks_.has(e.getAttribute('style')))) continue;
      // Plain words that come into a bold paragraph, as the abstract of some journals, stay plain.
      const up = getComputedStyle(e.parentElement), keep = b.matches('p') && e.tagName !== 'FONT' ? { fontWeight: /^(normal|400)$/.test(e.style.fontWeight) && +up.fontWeight >= 600 && 'normal', fontStyle: e.style.fontStyle === 'normal' && up.fontStyle === 'italic' && 'normal' } : {};
      if (keep.fontWeight || keep.fontStyle) { e.removeAttribute('style'); for (const k in keep) if (keep[k]) e.style[k] = keep[k]; continue; }
      e.replaceWith(...e.childNodes); moved = true;
    }
    // The later half of a paragraph that was parted ends the section.
    const row = b.matches('ul,ol') && para_(n)?.closest('li') || b, part_up = kind === 'insertParagraph' && sect_up && (sect_(row.previousElementSibling) === sect_up && take_sect(row.previousElementSibling) || !sect_row.isConnected && !sect_(row) && sect_up);
    if (part_up) give_sect(row, part_up);
    // Before a citation the engine puts a line break at the start of the new paragraph.
    if (kind === 'insertParagraph' && !break_ahead) { let x = b.firstChild; while (hollow(x)) x = x.nextSibling; if (x?.nodeName === 'BR' && !void_(b)) x.remove(); }
    if (kind === 'insertParagraph' && !b.textContent.replace(/[\u200b\u2060]/g, '').trim() && !b.querySelector('img,.eq,.cite')) {
      if (/^(H\d|DIV)$/.test(b.tagName) && !b.matches('.refs')) { const p = el('p'); p.innerHTML = '<br>'; if (part_up) give_sect(p, part_up); b.replaceWith(p); s.collapse(p, 0); return; }
      delete b.dataset.hint;
      b.classList.remove('blank');
    }
    if (moved && n.isConnected) s.collapse(n, Math.min(o, n.nodeType === 3 ? n.length : n.childNodes.length));
  }
  exec_('defaultParagraphSeparator', false, 'p');
  // Words that came to stand between the paragraphs, as after a table and a heading were written over together, get a paragraph of their own.
  function housed_() {
    for (const n of [...page_.childNodes]) {
      if (n.nodeType === 3 ? !n.data.trim() : n.nodeType !== 1 || !n.matches('b,i,u,s,em,strong,sub,sup,span,a,font,mark')) continue;
      if (!n.parentNode || n.parentNode !== page_) continue;
      const s = getSelection(), keep = page_.contains(s.anchorNode) && [s.anchorNode, s.anchorOffset], p = el('p');
      n.before(p);
      for (let x = n, y; x && (x.nodeType === 3 || x.nodeType === 1 && x.matches('b,i,u,s,em,strong,sub,sup,span,a,font,mark,br')); x = y) { y = x.nextSibling; p.append(x); }
      if (keep && p.contains(keep[0])) s.collapse(...keep);
    }
  }
  page_.addEventListener('input', e => { if (!composing && !e.isComposing) housed_(); neat(e.inputType); if (/^delete/.test(e.inputType) && !doc.track) hollow_(); ends_here(); touched(); });
  // Tab gives a paragraph the first-line indent of the journal's file, or half an inch where the file has none. Shift and Tab take it away.
  // It is kept as a format of the paragraph, as Word does, so no spaces stand in the text and the next paragraph has it too.
  function first_line() {
    const all = doc.sheet?.styles, own = all?.[doc.map?.text]?.first;
    if (own > 0) return own;
    const used = {};
    for (const p of all ? page_.querySelectorAll(':scope>p[data-ppr]') : []) { const f = all[style_of(p)]?.first; if (f > 0) used[f] = (used[f] || 0) + 1; }
    return +Object.entries(used).sort((a, b) => b[1] - a[1])[0]?.[0] || 36;
  }
  // In a list Tab brings a line one level down, under the line above it, and Shift and Tab bring it back. What stands under it goes along.
  function nest_(r, on) {
    const at = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('li'), own = li => { const q = document.createRange(), u = [...li.children].find(x => x.matches('ul,ol')); q.selectNodeContents(li); if (u) q.setEndBefore(u); return q; };
    const hit = r.collapsed ? at ? [at] : [] : [...page_.querySelectorAll('li')].filter(li => { const q = own(li); return r.compareBoundaryPoints(Range.END_TO_START, q) < 0 && r.compareBoundaryPoints(Range.START_TO_END, q) > 0; });
    const all = hit.filter(li => !hit.some(x => x !== li && x.contains(li))), deep = li => { let n = 0; for (let e = li.parentElement; e && e !== page_; e = e.parentElement) if (e.matches('ul,ol')) n++; return n; };
    const todo = all.filter(li => on ? deep(li) < 9 && (li.previousElementSibling || hit.includes(li.previousElementSibling)) : deep(li) > 1);
    if (!todo.length) { if (on && all.length) say('The first line of a list stays at its level.'); return !!all.length; }
    const s = getSelection(), keep = [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset];
    mark(true);
    for (const li of todo) {
      const l = li.parentElement;
      if (on) {
        const up = li.previousElementSibling;
        let sub = up.matches('ul,ol') ? up : [...up.children].findLast(x => x.matches('ul,ol'));
        if (!sub) up.append(sub = el(l.tagName.toLowerCase()));
        sub.append(li);
      } else {
        const over = l.parentElement;
        if (li.nextSibling) { let sub = [...li.children].findLast(x => x.matches('ul,ol')); if (!sub) li.append(sub = l.cloneNode(false)); while (li.nextSibling) sub.append(li.nextSibling); }
        over.matches('li') ? over.after(li) : l.after(li);
        if (!l.children.length) l.remove();
      }
      for (const x of [li, ...li.querySelectorAll('li')]) {
        x.style.marginLeft = '';
        // The level in the format that came with a Word file. The indent of its own would hold the line where it was.
        if (/<w:numPr/.test(x.dataset.ppr || '')) { const n = `<w:ilvl w:val="${Math.min(8, deep(x) - 1)}"/>`; x.dataset.ppr = x.dataset.ppr.replace(/<w:ilvl\b[^>]*\/>/, '').replace(/<w:numPr>/, `<w:numPr>${n}`).replace(/<w:ind(?=[\s/>])[^>]*>/, ''); }
      }
    }
    if (keep[0]?.isConnected && keep[2]?.isConnected) s.setBaseAndExtent(...keep);
    touched();
    return true;
  }
  function indent_(on) {
    const s = getSelection(), r = s.rangeCount && s.getRangeAt(0);
    if (!r || !page_.contains(r.startContainer)) return;
    if (nest_(r, on)) return;
    const list_ = [...page_.children].filter(b => r.collapsed ? b === blockAt() : r.intersectsNode(b)).filter(b => b.matches('p:not(.refs,.caption)')), by = first_line(), at = p => parseFloat(getComputedStyle(p).textIndent) || 0, todo = list_.filter(p => on ? at(p) <= 0 : at(p) > 0);
    if (!todo.length) return;
    mark(true);
    for (const p of todo) {
      const old = p.dataset.ppr || '', body = old.replace(/^<w:pPr[^>]*?(\/>|>)|<\/w:pPr>$/g, ''), cut = body.search(/<w:(contextualSpacing|mirrorIndents|suppressOverlap|jc|textDirection|textAlignment|textboxTightWrap|outlineLvl|divId|cnfStyle|rPr|sectPr|pPrChange)(?=[\s/>])/), head = cut < 0 ? body : body.slice(0, cut), tail = cut < 0 ? '' : body.slice(cut);
      const kept = (head.match(/<w:ind(?=[\s/>])[^>]*>/)?.[0] || '').match(/w:(left|right|start|end)="[^"]*"/g) || [];
      p.dataset.ppr = `<w:pPr>${head.replace(/<w:ind(?=[\s/>])[^>]*>/, '')}<w:ind ${[...kept, `w:firstLine="${on ? Math.round(by * 20) : 0}"`].join(' ')}/>${tail}</w:pPr>`;
      p.style.textIndent = on ? `${by}pt` : '0';
    }
    touched();
  }
  // ---- Polishing. The chosen model gets the selected text, and what it changed comes back as suggestions, word by word.
  // Small pieces are asked for at the same time, so a longer selection takes hardly longer than one paragraph.
  // Citations, equations, numbers of captions and words with raised or lowered letters go along as marks, so they come back as they were.
  const FIXED = '.raw,.cite,.eq,.num,.refs,[contenteditable=false]', PART = 'p,h1,h2,h3,h4,li,ul,ol,table,figcaption,figure';
  // The letters of a paragraph as they are read now, each with its place. Text marked as deleted is left out.
  // With `skip`, blocks inside it stand for a line break and are read on their own, as in a message.
  function letters_(b, skip) {
    const out = [], lay = (n, up) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) for (let i = 0; i < c.length; i++) { const x = c.data[i]; if (x !== '\u2060' && x !== '\u200b') out.push({ n: c, i, x: x === '\n' ? ' ' : x, up }); }
        if (c.nodeType !== 1 || c.matches('del')) continue;
        if (c.matches(skip || PART)) { if (skip && out.length && !out.at(-1).e) out.push({ e: c, x: '\ufffc', t: 'line break' }); continue; }
        if (c.matches('br,img') || c.matches(FIXED)) { const t = c.tagName === 'BR' ? 'line break' : c.tagName === 'IMG' ? 'figure' : c.matches('.eq') ? `equation ${DOCX.texOf(c) || ''}`.trim() : c.textContent.replace(/[\u200b\u2060\s]+/g, ' ').trim(); if (t) out.push({ e: c, x: '\ufffc', t }); }
        else lay(c, up || c.matches('sup,sub'));
      }
    };
    lay(b, false);
    return out;
  }
  const word_ = c => c && !c.e && /[\p{L}\p{N}\p{M}]/u.test(c.x) && !/\p{Script=Han}/u.test(c.x);
  // The part of a paragraph inside the selection, in whole words, as the text to send and the pieces between its marks.
  function passage_(b, r, skip) {
    const all = letters_(b, skip), has = c => { const p = document.createRange(); c.e ? p.selectNode(c.e) : (p.setStart(c.n, c.i), p.setEnd(c.n, c.i + 1)); return r.compareBoundaryPoints(Range.END_TO_START, p) < 0 && r.compareBoundaryPoints(Range.START_TO_END, p) > 0; };
    let a = all.findIndex(has), z = all.findLastIndex(has) + 1;
    if (a < 0) return null;
    while (a && word_(all[a]) && word_(all[a - 1])) a--;
    while (z < all.length && word_(all[z - 1]) && word_(all[z])) z++;
    while (a < z && /\s/.test(all[a].x)) a++;
    while (z > a && (/\s/.test(all[z - 1].x) || skip && all[z - 1].t === 'line break')) z--;
    // `gaps` has what stands before each piece, for new words where the piece is empty.
    const own = all.slice(a, z), parts = [[]], gaps = [null];
    let text = '', marks = 0;
    for (let i = 0; i < own.length;) {
      const c = own[i];
      let k = i;
      if (!c.e && !/\s/.test(c.x)) { while (k < own.length && !own[k].e && /[^\s,;()[\]]/.test(own[k].x)) k++; if (!own.slice(i, k).some(x => x.up)) k = i; }
      if (c.e || k > i) {
        const t = c.e ? c.t : own.slice(i, k).map(x => x.x).join('');
        text += `\u27e6${++marks}:${t.replace(/[\u27e6\u27e7]/g, '').slice(0, 160)}\u27e7`;
        parts.push([]);
        i = c.e ? i + 1 : k;
        gaps.push(own[i - 1]);
      } else {
        // A word goes as a whole, so that the search for raised letters starts only at the start of a word.
        do { text += own[i].x; parts.at(-1).push(own[i++]); } while (i < own.length && !own[i].e && /[^\s,;()[\]]/.test(own[i].x) && /[^\s,;()[\]]/.test(own[i - 1].x));
      }
    }
    return /\p{L}/u.test(parts.flat().map(c => c.x).join('')) ? { b, text, parts, gaps, own, marks } : null;
  }
  const words_ = s => s.match(/\s+|\p{Script=Han}|[\p{L}\p{N}\p{M}]+(?:['’.\-][\p{L}\p{N}\p{M}]+)*|[\s\S]/gu) || [];
  const alike_ = s => /^\s+$/.test(s) ? ' ' : same_(s);
  const figures_ = s => (s.match(/\d+(?:[.,]\d+)*/g) || []).sort().join(' ');
  // What differs between two texts: from and to in the old one, and the new words there.
  function changes_(old, now) {
    const a = words_(old), b = words_(now), x = a.map(alike_), y = b.map(alike_), out = [];
    let s = 0, e = 0;
    while (s < a.length && s < b.length && x[s] === y[s]) s++;
    while (e < a.length - s && e < b.length - s && x.at(-1 - e) === y.at(-1 - e)) e++;
    const n = a.length - s - e, m = b.length - s - e, w = m + 1, t = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = x[s + i] === y[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    for (let i = 0, j = 0; i < n || j < m;) {
      if (i < n && j < m && x[s + i] === y[s + j]) { i++; j++; continue; }
      const i0 = i, j0 = j;
      while ((i < n || j < m) && !(i < n && j < m && x[s + i] === y[s + j])) if (j >= m || i < n && t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++;
      const last = out.at(-1);
      // Two changes with only a space between them are read as one.
      if (last && last[1] < s + i0 && a.slice(last[1], s + i0).every(k => /^\s+$/.test(k))) { last[1] = s + i; last[3] = s + j; } else out.push([s + i0, s + i, s + j0, s + j]);
    }
    const at = [0];
    for (const k of a) at.push(at.at(-1) + k.length);
    return out.map(([i, k, j, l]) => [at[i], at[k], b.slice(j, l).join('')]);
  }
  // The answer in the pieces between the marks, or nothing when a mark or a number is not as it was.
  function answer_(p, text) {
    const l = text.trim().split(/\u27e6(\d+)(?::[^\u27e7]*)?\u27e7/), now = l.filter((_, i) => !(i % 2)), ids = l.filter((_, i) => i % 2);
    if (ids.length !== p.marks || ids.some((k, i) => +k !== i + 1) || /[\u27e6\u27e7]/.test(now.join(''))) return null;
    const old = p.parts.map(q => q.map(c => c.x).join(''));
    if (figures_(old.join('\n')) !== figures_(now.join('\n'))) return null;
    return old.map((o, i) => changes_(o, now[i].replace(/[\r\n]+/g, ' ')));
  }
  let polishing = null;
  function busy_(on) {
    const b = $('p-ai');
    b.classList.toggle('busy', on);
    b.setAttribute('aria-busy', String(on));
    b.querySelector('.w').textContent = on ? 'Refining…' : 'AI refine';
    b.title = on ? 'Press to stop' : 'Improve wording and clarity';
  }
  // What the box says about the work: from the first moment, while it goes on, and how it ended.
  let work_ = null, tick_ = 0;
  const WHO = { gemini: 'Gemini', claude: 'Claude', openai: 'OpenAI' };
  function work_show(w) {
    work_ = w;
    clearInterval(tick_);
    if (w && !w.end) tick_ = setInterval(work_line, 500);
    refine_();
  }
  const work_line = () => progress_('p', work_?.id === doc?.id ? work_ : null);
  // The same lines stand in the box of a paper (`p`) and in that of a message (`w`).
  function progress_(of, w) {
    const box = $(of + '-refine-work');
    box.hidden = !w;
    if (!w) return;
    const gone = ((w.end || Date.now()) - w.since) / 1000, bar = $(of + '-refine-bar'), fill = bar.firstElementChild;
    // Parts that are done count. In between, the bar goes on by the time that the last one took, and never says that it is done.
    const part = w.done / w.of, by_time = w.usual ? Math.min(.94, gone / w.usual) : 0, all = Math.max(part, by_time);
    bar.hidden = !!w.end;
    bar.classList.toggle('open', !all);
    fill.style.width = all ? `${Math.round(all * 100)}%` : '';
    if (all) bar.setAttribute('aria-valuenow', Math.round(all * 100)); else bar.removeAttribute('aria-valuenow');
    const put = (k, t) => { const id = of + k; if ($(id).textContent !== t) $(id).textContent = t; };
    put('-refine-says', w.end ? w.says : w.again ? `${w.who} is busy. Asking again, try ${w.again} of 4.` : `${w.who} is editing your text…`);
    put('-refine-time', `${Math.round(gone)} s`);
    put('-refine-of', w.end ? '' : [w.of > 1 ? `${w.done} of ${w.of} parts done` : '', w.usual ? `Last time: ${Math.round(w.usual)} s` : ''].filter(Boolean).join(' · '));
    const b = $(of + '-refine-do');
    b.hidden = !!w.end && !w.bad;
    put('-refine-do', w.end ? 'Try again' : 'Stop');
    box.classList.toggle('bad', !!w.bad);
  }
  $('p-refine-do').onmousedown = e => e.preventDefault();
  $('p-refine-do').onclick = () => polish_();
  function work_again(n) { if (!polishing) return frame_()?.Papers?.refine_again?.(n); if (work_ && !work_.end) { work_.again = n; work_line(); } }
  if (!BESIDE && !window.SCHOLIA_WEB) listen('refine-again', e => { try { work_again(e.payload); } catch { /* nothing is beside */ } });
  async function no_key() {
    if (BESIDE) return say('Connect a model under Settings first.');
    const t = tabs_.find(x => x.id === doc.id) || { id: doc.id }, r = getSelection().rangeCount && page_.contains(getSelection().anchorNode) && getSelection().getRangeAt(0), at = r && [path(r.startContainer, r.startOffset), path(r.endContainer, r.endOffset)], id = doc.id;
    if (!await ask('Connect a model first', 'Refining works with your own API key for Gemini, Claude, OpenAI or another service. You enter it once, under Settings, and then come back here.', 'Enter the key')) return;
    if (doc?.id === id && await leave(true) === false) return;
    await to_key(async () => {
      await goto_(t);
      if (doc?.id !== id || !at) return;
      try { page_.focus({ preventScroll: true }); getSelection().setBaseAndExtent(...find(at[0]), ...find(at[1])); offer_(); } catch { /* the text is shown without the selection */ }
    });
  }
  async function polish_() {
    if (polishing) { polishing = null; busy_(false); work_show(null); return say('Refining stopped.'); }
    if (!doc || final_) return;
    back_();
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed || !page_.contains(s.anchorNode)) return page_.querySelector('[data-ai]') && refine_shut.has(doc.id) ? refine_show() : say('Select the text to refine first.');
    if (!prefs.helpers?.[prefs.helper]) return no_key();
    const r = s.getRangeAt(0).cloneRange(), l = chosen_blocks().filter(b => !b.matches('.blank')).map(b => passage_(b, r)).filter(Boolean), long = l.reduce((n, p) => n + p.text.length, 0);
    if (!l.length) return say('There is no text to refine here.');
    if (long > 40000) return say('Select less text at a time, up to about ten pages.');
    const job = polishing = { id: doc.id }, sets = [];
    let size = 1e9;
    for (const p of l) { if (size + p.text.length > 2500) { sets.push([]); size = 0; } sets.at(-1).push(p); size += p.text.length; }
    $('p-say').hidden = true;
    busy_(true);
    const mark_ = `refine ${prefs.helper} ${prefs.helpers[prefs.helper]?.model || ''}`;
    refine_shut.delete(doc.id);
    work_show({ id: doc.id, who: WHO[prefs.helper] || 'The model', since: Date.now(), of: sets.length, done: 0, usual: +localStorage[mark_] || 0 });
    low_open();
    const got = await Promise.allSettled(sets.map(x => invoke('polish_text', { items: x.map(p => p.text) }).then(a => { if (polishing === job) { work_.done++; work_.again = 0; work_line(); } return a; })));
    if (polishing !== job) return;
    polishing = null;
    busy_(false);
    const bad = got.find(g => g.status === 'rejected'), w = work_;
    w.end = Date.now();
    if (!bad) localStorage[mark_] = Math.max(1, (w.end - w.since) / 1000).toFixed(1);
    // The suggestions speak for themselves. Words are only needed where something was left out or went wrong.
    const ended = (t, wrong) => { w.says = t; w.bad = wrong; work_show(wrong || !n || left || moved ? w : null); say(t, wrong); };
    w.says = '';
    if (doc?.id !== job.id || final_) return say('The paper was closed before the answer came. Nothing was changed.');
    let n = 0, left = 0, moved = 0;
    const edits = [];
    sets.forEach((x, i) => got[i].status === 'fulfilled' && x.forEach((p, k) => {
      const e = answer_(p, got[i].value[k]);
      if (!e) left++;
      // Text that was changed while the model worked stays as it is.
      else if (!p.b.isConnected || p.own.some(c => c.e ? !p.b.contains(c.e) : !p.b.contains(c.n) || (c.n.data[c.i] === '\n' ? ' ' : c.n.data[c.i]) !== c.x) || p.own.length !== passage_len(p)) moved++;
      else edits.push([p, e]);
    }));
    if (edits.some(([, e]) => e.some(x => x.length))) {
      const top = $('p-scroll').scrollTop, was = doc.track;
      mark(true);
      doc.track = true;
      refining_ = true;
      try { for (const [p, e] of edits.reverse()) for (let i = p.parts.length - 1; i >= 0; i--) for (const [a, z, t] of e[i].reverse()) { suggest_(p, i, a, z, t); n++; } } finally { refining_ = false; }
      doc.track = was;
      join_(page_);
      if (!was) doc.see = true;
      refine_shut.delete(doc.id);
      mode();
      touched();
      panel();
      low_open();
      $('p-refine-list').scrollTop = 0;
      getSelection().removeAllRanges();
      $('p-scroll').scrollTop = top;
      lines_();
    }
    const more = `${left ? ` ${left} ${left === 1 ? 'paragraph was' : 'paragraphs were'} left as ${left === 1 ? 'it was' : 'they were'}, because a number or a citation would have changed.` : ''}${moved ? ` ${moved} ${moved === 1 ? 'paragraph' : 'paragraphs'} changed in the meantime and ${moved === 1 ? 'was' : 'were'} left.` : ''}`;
    if (bad) return ended(`${n ? `${n} ${n === 1 ? 'suggestion' : 'suggestions'}. A part of the text was not refined. ` : ''}${bad.reason}`, true);
    ended(n ? `${n} ${n === 1 ? 'suggestion' : 'suggestions'}. Accept or reject them under AI refine.${more}` : more.trim() || 'No changes suggested for this text.');
  }
  // How many letters lie between the first and the last one that were sent, as the paragraph is now.
  function passage_len(p) { const all = letters_(p.b), is = (c, d) => c.e ? c.e === d.e : c.n === d.n && c.i === d.i, a = all.findIndex(c => is(p.own[0], c)); return all.findLastIndex(c => is(p.own.at(-1), c)) - a + 1; }
  function suggest_(p, i, a, z, text) {
    const l = p.parts[i], s = getSelection();
    if (z > a) {
      const parts = [];
      for (const c of l.slice(a, z)) { const t = parts.at(-1); if (t?.[0] === c.n) t[2] = c.i + 1; else parts.push([c.n, c.i, c.i + 1]); }
      return swap_({ parts }, text);
    }
    // New words between two others stand after the one before them.
    if (a) s.collapse(l[a - 1].n, l[a - 1].i + 1);
    else if (l.length) s.collapse(l[0].n, l[0].i);
    else {
      const r = document.createRange(), c = p.gaps[i] || p.own[0];
      if (!p.gaps[i]) c.e ? r.setStartBefore(c.e) : r.setStart(c.n, c.i);
      else if (c.e) r.setStartAfter(c.e); else r.setStart(c.n, c.i + 1);
      s.collapse(r.startContainer, r.startOffset);
    }
    typed_(text);
  }
  // ---- How the lines of a paragraph stand between the margins. It is kept as a format of the paragraph, as Word does.
  const SIDES = [['left', 'Align left', '⌘L'], ['center', 'Center', '⌘E'], ['right', 'Align right', '⌘R'], ['justify', 'Justify', '⌘J']];
  const side_of = e => { const a = getComputedStyle(e).textAlign; return a === 'start' || a === '-webkit-auto' ? 'left' : a.replace('-webkit-', ''); };
  function chosen_blocks() {
    const s = getSelection(), r = s.rangeCount && s.getRangeAt(0), q = 'p,h1,h2,h3,h4,li,figcaption,td,th';
    if (!r || !page_.contains(r.startContainer)) return [];
    // A selection that ends at the very start of a paragraph does not take that paragraph with it, as after three clicks.
    const none = b => { if (r.collapsed || b.contains(r.startContainer)) return false; const x = document.createRange(); x.selectNodeContents(b); x.setEnd(r.endContainer, r.endOffset); return b.contains(r.endContainer) && !x.toString().replace(/[\u200b\u2060]/g, ''); };
    const n = r.startContainer, one = (n.nodeType === 3 ? n.parentElement : n).closest(q);
    return (r.collapsed ? [one || blockAt()] : [...page_.querySelectorAll(q)].filter(b => r.intersectsNode(b) && !none(b))).filter(b => b?.matches(q) && !b.closest('.refs') && !(b.matches('td,th,li') && b.querySelector('p')));
  }
  function align_(to) {
    back_();
    const all = chosen_blocks();
    if (final_ || !all.length) return;
    if (all.every(b => side_of(b) === to)) { if (to === 'left') return; to = 'left'; }
    mark(true);
    for (const b of all) {
      b.style.textAlign = to;
      if (b.matches('td,th')) continue;
      const body = (b.dataset.ppr || '').replace(/^<w:pPr[^>]*?(\/>|>)|<\/w:pPr>$/g, ''), end = body.search(/<w:(rPr|pPrChange)(?=[\s/>])/), own = (end < 0 ? body : body.slice(0, end)).replace(/<w:jc(?=[\s/>])[^>]*>/, ''), rest = end < 0 ? '' : body.slice(end), at = own.search(/<w:(textDirection|textAlignment|textboxTightWrap|outlineLvl|divId|cnfStyle|sectPr)(?=[\s/>])/), i = at < 0 ? own.length : at;
      b.dataset.ppr = `<w:pPr>${own.slice(0, i)}<w:jc w:val="${to === 'justify' ? 'both' : to}"/>${own.slice(i)}${rest}</w:pPr>`;
    }
    touched();
    where();
  }
  page_.addEventListener('keydown', e => {
    if (!(e.metaKey || e.ctrlKey)) { if (e.key === 'Tab' && !e.altKey && !e.isComposing && !final_ && !getSelection().anchorNode?.parentElement?.closest('td,th')) { e.preventDefault(); indent_(!e.shiftKey); return; } if (e.key === 'Tab') { const c = getSelection().anchorNode?.parentElement?.closest('td'); if (c) { e.preventDefault(); const all = [...c.closest('table').querySelectorAll('td')], n = all[all.indexOf(c) + (e.shiftKey ? -1 : 1)]; if (n) getSelection().collapse(n, 0); } } return; }
    if (e.getModifierState('AltGraph')) return;
    const k = e.key.toLowerCase(), c = e.code, go_ = f => { e.preventDefault(); f(); };
    if (e.altKey) {
      const h = { Digit0: 'p', Digit1: 'h2', Digit2: 'h3', Digit3: 'h4' }[c];
      if (h && !e.shiftKey) go_(() => restyle(h));
      else if (c === 'KeyE') go_(() => $('p-eq').click());
      else if (c === 'KeyR') go_(() => $('p-cite').click());
      return;
    }
    // As in Word. Newer versions of Word have Shift and minus for subscript too.
    if (c === 'Equal' || c === 'NumpadAdd' && e.shiftKey || k === '+' || e.shiftKey && c === 'Minus') { e.stopPropagation(); return go_(() => { if (!final_) act(e.shiftKey && c !== 'Minus' || k === '+' ? 'superscript' : 'subscript'); }); }
    if (e.shiftKey && c === 'KeyH') return go_(() => glow_(last_glow()));
    if (e.shiftKey && (c === 'Digit7' || c === 'Digit8')) return go_(() => list_(c === 'Digit7' ? 'ol' : 'ul'));
    const to = !e.shiftKey && SIDES.find(x => x[2] === '⌘' + k.toUpperCase());
    if (to) return go_(() => align_(to[0]));
    if (k === 'y' && !MAC) return go_(() => step(ahead, past));
    if (k === 'z') { e.preventDefault(); e.shiftKey ? step(ahead, past) : step(past, ahead); }
    if (e.key === 'Enter') { e.preventDefault(); new_page(e.shiftKey); }
    if (k === 'b' || k === 'i') { e.preventDefault(); act(k === 'b' ? 'bold' : 'italic'); }
  });
  // The arrow keys. Left to itself WebKit puts the caret in the middle of the window when it goes out of sight, so the page jumps by half a window,
  // and at the first and last line the key scrolls the page. Here the caret moves, and the page follows it by as much as is needed.
  function follow_(up) {
    const s = getSelection(), n = s.focusNode;
    if (!n || !page_.contains(n)) return;
    const r = document.createRange(), box = $('p-scroll'), v = box.getBoundingClientRect();
    r.setStart(n, s.focusOffset);
    let c = r.getClientRects(); c = c[c.length - 1];
    if (!c?.height) { const e = n.nodeType === 3 ? n.parentElement : n.childNodes[s.focusOffset]?.nodeType === 1 && n.childNodes[s.focusOffset].tagName !== 'BR' ? n.childNodes[s.focusOffset] : n; c = e.getBoundingClientRect(); if (!c.height) c = blockAt().getBoundingClientRect(); }
    c = in_window(c);
    // Of a place that is higher than a line, the end that is met first.
    const top = up ? Math.max(c.top, c.bottom - 40) : c.top, low = up ? c.bottom : Math.min(c.bottom, c.top + 40), edge = Math.min(28, v.height / 6);
    if (top < v.top + edge) box.scrollTop -= Math.ceil(v.top + edge - top); else if (low > v.bottom - edge) box.scrollTop += Math.ceil(low - v.bottom + edge);
  }
  function caret_(n, o) {
    const r = document.createRange();
    r.setStart(n, o);
    let b = [...r.getClientRects()].at(-1);
    if (!b?.height) { const e = n.nodeType === 3 ? n.parentElement : n.childNodes[o]?.nodeType === 1 ? n.childNodes[o] : n; b = e.getBoundingClientRect(); }
    return in_window(b);
  }
  const block_of = n => { while (n && n !== page_ && n.parentNode !== page_) n = n.parentNode; return n === page_ ? null : n; };
  // WebKit can stay where it is, or go the wrong way, above and below an equation on a line of its own. Then the caret goes to the next paragraph by hand.
  function past_eq_(up, more, n, o, from) {
    const s = getSelection(), b = block_of(n);
    if (!from || !b) return;
    const now = block_of(s.focusNode);
    if (now && now !== b && !!(b.compareDocumentPosition(now) & 2) === up) return;
    const c = caret_(s.focusNode, s.focusOffset), moved = (c.top + c.bottom - from.top - from.bottom) / 2;
    if (now === b && (up ? moved < -3 : moved > 3)) return;
    let t = up ? b.previousElementSibling : b.nextElementSibling;
    while (t && !t.getClientRects().length) t = up ? t.previousElementSibling : t.nextElementSibling;
    if (!t) return;
    const put = (x, i) => more ? s.extend(x, i) : s.collapse(x, i), eq = t.querySelector(':scope > .eq.wide');
    if (eq) return put(t, [...t.childNodes].indexOf(eq));
    const q = in_window(t.getBoundingClientRect()), p = document.caretRangeFromPoint?.(from.left, up ? q.bottom - 6 : q.top + 6);
    if (p && t.contains(p.startContainer) && !(p.startContainer.nodeType === 3 ? p.startContainer.parentElement : p.startContainer).closest(FIXED)) return put(p.startContainer, p.startOffset);
    const r = document.createRange();
    r.selectNodeContents(t); r.collapse(!up);
    put(r.startContainer, r.startOffset);
  }
  // Whether anything that can be seen, or the end of a paragraph, lies between two places in the text.
  function passed_(n, o, m, q) {
    const block = x => (x.nodeType === 3 ? x.parentElement : x).closest(PART + ',td,th');
    if (block(n) !== block(m)) return true;
    const r = document.createRange();
    r.setStart(n, o); r.collapse(true);
    if (r.comparePoint(m, q) < 0) r.setStart(m, q); else r.setEnd(m, q);
    if (r.collapsed) return false;
    const seen = x => x.nodeType === 3 ? false : x.matches('br,img') || x.matches(FIXED) && x.getBoundingClientRect().width > 0;
    const w = document.createTreeWalker(r.commonAncestorContainer, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, x => x.nodeType === 1 && (!r.intersectsNode(x) || x.matches(FIXED) && !seen(x)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
    for (let x = w.currentNode; x; x = w.nextNode()) {
      if (x.nodeType === 3) { if (r.intersectsNode(x) && x.data.slice(x === r.startContainer ? r.startOffset : 0, x === r.endContainer ? r.endOffset : x.length).replace(/[\u200b\u2060]/g, '')) return true; }
      else if (x !== r.commonAncestorContainer && seen(x)) { const a = document.createRange(); a.selectNode(x); if (r.compareBoundaryPoints(Range.START_TO_START, a) <= 0 && r.compareBoundaryPoints(Range.END_TO_END, a) >= 0) return true; }
    }
    return false;
  }
  page_.addEventListener('keydown', e => {
    const way = { ArrowUp: ['backward', 'line'], ArrowDown: ['forward', 'line'], ArrowLeft: ['left', 'character'], ArrowRight: ['right', 'character'] }[e.key], s = getSelection();
    if (!way || e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.metaKey || e.ctrlKey || e.altKey || !page_.isContentEditable || !s.rangeCount || !page_.contains(s.focusNode)) return;
    e.preventDefault();
    const go = () => s.modify(e.shiftKey ? 'extend' : 'move', ...way), closes = !e.shiftKey && !s.isCollapsed;
    let n = s.focusNode, o = s.focusOffset;
    const from_ = way[1] === 'line' && !closes ? caret_(n, o) : null;
    go();
    // Beside equations and citations stand marks without width. A press that only passes such marks goes on to the next place that can be seen.
    if (way[1] === 'character' && !closes) for (let i = 0; i < 40 && !passed_(n, o, s.focusNode, s.focusOffset); i++) { const was = [s.focusNode, s.focusOffset]; if (was[0] === n && was[1] === o && i) break; n = was[0]; o = was[1]; go(); if (s.focusNode === n && s.focusOffset === o) break; }
    const up = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
    if (way[1] === 'line') past_eq_(up, e.shiftKey, n, o, from_);
    follow_(up);
    // A part that was not drawn yet has its lines only now.
    requestAnimationFrame(() => follow_(up));
  });
  // Pasted text keeps its paragraphs, subscripts and superscripts. Everything else follows the template at that place.
  page_.addEventListener('paste', e => {
    e.preventDefault();
    const pic = [...e.clipboardData.files].find(f => f.type.startsWith('image/'));
    if (pic) { const old = pic_chosen(); return old ? swap_pic(old, pic) : figure(pic); }
    const clear_ = () => { if (pic_chosen() || !spare_no() && !over_captions()) mark(true); if (getSelection().isCollapsed) past_no() || out_fig() || own_line(); };
    const html = e.clipboardData.getData('text/html'), plain = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
    // A piece of a paper comes back as it was, with its citations, equations, figures and look.
    const piece = board_().copied_piece, same = piece && html.match(/data-scholia="([\w-]+)"/)?.[1] === piece.token;
    let list = same ? piece_(piece) : null;
    const alone = !same && !plain.trim() && html && board_().copied_picture, only = alone && new DOMParser().parseFromString(html, 'text/html').body;
    if (only && only.querySelectorAll('img').length === 1 && !only.textContent.trim() && !/^https?:/.test(only.querySelector('img').getAttribute('src') || '')) {
      // In a line of text the picture would stand between the words. It gets a line of its own, above its caption when that is where the cursor is.
      list = piece_(alone);
      if (!list[0]) return;
      clear_();
      const s = getSelection();
      if (doc.track) cut_(); else if (!s.isCollapsed) exec_('delete');
      const b = blockAt(), f = b?.closest('figure'), x = list[0];
      if (!x) return;
      const p = el('p'); p.append(...x.childNodes);
      if (f && !f.querySelector('img,table')) f.prepend(...p.childNodes);
      else if (b && empty_(b) && b.matches('p')) { b.replaceChildren(...p.childNodes); }
      else (f || b || page_.lastElementChild).after(p);
      if (piece_ && alone.from !== doc.id) marks();
      touched();
      renumber();
      return;
    }
    if (!same) {
      let out = safe(plain).split(/\n{2,}/).map(p => p.replace(/\n/g, ' '));
      if (html) {
        const d = new DOMParser().parseFromString(html, 'text/html'), blocks = [...d.body.querySelectorAll('p,li,h1,h2,h3,h4,td')].filter(b => !b.querySelector('p,li'));
        const line_ = n => [...n.childNodes].map(c => c.nodeType === 3 ? safe(c.data.replace(/\s+/g, ' ')) : c.nodeType !== 1 || /^(STYLE|SCRIPT)$/.test(c.tagName) ? '' : (t => t ? `<${t}>${line_(c)}</${t}>` : line_(c))({ SUP: 'sup', SUB: 'sub' }[c.tagName])).join('');
        if (blocks.length) out = blocks.map(line_); else out = [line_(d.body)];
      }
      list = out.filter(s => s.trim()).map(s => { const p = el('p'); p.innerHTML = s; p.loose = true; return p; });
    }
    if (!list.length) return;
    clear_();
    const s = getSelection();
    if (doc.track) cut_(); else if (!s.isCollapsed) { exec_('delete'); past.length > 1 && (stamp = Date.now()); }
    lay_in(list);
    housed_();
    if (same) { if (piece.from !== doc.id) as_supp_(list); DOCX.signs(page_); marks(); }
    touched();
    if (same) { renumber(); panel(); }
    if (same && BESIDE && piece.from === parent.Papers.doc?.id) for (const x of known_) if (x.kind !== 'eq' && x.n && list.some(b => b.contains(x.el))) parent.Papers.found({ kind: x.kind, series: series_of(x), n: x.n, rest: x.rest });
  });
  // ---- Pieces of a paper on the clipboard. Other programs get the text with its simple look. Scholia keeps the piece itself, also for the paper beside this one.
  const board_ = () => BESIDE ? parent : window, TEXTY = 'p,h1,h2,h3,h4';
  function copy_out(e, cut) {
    const s = getSelection();
    if (!doc || !s.rangeCount || s.isCollapsed || !page_.contains(s.anchorNode) || !page_.contains(s.focusNode) || cut && final_) return;
    // The number of a caption stays when its words are cut.
    const words_ = cut && !pic_chosen() && spare_no(true), r = s.getRangeAt(0).cloneRange(), up = n => n.nodeType === 3 ? n.parentElement : n, solid = n => { const f = up(n).closest('.raw,.cite,.eq'); return f && page_.contains(f) ? f : null; };
    const a = solid(r.startContainer), z = solid(r.endContainer);
    if (a) r.setStartBefore(a);
    if (z) r.setEndAfter(z);
    const box = el('div');
    let part = r.cloneContents();
    // A picture alone goes to other programs as the picture itself. Here it comes back from what is kept.
    board_().copied_picture = null;
    if (part.childNodes.length === 1 && part.firstChild.tagName === 'IMG') { board_().copied_picture = { html: part.firstChild.outerHTML, refs: {}, from: doc.id }; return; }
    for (let n = up(r.commonAncestorContainer); n && n !== page_ && (n.matches('ul,ol') || n.matches('figure') && part.querySelector('figcaption') && part.querySelector('img,table') || !n.matches(PART + ',td,th,tr,tbody,thead')); n = n.parentElement) { const w = n.cloneNode(false); w.append(part); part = w; }
    box.append(part);
    box.querySelectorAll('del').forEach(d => d.remove());
    box.querySelectorAll('ins').forEach(i => i.replaceWith(...i.childNodes));
    const words = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n; (n = words.nextNode());) if (/[\u200b\u2060]/.test(n.data)) n.data = n.data.replace(/[\u200b\u2060]/g, '');
    // The end of a section stays where it is: the last paragraph is copied without it.
    take_sect([...box.querySelectorAll('p,h1,h2,h3,h4,li')].at(-1) || box);
    const token = crypto.randomUUID(), refs = {};
    for (const c of box.querySelectorAll('.cite')) for (const k of (c.dataset.keys || '').split(' ')) if (doc.refs?.[k]) refs[k] = doc.refs[k];
    board_().copied_piece = JSON.parse(JSON.stringify({ token, html: box.innerHTML, refs, from: doc.id }));
    box.querySelectorAll('.raw:not(.seen),.remark,img[src^="blob:"],annotation').forEach(x => x.remove());
    for (const x of box.querySelectorAll('*')) for (const k in x.dataset) delete x.dataset[k];
    const out = el('div'), look = getComputedStyle(page_);
    out.dataset.scholia = token;
    out.style.fontFamily = look.fontFamily; out.style.fontSize = look.fontSize;
    out.append(...box.childNodes);
    e.preventDefault();
    e.clipboardData.setData('text/html', out.outerHTML);
    // As plain text, a formula is its LaTeX. By itself it would be one letter to a line.
    let plain = s.toString().replace(/[\u200b\u2060]/g, ''), from_ = 0;
    for (const q of page_.querySelectorAll('.eq')) {
      if (!r.intersectsNode(q)) continue;
      const c = q.cloneNode(true); c.querySelectorAll('annotation,.eq-no').forEach(x => x.remove());
      const l = [...c.textContent.replace(/[\s\u200b\u2060]/g, '')].map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), m = l.length && new RegExp(`\\n?${l.join('\\s*')}\\n?`, 'u').exec(plain.slice(from_)), tex = m && DOCX.texOf(q);
      if (!tex) continue;
      plain = plain.slice(0, from_ + m.index) + tex + plain.slice(from_ + m.index + m[0].length);
      from_ += m.index + tex.length;
    }
    e.clipboardData.setData('text/plain', plain);
    if (!cut) return;
    if (words_) { mark(true); words_(); } else if (doc.track) { mark(true); s.removeAllRanges(); s.addRange(r); cut_(); } else if (!over_captions()) { mark(true); exec_('delete'); housed_(); }
    touched();
  }
  page_.addEventListener('copy', e => copy_out(e, false));
  page_.addEventListener('cut', e => copy_out(e, true));
  // The blocks of a piece, ready for this paper.
  function piece_(c) {
    const box = el('div'), own = c.from === doc.id, out = [];
    box.innerHTML = clean(c.html);
    // Comments, notes and other parts that the file knows by a number can stand only once, and only in their own paper.
    const all = [...page_.querySelectorAll('.raw')], there = new Set(all.filter(x => /comment/.test(x.dataset.xml) || !x.closest('del')).map(x => x.dataset.xml));
    const raws = [...box.querySelectorAll('.raw:not(.brk)')], xml = x => x.dataset.xml || '', field = raws.filter(x => /fldChar|instrText/.test(xml(x))), n_ = k => field.filter(x => xml(x).includes(`"${k}"`)).length;
    let notes = 0;
    for (const x of raws) if (field.includes(x) ? !own || n_('begin') !== n_('end') : /w:id=|r:(id|embed|link)=/.test(xml(x)) && (!own || there.has(xml(x)))) { if (/(foot|end)noteReference/.test(xml(x))) notes++; x.remove(); }
    if (notes) say('The footnotes stay with the original text. They are not in the copy.');
    if (!own) {
      for (const x of box.querySelectorAll('[data-ppr],[data-rpr],[data-tpr],[data-cpr],img[data-xml]')) { const rev = x.matches('.rev'); for (const k of ['ppr', 'tpr', 'cpr', ...(rev ? [] : ['rpr']), ...(x.tagName === 'IMG' ? ['xml'] : [])]) delete x.dataset[k]; if (x.matches('p,h1,h2,h3,h4,li')) x.removeAttribute('style'); }
      for (const x of box.querySelectorAll('span:not([class])')) x.replaceWith(...x.childNodes);
    }
    for (const x of box.querySelectorAll('.cite')) {
      const keys = (x.dataset.keys || '').split(' ');
      if (keys.every(k => doc.refs?.[k] || c.refs[k])) { doc.refs ||= {}; for (const k of keys) doc.refs[k] ||= c.refs[k]; } else x.replaceWith(x.textContent);
    }
    if (page_.querySelector('.refs')) box.querySelectorAll('.refs').forEach(x => x.remove());
    const titled = page_.querySelector('h1')?.textContent.replace(/[\u200b\u2060]/g, '').trim();
    let line = null;
    const walk = n => {
      for (const x of [...n.childNodes]) {
        if (x.nodeType === 3 && !x.data.trim() && !line) continue;
        if (x.nodeType !== 1 || !x.matches(PART + ',td,th,tr,tbody,thead,colgroup,div')) { if (!line) { line = el('p'); line.loose = true; out.push(line); } line.append(x); continue; }
        line = null;
        if (x.matches('h1') && titled) { const p = el('p'); p.append(...x.childNodes); out.push(p); } else if (x.matches('figcaption')) { const p = el('p'); p.append(...x.childNodes); p.loose = true; out.push(p); } else if (x.matches('p,h1,h2,h3,h4,ul,ol,table,.refs') || x.matches('figure') && x.querySelector('img,table,.eq,.raw')) out.push(x); else walk(x);
        line = null;
      }
    };
    walk(box);
    // The number of a caption belongs to its figure. Elsewhere it is plain text.
    for (const b of out) if (!b.matches('figure')) b.querySelectorAll('.num').forEach(x => { if (!x.closest('figcaption')) x.replaceWith(...x.childNodes); });
    return out.filter(b => b.textContent.trim() || b.querySelector('img,.brk,.eq') || b.matches('table,figure'));
  }
  const empty_ = b => !b.textContent.replace(/[\u200b\u2060]/g, '').trim() && !b.querySelector('img,.eq,.cite,.raw');
  // The paragraph that ends a section, when this block does: the block itself, or the last line of a list.
  const ends_sect = b => { const x = b?.matches('ul,ol') ? [...b.querySelectorAll('li')].at(-1) : b; return sect_(x) ? x : null; };
  // What is pasted into the last paragraph of a section belongs to that section, so its last paragraph ends it.
  function lay_in(list) {
    const b = blockAt(), from = (list.length > 1 || !list[0].matches(TEXTY)) && ends_sect(b), next = b.nextElementSibling;
    if (!from) return lay_(list);
    const x = take_sect(from);
    lay_(list);
    close_sect(next ? next.previousElementSibling : page_.lastElementChild, x);
  }
  function close_sect(z, x) {
    const last = z.matches('ul,ol') ? [...z.querySelectorAll('li')].at(-1) : z;
    if (last?.matches(TEXTY + ',li')) return give_sect(last, x);
    const p = el('p');
    p.append(el('br'));
    give_sect(p, x);
    z.after(p);
  }
  // Puts blocks at the caret. The first goes on in the line, and what stood after the caret comes after the last.
  function lay_(list) {
    const s = getSelection(), at = s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode, held = at.closest('td,th,li,figcaption'), own = doc.track && at.closest(mineTag('ins'));
    if (doc.track) {
      const wrap = b => { let i = null; for (const x of [...b.childNodes]) { if (x.nodeType === 1 && x.matches(PART + ',tr,tbody,thead,colgroup,td,th')) { i = null; wrap(x); continue; } if (x.nodeType === 3 && !x.data.trim() && /^(UL|OL|TABLE|TBODY|THEAD|TR|FIGURE)$/.test(b.tagName)) continue; if (b.tagName === 'FIGURE') continue; if (!i) { i = fresh('ins'); x.before(i); } i.append(x); } };
      if (!(own && list.length === 1 && list[0].matches(TEXTY))) list.forEach(b => b.matches('.refs,figure') || wrap(b));
    }
    // A title goes to the empty title of the paper.
    const title = page_.querySelector('h1');
    if (list[0].matches('h1') && title && empty_(title)) { title.replaceChildren(...list.shift().childNodes); if (!list.length) { s.collapse(title, title.childNodes.length); return; } if (title.contains(s.anchorNode) || !s.rangeCount) s.collapse(title, title.childNodes.length); }
    let b = blockAt();
    const like = b.matches('p') && !b.dataset.hint ? b.cloneNode(false) : el('p'), one = list.length === 1 && list[0].matches(TEXTY);
    like.removeAttribute('id');
    const dressed = x => { if (!x.loose) return x; const p = like.cloneNode(false); p.append(...x.childNodes); return p; };
    if (one || held) {
      const first = list[0].matches(TEXTY) ? list.shift() : null;
      // A heading that fills an empty line stays a heading.
      if (first && !held && /^H/.test(first.tagName) && empty_(b) && b.matches('p')) { b.replaceWith(first); s.collapse(first, first.childNodes.length); return; }
      if (first) place_(first.innerHTML);
      for (const x of list) { const y = dressed(x); b.after(y); b = y; }
      if (list.length) s.collapse(b, b.childNodes.length);
      return;
    }
    const rest = document.createRange(), tail = b.cloneNode(false), blank = empty_(b);
    rest.setStart(s.anchorNode, s.anchorOffset);
    rest.setEnd(b, b.childNodes.length);
    if (b.matches('figure,table,ul,ol,.refs')) { /* the blocks follow it */ } else { tail.append(rest.extractContents()); tail.removeAttribute('id'); }
    if (!blank && list[0].matches('p')) { const x = list.shift(); s.collapse(b, b.childNodes.length); place_(x.innerHTML); }
    const head = b;
    for (const x of list) { const y = dressed(x); b.after(y); b = y; }
    if (head !== b && empty_(head) && head.matches('p')) head.remove();
    if (!empty_(tail)) {
      if (b.matches('p')) { const n = b.childNodes.length; b.append(...tail.childNodes); s.collapse(b, n); return; }
      b.after(tail); s.collapse(tail, 0); return;
    }
    if (b.matches('table,figure') && !b.nextElementSibling) { const p = el('p'); p.append(el('br')); b.after(p); }
    b.matches('table,figure') ? s.collapse(b.nextElementSibling, 0) : s.collapse(b, b.childNodes.length);
  }
  function place_(html) {
    const s = getSelection(), r = s.getRangeAt(0), f = r.createContextualFragment(html), last = f.lastChild;
    r.deleteContents();
    r.insertNode(f);
    if (last) { r.setStartAfter(last); r.collapse(true); s.removeAllRanges(); s.addRange(r); }
  }
  const blockAt = () => { const n = getSelection().anchorNode || page_.lastChild; let e = n.nodeType === 3 ? n.parentElement : n; if (e === page_) e = page_.children[getSelection().anchorOffset] || page_.lastElementChild; while (e.parentElement && e.parentElement !== page_) e = e.parentElement; return e; };
  let looking = 0;
  // WebKit does not color chosen formulas, so they looked left out of the selection. This colors them, outside the page itself.
  let holding_ = 0;
  function chosen_eq() {
    holding_ = 0;
    const box = $('p-held'), s = doc && getSelection();
    if (!s || !s.rangeCount || s.isCollapsed || !page_.contains(s.anchorNode)) { if (box.firstChild) box.replaceChildren(); return; }
    const o = box.getBoundingClientRect(), g = s.getRangeAt(0), seen = [0, innerHeight], out = [];
    box.replaceChildren();
    for (const e of page_.querySelectorAll('.eq')) {
      if (!g.intersectsNode(e)) continue;
      const q = in_window((e.matches('.wide') && e.firstElementChild || e).getBoundingClientRect());
      if (!q.width || q.bottom < seen[0] - 3000 || q.top > seen[1] + 3000) continue;
      const i = el('i');
      Object.assign(i.style, { left: `${q.left - o.left}px`, top: `${q.top - o.top}px`, width: `${q.width}px`, height: `${q.height}px` });
      out.push(i);
    }
    box.append(...out);
  }
  const hold_soon = () => { if (!holding_) holding_ = requestAnimationFrame(chosen_eq); };
  document.addEventListener('selectionchange', hold_soon);
  new ResizeObserver(hold_soon).observe(page_);
  $('p-scroll').addEventListener('scroll', () => { if ($('p-held').firstChild) hold_soon(); }, { passive: true });
  document.addEventListener('selectionchange', () => { const s = doc && getSelection(); if (!s || !s.rangeCount || !page_.contains(s.anchorNode)) return; caret = s.getRangeAt(0).cloneRange(); if (!looking) looking = requestAnimationFrame(() => { looking = 0; where(); }); });
  function where() {
    table_bar();
    const s = getSelection();
    if (!doc || !s.rangeCount || !page_.contains(s.anchorNode)) return;
    const b = s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode, h = b.closest('h1,h2,h3,h4,li,figcaption,p');
    $('p-style').textContent = { H1: 'Title', H2: 'Heading 1', H3: 'Heading 2', H4: 'Heading 3', LI: 'List', FIGCAPTION: 'Caption' }[h?.tagName] || 'Text';
    $('p-size').textContent = size_at(s.anchorNode);
    for (const [id, c] of [['p-b', 'bold'], ['p-i', 'italic'], ['p-sup', 'superscript'], ['p-sub', 'subscript']]) $(id).setAttribute('aria-pressed', document.queryCommandState(c));
  }
  // The number of a caption cannot be written in. A selection that was pulled a little into it is cut down by WebKit to that part of the number
  // as soon as it is set again, so its end is put at the first words of the caption instead.
  const no_of = n => (n.nodeType === 3 ? n.parentElement : n)?.closest?.('.num');
  function off_number(r, whole) {
    let a = no_of(r.startContainer);
    const z = no_of(r.endContainer);
    if (r.collapsed || (a && a === z)) return false;
    // With `whole` the number is left out too when all of one caption is chosen.
    if (whole && !a) { const c = (r.endContainer.nodeType === 3 ? r.endContainer.parentElement : r.endContainer).closest('figcaption'), n = c?.querySelector('.num'); if (n && c.contains(r.startContainer) && r.comparePoint(n, 0) === 0 && !z) a = n; }
    if (!a && !z) return false;
    if (a) {
      const w = document.createTreeWalker(a.closest('figcaption,p,td') || page_, NodeFilter.SHOW_TEXT);
      let t;
      while ((t = w.nextNode())) if (!a.contains(t) && a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) break;
      t ? r.setStart(t, 0) : r.setStartAfter(a);
    }
    if (z) r.setEndBefore(z);
    return true;
  }
  document.addEventListener('mouseup', () => setTimeout(() => {
    const s = getSelection();
    if (!doc || !s.rangeCount || s.isCollapsed || !page_.contains(s.anchorNode) || !page_.contains(s.focusNode)) return;
    const r = s.getRangeAt(0).cloneRange();
    if (off_number(r)) { s.removeAllRanges(); s.addRange(r); }
  }));
  function back_() { page_.focus({ preventScroll: true }); if (caret && page_.contains(caret.startContainer)) { off_number(caret); const s = getSelection(); s.removeAllRanges(); s.addRange(caret); } else getSelection().collapse(page_.lastElementChild, 0); }
  // While changes are tracked, other type is a change too: the words as they were are marked as deleted, and stand again in the new type.
  // Without a selection it begins at the cursor, inside the insertion or the color that is typed in.
  const TYPE = { bold: 'b', italic: 'i', superscript: 'sup', subscript: 'sub' };
  function marked_(cmd) {
    const s = getSelection();
    if (!TYPE[cmd] || !s.rangeCount || !(doc.track || doc.pen && s.isCollapsed)) return false;
    if (s.isCollapsed) {
      const in_ = (s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode).closest(`${TYPE[cmd]}${cmd === 'bold' ? ',strong' : cmd === 'italic' ? ',em' : ''}`);
      doc.track ? intoOwn() : intoInk(doc.pen);
      const at = s.anchorNode, over = at.nodeType === 3 ? at.parentElement : at, own = over.closest(doc.track ? held_('ins') : '.rev'), t = document.createTextNode('\u2060');
      if (in_) {
        if (!own?.contains(in_)) return false;
        in_.after(t);
      } else { const x = el(TYPE[cmd]); x.append(t); s.getRangeAt(0).insertNode(x); }
      s.collapse(t, 1);
      return true;
    }
    const r = s.getRangeAt(0).cloneRange(), was = document.queryCommandState(cmd), made = [];
    for (const b of page_.querySelectorAll('p,li,h1,h2,h3,h4,td,figcaption')) {
      if (!r.intersectsNode(b) || b.closest('.refs') || b.matches('td,figcaption') && b.querySelector('p,li')) continue;
      const sub = document.createRange(), under = [...b.children].find(x => x.matches('ul,ol')), no = b.querySelector('.num');
      sub.selectNodeContents(b);
      if (no) { let x = no; while (x.parentNode !== b) x = x.parentNode; sub.setStartAfter(x.contains(no) && x.textContent === no.textContent ? x : no); }
      if (under) sub.setEndBefore(under);
      if (r.compareBoundaryPoints(Range.START_TO_START, sub) > 0) sub.setStart(r.startContainer, r.startOffset);
      if (r.compareBoundaryPoints(Range.END_TO_END, sub) < 0) sub.setEnd(r.endContainer, r.endOffset);
      if (sub.collapsed) continue;
      let c = sub.commonAncestorContainer; if (c.nodeType === 3) c = c.parentNode;
      if (c.closest(held_('ins'))) { made.push(sub); continue; }
      if (c.closest('del')) continue;
      const ins = fresh('ins'), pin = document.createTextNode('\u2060'), end = sub.cloneRange();
      ins.append(sub.cloneContents());
      ins.querySelectorAll('del,.remark,.raw:not(.seen),.num').forEach(x => x.remove());
      ins.querySelectorAll('ins').forEach(x => x.replaceWith(...x.childNodes));
      if (!ins.textContent.replace(/[\u200b\u2060]/g, '').trim() && !ins.querySelector('.eq')) continue;
      end.collapse(false); end.insertNode(pin);
      const cut = document.createRange(); cut.setStart(sub.startContainer, sub.startOffset); cut.setEndBefore(pin);
      strike_(cut);
      let top = pin; while (top.parentNode !== c) top = top.parentNode;
      if (top !== pin) { const tail = document.createRange(); tail.setStartAfter(pin); tail.setEndAfter(top); const rest = tail.extractContents(); top.after(ins); if (rest.textContent) ins.after(rest); } else pin.before(ins);
      pin.remove();
      made.push(ins);
    }
    if (!made.length) return true;
    const pick = x => { const q = x.nodeType ? document.createRange() : x; if (x.nodeType) q.selectNodeContents(x); s.removeAllRanges(); s.addRange(q); };
    exec_('styleWithCSS', false, false);
    for (const [i, x] of made.entries()) { pick(x); if (document.queryCommandState(cmd) === was) exec_(cmd); made[i] = s.getRangeAt(0).cloneRange(); }
    const q = document.createRange(); q.setStart(made[0].startContainer, made[0].startOffset); q.setEnd(made.at(-1).endContainer, made.at(-1).endOffset); s.removeAllRanges(); s.addRange(q);
    return true;
  }
  function act(cmd, v) {
    if (caret && page_.contains(caret.startContainer)) off_number(caret, true);
    back_(); mark(true);
    // The numbers of captions keep the weight that the journal gives them.
    if (marked_(cmd)) return touched();
    const bold = cmd === 'bold' ? [...page_.querySelectorAll('.num')].filter(n => n.closest('b,strong')) : [];
    exec_('styleWithCSS', false, false);
    exec_(cmd, false, v);
    for (const n of bold) if (n.isConnected && !n.closest('b,strong')) { const b = document.createElement('b'); n.before(b); b.append(n); }
    touched();
  }
  // Lists are made here and not by the browser: WebKit puts the list inside the paragraph, and such a paragraph falls apart when it is read again.
  function list_(tag) {
    back_();
    const s = getSelection(), r = s.rangeCount && s.getRangeAt(0);
    if (!r || !page_.contains(r.startContainer)) return;
    if ((r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('td,figure')) return say('Lists cannot be put into tables and figures.');
    mark(true);
    const keep = [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset], swap = new Map(), move = (from, to) => { swap.set(from, to); to.append(...from.childNodes); return to; };
    const all = [...page_.children].filter(b => r.collapsed ? b === blockAt() : r.intersectsNode(b)).filter(b => b.matches('p,h2,h3,h4,ul,ol'));
    if (!all.length) return;
    const lis = all.flatMap(b => b.matches('ul,ol') ? [...b.children].filter(li => r.collapsed ? li.contains(s.anchorNode) : r.intersectsNode(li)) : []);
    if (all.every(b => b.matches(tag))) {
      // Pressed again: these lines are text once more, and the lines around them stay in the list.
      for (const li of lis) {
        const l = li.parentElement, rest = l.cloneNode(false);
        while (li.nextSibling) rest.append(li.nextSibling);
        const p = el('p'), under = [...li.children].filter(x => x.matches('ul,ol'));
        move(li, p); give_sect(p, sect_(li)); li.remove(); l.after(p);
        let at = p; for (const u of under) { at.after(u); at = u; }
        if (rest.children.length) at.after(rest);
        if (!l.children.length) l.remove();
        if (!p.childNodes.length) p.append(el('br'));
      }
    } else {
      let out = null;
      for (const b of all) {
        if (out && b.previousElementSibling !== out) out = null;
        if (!out) { out = el(tag); b.before(out); }
        if (b.matches('ul,ol')) { swap.set(b, out); out.append(...b.childNodes); } else { const li = move(b, el('li')); give_sect(li, sect_(b)); if (b.dataset.hint) li.dataset.hint = b.dataset.hint; if (!li.childNodes.length) li.append(el('br')); out.append(li); }
        b.remove();
      }
    }
    const to = n => swap.get(n) || n;
    if (to(keep[0]).isConnected && to(keep[2]).isConnected) s.setBaseAndExtent(to(keep[0]), Math.min(keep[1], (to(keep[0]).childNodes.length || to(keep[0]).length || 0)), to(keep[2]), Math.min(keep[3], (to(keep[2]).childNodes.length || to(keep[2]).length || 0)));
    touched();
  }
  function restyle(tag) {
    back_();
    mark(true);
    const s = getSelection(), r = s.getRangeAt(0), one = r.collapsed, held = [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset], swap = new Map();
    // A selection that ends before the first letter of a paragraph does not have that paragraph in it.
    const all = one ? [blockAt()] : [...page_.children].filter(b => { if (!r.intersectsNode(b)) return false; const q = document.createRange(); q.selectNodeContents(b); if (r.compareBoundaryPoints(Range.END_TO_END, q) < 0) q.setEnd(r.endContainer, r.endOffset); return b.contains(r.startContainer) || !b.contains(r.endContainer) || !!q.toString().trim(); }), list = all.filter(b => b.matches('p,h1,h2,h3,h4'));
    if (!list.length) return say('Lists, tables and figures keep their own style.');
    let last = null;
    for (const b of list) {
      const n = document.createElement(tag);
      if (b.tagName === n.tagName) { last = b; continue; }
      n.append(...b.childNodes);
      if (tag === 'h2' && BACK.test(n.textContent.trim())) n.className = 'plain';
      // The style of before is kept with the paragraph while changes are tracked.
      if (b.dataset.was) { const w = JSON.parse(b.dataset.was); if (w.t !== tag) Object.assign(n.dataset, { was: b.dataset.was, by: b.dataset.by, at: b.dataset.at }); else dressed_(n, w); }
      else if (doc.track && n.textContent.replace(/[\u200b\u2060]/g, '').trim()) { const w = { t: b.tagName.toLowerCase() }; const p = (b.dataset.ppr || '').replace(SECT_, ''); if (p && p !== '<w:pPr></w:pPr>') w.p = p; if (b.className) w.c = b.className; if (b.getAttribute('style')) w.s = b.getAttribute('style'); Object.assign(n.dataset, { was: JSON.stringify(w), by: me(), at: stamp_() }); }
      give_sect(n, sect_(b));
      b.replaceWith(n); swap.set(b, n); last = n;
    }
    const to = n => swap.get(n) || n;
    if (one) s.collapse(last, last.childNodes.length); else if (to(held[0]).isConnected && to(held[2]).isConnected) s.setBaseAndExtent(to(held[0]), held[1], to(held[2]), held[3]);
    touched();
  }
  const stamp_ = () => new Date().toISOString().slice(0, 19) + 'Z';
  const dressed_ = (n, w) => { if (w.p) n.dataset.ppr = w.p; else delete n.dataset.ppr; if (w.c) n.className = w.c; else n.removeAttribute('class'); if (w.s) n.setAttribute('style', w.s); else n.removeAttribute('style'); };
  // Paragraphs whose style was changed, and figures, tables and equations that were put in, while changes were tracked.
  const formed_ = () => [...page_.querySelectorAll('[data-was],[data-new]')];
  function form_(e, yes) {
    if (!e.isConnected) return;
    if (e.dataset.new) { if (!yes) return e.remove(); delete e.dataset.new; }
    if (e.dataset.was) {
      const w = JSON.parse(e.dataset.was);
      delete e.dataset.was;
      if (!yes) { const n = document.createElement(w.t); n.append(...e.childNodes); dressed_(n, w); give_sect(n, sect_(e)); e.replaceWith(n); return; }
    }
    delete e.dataset.by; delete e.dataset.at;
  }
  // Changes of paragraphs that came with a Word file: how they were before, and ends of paragraphs that were added or deleted.
  const CHANGE = /<w:(\w+Change)\b[^>]*?(?:\/>|>[\s\S]*?<\/w:\1>)/g, END_ = k => new RegExp(`<w:${k}\\b[^>]*?(?:\\/>|>\\s*<\\/w:${k}>)`, 'g');
  const filed_ = (c = page_) => [...c.querySelectorAll('[data-ppr],[data-rpr],[data-tpr],[data-cpr]')].filter(e => ['ppr', 'rpr', 'tpr', 'cpr'].some(k => /<w:(\w+Change|ins|del)\b/.test(e.dataset[k] || '')));
  function file_(c, yes) {
    for (const e of filed_(c)) {
      if (!c.contains(e)) continue;
      const p = e.dataset.ppr || '', row = e.tagName === 'TR' && e.dataset.rpr || '';
      if (END_(yes ? 'del' : 'ins').test(row)) { e.remove(); continue; }
      if (END_(yes ? 'del' : 'ins').test(p)) {
        // The end of this paragraph is gone, so the next one continues it.
        const next = e.nextElementSibling;
        if (!e.textContent.trim() && !e.querySelector('img')) { e.remove(); continue; }
        if (next?.tagName === e.tagName) { e.append(...next.childNodes); next.remove(); }
      }
      let old = !yes && p.match(/<w:pPrChange\b[^>]*>\s*(<w:pPr\b[\s\S]*?<\/w:pPr>|<w:pPr\s*\/>)\s*<\/w:pPrChange>/)?.[1];
      for (const k of ['ppr', 'rpr', 'tpr', 'cpr']) if (e.dataset[k]) e.dataset[k] = e.dataset[k].replace(CHANGE, '').replace(END_('ins'), '').replace(END_('del'), '');
      if (old) {
        if (/^<w:pPr\s*\/>$/.test(old)) old = '<w:pPr></w:pPr>';
        // What the change does not speak of stays: the type of the paragraph mark and the end of a section.
        e.dataset.ppr = old.replace('</w:pPr>', `${(e.dataset.ppr.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/) || [''])[0]}${(e.dataset.ppr.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/) || [''])[0]}</w:pPr>`);
        const tag = e.matches('p,h1,h2,h3,h4') && doc.map && (['h1', 'h2', 'h3', 'h4'].find(k => doc.map[k] && doc.map[k] === style_of(e)) || 'p');
        if (tag && tag !== e.tagName.toLowerCase()) { const n = document.createElement(tag); for (const a of e.attributes) n.setAttribute(a.name, a.value); n.append(...e.childNodes); e.replaceWith(n); }
      }
    }
  }

  // A figure of which the picture was deleted would leave an empty place in the middle of the page, with the cursor in it. It becomes a normal line again.
  function bare_() {
    let did = 0;
    const s = getSelection(), n = s.rangeCount ? s.anchorNode : null;
    for (const f of page_.querySelectorAll('figure')) {
      if (f.querySelector('img,table,svg,.raw,.eq')) continue;
      const in_ = n && f.contains(n), cap = f.querySelector('figcaption'), said_ = cap && !/^\W*(describe the (figure|table|picture)\W*)?$/i.test([...cap.childNodes].filter(c => !(c.nodeType === 1 && (c.matches('.num') || c.querySelector('.num')))).map(c => c.textContent).join('').replace(/[\u200b\u2060]/g, ''));
      const loose_text = [...f.childNodes].filter(c => c !== cap && c.textContent.replace(/[\u200b\u2060]/g, '').trim());
      const p = el('p');
      if (loose_text.length) p.append(...loose_text); else p.innerHTML = '<br>';
      if (!said_) f.replaceWith(p);
      else if (loose_text.length) f.before(p);
      else if ([...f.childNodes].some(c => c !== cap)) { [...f.childNodes].forEach(c => c !== cap && c.remove()); if (in_ && !cap.contains(n)) { const t = [...cap.childNodes].find(c => c.nodeType === 3); s.collapse(t || cap, 0); } did++; continue; }
      else continue;
      did++;
      if (in_) p.contains(n) && n.nodeType === 3 ? 0 : s.collapse(p, loose_text.length ? p.childNodes.length : 0);
    }
    return did;
  }
  // A click beside a line selects the line, as in Word. Pulling down takes more lines, and two clicks take the paragraph.
  let row_at = null;
  const beside_line = e => { const r = in_window(page_.getBoundingClientRect()), z = +getComputedStyle(page_).zoom || 1; return e.target === page_ && e.clientX > r.left && e.clientX < r.left + parseFloat(page_.style.paddingLeft) * z - 3; };
  function row_of_(y) {
    const l = [...page_.children].filter(b => b.offsetHeight), at = b => in_window(b.getBoundingClientRect());
    let b = l.find(b => at(b).bottom >= y) || l.at(-1);
    if (!b) return null;
    const i = l.indexOf(b), r = at(b);
    if (y < r.top && i && r.top - y > y - at(l[i - 1]).bottom) b = l[i - 1];
    const q = document.createRange(), all = document.createRange(), c = at(b);
    all.selectNodeContents(b);
    if (b.matches('figure,table,.refs') || !b.textContent.trim()) { q.selectNodeContents(b); if (b.matches('p,h1,h2,h3,h4') && b.nextElementSibling && !b.querySelector('img')) q.setEnd(b.nextElementSibling, 0); return [q, b]; }
    // The line is found by the places of its letters.
    const ys = Math.min(Math.max(y, c.top + 1), c.bottom - 1), w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    let first = null, last = null, best = null;
    const lines = [];
    for (const x of [...all.getClientRects()].map(in_window)) if (x.height > 2) { const z = lines.at(-1); if (z && (x.top + x.bottom) / 2 < z[1] && (x.top + x.bottom) / 2 > z[0]) { z[0] = Math.min(z[0], x.top); z[1] = Math.max(z[1], x.bottom); } else if (z && x.bottom <= z[1]) continue; else lines.push([x.top, x.bottom]); }
    best = lines.reduce((m, z) => !m || Math.abs((z[0] + z[1]) / 2 - ys) < Math.abs((m[0] + m[1]) / 2 - ys) ? z : m, null);
    if (!best) return [all, b];
    const spot = (n, i) => { q.setStart(n, i); q.setEnd(n, Math.min(n.length, i + 1)); const l = [...q.getClientRects()].at(-1); if (!l) return 0; const m = in_window(l), v = (m.top + m.bottom) / 2; return v < best[0] ? -1 : v > best[1] ? 1 : 0; };
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.length || !n.parentElement.getClientRects().length) continue;
      let a = 0, z = n.length;
      while (a < z) { const m = (a + z) >> 1; spot(n, m) < 0 ? a = m + 1 : z = m; }
      let f = a; z = n.length;
      while (a < z) { const m = (a + z) >> 1; spot(n, m) <= 0 ? a = m + 1 : z = m; }
      if (a > f) { first ||= [n, f]; last = [n, a]; }
    }
    if (!first) return [all, b];
    const cut = first[0].parentElement.closest('.brk');
    if (cut) { q.selectNode(cut); return [q, b]; }
    q.setStart(...first); q.setEnd(...last);
    return [q, b];
  }
  const take_ = (a, b) => { const s = getSelection(), up = b.compareBoundaryPoints(Range.START_TO_START, a) < 0; up ? s.setBaseAndExtent(a.endContainer, a.endOffset, b.startContainer, b.startOffset) : s.setBaseAndExtent(a.startContainer, a.startOffset, b.endContainer, b.endOffset); };
  page_.addEventListener('mousedown', e => {
    if (e.button || e.ctrlKey || e.metaKey || !beside_line(e)) return;
    const l = row_of_(e.clientY);
    if (!l) return;
    e.preventDefault();
    page_.focus({ preventScroll: true });
    let r = l[0];
    if (e.detail === 2) r.selectNodeContents(l[1]);
    if (e.detail > 2) r.selectNodeContents(page_);
    if (e.shiftKey && getSelection().rangeCount && page_.contains(getSelection().anchorNode)) { const s = getSelection(), a = document.createRange(); a.setStart(s.anchorNode, s.anchorOffset); take_(a, r); return; }
    take_(r, r);
    row_at = r.cloneRange();
    if (e.detail > 2) return;
    // At the upper or lower edge the page goes on by itself, faster the further the mouse is out, and the lines that come into sight are taken too.
    const box = $('p-scroll');
    let y = e.clientY, moved = false, timer = 0;
    const reach = () => { if (!row_at || !moved) return; const v = box.getBoundingClientRect(), x = row_of_(Math.max(v.top + 1, Math.min(v.bottom - 1, y))); if (x) take_(row_at, x[0]); };
    const roll = () => { const v = box.getBoundingClientRect(), by = y > v.bottom - 24 ? y - v.bottom + 24 : y < v.top + 24 ? y - v.top - 24 : 0; if (moved && by) box.scrollTop += Math.sign(by) * Math.min(40, 4 + Math.abs(by) / 2); };
    const go = m => { if (Math.abs(m.clientY - e.clientY) > 3) moved = true; y = m.clientY; reach(); };
    const end = () => { row_at = null; clearInterval(timer); removeEventListener('mousemove', go); removeEventListener('mouseup', end); removeEventListener('blur', end); removeEventListener('mousedown', end, true); box.removeEventListener('scroll', reach); };
    timer = setInterval(roll, 30);
    addEventListener('mousemove', go); addEventListener('mouseup', end); addEventListener('blur', end); addEventListener('mousedown', end, true); box.addEventListener('scroll', reach, { passive: true });
  });
  page_.addEventListener('pointermove', e => { if (e.buttons) return; page_.classList.toggle('margin_', beside_line(e)); page_.classList.toggle('label_', !!label_at(e)); });
  PRESS.steady(page_, { skip: e => beside_line(e) || !!pic_(e) || !e.shiftKey && !!break_at(e) });
  // ---- The format of one piece of text for another.
  let brush_ = null, brushing = 0;
  const DRESS = 'b,strong,i,em,u,s,strike,sup,sub,font,span.rev,span.face_,span[data-rpr]:not(.raw,.cite,.eq,.num,.remark)', SORT_ = 'p,h1,h2,h3,h4';
  const covers_ = (r, b) => { const q = document.createRange(); q.selectNodeContents(b); if (r.compareBoundaryPoints(Range.START_TO_START, q) > 0) q.setStart(r.startContainer, r.startOffset); if (r.compareBoundaryPoints(Range.END_TO_END, q) < 0) q.setEnd(r.endContainer, r.endOffset); return q.toString().trim() === b.textContent.trim(); };
  function brush_take() {
    back_();
    const s = getSelection(), r = s.getRangeAt(0), w = document.createTreeWalker(page_, NodeFilter.SHOW_TEXT);
    let n = null;
    if (r.collapsed) n = r.startContainer.nodeType === 3 ? r.startContainer : r.startContainer.childNodes[r.startOffset] || r.startContainer;
    else for (let x = w.nextNode(); x; x = w.nextNode()) if (r.intersectsNode(x) && x.data.trim() && !(x === r.startContainer && r.startOffset === x.length)) { n = x; break; }
    if (!n) return false;
    const b = block_(n), marks_on = [];
    for (let e = n.nodeType === 1 ? n : n.parentElement; e && e !== b; e = e.parentElement) if (e.matches(DRESS)) { const c = e.cloneNode(false); c.removeAttribute('id'); marks_on.unshift(c); }
    brush_ = { marks: marks_on, block: b.matches(SORT_) && !b.matches('.caption') && (r.collapsed || covers_(r, b)) ? { tag: b.tagName.toLowerCase(), ppr: (b.dataset.ppr || '').replace(SECT_, ''), css: b.style.cssText, plain: b.matches('.plain') } : null, all: !r.collapsed };
    return true;
  }
  function brush_put() {
    const s = getSelection();
    if (!brush_ || !s.rangeCount || !page_.contains(s.anchorNode) || final_) return;
    const click = s.isCollapsed, whole_ = click && brush_.block;
    if (click && !whole_) { s.modify('move', 'backward', 'word'); s.modify('extend', 'forward', 'word'); }
    let r = s.getRangeAt(0).cloneRange();
    const blocks = [...page_.children].filter(b => r.intersectsNode(b));
    mark(true);
    const all = [], made = [], [a, i, z, j] = [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
    if (whole_ ? brush_.marks.length && brush_.all : true) {
      const w = document.createTreeWalker(page_, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) if ((whole_ ? blocks[0].contains(n) : r.intersectsNode(n)) && !n.parentElement.closest('.raw,.num,.eq,.refs,.remark')) all.push(n);
    }
    for (let n of all) {
      const to = !whole_ && n === z ? j : n.length, from = !whole_ && n === a ? i : 0;
      if (from >= to || !n.isConnected) continue;
      let x = n.parentElement.closest('.cite');
      if (x && made.includes(x)) continue;
      if (!x) { if (to < n.length) n.splitText(to); if (from) n = n.splitText(from); x = n; }
      // The piece leaves what it was dressed in, and the text around it keeps that.
      for (let p = x.parentElement; p && p !== page_ && p.matches(DRESS); p = x.parentElement) {
        const [q, t] = [p.cloneNode(false), p.cloneNode(false)];
        while (x.previousSibling) q.prepend(x.previousSibling);
        while (x.nextSibling) t.append(x.nextSibling);
        p.replaceWith(...(q.firstChild ? [q] : []), x, ...(t.firstChild ? [t] : []));
      }
      made.push(x);
      let out = x;
      for (const m of [...brush_.marks].reverse()) { const c = m.cloneNode(false); out.replaceWith(c); c.append(out); out = c; }
    }
    let last = null;
    if (brush_.block) for (const b of blocks) {
      if (!b.matches(SORT_) || b.matches('.caption') || !click && !covers_(made.length ? (() => { const q = document.createRange(); q.setStartBefore(made[0]); q.setEndAfter(made.at(-1)); return q; })() : r, b)) continue;
      const k = brush_.block, n = b.tagName.toLowerCase() === k.tag ? b : el(k.tag);
      if (n !== b) { n.append(...b.childNodes); b.replaceWith(n); }
      n.style.cssText = k.css; if (!k.css) n.removeAttribute('style');
      const x = sect_(b);
      if (k.ppr) n.dataset.ppr = k.ppr; else delete n.dataset.ppr;
      give_sect(n, x);
      n.classList.toggle('plain', k.plain); if (!n.className) n.removeAttribute('class');
      last = n;
    }
    const q = document.createRange();
    if (made.length && !click) { q.setStartBefore(made[0]); q.setEndAfter(made.at(-1)); s.removeAllRanges(); s.addRange(q); } else if (last) s.collapse(last, last.childNodes.length);
    marks(); touched(); renumber();
    if (brushing < 2) brush_off();
  }
  function brush_off() { brushing = 0; $('p-brush').setAttribute('aria-pressed', 'false'); page_.classList.remove('brush_'); }
  $('p-brush').onclick = e => {
    if (e.detail > 1 && brushing) { brushing = 2; return; }
    if (brushing) return brush_off();
    if (final_ || !brush_take()) return;
    brushing = 1;
    $('p-brush').setAttribute('aria-pressed', 'true');
    page_.classList.add('brush_');
  };
  document.addEventListener('mouseup', e => { if (brushing && page_.contains(e.target)) setTimeout(brush_put); });
  document.addEventListener('keydown', e => {
    if (!doc || $('paper').hidden) return;
    if (brushing && e.key === 'Escape') { e.preventDefault(); brush_off(); }
    if ((e.metaKey || e.ctrlKey) && e.altKey && e.code === 'KeyC' && chosen_ink()) { e.preventDefault(); brush_take(); say('The format is copied. Choose other text and press ⌥⌘V.'); }
    if ((e.metaKey || e.ctrlKey) && e.altKey && e.code === 'KeyV' && brush_ && page_.contains(document.activeElement)) { e.preventDefault(); brush_put(); }
  });

  // ---- Figures, tables and equations
  function insertBlock(html) {
    back_();
    mark(true);
    const b = blockAt(), t = document.createElement('template');
    t.innerHTML = html;
    const n = t.content.firstElementChild;
    if (doc.track && !n.matches('.refs')) Object.assign(n.dataset, { new: '1', by: me(), at: stamp_() });
    const void_line = !b.textContent.trim() && b.matches('p') && !b.dataset.hint && !b.querySelector('img,.eq'), from = ends_sect(b);
    // What goes in at the end of a section stays in that section.
    if (from && void_line) b.before(n);
    else {
      b.after(n);
      if (from) close_sect(n, take_sect(from));
      if (!n.nextElementSibling) n.after(Object.assign(el('p'), { innerHTML: '<br>' }));
      if (void_line) b.remove();
    }
    touched();
    renumber();
    n.scrollIntoView({ block: 'nearest' });
    return n;
  }
  const caption = (kind, hint, series) => `<figcaption><b><span class="num" contenteditable="false" data-kind="${kind}"${series === undefined ? '' : ` data-series="${safe(series).replace(/"/g, '&quot;')}"`}></span></b>${hint}</figcaption>`;
  // The data of a picture file, as Word and LaTeX take it.
  async function picture_(f) {
      let src = `data:${f.type};base64,${await read64(f)}`;
      const i = new Image();
      await new Promise((ok, no) => { i.onload = ok; i.onerror = () => no(`${f.name || 'The picture'} cannot be shown. Use PNG, JPEG or SVG.`); i.src = src; });
      // Word and LaTeX take PNG and JPEG. Anything else is redrawn at three times its size.
      if (!/png|jpeg/.test(f.type)) { const c = document.createElement('canvas'), k = Math.min(3, 4000 / i.naturalWidth); c.width = i.naturalWidth * k; c.height = i.naturalHeight * k; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); src = c.toDataURL('image/png'); }
      return keepPicture(src);
  }
  async function figure(f, series) {
    try {
      const src = await picture_(f), n = insertBlock(`<figure><img alt="">${caption('figure', 'Describe the figure.', series)}</figure>`);
      n.querySelector('img').src = src;
    } catch (e) { say(String(e), true); }
  }
  function table(rows = 3, cols = 3, series) {
    const r = n => `<tr>${`<td>${n}</td>`.repeat(cols)}</tr>`;
    const f = insertBlock(`<figure>${caption('table', 'Describe the table.', series)}<table data-lines="${/^(word|plain)$/.test(doc.template || 'plain') ? 'all' : 'three'}"><tbody>${r('Heading')}${r('<br>').repeat(rows - 1)}</tbody></table></figure>`);
    getSelection().collapse(f.querySelector('td').firstChild, 0);
    table_bar();
  }
  // ---- Page breaks. In Word they are real breaks; here they show as a line.
  const BREAK = '<w:r><w:br w:type="page"/></w:r>';
  function new_page(empty) {
    const p = insertBlock('<p></p>'), b = el('span', 'raw seen brk' + (empty ? ' empty' : ''), empty ? 'Blank page' : 'Page break');
    b.contentEditable = 'false';
    b.dataset.xml = empty ? BREAK + BREAK : BREAK;
    p.append(b);
    // At the end of a section the new page is still in that section.
    if (sect_(p)) { const q = el('p'); q.append(el('br')); give_sect(q, take_sect(p)); p.after(q); }
    getSelection().collapse(p.nextElementSibling, 0);
    p.nextElementSibling.scrollIntoView({ block: 'nearest' });
    touched();
  }
  const PAGE = {
    journal: () => change_(), break: () => new_page(), empty: () => new_page(true),
    lines: () => { const by = every_() ? 0 : doc.sheet?.lines?.by || 1; Object.assign(doc.look, { by, lines: !!by }); lines_(); dirty = true; save(); },
    five: () => { doc.look.by = every_() === 5 ? 1 : 5; doc.look.lines = true; lines_(); dirty = true; save(); },
    marks: () => { marks_ = !marks_; localStorage.marks = marks_ ? 'yes' : 'no'; marks(); },
  };
  $('p-page-new').onclick = () => { const by = every_(); menu($('p-page-new'), '', [['break', 'Page break', 'What follows starts on a new page (⌘↩)'], ['empty', 'Blank page'], null, ['lines', by ? 'Hide line numbers' : 'Show line numbers'], ...(by ? [['five', by === 5 ? 'Number every line' : 'Number every fifth line']] : []), ['marks', marks_ ? 'Hide spaces and paragraph marks' : 'Show spaces and paragraph marks'], null, ...(WEB ? [] : [['journal', 'Change the template…', sort_(doc)]])], '', k => k === 'journal' ? setTimeout(PAGE[k]) : PAGE[k]()); };
  $('p-font').onclick = () => { const some = chosen_ink(), n = caret?.startContainer, at = some && n ? first_(getComputedStyle(n.nodeType === 3 ? n.parentElement : n).fontFamily) : doc.look.font; menu($('p-font'), some ? 'Font of the selected text' : 'Font of the whole paper', [...FACES.map(([f, t]) => [f, f, t]), ...(FACES.some(([f]) => f === at) ? [] : [[at, at, 'Used now']])], some || !doc.sheet || doc.look.face ? at : '', face_); for (const b of $('menu').querySelectorAll('button')) b.style.fontFamily = `"${b.querySelector('.two').firstChild.data}", sans-serif`; };
  $('p-size').onmousedown = e => e.preventDefault();
  $('p-size').onclick = () => {
    const some = chosen_ink(), at = some && caret ? size_at(caret.startContainer) : doc.look.size, rows = some ? rows_at(chosen_blocks()[0]) : doc.look.even || doc.sheet?.normal.line || doc.look.spacing;
    menu($('p-size'), some ? 'Size of the selected text' : 'Size of the whole paper', [...[...new Set([...SIZES, at])].sort((a, b) => a - b).map(n => ['s' + n, `${n} pt`]), some ? 'Line spacing of the selected paragraphs' : 'Line spacing of the whole paper', ...ROWS.map(([n, t]) => ['l' + n, t])], 's' + at, k => k[0] === 's' ? sizing_(+k.slice(1)) : rows_of_(+k.slice(1)));
    const l = [...$('menu').querySelectorAll('button')].slice(-ROWS.length), i = ROWS.findIndex(([n]) => Math.abs(n - rows) < .04);
    l[i]?.setAttribute('aria-checked', 'true');
  };
  $('p-align').onmousedown = e => e.preventDefault();
  $('p-align').onclick = () => { const l = new Set(chosen_blocks().map(side_of)); menu($('p-align'), '', SIDES.map(([k, t, key]) => [k, t, keyed(key)]), l.size === 1 ? [...l][0] : '', align_); };
  $('p-list').onclick = () => menu($('p-list'), '', [['ul', 'Bullets'], ['ol', 'Numbers']], '', list_);
  // ---- The table under the cursor can grow and shrink. A small bar above it holds the numbers of rows and columns.
  const cell_ = () => { const s = getSelection(), n = s.rangeCount && s.anchorNode, c = (n?.nodeType === 3 ? n.parentElement : n)?.closest?.('td'); return c && page_.contains(c) ? c : null; };
  const wide_ = t => Math.max(1, ...[...t.rows].map(r => [...r.cells].reduce((n, c) => n + c.colSpan, 0)));
  let at_ = null;
  function table_bar() {
    const c = !final_ && (cell_() || ($('t-bar').contains(document.activeElement) && at_?.isConnected ? at_ : null)), b = $('t-bar');
    at_ = c || null;
    b.hidden = !c;
    if (!c) return;
    const t = c.closest('table'), box = $('p-body').getBoundingClientRect(), r = in_window(t.getBoundingClientRect()), v = $('p-scroll').getBoundingClientRect();
    if (document.activeElement !== $('t-rows')) $('t-rows').value = t.rows.length;
    if (document.activeElement !== $('t-cols')) $('t-cols').value = wide_(t);
    const f = t.closest('figure'), words = f?.firstElementChild?.matches('figcaption') && f.firstElementChild, under = words && r.bottom + b.offsetHeight + 14 < v.bottom;
    // Not over the caption: the bar goes below the table, or beside the words when there is no room.
    let left_ = r.left;
    if (words && !under) { const q = document.createRange(); q.selectNodeContents(words); const last = [...q.getClientRects()].at(-1); if (last) left_ = Math.max(left_, in_window(last).right + 14); }
    b.style.left = `${Math.max(8, Math.min(left_ - box.left, v.right - box.left - b.offsetWidth - 16))}px`;
    b.style.top = `${Math.max(v.top - box.top + 6, Math.min(under ? r.bottom - box.top + 8 : r.top - box.top - b.offsetHeight - 8, v.bottom - box.top - b.offsetHeight - 6))}px`;
  }
  function empty_cell(like) {
    const n = el('td');
    if (like?.dataset.cpr) n.dataset.cpr = like.dataset.cpr.replace(/<w:(gridSpan|vMerge|hMerge)\b[^>]*\/>/g, '');
    n.innerHTML = '<br>';
    if (like?.firstElementChild?.matches('p')) { const p = like.firstElementChild.cloneNode(false); p.innerHTML = '<br>'; n.replaceChildren(p); }
    return n;
  }
  const grid_ = (t, d, i) => { if (!t.dataset.tpr) return; const l = t.dataset.tpr.match(/<w:gridCol\b[^>]*\/>/g); if (!l) return; d > 0 ? l.splice(i + 1, 0, l[Math.min(i, l.length - 1)]) : l.splice(i, 1); t.dataset.tpr = t.dataset.tpr.replace(/<w:tblGrid>[\s\S]*<\/w:tblGrid>/, `<w:tblGrid>${l.join('')}</w:tblGrid>`).replace(/<w:tblGrid\b([^>]*)>[\s\S]*<\/w:tblGrid>/, (a, x) => `<w:tblGrid${x}>${l.join('')}</w:tblGrid>`); };
  // The place of a cell counted in columns, as a cell can be as wide as several.
  const col_ = c => { let n = 0; for (let x = c.previousElementSibling; x; x = x.previousElementSibling) n += x.colSpan; return n; };
  function row_(t, tr, before) { const n = tr.cloneNode(false); for (const c of tr.cells) { const e = empty_cell(c); e.colSpan = c.colSpan; n.append(e); } before ? tr.before(n) : tr.after(n); return n; }
  function col_add(t, i, before) { for (const r of t.rows) { let n = 0, c = null; for (const x of r.cells) { c = x; if (i < n + x.colSpan) break; n += x.colSpan; } if (!c) continue; if (c.colSpan > 1 && (before ? i > n : i < n + c.colSpan - 1)) { c.colSpan++; c.dataset.cpr = (c.dataset.cpr || '').replace(/(<w:gridSpan w:val=")\d+/, `$1${c.colSpan}`); } else before ? c.before(empty_cell(c)) : c.after(empty_cell(c)); } grid_(t, 1, i); }
  function col_del(t, i) { if (wide_(t) < 2) return; for (const r of t.rows) { let n = 0; for (const x of [...r.cells]) { if (i < n + x.colSpan) { if (x.colSpan > 1) { x.colSpan--; x.dataset.cpr = (x.dataset.cpr || '').replace(/(<w:gridSpan w:val=")\d+/, `$1${x.colSpan}`); } else x.remove(); break; } n += x.colSpan; } } grid_(t, -1, i); }
  function table_do(k, value) {
    const c = at_ || cell_();
    if (!c) return;
    mark(true);
    const t = c.closest('table'), tr = c.parentElement, i = col_(c), cols_ = t.querySelector(':scope>colgroup') && parts_(t);
    if (k === 'rows') { while (t.rows.length < value) row_(t, t.rows[t.rows.length - 1]); while (t.rows.length > value) t.rows[t.rows.length - 1].remove(); }
    if (k === 'cols') { while (wide_(t) < value) col_add(t, wide_(t) - 1); while (wide_(t) > value) col_del(t, wide_(t) - 1); }
    if (k === 'above' || k === 'below') row_(t, tr, k === 'above');
    if (k === 'left' || k === 'right') col_add(t, k === 'left' ? i : i + c.colSpan - 1, k === 'left');
    if (k === 'row-') t.rows.length > 1 && tr.remove();
    if (k === 'col-') col_del(t, i);
    if (k === 'all') { const f = t.closest('figure') || t; const n = f.nextElementSibling || f.previousElementSibling; f.remove(); if (n) getSelection().collapse(n, 0); }
    if (/^lines-/.test(k)) t.dataset.lines = k.slice(6);
    if (k === 'even') size_(t, Array(wide_(t)).fill(1));
    if (k === 'full') t.setAttribute('style', 'width:100%'), size_(t, parts_(t));
    if (k === 'fit') { t.querySelector(':scope>colgroup')?.remove(); t.removeAttribute('style'); for (const r of t.rows) r.removeAttribute('style'); delete t.dataset.sized; }
    if (cols_ && t.isConnected && wide_(t) !== cols_.length) { const n = wide_(t), l = [...cols_], j = k === 'cols' ? l.length : k === 'right' ? i + c.colSpan : i; if (n > l.length) l.splice(j, 0, ...Array(n - l.length).fill(l.reduce((a, b) => a + b, 0) / l.length)); else k === 'cols' ? l.length = n : l.splice(j, l.length - n); size_(t, l); }
    if (at_ && !at_.isConnected) { at_ = t.isConnected ? t.rows[Math.min(tr.rowIndex >= 0 ? tr.rowIndex : t.rows.length - 1, t.rows.length - 1)]?.cells[0] : null; if (at_) getSelection().collapse(at_, 0); }
    touched();
    renumber();
    table_bar();
  }
  for (const [id, k, most] of [['t-rows', 'rows', 200], ['t-cols', 'cols', 40]]) {
    $(id).onchange = () => { const v = Math.max(1, Math.min(most, Math.round(+$(id).value) || 1)); $(id).value = v; table_do(k, v); };
    $(id).onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); $(id).onchange(); } };
  }
  const table_menu = (from, keep_) => menu(from, '', [['above', 'Insert a row above'], ['below', 'Insert a row below'], ['left', 'Insert a column to the left'], ['right', 'Insert a column to the right'], null, ['lines-all', 'All borders'], ['lines-three', 'Three lines', 'As journals ask for'], ['lines-none', 'No borders'], null, ['even', 'Columns of equal width'], ['full', 'As wide as the text'], ['fit', 'Fit to the words'], ...name_entry(at_), ...(may_move(item_at(at_)) ? [['supp', 'Move to the supplement', 'The text follows with its new number']] : []), ...order_entry(item_at(at_)), null, ['row-', 'Delete this row'], ['col-', 'Delete this column'], ['all', 'Delete the table']], '', k => { at_ = keep_; /_$/.test(k) && k !== 'order_' ? setTimeout(name_do, 0, k, keep_, from) : k === 'supp' ? setTimeout(to_supp, 0, keep_) : k === 'order_' ? setTimeout(in_order, 0, item_at(keep_)) : table_do(k); });
  $('t-more').onclick = () => table_menu($('t-more'), at_);
  $('p-scroll').addEventListener('scroll', () => { $('p-go').hidden = true; if (!$('t-bar').hidden) table_bar(); }, { passive: true });
  // ---- Sizes and lines of a table. The widths are parts of the table and stand in <col>, so that every row has the same edges.
  const parts_ = t => {
    const n = wide_(t), had = [...t.querySelectorAll(':scope>colgroup>col')].map(c => parseFloat(c.style.width) || 0);
    if (had.length === n && had.every(x => x > 0)) return had;
    const r = [...t.rows].find(r => r.cells.length === n), all = r ? [...r.cells].map(c => c.getBoundingClientRect().width) : Array(n).fill(1), sum = all.reduce((a, b) => a + b, 0) || 1;
    return all.map(x => x / sum * 100);
  };
  function size_(t, l) {
    const sum = l.reduce((a, b) => a + b, 0) || 1;
    let g = t.querySelector(':scope>colgroup');
    if (!g) t.prepend(g = el('colgroup'));
    while (g.children.length > l.length) g.lastChild.remove();
    while (g.children.length < l.length) g.append(el('col'));
    l.forEach((x, i) => g.children[i].setAttribute('style', `width:${(x / sum * 100).toFixed(2)}%`));
    t.dataset.sized = '1';
  }
  const EDGE = 5;
  // The line under the pointer: the right side of a column, or the lower side of a row.
  function edge_(e) {
    if (final_) return null;
    const c = e.target.closest?.('td'), t = c?.closest('table');
    if (!t || !page_.contains(t)) return null;
    const r = in_window(c.getBoundingClientRect()), i = col_(c);
    if (r.right - e.clientX < EDGE) return { t, i: i + c.colSpan - 1 };
    if (e.clientX - r.left < EDGE && i) return { t, i: i - 1 };
    if (r.bottom - e.clientY < EDGE) return { t, tr: c.parentElement };
    if (e.clientY - r.top < EDGE && c.parentElement.previousElementSibling) return { t, tr: c.parentElement.previousElementSibling };
    return null;
  }
  let pull_ = null;
  page_.addEventListener('pointermove', e => { if (pull_ || e.buttons) return; const x = edge_(e); page_.style.cursor = !x ? '' : x.tr ? 'row-resize' : 'col-resize'; });
  page_.addEventListener('mousedown', e => { if (pull_ || edge_(e)) e.preventDefault(); }, true);
  page_.addEventListener('pointerdown', e => {
    const x = e.button === 0 && edge_(e);
    if (!x) return;
    e.preventDefault();
    const { t, tr, i } = x, was = parts_(t), box = in_window(t.getBoundingClientRect()), scale_ = box.width / t.offsetWidth || 1, room = t.parentElement.clientWidth || t.offsetWidth, h0 = tr?.offsetHeight, line = el('div', tr ? 'pull row' : 'pull');
    $('p-body').append(line);
    const b = $('p-body').getBoundingClientRect(), v = $('p-scroll').getBoundingClientRect();
    const show = (x, y) => { Object.assign(line.style, tr ? { left: `${box.left - b.left}px`, width: `${box.width}px`, top: `${y - b.top}px` } : { left: `${x - b.left}px`, top: `${Math.max(box.top, v.top) - b.top}px`, height: `${Math.min(box.bottom, v.bottom) - Math.max(box.top, v.top)}px` }); };
    const left = box.left + was.slice(0, i).reduce((a, x) => a + x, 0) / 100 * box.width, next = i < was.length - 1, end = next ? left + (was[i] + was[i + 1]) / 100 * box.width : box.left + room * scale_, least = 24 * scale_;
    const at = e => Math.max(left + least, Math.min(next ? end - least : end, e.clientX));
    pull_ = x;
    document.documentElement.classList.add(tr ? 'pulls-row' : 'pulls');
    show(at(e), e.clientY);
    const move = e => { e.preventDefault(); show(at(e), Math.max(in_window(tr ? tr.getBoundingClientRect() : box).top + 14 * scale_, e.clientY)); };
    const stop = e => {
      removeEventListener('pointermove', move, true); removeEventListener('pointerup', stop, true); removeEventListener('pointercancel', stop, true);
      line.remove(); document.documentElement.classList.remove('pulls', 'pulls-row'); page_.style.cursor = '';
      setTimeout(() => { pull_ = null; });
      if (e.type === 'pointercancel' || !t.isConnected) return;
      const dy = e.clientY - y0, dx = e.clientX - x0;
      if (Math.abs(tr ? dy : dx) < 2) return;
      mark(true);
      if (tr) { tr.setAttribute('style', `height:${Math.max(14, Math.round(h0 + dy / scale_))}px`); t.dataset.sized = '1'; }
      else {
        const l = [...was], px = at(e) - left, w = px / box.width * 100;
        if (next) { l[i + 1] += l[i] - w; l[i] = w; size_(t, l); if (!t.style.width) t.setAttribute('style', `width:${Math.min(100, box.width / scale_ / room * 100).toFixed(1)}%`); }
        else { l[i] = w; size_(t, l); t.setAttribute('style', `width:${Math.min(100, (box.width + px - was[i] / 100 * box.width) / scale_ / room * 100).toFixed(1)}%`); }
      }
      touched(); table_bar();
    };
    const x0 = e.clientX, y0 = e.clientY;
    addEventListener('pointermove', move, true); addEventListener('pointerup', stop, true); addEventListener('pointercancel', stop, true);
  });
  // A new table starts with the size that is pointed at.
  function size_menu(series) {
    const box = $('menu'), g = el('div', 'grid-of'), p = el('p', '', 'Rows and columns');
    for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) {
      const b = el('button');
      b.setAttribute('aria-label', `${r} rows, ${c} columns`);
      b.onmouseenter = b.onfocus = () => { p.textContent = `${r} rows, ${c} columns`; [...g.children].forEach((x, i) => x.classList.toggle('on', Math.floor(i / 8) < r && i % 8 < c)); };
      b.onclick = () => { box.hidePopover(); to_spot(); table(r, c, series); };
      g.append(b);
    }
    menu($('p-insert'), '', [], '', () => {});
    box.replaceChildren(p, g);
    g.children[18].focus({ preventScroll: true });
    box.onkeydown = e => { const i = [...g.children].indexOf(document.activeElement), d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 8, ArrowUp: -8 }[e.key]; e.stopPropagation(); if (d) { e.preventDefault(); g.children[Math.max(0, Math.min(63, i + d))].focus(); } if (e.key === 'Escape') { box.hidePopover(); page_.focus(); } };
  }
  let editing = null, began = null;
  const said_eq = () => JSON.stringify([$('q-tex').value, $('q-wide').checked, $('q-no-of').checked]);
  function equation(e = null) {
    editing = e;
    $('q-tex').value = e ? DOCX.texOf(e) : '';
    $('q-no-of').checked = e ? !!e.dataset.no : known_.some(x => x.kind === 'eq');
    $('q-no-of').disabled = !$('q-wide').checked && !!e;
    $('q-wide').checked = e ? e.matches('.wide') : true;
    $('q-note').hidden = !e || !!$('q-tex').value;
    $('q-ok').textContent = e ? 'Save' : 'Insert';
    began = e && $('q-tex').value ? said_eq() : null;
    preview();
    $('eqn').showModal();
    $('q-tex').focus();
    $('q-tex').setSelectionRange($('q-tex').value.length, $('q-tex').value.length);
  }
  // "#(1)" at the end, as in Word, asks for a number.
  const HASH = /\s*(?<!\\)#\s*(?:\(?\s*(S?\d*)\s*\)?)?\s*$/;
  $('q-wide').onchange = () => { $('q-no-of').disabled = !$('q-wide').checked; if (!$('q-wide').checked) $('q-no-of').checked = false; };
  $('q-no-of').onchange = () => { if ($('q-no-of').checked) $('q-wide').checked = true; };
  function preview() {
    if (HASH.test($('q-tex').value)) { $('q-no-of').disabled = false; $('q-no-of').checked = $('q-wide').checked = true; }
    const s = $('q-tex').value.replace(HASH, '').trim();
    try { $('q-show').innerHTML = s ? katex.renderToString(s, { output: 'mathml', displayMode: true }) : ''; DOCX.signs($('q-show')); $('q-ok').disabled = !s; $('q-bad').textContent = ''; } catch (x) { $('q-ok').disabled = true; $('q-bad').textContent = String(x.message).replace(/^KaTeX parse error: /, ''); }
  }
  $('q-tex').oninput = preview;
  $('q-no').onclick = () => $('eqn').close();
  $('eqn').querySelector('form').onsubmit = e => {
    e.preventDefault();
    // An equation that was only looked at stays as it was written.
    if (began && began === said_eq()) return $('eqn').close();
    const tex = $('q-tex').value.replace(HASH, '').trim(), wide = $('q-wide').checked, s = el('span', 'eq' + (wide ? ' wide' : ''));
    s.contentEditable = 'false';
    s.dataset.tex = tex;
    s.innerHTML = katex.renderToString(tex, { output: 'mathml', displayMode: wide });
    DOCX.signs(s);
    // The real number follows from the place in the paper.
    if (wide && $('q-no-of').checked) { s.dataset.no = editing?.dataset.no || (doc.main ? 'S' : ''); if (!s.dataset.no) s.dataset.no = String(known_.filter(x => x.kind === 'eq').length + 1); else if (s.dataset.no === 'S') s.dataset.no = `S${known_.filter(x => x.kind === 'eq').length + 1}`; DOCX.number(s); }
    $('eqn').close();
    mark(true);
    if (editing && doc.track && !editing.closest(`${mineTag('ins')},[data-new]`) && !editing.closest('del')) { const d = fresh('del'), i = fresh('ins'); editing.replaceWith(d); d.append(editing); i.append(s); d.after(i); }
    else if (editing) editing.replaceWith(s);
    else if (wide) { const p = insertBlock('<p></p>'); p.append(s); }
    else { back_(); place_('\u2060'); if (doc.track) intoOwn(); getSelection().getRangeAt(0).insertNode(s); s.after('\u2060'); getSelection().collapse(s.nextSibling, 1); }
    touched();
    renumber();
  };

  // ---- Citations
  const base = r => work_of(r.csl) || {};
  const names = c => (c.author || c.editor || []).map(a => a.literal || a.family || '').filter(Boolean);
  const year = c => c.issued?.['date-parts']?.[0]?.[0] || String(c.issued?.raw || c.issued?.literal || '').match(/\d{4}/)?.[0] || 'n.d.';
  const plainCite = c => { const n = names(c); return `${n.length > 2 ? `${n[0]} et al.` : n.join(' & ') || c.title || 'Unknown'}, ${year(c)}`; };
  const plainRef = c => `${(c.author || []).map(a => a.literal || `${a.family}, ${(a.given || '').split(/[\s-]+/).filter(Boolean).map(x => x[0] + '.').join(' ')}`).join(', ')} (${year(c)}). ${c.title || ''}. ${c['container-title'] ? `<i>${safe(c['container-title'])}</i>` : ''}${c.volume ? `, ${c.volume}` : ''}${c.page ? `, ${c.page}` : ''}.${c.DOI ? ` https://doi.org/${c.DOI}` : ''}`;
  const mayUse = async keys => {
    // The first style that is installed in Zotero.
    for (const s of doc.look.csl) {
      try { return [s, JSON.parse(await invoke('zotero', { query: `items?itemKey=${keys.join(',')}&include=bib,citation,csljson,bibtex&style=${s}&limit=100` }))]; } catch (e) { if (!/style/i.test(String(e))) throw e; }
    }
    throw 'None of the styles for this journal is installed in Zotero.';
  };
  async function fetchRefs(all, renew) {
    let fine = true;
    const keys = Object.keys(doc.refs).filter(k => all || !doc.refs[k].cite), d = doc;
    const real = keys.filter(k => /^[A-Z0-9]{8}$/.test(k));
    try {
      for (let i = 0; i < real.length; i += 40) {
        const [style, got] = await mayUse(real.slice(i, i + 40));
        d.style = style;
        for (const x of got) if (x.citation) d.refs[x.key] = { ...d.refs[x.key], csl: !renew && work_of(d.refs[x.key].csl) || work_of(x.csljson) || work_of(d.refs[x.key].csl), cite: x.citation, html: x.bib, bib: x.bibtex?.trim(), uri: d.refs[x.key].uri || `http://zotero.org/users/${x.library?.id || 0}/items/${x.key}` };
      }
    } catch (e) { fine = false; if (real.length) say(String(e), true); }
    // Works from a co-author's library are written with the app's own simple format.
    for (const k of keys) if (!d.refs[k].cite) d.refs[k] = { ...d.refs[k], cite: plainCite(base(d.refs[k])), html: '', own: true };
    dirty = true;
    return fine;
  }
  const strip = h => { const d = new DOMParser().parseFromString(h || '', 'text/html'); return d.body; };
  // With hundreds of citations the same few texts come back again and again.
  const seen_ = new Map(), once = (k, f) => { if (!seen_.has(k)) { if (seen_.size > 5000) seen_.clear(); seen_.set(k, f()); } return seen_.get(k); };
  // A number from a style with numbers says nothing where names are asked for, as when Zotero is not open while the template changes.
  const short_ = k => { const r = doc.refs[k], h = r.cite && (/\p{L}/u.test(strip(r.cite).textContent) || !r.csl) ? r.cite : plainCite(base(r)); return once('c' + h, () => strip(h).textContent.trim().replace(/^\((.*)\)$/, '$1')); };
  function entry(r) {
    if (!r.html) return plainRef(base(r));
    return once('e' + r.html, () => entry_(r));
  }
  function entry_(r) {
    const b = strip(r.html), e = b.querySelector('.csl-right-inline') || b.querySelector('.csl-entry') || b;
    const line_ = n => [...n.childNodes].map(c => c.nodeType === 3 ? safe(c.data) : c.nodeType !== 1 ? '' : (t => t ? `<${t}>${line_(c)}</${t}>` : line_(c))({ B: 'b', I: 'i', EM: 'i', SUP: 'sup', SUB: 'sub' }[c.tagName] || (/italic/.test(c.style?.fontStyle) ? 'i' : ''))).join('');
    return line_(e).replace(/^\s*\d+\.\s*/, '').trim();
  }
  const runs = n => { const s = [...new Set(n)].sort((a, b) => a - b), out = []; for (let i = 0; i < s.length; i++) { let j = i; while (s[j + 1] === s[j] + 1) j++; out.push(j - i > 1 ? `${s[i]}–${s[j]}` : s.slice(i, j + 1).join(',')); i = j; } return out; };
  const written = new WeakMap();
  function format() {
    if (!doc) return;
    const chips = [...page_.querySelectorAll('.cite')], order = [], place_of = new Map(), cite = doc.look.cite;
    for (const c of chips) if (!c.closest('del')) for (const k of c.dataset.keys.split(' ')) if (doc.refs[k] && !place_of.has(k)) { place_of.set(k, order.length + 1); order.push(k); }
    for (const c of chips) {
      const keys = c.dataset.keys.split(' ').filter(k => doc.refs[k]), n = keys.map(k => place_of.get(k)).filter(Boolean);
      let extra = [];
      if (cite === 'author' && c.dataset.json) extra = once('j' + c.dataset.json, () => { try { return JSON.parse(c.dataset.json).citationItems || []; } catch { return []; } });
      const inner = cite === 'author' ? safe(`(${keys.map((k, i) => { const p = extra[i] || {}; return (p.prefix || '') + short_(k) + (p.locator ? `, p. ${p.locator}` : '') + (p.suffix || ''); }).join('; ')})`) : cite === 'sup' ? runs(n).join(',') : `(<i>${runs(n).join(', ').replace(/,(?=\d)/g, ', ')}</i>)`;
      c.classList.toggle('sup', cite === 'sup');
      if (written.get(c) !== inner) { if (c.innerHTML !== inner) c.innerHTML = inner; written.set(c, inner); }
    }
    const list_ = cite === 'author' ? order.map(k => [k, entry(doc.refs[k])]).sort((a, b) => a[1].replace(/<[^>]*>/g, '').localeCompare(b[1].replace(/<[^>]*>/g, ''))) : order.map(k => [k, entry(doc.refs[k])]);
    const html = list_.map(([k, h], i) => `<p class="ref">${cite === 'author' ? '' : `${i + 1}. `}${h}</p>`).join('');
    for (const r of page_.querySelectorAll('.refs')) if (written.get(r) !== html) { if (r.innerHTML !== html) r.innerHTML = html; written.set(r, html); }
    page_.querySelectorAll('.refs').forEach(r => r.classList.toggle('blank', !html));
  }
  const from_word = c => { try { return JSON.parse(c.dataset.json || '{}'); } catch { return {}; } };
  // The works of a citation as its Word file had them, with pages and words before them, or as new ones.
  function works_(c) {
    const keys = c.dataset.keys.split(' '), old = from_word(c).citationItems || [];
    if (old.length === keys.length && old.every((x, i) => ((x.uris || x.uri || [''])[0].split('/').pop() || '') === keys[i])) return old.map(x => x.itemData ? { ...x, itemData: work_of(x.itemData) } : x);
    return keys.map((k, i) => { const r = doc.refs[k]; return { id: i + 1, uris: [r?.uri].filter(Boolean), itemData: work_of(r?.csl) || {} }; });
  }
  function field(c) {
    const j = from_word(c);
    return 'ADDIN ZOTERO_ITEM CSL_CITATION ' + JSON.stringify({ citationID: j.citationID || Math.random().toString(36).slice(2, 10), properties: { ...j.properties, formattedCitation: c.textContent, plainCitation: c.textContent, noteIndex: 0 }, citationItems: works_(c), schema: 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json' });
  }
  // The citation that stands right before or behind a place, with nothing to read between, also where one of them is inside a change, a color or a highlight.
  function beside_(n, dir, self) {
    const sib = dir < 0 ? 'previousSibling' : 'nextSibling', end = dir < 0 ? 'lastChild' : 'firstChild';
    for (let x = n; ; self = false) {
      if (!self) {
        while (!x[sib]) { x = x.parentElement; if (!x || x === page_ || x.matches(PART + ',td,th')) return null; }
        x = x[sib];
      }
      while (x.nodeType === 1 && x[end] && !x.matches(FIXED + ',del,br,img') && !x.matches(PART)) x = x[end];
      if (x.nodeType === 3 ? x.data.replace(/[\u200b\u2060]/g, '') : x.nodeType === 1 && (x.matches('br,img,.eq,.num') || x.matches(PART))) return null;
      if (x.nodeType === 1 && x.matches('.cite')) return x;
      if (x.nodeType === 1 && !x.matches('del') && x.textContent.replace(/[\u200b\u2060]/g, '').trim()) return null;
    }
  }
  function add_works(c, more, first) {
    const keys = c.dataset.keys.split(' '), fresh_keys = more.map(([k]) => k).filter((k, i, l) => !keys.includes(k) && l.indexOf(k) === i);
    if (!fresh_keys.length) return;
    const new_ = k => more.find(([x]) => x === k)[1] || { uris: [doc.refs[k]?.uri].filter(Boolean), itemData: work_of(doc.refs[k]?.csl) || {} };
    // Pages and words around a work, set in Word, stay with it.
    if (c.dataset.json || more.some(([, x]) => x)) {
      const old = works_(c), all = first ? [...fresh_keys.map(new_), ...old] : [...old, ...fresh_keys.map(new_)];
      c.dataset.json = JSON.stringify({ ...from_word(c), citationItems: all.map((x, i) => ({ ...x, id: x.id ?? i + 1 })) });
    }
    c.dataset.keys = (first ? [...fresh_keys, ...keys] : [...keys, ...fresh_keys]).join(' ');
  }
  // In Suggesting a citation is changed as other text is: the old one is struck out and the new one stands behind it.
  function open_cite(c) {
    if (!doc.track || c.closest(`${mineTag('ins')},[data-new]`) || c.closest('del')) return c;
    const n = c.cloneNode(true), d = fresh('del'), i = fresh('ins');
    c.replaceWith(d); d.append(c); i.append(n); d.after(i);
    return n;
  }
  function drop_work(c, key) {
    mark(true);
    const keys = c.dataset.keys.split(' '), left = keys.filter(k => k !== key);
    if (!key || !left.length) {
      const i = c.closest('ins');
      if (doc.track && !c.closest(mineTag('ins'))) { const d = fresh('del'); c.replaceWith(d); d.append(c); }
      else { c.remove(); if (i && !i.textContent.replace(/[\u200b\u2060]/g, '') && !i.firstElementChild) i.remove(); }
    } else {
      c = open_cite(c);
      if (c.dataset.json) { const l = works_(c); c.dataset.json = JSON.stringify({ ...from_word(c), citationItems: l.filter((x, i) => keys[i] !== key) }); }
      c.dataset.keys = left.join(' ');
    }
    format(); touched(); panel();
    return c;
  }
  const work_title = k => base(doc.refs[k] || {}).title || '';
  // A press on a citation shows its works. Each can be taken out, and others can be added.
  let adding_ = null;
  function cited_menu(c) {
    menu(c, '', [], null, () => {});
    const box = $('menu'), keys = c.dataset.keys.split(' ');
    const rows = keys.map(k => {
      const r = el('div', 'cited-row'), t = el('span', 'two theirs', doc.refs[k] ? short_(k) : k), b = el('button', '', '×');
      if (work_title(k)) t.append(el('small', '', work_title(k)));
      b.type = 'button'; b.title = 'Take this work out'; b.setAttribute('aria-label', 'Take this work out');
      b.onclick = () => { const n = drop_work(c, k); if (n.isConnected && !n.closest('del')) cited_menu(n); else box.hidePopover(); };
      r.append(t, b);
      return r;
    });
    const add = el('button', '', 'Add works…'), gone = el('button', '', 'Remove this citation');
    add.type = gone.type = 'button';
    add.onclick = () => { box.hidePopover(); adding_ = c; side = 'refs'; low_open(); panel(); $('z-q').focus(); };
    gone.onclick = () => { box.hidePopover(); drop_work(c); };
    box.classList.add('bare_');
    box.replaceChildren(el('p', '', 'Works cited here'), ...rows, el('hr'), add, gone);
    place_at(box, c);
    add.focus();
  }
  // Citations that touch are one: 43,44 and not 43 44. A suggested one and one that stands become a suggestion of both.
  function one_cite(c) {
    for (let x; (x = beside_(c, 1)) && !x.closest('del') && !c.closest('del');) {
      const ci = c.closest('ins'), xi = x.closest('ins'), into = (to, from, first) => { const l = from.dataset.json ? works_(from) : []; add_works(to, from.dataset.keys.split(' ').map((k, i) => [k, l[i]]), first); };
      if (ci && xi && ci.dataset.by !== xi.dataset.by) return;
      if (!ci !== !xi) {
        const [in_, stands] = ci ? [c, x] : [x, c], d = fresh('del');
        into(in_, stands, !ci);
        d.dataset.by = (ci || xi).dataset.by; stands.replaceWith(d); d.append(stands);
        c = in_;
        continue;
      }
      into(c, x);
      const up = x.parentElement;
      x.remove();
      if (up !== page_ && up.matches('ins,span') && !up.textContent.replace(/[\u200b\u2060]/g, '') && !up.firstElementChild) up.remove();
    }
  }
  const join_cites = () => { let n = page_.querySelectorAll('.cite').length; const was = n; for (const c of page_.querySelectorAll('.cite')) if (c.isConnected) one_cite(c); n = page_.querySelectorAll('.cite').length; return was - n; };
  async function cite_(list) {
    const d = doc, keys = list.map(x => x.key);
    if (keys.some(k => !doc.refs[k])) { for (const k of keys) doc.refs[k] ||= {}; await fetchRefs(); if (doc !== d) return; }
    if (adding_?.isConnected && page_.contains(adding_) && !adding_.closest('del')) {
      if (keys.every(k => adding_.dataset.keys.split(' ').includes(k))) return say('This citation has that work already.');
      mark(true);
      adding_ = open_cite(adding_);
      add_works(adding_, keys.map(k => [k]));
      format(); touched(); added_();
      return;
    }
    back_();
    mark(true);
    let s = getSelection(), r = s.getRangeAt(0);
    if (!r.collapsed) { s.collapseToEnd(); r = s.getRangeAt(0); }
    const n = r.startContainer, o = r.startOffset, bare = t => !t.replace(/[\u200b\u2060]/g, '');
    const before = n.nodeType === 3 ? bare(n.data.slice(0, o)) ? beside_(n, -1) : null : n.childNodes[o - 1] ? beside_(n.childNodes[o - 1], -1, true) : n === page_ || n.matches(PART) ? null : beside_(n, -1);
    const after = before ? null : n.nodeType === 3 ? bare(n.data.slice(o)) ? beside_(n, 1) : null : n.childNodes[o] ? beside_(n.childNodes[o], 1, true) : n === page_ || n.matches(PART) ? null : beside_(n, 1);
    // Right beside another citation they join that one.
    let c = [before, after].find(x => x && !x.closest('del'));
    if (c) { const first = c === after; if (keys.some(k => !c.dataset.keys.split(' ').includes(k))) { c = open_cite(c); add_works(c, keys.map(k => [k]), first); } }
    else {
      c = el('span', 'cite');
      c.contentEditable = 'false';
      c.dataset.keys = keys.join(' ');
      if (doc.track) intoOwn();
      getSelection().getRangeAt(0).insertNode(c);
      if (c.nextSibling?.nodeType !== 3) c.after('\u2060');
      getSelection().collapse(c.nextSibling, c.nextSibling.data.startsWith('\u2060') ? 1 : 0);
    }
    one_cite(c);
    format();
    touched();
    const b = $('p-scroll').getBoundingClientRect(), q = in_window(c.getBoundingClientRect());
    if (q.bottom < b.top || q.top > b.bottom) c.scrollIntoView({ block: 'center' });
  }
  // What is in the library now: new works in the list, and the words of the citations and the reference list.
  let renewing_ = false;
  async function update_refs() {
    if (renewing_) return;
    const d = doc, b = $('z-new');
    renewing_ = true;
    b.disabled = true; b.textContent = 'Updating…';
    try {
      seek(asked_);
      const some = page_.querySelector('.cite'), fine = !some || await fetchRefs(true, true);
      if (doc !== d) return;
      if (some && !final_) {
        mark(true);
        const n = join_cites();
        format(); touched();
        if (fine) say(n ? `The references are as in Zotero now. Citations side by side are one: ${n}.` : 'The references are as in Zotero now.');
      } else if (fine) say('The list is as in Zotero now.');
    } finally { renewing_ = false; if (doc === d) panel(); }
  }
  // As in Word: the citations and the list become words that Zotero does not know any more.
  async function plain_cites() {
    if (final_) return say('Leave the final view first.');
    const d = doc, l = [...page_.querySelectorAll('.cite')];
    if (!l.length && !page_.querySelector('.refs')) return say('There are no citations here.');
    if (!await ask('Turn all citations into plain text?', 'They look the same, but Zotero does not update or number them any more. Save a copy first if a journal or a co-author may need them live. Undo brings them back until you close the paper.', 'Turn into text')) return;
    if (doc !== d) return;
    mark(true);
    format();
    for (const c of page_.querySelectorAll('.cite')) {
      const inner = [...c.childNodes];
      if (c.matches('.sup')) { const u = el('sup'); u.append(...inner); c.replaceWith(u); } else c.replaceWith(...inner);
    }
    for (const r of page_.querySelectorAll('.refs')) { const ps = [...r.querySelectorAll('p')].map(x => { const p = el('p'); p.append(...x.childNodes); return p; }); if (ps.length) r.replaceWith(...ps); else r.remove(); }
    page_.normalize();
    touched(); panel();
    say('The citations are plain text now.');
  }
  let seek_ = 0;
  function seek(q) {
    asked_ = q;
    clearTimeout(seek_);
    seek_ = setTimeout(async () => {
      try {
        const got = JSON.parse(await invoke('zotero', { query: `items/top?q=${encodeURIComponent(q)}&qmode=titleCreatorYear&limit=25&include=data&itemType=-attachment%20||%20note&sort=dateModified`.replace(/&itemType=[^&]*/, '') }));
        if (asked_ === q) hits = got.filter(x => !['attachment', 'note', 'annotation'].includes(x.data.itemType));
        $('z-off').hidden = true;
      } catch (e) { hits = []; $('z-off').hidden = false; $('z-off').textContent = String(e); }
      found();
    }, 250);
  }
  // Which citation the works go to, while one is open for more.
  function added_() {
    const box = $('z-to');
    if (!box) return;
    const on = adding_?.isConnected && page_.contains(adding_) && !adding_.closest('del');
    if (!on) adding_ = null;
    box.hidden = !on;
    if (!on) return box.replaceChildren();
    const done = el('button', 'plain', 'Done'), head = el('div', 'into_');
    done.onmousedown = e => e.preventDefault();
    done.onclick = () => { adding_ = null; added_(); };
    head.append(el('b', '', 'Adding to this citation'), done);
    box.replaceChildren(head, el('p', 'small theirs', adding_.dataset.keys.split(' ').map(k => doc.refs[k] ? short_(k) : k).join('; ')));
  }
  // Works that are chosen stay chosen during the next search, so they can come from several.
  let picks_ = [];
  const cite_now = l => (final_ ? Promise.reject('Leave the final view to add a citation.') : cite_(l)).then(() => { picks_ = []; const q = $('z-q'); if (q?.value) { q.value = ''; seek(''); } found(); }).catch(e => say(String(e), true));
  function picked_() {
    const box = $('z-picks');
    if (!box) return;
    box.hidden = !picks_.length;
    if (!picks_.length) return box.replaceChildren();
    const go = el('button', 'soft', picks_.length === 1 ? 'Insert 1 work' : `Insert ${picks_.length} works`), no = el('button', 'plain', 'Clear');
    go.onmousedown = no.onmousedown = e => e.preventDefault();
    go.onclick = () => cite_now(picks_);
    no.onclick = () => { picks_ = []; found(); };
    box.replaceChildren(el('p', 'small theirs', picks_.map(x => { const w = (x.data.creators || []).map(c => c.lastName || c.name).filter(Boolean), y = (x.data.date || '').match(/\d{4}/)?.[0]; return `${w.length > 2 ? `${w[0]} et al.` : w.join(' and ') || x.data.title}${y ? `, ${y}` : ''}`; }).join('; ')), no, go);
  }
  function found() {
    const box = $('z-hits');
    if (!box) return;
    box.replaceChildren(...hits.map(x => {
      const b = el('button', 'hit'), d = x.data, who = (d.creators || []).map(c => c.lastName || c.name).filter(Boolean);
      b.append(el('b', 'theirs', d.title || d.shortTitle || 'Untitled'), el('span', 'small', `${who.length > 2 ? `${who[0]} et al.` : who.join(' and ')}${d.date ? `, ${(d.date.match(/\d{4}/) || [d.date])[0]}` : ''}${d.publicationTitle ? `, ${d.publicationTitle}` : ''}`));
      b.title = [...b.children].map(c => c.textContent).join('\n');
      b.onmousedown = e => e.preventDefault();
      b.onclick = () => cite_now([x]);
      const row = el('div', 'hit-row'), t = el('input');
      t.type = 'checkbox'; t.checked = picks_.some(p => p.key === x.key);
      t.setAttribute('aria-label', `Choose ${d.title || d.shortTitle || 'Untitled'}`);
      t.title = 'Choose more than one and insert them together';
      t.onmousedown = e => e.preventDefault();
      t.onchange = () => { picks_ = t.checked ? [...picks_, x] : picks_.filter(p => p.key !== x.key); picked_(); };
      row.append(t, b);
      return row;
    }));
    picked_();
    if (!hits.length && $('z-off').hidden) box.append(el('p', 'small', asked_ ? 'Nothing found in Zotero.' : ''));
  }

  // ---- The side panel
  // Words are what stands between spaces, as in Word, so 8,182 and (1997–98) are one each. Signs alone, such as =, are not words. Each Chinese character is one.
  const count = s => s.replace(/\p{Script=Han}/gu, ' $& ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
  const CORE = new Set(['abstract', 'intro', 'main', 'both', 'methods', 'results', 'discussion', 'conclusions']), ASIDE = new Set(['abstract', 'intro', 'main', 'both', 'methods', 'results', 'discussion', 'conclusions', 'data', 'points', 'plain', 'keywords', 'any', '']);
  function sections() {
    fresh_();
    const out = [{ name: '', list: [] }];
    // The parts of a paper begin at the level where headings such as Results and Methods stand. In a paper from Word that is not always the first.
    const heads = [...page_.children].filter(e => /^H[2-4]$/.test(e.tagName)).map(e => [+e.tagName[1], JOURNAL.key(text_(e))]), top = [2, 3, 4].find(n => heads.filter(([l, k]) => l === n && CORE.has(k)).length > 1) || 2;
    let up = null;
    for (const e of page_.children) {
      if (e.tagName === 'H1' || e.matches('.authors,.affil')) continue;
      // A part can begin with a word in the line, such as "Abstract:", or with nothing, as the first paragraph in Nature.
      const run = part_(e);
      if (/^H[2-4]$/.test(e.tagName)) {
        const name = text_(e).trim(), inner = +e.tagName[1] > top;
        if (!inner) { up = null; out.push({ name, head: e, list: [] }); }
        // A statement inside another part, such as the availability of data in the methods. After it that part goes on.
        else if (!ASIDE.has(JOURNAL.key(name))) { up ||= out.at(-1); out.push({ name, head: e, list: [] }); }
        else if (up) { out.push({ name: up.name, head: e, list: [] }); up = null; }
        continue;
      }
      if (run && run !== out.at(-1).name) out.push({ name: run, head: e, list: [e], less: e.dataset.part ? 0 : count(run) });
      else out.at(-1).list.push(e);
    }
    for (const s of out) s.words = s.list.filter(e => !e.matches('.refs,figure,table')).reduce((n, e) => n + wordsIn(e), 0) - (s.less || 0);
    return out;
  }
  const RUN = /^(abstract|main text|acknowledge?ments|funding|author contributions|competing interests|data, code, and materials availability|data and materials availability)\s*[:.]?$/i;
  const part_ = e => { if (e.tagName !== 'P') return ''; if (e.dataset.part) return e.dataset.part; const b = e.firstElementChild; return b && !b.previousSibling && b.matches('b,strong') && RUN.test(b.textContent.trim()) && /[:.]$/.test(b.textContent.trim()) ? b.textContent.trim().replace(/\s*[:.]$/, '') : ''; };
  const kind_ = s => JOURNAL.key(s.name), notmain = s => kind_(s) === 'methods' || !ASIDE.has(kind_(s)) || ['abstract', 'points', 'plain', 'keywords'].includes(kind_(s)) || NOTMAIN.test(s.name.replace(/^\s*\d+(\.\d+)*\.?\s+/, ''));
  const NOTMAIN = /^(open research|conflict of interest disclosure|inclusion in global research statement|financial support|figure legends|tables|additional information|extended data|methods references|abstract|summary|key points:?|plain language summary|keywords|methods|materials and methods|references|references and notes|acknowledge?ments|open research section|supplementary materials|.*availability|author contributions?|competing interests|funding)$/i;
  function checks() {
    const t = template(doc), all = sections(), sum = f => all.filter(f).reduce((n, s) => n + s.words, 0), items_ = known_.filter(x => x.kind !== 'eq'), shown_ = items_.length ? items_.filter(x => doc.main || !/^[ES]$/.test(x.series || '')).length : page_.querySelectorAll('figure').length, title = page_.querySelector('h1'), T = title ? text_(title).trim() : '';
    const refs = new Set([...page_.querySelectorAll('.cite')].filter(c => !c.closest('del')).flatMap(c => c.dataset.keys.split(' '))).size, out = [];
    const value = {
      title: u => u === 'words' ? count(T) : T.length, main: () => sum(s => !notmain(s)), all: () => sum(s => kind_(s) !== 'refs'), refs: () => refs, figures: () => shown_,
      units: () => Math.ceil(sum(s => !/^(key points|keywords|references)/i.test(s.name)) / 500 * 10) / 10 + shown_,
      points: () => Math.max(0, ...(all.find(s => /^key points/i.test(s.name))?.list.flatMap(e => e.matches('ul,ol') ? [...e.children] : [e]).map(e => text_(e).trim().length) || [0])),
    };
    const label_ = { title: 'Title', main: 'Main text', all: 'All text', refs: 'References', figures: 'Figures and tables', units: 'Publication units', points: 'Longest key point' };
    for (const [k, max, unit] of t?.limits || []) {
      const n = value[k] ? value[k](unit) : JOURNAL.key(k) && all.some(s => kind_(s) === JOURNAL.key(k)) ? sum(s => kind_(s) === JOURNAL.key(k)) : null;
      if (n != null) out.push([label_[k] || k, n, max, unit]);
      // The methods of these journals stand after the main text and have no part in its words, so they are shown on their own.
      if (k === 'main' && !t.limits.some(l => l[0] === 'Methods') && all.some(s => kind_(s) === 'methods')) out.push(['Methods', sum(s => kind_(s) === 'methods'), 0, unit]);
    }
    const written = new Set(all.filter(s => s.words).map(kind_));
    return { out, words: sum(s => kind_(s) !== 'refs'), refs, shown_, empty: [...page_.querySelectorAll('.blank[data-hint]')].filter(e => !((e.dataset.lead || e.dataset.part) && written.has(JOURNAL.key(e.dataset.lead || e.dataset.part)))).map(e => { let h = e; while (h && !/^H\d$/.test(h.tagName)) h = h.previousElementSibling || (h.parentElement === page_ ? null : h.parentElement); if (e.dataset.lead) return e.dataset.lead.replace(/[:.]$/, ''); if (e.dataset.part) return e.dataset.part; return e.tagName === 'H1' ? 'Title' : e.matches('.authors') ? 'Authors' : e.matches('.affil') ? 'Affiliations' : text_(h || e).trim(); }), t };
  }
  // What the right side shows now. The same list drawn anew stays where it was scrolled to.
  let paneled_ = '';
  function panel() {
    if (!doc) return;
    const box = $('p-panel'), is = `${doc.id} ${side}`, top = paneled_ === is ? box.scrollTop : 0, typing = document.activeElement?.id === 'z-q';
    document.querySelectorAll('#p-tabs [data-side]').forEach(b => b.setAttribute('aria-pressed', b.dataset.side === side));
    refine_();
    const n = paired_(own_marks()).length + formed_().length;
    $('p-nchanges').textContent = $('h-n').textContent = n + remarks_().filter(c => !c.dataset.parent && c.dataset.done !== '1').length || '';
    if (page_.querySelector('.remark') || asking) tint(); else for (const k of [...(CSS.highlights?.keys() || [])]) if (k !== 'names') CSS.highlights.delete(k);
    named();
    if (typing && side === 'refs') return;
    box.replaceChildren();
    paneled_ = is;
    if (side === 'checks') {
      const c = checks();
      for (const [name, v, max, unit] of c.out) {
        const r = el('div', 'check' + (max && v > max ? ' over' : '')), bar = el('i'), fill = el('i');
        if (max) fill.style.width = `${Math.min(100, v / max * 100)}%`;
        bar.append(fill);
        r.append(el('span', '', name), el('span', 'val', max ? `${v.toLocaleString('en')} of ${max.toLocaleString('en')} ${unit}` : `${v.toLocaleString('en')} ${unit}`), ...(max ? [bar] : []), ...(name === 'Methods' ? [el('small', '', 'Not part of the main text')] : []));
        box.append(r);
      }
      box.append(el('p', 'small', `${c.words.toLocaleString('en')} words, ${c.shown_} ${c.shown_ === 1 ? 'figure or table' : 'figures and tables'}, ${c.refs} ${c.refs === 1 ? 'reference' : 'references'}.`));
      const missing = [...new Set(NUMBERS.names(page_, facts).filter(r => !r.gone && !own_item(r) && !(!doc.main && (r.series === 'S' || r.series && doc.supp?.length))).map(say_name))], named_in = new Set(NUMBERS.names(page_, facts).filter(r => !r.gone).map(r => `${r.kind}|${doc.main ? '' : r.series}|${r.n}`)), quiet = known_.filter(x => x.kind !== 'eq' && x.n && !named_in.has(`${x.kind}|${doc.main ? '' : x.series || ''}|${x.n}`)).map(say_name);
      if (Object.keys(doc.refs || {}).length && page_.querySelector('.cite') && !page_.querySelector('.refs')) { box.append(el('h2', '', 'No reference list'), el('p', 'small', 'The text cites works, but they are not listed at the end.')); const b = el('button', 'soft', 'Add the reference list'); b.onclick = () => { mark(true); const l = el('div', 'refs'); l.contentEditable = 'false'; page_.append(l, Object.assign(el('p'), { innerHTML: '<br>' })); format(); panel(); touched(); l.scrollIntoView({ block: 'start' }); }; box.append(b); }
      if (missing.length) { box.append(el('h2', '', 'Named, but not in the paper')); for (const t of missing) box.append(el('p', 'todo', t)); }
      const two = two_ways_();
      if (two.length) { const b = el('button', 'soft', 'Use one way'); b.title = two.map(r => `${say_short_(r)} → ${ref_text(r)}`).join('\n'); b.onclick = one_way_; box.append(el('h2', '', 'Written in two ways'), ...[...new Set(two.map(r => `${say_short_(r)} → ${ref_text(r)}`))].map(s => el('p', 'todo', s)), b); }
      if (quiet.length) { box.append(el('h2', '', 'Not named in the text')); for (const t of quiet) box.append(el('p', 'todo', t)); }
      if (c.empty.length) { box.append(el('h2', '', 'Still empty')); for (const e of new Set(c.empty)) box.append(el('p', 'todo', e)); }
      if (!WEB && !final_ && doc.look.csl) { const b = el('button', 'plain', 'Change the template…'); b.onclick = change_; box.append(b); }
      if (c.t?.source) { const b = el('button', 'plain', `Rules of ${c.t.name}`); b.onclick = () => invoke('open_link', { url: c.t.source }); box.append(b, el('p', 'small', 'Read on the journal’s pages in December 2026. Check them again before you submit.')); }
    }
    if (side === 'outline') {
      outline_(box);
    }
    if (side === 'refs') {
      const q = el('input'), off = el('p', 'small'), h = el('div');
      q.id = 'z-q'; off.id = 'z-off'; h.id = 'z-hits';
      q.placeholder = 'Search Zotero';
      q.setAttribute('aria-label', 'Search Zotero');
      q.value = asked_;
      q.oninput = () => seek(q.value.trim());
      off.hidden = true;
      const line = el('div', 'z-line'), renew = el('button', 'soft', 'Update'), flat = el('button', 'plain', 'Turn into plain text…'), picks = el('div'), to = el('div');
      renew.id = 'z-new'; picks.id = 'z-picks'; to.id = 'z-to'; picks.hidden = to.hidden = true;
      renew.title = 'Get new works, changed references and numbers from Zotero';
      flat.title = 'Turn all citations and the reference list into plain text';
      renew.disabled = renewing_;
      for (const b of [renew, flat]) b.onmousedown = e => e.preventDefault();
      renew.onclick = update_refs; flat.onclick = plain_cites;
      line.append(renew, flat);
      box.append(q, line, off, to, picks, h);
        added_();
      const want = doc.look.csl[0];
      if (doc.style && doc.style !== want) box.append(el('p', 'small', `Zotero does not have the style “${want}”, so “${doc.style}” is used. Add it in Zotero: Settings, Cite, Get additional styles.`));
      if (!page_.querySelector('.refs')) { const b = el('button', 'soft', 'Insert the reference list'); b.onclick = () => { insertBlock('<div class="refs" contenteditable="false"></div>'); format(); panel(); }; box.append(b); }
      if (!hits.length) seek(asked_); else found();
    }
    if (side === 'changes') {
      const all = own_marks(), formed = formed_(), filed = filed_().length;
      const notes_ = remarks_(), first = [el('h2', '', 'Comments')];
      if (asking) first.push(el('p', 'small of', `“${asking.range.toString().replace(/[\u200b\u2060]/g, '').trim().slice(0, 80)}”`), sheet_(asking.text, 'Comment', v => asking.text = v, put_, () => { asking = null; panel(); }));
      else { const b = el('button', 'soft', 'Add a comment'); b.onmousedown = e => e.preventDefault(); b.onclick = comment; first.push(b); }
      if (!notes_.length && !asking) first.push(el('p', 'small', 'Select words in the page, then press Comment.'));
      box.append(...first, ...notes_.filter(c => !c.dataset.parent || !notes_.some(x => noteId(x) === c.dataset.parent)).sort((a, b) => (a.dataset.done === '1') - (b.dataset.done === '1')).slice(0, 200).flatMap(c => [c, ...notes_.filter(x => x.dataset.parent === noteId(c))]).map(said_));
      if (all.length || formed.length || filed) box.append(el('h2', '', 'Changes'));
      if (filed) box.append(el('p', 'small', filed === 1 ? 'The style of 1 paragraph was changed in Word. Accept all and Reject all settle it too.' : `The style of ${filed} paragraphs was changed in Word. Accept all and Reject all settle them too.`));
      if (all.length || formed.length || filed) { const r = el('div', 'acts'); for (const [t, yes] of [['Accept all', true], ['Reject all', false]]) { const b = el('button', 'soft', t); b.onclick = () => { mark(true); [...page_.querySelectorAll('ins:not([data-ai]),del:not([data-ai])')].forEach(e => settle_(e, yes)); formed_().forEach(e => form_(e, yes)); file_(page_, yes); touched(); renumber(); panel(); }; r.append(b); } box.append(r); }
      box.append(...formed.slice(0, 200).map(form_card_), ...paired_(all).slice(0, 200).map(l => card_(l, true)));
      if (refine_shut.has(doc.id) && page_.querySelector('[data-ai]')) { const b = el('button', 'soft', 'Show AI refine'); b.onclick = refine_show; box.append(el('h2', '', 'AI refine'), b); }
    }
    box.scrollTop = top;
  }
  // The words of a change, without new words that the model suggests inside it.
  const worded_ = x => { if (!x.dataset.ai && x.querySelector('ins[data-ai]')) { x = x.cloneNode(true); x.querySelectorAll('ins[data-ai]').forEach(i => i.remove()); } return x.textContent.replace(/[\u200b\u2060]/g, '').trim(); };
  // One change with its old and new words. `who` says who made it.
  function card_(l, who) {
    const e = l[0], k = el('div', 'change ' + (l[1] ? 'both' : e.tagName.toLowerCase())), go = l.map(x => el('button', `quote ${x.tagName === 'INS' ? 'new' : 'old'}`, worded_(x).slice(0, 90) || 'Space')), a = el('div', 'links');
    for (const g of go) g.onclick = () => { e.scrollIntoView({ behavior: smooth(), block: 'center' }); l.forEach(x => x.classList.add('flash')); setTimeout(() => l.forEach(x => { x.classList.remove('flash'); if (!x.className) x.removeAttribute('class'); }), 1200); };
    for (const [t, yes] of [['Accept', true], ['Reject', false]]) { const b = el('button', yes ? 'plain' : 'plain away', t); b.onclick = () => { mark(true); l.forEach(x => settle_(x, yes)); touched(); panel(); }; a.append(b); }
    if (who) { k.dataset.hue = hue(e.dataset.by || ''); k.append(el('span', 'small author', `${l[1] ? 'Replaced' : e.tagName === 'INS' ? 'Added' : 'Deleted'} by ${e.dataset.by || 'someone'}${e.dataset.at ? `, ${when(Date.parse(e.dataset.at) / 1000)}` : ''}`)); }
    k.append(...go, a);
    return k;
  }
  const STYLED = { h1: 'Title', h2: 'Heading 1', h3: 'Heading 2', h4: 'Heading 3', p: 'Text' };
  function form_card_(e) {
    const k = el('div', 'change ins'), eq = e.querySelector('.eq'), what = e.dataset.new ? `${e.querySelector('table') ? 'Table' : e.matches('figure') ? 'Figure' : eq ? 'Equation' : 'Page break'} added` : 'Style changed', go = el('button', 'quote new', (e.dataset.new ? e.querySelector('figcaption')?.textContent || eq?.dataset.tex || what : e.textContent).replace(/[\u200b\u2060]/g, '').trim().slice(0, 90) || what), a = el('div', 'links');
    k.dataset.hue = hue(e.dataset.by || '');
    k.append(el('span', 'small author', `${what} by ${e.dataset.by || 'someone'}${e.dataset.at ? `, ${when(Date.parse(e.dataset.at) / 1000)}` : ''}`));
    if (e.dataset.was) k.append(el('span', 'small', `${STYLED[JSON.parse(e.dataset.was).t]} → ${STYLED[e.tagName.toLowerCase()]}`));
    go.onclick = () => { e.scrollIntoView({ behavior: smooth(), block: 'center' }); e.classList.add('flash'); setTimeout(() => { e.classList.remove('flash'); if (!e.className) e.removeAttribute('class'); }, 1200); };
    for (const [t, yes] of [['Accept', true], ['Reject', false]]) { const b = el('button', yes ? 'plain' : 'plain away', t); b.onclick = () => { mark(true); form_(e, yes); touched(); renumber(); panel(); }; a.append(b); }
    k.append(go, a);
    return k;
  }
  const own_marks = () => [...page_.querySelectorAll('ins:not([data-ai]),del:not([data-ai])')].filter(e => !e.parentElement.closest('ins,del'));
  // ---- The suggestions of the model have a box of their own at the foot of the right side, apart from comments and the changes of people.
  // Closing it leaves them in the text. Refine without a selection, or Review, shows it again.
  const refine_shut = new Set();
  const refine_marks = () => [...page_.querySelectorAll('ins[data-ai],del[data-ai]')].filter(e => !e.parentElement.closest('[data-ai]'));
  function refine_() {
    const box = $('p-refine'), list = $('p-refine-list'), all = refine_shut.has(doc.id) ? [] : paired_(refine_marks()), was = list.scrollTop;
    const busy = work_?.id === doc.id && !refine_shut.has(doc.id);
    box.hidden = !all.length && !busy;
    box.querySelector('.acts').hidden = !all.length;
    work_line();
    $('p-refine-n').textContent = all.length || '';
    list.replaceChildren(...all.slice(0, 200).map(l => card_(l)));
    list.scrollTop = was;
  }
  function refine_show() { refine_shut.delete(doc.id); low_open(); panel(); }
  $('p-refine-x').onclick = () => { if (work_?.end) work_ = null; refine_shut.add(doc.id); panel(); };
  for (const [id, yes] of [['p-refine-all', true], ['p-refine-none', false]]) $(id).onclick = () => { mark(true); refine_marks().forEach(e => settle_(e, yes)); touched(); panel(); };
  // The name stays below the list, however long that is.
  function named() {
    const low = localStorage.noname === 'yes', b = $('w-fold');
    $('p-mine').hidden = side !== 'changes';
    $('p-mine').classList.toggle('low', low);
    b.title = low ? 'Show your name on changes' : 'Hide';
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-expanded', String(!low));
    if (document.activeElement !== $('w-name')) $('w-name').value = me();
  }
  $('w-fold').append(icon('tuck'));
  $('w-fold').onclick = () => { localStorage.noname = localStorage.noname === 'yes' ? '' : 'yes'; named(); };
  $('w-name').onchange = () => set_prefs('set_author', { name: $('w-name').value });
  // Words that one person deleted and the new ones right after them are one change.
  function paired_(all) {
    const out = [];
    for (const e of all) { const p = out.at(-1); if (p && !p[1] && e.tagName === 'INS' && p[0].tagName === 'DEL' && p[0].dataset.by === e.dataset.by && p[0].dataset.ai === e.dataset.ai && next_(p[0], 'nextSibling') === e) p.push(e); else out.push([e]); }
    return out;
  }
  function settle_(e, yes) {
    if (!e.isConnected) return;
    if ((e.tagName === 'INS') === yes) e.replaceWith(...e.childNodes); else e.remove();
  }

  // ---- Out
  const fileName = ext => { const n = (doc.label || doc.name || doc.title || 'Paper').replace(/\.(docx|dotx|doc)$/i, '').replace(/[\/\\:*?"<>|\n]/g, ' ').trim().slice(0, 80) || 'Paper', w = me().split(/\s+/).map(x => x[0]).join('').toUpperCase().slice(0, 3); return `${n}${doc.link && w.length > 1 && !n.endsWith('_' + w) ? '_' + w : ''}.${ext}`; };
  async function word(how = 'pack') {
    await save();
    let files = null;
    if (doc.base) files = await invoke('unpack', { data: (await invoke('paper_load', { kind: 'files', id: doc.base })).data });
    await Promise.all([...page_.querySelectorAll('img')].map(i => i.complete ? 0 : i.decode().catch(() => 0)));
    return invoke(how, { files: DOCX.write(how === 'save_new' ? blue_(settled()) : doc.look.blue ? blue_(copy_()) : page_, { ...doc.look, face: doc.look.face ? doc.look.font : '', base: files, refs: doc.refs, field, map: doc.map, typed: !!doc.map && doc.look.numbered }), name: how === 'save_new' ? fileName('docx').replace(/\.docx$/, ' final.docx') : fileName('docx'), id: doc.id });
  }
  // A copy of the page as it reads in Final view: additions stay, deletions and comments go. The paper itself is not touched.
  const copy_ = () => { const c = page_.cloneNode(true), pics_ = page_.querySelectorAll('img'); c.querySelectorAll('img').forEach((i, n) => { for (const k of ['naturalWidth', 'naturalHeight']) Object.defineProperty(i, k, { value: pics_[n][k] }); }); return c; };
  // Citations and names of figures in blue, for the Word file.
  function blue_(c) {
    if (!doc.look.blue) return c;
    const wrap = () => { const e = el('span'); e.dataset.rpr = `<w:rPr><w:color w:val="${INKS.blue[1].slice(1)}"/></w:rPr>`; return e; };
    for (const e of c.querySelectorAll('.cite')) { if (own_color(e)) continue; const x = wrap(); e.replaceWith(x); x.append(e); }
    for (const r of NUMBERS.names(c, e => ({})).reverse()) if (!own_color(r.range.startContainer)) try { const x = wrap(); x.append(r.range.extractContents()); r.range.insertNode(x); } catch {}
    return c;
  }
  // For LaTeX, parts that begin in the line get a heading.
  const read_no = cap => (cap.querySelector('.num')?.textContent || cap.textContent).match(/^\D*?(S?\d+)/)?.[1];
  function headed_() {
    const c = page_.cloneNode(true), pics_ = page_.querySelectorAll('img');
    c.querySelectorAll('img').forEach((i, n) => { for (const k of ['naturalWidth', 'naturalHeight']) Object.defineProperty(i, k, { value: pics_[n][k] }); });
    c.querySelectorAll('del').forEach(e => e.remove());
    // Names of figures, tables and equations become references, where the number in the text is the number in the caption.
    const marks_ = new Map();
    for (const x of NUMBERS.items(c, () => ({}))) {
      const home = x.kind === 'eq' ? x.el : x.el.closest('figure'), no = x.kind === 'eq' ? `${x.series}${x.n}` : home && read_no(x.el);
      if (!home || !x.n || !no) continue;
      const k = `${x.kind}|${x.series || ''}|${x.n}`, label = `${x.kind}:${(x.series || '').replace(/[^A-Za-z]/g, '')}${x.n}`;
      if (marks_.has(k)) continue;
      marks_.set(k, [label, no]); home.dataset.label = label;
    }
    for (const r of NUMBERS.names(c, () => ({})).reverse()) {
      const m = marks_.get(`${r.kind}|${r.series || ''}|${r.n}`), t = m && NUMBERS.read(r.el), s = m && t.text[r.from - 1] === 'S' ? 1 : 0;
      if (!m || t.text.slice(r.from - s, r.to) !== m[1]) continue;
      const q = NUMBERS.range(t, r.from - s, r.to), x = el('span'); x.dataset.ref = m[0];
      x.append(q.extractContents()); q.insertNode(x);
    }
    for (const e of c.querySelectorAll('.authors,.affil')) {
      const b = e.firstElementChild;
      if (e.dataset.lead && e.textContent.trim() === e.dataset.lead) { e.remove(); continue; }
      if (b?.matches('b') && !b.previousSibling && /^(authors|affiliations):$/i.test(b.textContent.trim())) b.remove();
    }
    for (const e of [...c.children]) {
      const name = part_(e);
      if (!name || (e.previousElementSibling?.dataset.made === name)) continue;
      if (!e.dataset.part) e.firstElementChild.remove();
      if (/^main text$/i.test(name)) continue;
      e.before(Object.assign(el('h2', 'plain', name)));
    }
    return c;
  }
  function settled() {
    const c = page_.cloneNode(true), pics_ = page_.querySelectorAll('img');
    // The sizes of pictures are only known on the page.
    c.querySelectorAll('img').forEach((i, n) => { for (const k of ['naturalWidth', 'naturalHeight']) Object.defineProperty(i, k, { value: pics_[n][k] }); });
    c.querySelectorAll('del,.remark,.raw[data-xml*="commentRange"]').forEach(e => e.remove());
    c.querySelectorAll('ins').forEach(e => e.replaceWith(...e.childNodes));
    for (const e of c.querySelectorAll('[data-was],[data-new]')) for (const k of ['was', 'new', 'by', 'at']) delete e.dataset[k];
    file_(c, true);
    return c;
  }
  async function latex(how = 'export') {
    await save();
    const t = own_.some(t => t.id === doc.template) ? await invoke('paper_load', { kind: 'templates', id: doc.template }) : null;
    return invoke(how, { files: LATEX.write(headed_(), { pdfs: await Figures.pdfs(page_), look: doc.look, template: t, refs: doc.refs }), name: fileName('zip') });
  }
  const wait_paint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const told_ = f => { if (f) say(`Saved as ${f}`); };
  // The paper is always kept in the app. Save also puts a Word copy in the person's folder.
  let storing = null;
  function store_() {
    return storing ||= (async () => {
      $('p-save').disabled = true;
      const was = loose_, d = doc;
      loose_ = false;
      dirty = true;
      await save();
      // Without room on the disk, for example, it stays unsaved.
      if (dirty && was) { loose_ = true; $('p-save').disabled = false; storing = null; return; }
      if (was) { await invoke('unsaved_drop', { id: d.id }).catch(() => {}); waiting_ = waiting_.filter(p => p.id !== d.id); tab_(d, false); }
      try { told_(await word('save_copy')); } catch (e) { say(`The paper is saved in Scholia, but not in your folder. ${e}`, true); }
      $('p-save').disabled = false;
      storing = null;
    })();
  }
  const MORE = {
    as: async () => told_(await word('export')),
    final: async () => told_(await word('save_new')),
  };
  $('p-save-more').onclick = () => menu($('p-save-more'), '', [['as', 'Save as…', 'Another name or folder'], ['final', 'Save the final version', 'A new file without marks or comments'], null, ['latex', 'Export to LaTeX…'], ['print', 'Print or save as PDF']], '', k => (MORE[k] || DO[k])().catch(e => say(String(e), true)));
  // ---- Dots for spaces. They are drawn by a font that only has the space, as wide as the space of the font in use, so no line moves.
  const DOTS = Uint8Array.from(atob('AAEAAAAKAIAAAwAgT1MvMkUCQzcAAAEoAAAAYGNtYXABMf/9AAABlAAAADxnbHlmtiwncwAAAdgAAABmaGVhZC7EtWEAAACsAAAANmhoZWEEHAB5AAAA5AAAACRobXR4AvEAjgAAAYgAAAAMbG9jYQATADMAAAHQAAAACG1heHAABgAUAAABCAAAACBuYW1lByACOgAAAkAAAABycG9zdHR2Y3UAAAK0AAAALQABAAAAAQAASdWNel8PPPUAAwPoAAAAAOdaOOcAAAAA51o45wA/ANEAuwHiAAAAAwACAAAAAAAAAAEAAAMg/zgAAAD8AD8AQQC7AAEAAAAAAAAAAAAAAAAAAAADAAEAAAADABIAAgAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAwD7AZAABQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAAPz8/PwAAACAAoAMg/zgAAAMgAMgAAAAAAAAAAAAAAAAAAAAgAAAA+wAAAPoATwD8AD8AAAACAAAAAwAAABQAAwABAAAAFAAEACgAAAAGAAQAAQACACAAoP//AAAAIACg////4f9iAAEAAAAAAAAAAAAAABMAMwABAE8A0QCrAS0ACAAANxQGIiY0NjIWqxsmGxsmG/8TGxsmGxsAAAIAPwFmALsB4gAIABEAABMUBiImNDYyFgc0JiIGFBYyNrskNCQkNCQaFR4VFR4VAaQaJCQ0JCQaDxUVHhUVAAAAAAAABAA2AAEAAAAAAAEADQAAAAEAAAAAAAIABwANAAMAAQQJAAEAGgAUAAMAAQQJAAIADgAuU2Nob2xpYSBNYXJrc1JlZ3VsYXIAUwBjAGgAbwBsAGkAYQAgAE0AYQByAGsAcwBSAGUAZwB1AGwAYQByAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAwECBG5ic3AAAAA='), c => c.charCodeAt(0)), dotted = new Map();
  let marks_ = localStorage.marks === 'yes';
  function dots(font) {
    if (!dotted.has(font)) {
      const c = document.createElement('canvas').getContext('2d'), raw = DOTS.slice(), v = new DataView(raw.buffer);
      c.font = `200px "${font}", "Times New Roman", serif`;
      const w = Math.round(c.measureText(' ').width * 5);
      for (let i = 0; i < v.getUint16(4); i++) if (v.getUint32(12 + i * 16) === 0x686D7478) { const at = v.getUint32(20 + i * 16); v.setUint16(at + 4, w); v.setUint16(at + 8, w); }
      dotted.set(font, new FontFace(`Spaces of ${font}`, raw.buffer, { unicodeRange: 'U+20, U+A0' }));
    }
    return dotted.get(font);
  }
  function marks(print) {
    const on = marks_ && !final_ && !print && !!doc;
    page_.classList.toggle('marks', on);
    count_();
    for (const f of dotted.values()) on ? document.fonts.add(f) : document.fonts.delete(f);
    if (!on) return;
    // Every font that is used on the page gets the spaces of its own width in front.
    for (const e of [page_, ...page_.querySelectorAll('[style*="font-family"]')]) {
      const s = e.style.fontFamily, name = s.match(/^\s*"?([^",]+)/)?.[1];
      if (!name || name.startsWith('Spaces of ')) continue;
      document.fonts.add(dots(name));
      e.style.fontFamily = `"Spaces of ${name}", ${s}`;
    }
  }
  addEventListener('beforeprint', () => { lazy_(false); marks(true); lines_(true); });
  addEventListener('afterprint', () => { marks(); if (doc) lazy_(true); });
  const DO = {
    link: () => copy_link(shares.get(doc.shared)),
    invite: async () => { const f = shares.get(doc.shared); if (await leave() === false) return; invite(f); },
    stop: () => stop_share(shares.get(doc.shared)),
    together: async () => {
      if (loose_) return say('Save this document first.');
      await save(); await lists();
      await share_what('p:' + doc.id);
    },
    mail: async () => { const data = await word(), g = groups.find(g => g.id === doc.link?.group), name = fileName('docx'), subject = doc.title; if (await leave() === false) return; write({ to: g ? g.members.map(p => p.addr).join(', ') : '', subject, files: [{ name, kind: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', data }] }); },
    latex: async () => told_(await latex('export')),
    print: async () => { await save(); lazy_(false); marks(true); even_(); lines_(true); await wait_paint(); await invoke('print'); },
    group: async () => {
      if (doc.link) return version();
      if (!groups.length) return say('Make a group first, under Network.');
      menu($('p-share'), 'Put it in', groups.map(g => [g.id, g.title]), '', id => { doc.link = { group: id, file: stem(fileName('docx')) }; dirty = true; version(); });
    },
  };
  $('p-share').onclick = () => menu($('p-share'), '', [...(BESIDE ? [] : shares.has(doc.shared) ? [['link', shares.get(doc.shared).one ? 'Copy the link' : 'Copy the link to the project', shares.get(doc.shared).one ? '' : shares.get(doc.shared).name], ...(WEB ? [] : [['invite', 'Invite by email…', 'You send the message yourself']]), ['stop', shares.get(doc.shared).owner ? 'Stop sharing…' : 'Leave…', shares.get(doc.shared).one ? '' : `The project ${shares.get(doc.shared).name}`], null] : [['together', 'Write together…', 'Share this paper or a project'], null]), ...(WEB ? [] : [['mail', 'Send by email'], ['group', doc.link ? `New version in ${groups.find(g => g.id === doc.link.group)?.title || 'the group'}` : 'Put in a group']])], '', k => DO[k]().catch(e => say(String(e), true)));
  $('p-save').onclick = store_;
  $('p-mode').onclick = () => { const now_ = mode(), n = page_.querySelectorAll('ins,del').length; menu($('p-mode'), '', [...MODES.map(m => m[0] === 'track' ? [m[0], m[1], `Your changes are marked as ${me()}`] : m), ...(/^(edit|rev)$/.test(now_) ? [null, ['see', doc.see ? 'Hide tracked changes' : 'Show tracked changes', doc.see ? '' : n ? `${n} in this paper, not shown now` : 'None in this paper']] : [])], now_, k => { if (k !== 'see') return mode(k); doc.see = !doc.see; dirty = true; mode(); lines_(); save(); }); };
  // ---- Find and replace. The words are found as they are read: text marked as deleted is left out, and a match may run over bold or colored parts.
  // Citations, equations and the reference list can be found, but are made from their sources and are never replaced.
  let hits_ = [], hit_ = -1, finding_ = 0;
  const same_ = s => s.replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  function flat_() {
    const w = document.createTreeWalker(page_, NodeFilter.SHOW_TEXT), at = [];
    let s = '', last = null;
    for (let n; (n = w.nextNode());) {
      const e = n.parentElement;
      if (!n.data || e.closest('del,style,.eq-no') || e.closest('.raw') && !e.closest('.raw.seen')) continue;
      const b = e.closest('p,li,h1,h2,h3,h4,h5,h6,td,th,figcaption,.ref') || page_;
      if (last && b !== last) s += '\n';
      last = b;
      at.push([s.length, n, !!e.closest('.cite,.eq,.raw,.refs,[contenteditable="false"]')]);
      s += n.data;
    }
    return [s, at];
  }
  // The colors of the text as they are seen: [node, from, to, color, whether it can get another one]. Citations and names of figures are blue unless they have a color of their own.
  let sought_ = '', turn_ = '';
  function colors_() {
    const blue = localStorage.blue !== 'no' && !final_ ? INKS.blue[1] : '#000000', named = new Map(), out = [];
    if (blue !== '#000000') for (const { gone, range: g } of NUMBERS.names(page_, facts)) {
      if (gone || own_color(g.startContainer)) continue;
      const w = g.startContainer === g.endContainer ? null : document.createTreeWalker(g.commonAncestorContainer, NodeFilter.SHOW_TEXT);
      for (let n = w ? w.nextNode() : g.startContainer; n; n = w ? w.nextNode() : null) if (n.nodeType === 3 && g.intersectsNode(n)) { const l = named.get(n) || named.set(n, []).get(n); l.push([n === g.startContainer ? g.startOffset : 0, n === g.endContainer ? g.endOffset : n.length]); }
    }
    for (const [, n] of flat_()[1]) {
      const e = n.parentElement, own = own_color(n) || (e.closest('.cite') ? blue : ''), still = !!e.closest('.raw,.num,.eq,.refs');
      if (own || !named.has(n)) { out.push([n, 0, n.length, own || '#000000', still]); continue; }
      let at = 0;
      for (const [a, b] of named.get(n).sort((x, y) => x[0] - y[0])) { if (a > at) out.push([n, at, a, '#000000', still]); if (b > at) out.push([n, Math.max(a, at), b, blue, still]); at = Math.max(at, b); }
      if (at < n.length) out.push([n, at, n.length, '#000000', still]);
    }
    return out;
  }
  function hunt_() {
    hunt_words();
    if (!doc || !sought_) return;
    const all = colors_().filter(x => x[3] === sought_ && !x[4]);
    if ($('f-text').value) {
      // Words of this color only.
      const has = new Map();
      for (const x of all) { const l = has.get(x[0]) || has.set(x[0], []).get(x[0]); l.push(x); }
      hits_ = hits_.filter(h => h.parts.every(([n, a, b]) => has.get(n)?.some(x => x[1] <= a && x[2] >= b)));
      return;
    }
    // Without words every piece of this color is a match. Pieces that touch are one.
    const at = new Map(flat_()[1].map(([o, n]) => [n, o]));
    let last = null, end = -1;
    for (const [n, a, b] of all) {
      const o = at.get(n);
      if (last && o + a === end) last.parts.push([n, a, b]); else hits_.push(last = { at: o + a, parts: [[n, a, b]], fixed: false });
      end = o + b;
    }
    hits_ = hits_.filter(h => h.parts.some(([n, a, b]) => n.data.slice(a, b).replace(/[\u200b\u2060]/g, '').trim()));
  }
  function hunt_words() {
    let q = same_($('f-text').value);
    hits_ = [];
    if (!doc || !q) return;
    let [s, at] = flat_();
    s = same_(s);
    // The invisible marks where the caret stood do not break a word. Places are kept in the text without them.
    const real = [];
    if (/[\u200b\u2060]/.test(s)) { let t = ''; for (let i = 0; i < s.length; i++) if (s[i] !== '\u2060' && s[i] !== '\u200b') { real.push(i); t += s[i]; } s = t; }
    const pos = i => real.length ? real[i] : i;
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $('f-case').getAttribute('aria-pressed') === 'true' ? 'g' : 'gi');
    let k = 0;
    for (let m; (m = re.exec(s));) {
      const from = pos(m.index), to = pos(m.index + m[0].length - 1) + 1, parts = [];
      let fixed = false;
      while (k + 1 < at.length && at[k + 1][0] <= from) k++;
      for (let j = k; j < at.length && at[j][0] < to; j++) {
        const [o, n, f] = at[j], a = Math.max(0, from - o), b = Math.min(n.length, to - o);
        if (a < b) { parts.push([n, a, b]); fixed ||= f; }
      }
      if (parts.length) hits_.push({ at: m.index, parts, fixed });
    }
  }
  const range_ = h => { const r = document.createRange(), z = h.parts.at(-1); r.setStart(h.parts[0][0], h.parts[0][1]); r.setEnd(z[0], z[2]); return r; };
  const block_ = n => { while (n.parentNode && n.parentNode !== page_) n = n.parentNode; return n; };
  function paint_() {
    const on = doc && !$('p-find').hidden, now = on && hits_[hit_];
    if (window.Highlight && CSS.highlights) {
      // Only near the window, as for the names of figures.
      const l = on ? hits_.filter(h => h !== now && h.parts.every(([n, , b]) => n.isConnected && b <= n.length) && !block_(h.parts[0][0]).dataset?.far) : [];
      const set = (k, l) => { if (l.length) { const x = new Highlight(...l.map(range_)); x.priority = k === 'found-now' ? 9 : 8; CSS.highlights.set(k, x); } else CSS.highlights.delete(k); };
      set('found', l);
      set('found-now', now && now.parts.every(([n, , b]) => n.isConnected && b <= n.length) ? [now] : []);
    }
    if (!on) return;
    // Beside a second paper the box stays over its own.
    $('p-find').style.setProperty('--by', `${$('p-beside').offsetWidth}px`);
    const free = hits_.filter(h => turn_ || !h.fixed).length;
    $('f-count').textContent = !$('f-text').value && !sought_ ? '' : hits_.length ? `${hit_ + 1} of ${hits_.length}` : 'Not found';
    $('f-prev').disabled = $('f-next').disabled = !hits_.length;
    $('f-one').disabled = final_ || !now || !turn_ && (now.fixed || !$('f-text').value);
    $('f-all').disabled = final_ || !free || !turn_ && !$('f-text').value;
    $('f-one').title = now?.fixed && !turn_ ? 'This is part of a citation, an equation or the reference list. Change it at its source.' : '';
  }
  async function to_hit(i) {
    hit_ = hits_.length ? (i + hits_.length) % hits_.length : -1;
    paint_();
    const h = hits_[hit_];
    if (!h) return;
    // Paragraphs on the way get their true height only when they come near, so the place is looked at again.
    for (let k = 0; k < 5 && hits_[hit_] === h && h.parts[0][0].isConnected; k++) {
      const b = $('p-scroll'), v = b.getBoundingClientRect(), r = in_window(range_(h).getBoundingClientRect());
      if (!r.height) block_(h.parts[0][0]).scrollIntoView({ block: 'center' });
      else if (r.top < v.top + 100 || r.bottom > v.bottom - 60) b.scrollTop += r.top - v.top - v.height * .4;
      else if (k) break;
      await new Promise(f => setTimeout(f, 60));
    }
    paint_();
  }
  // The first match from a place in the text on.
  const from_at = at => { const i = hits_.findIndex(h => h.at >= at); return i < 0 ? 0 : i; };
  function find_open() {
    if (!doc) return;
    const s = getSelection(), t = s.rangeCount && page_.contains(s.anchorNode) ? s.toString().replace(/[\u200b\u2060]/g, '') : '';
    $('p-find').hidden = false;
    if (t.trim() && t.length < 80 && !t.includes('\n')) $('f-text').value = t;
    hunt_();
    let i = 0;
    if (caret?.startContainer.isConnected) { i = hits_.findIndex(h => { const [n, a] = h.parts[0]; return caret.comparePoint(n, a) >= 0; }); if (i < 0) i = 0; }
    $('f-text').focus(); $('f-text').select();
    to_hit(i);
  }
  function find_close(back) {
    if ($('p-find').hidden) return;
    const h = hits_[hit_];
    $('p-find').hidden = true;
    paint_();
    hits_ = []; hit_ = -1; sought_ = turn_ = '';
    tones_();
    if (back && !h && !final_ && caret && page_.contains(caret.startContainer)) { page_.focus({ preventScroll: true }); const s = getSelection(); s.removeAllRanges(); s.addRange(caret); }
    if (back && h && !final_ && h.parts[0][0].isConnected) { page_.focus({ preventScroll: true }); const s = getSelection(); s.removeAllRanges(); s.addRange(range_(h)); }
  }
  // Called when the text was changed in another way while the box is open.
  function refind_() {
    if ($('p-find').hidden) return;
    clearTimeout(finding_);
    finding_ = setTimeout(() => { if ($('p-find').hidden) return; const at = hits_[hit_]?.at || 0; hunt_(); hit_ = hits_.length ? from_at(at) : -1; paint_(); }, 200);
  }
  // One place gets its new words in the way the paper is written now: tracked, in the color of a revision, or plainly.
  function swap_(h, text) {
    const r = range_(h), s = getSelection(), own = doc.track && h.parts.every(([n]) => n.parentElement.closest(held_('ins')));
    if (doc.track && !own) {
      strike_(r);
      if (text) { s.collapse(r.endContainer, r.endOffset); typed_(text); }
      return;
    }
    const [n, a, b] = h.parts[0], ink = !doc.track && doc.pen && text;
    for (const [m, c, d] of h.parts.slice(1)) m.deleteData(c, d - c);
    n.replaceData(a, b - a, ink ? '' : text);
    if (ink) { s.collapse(n, a); typed_(text); }
    const x = n.parentElement.closest('p,li,h1,h2,h3,h4,h5,h6,td,th,figcaption');
    if (x && !x.textContent.replace(/[\u200b\u2060]/g, '') && !x.querySelector('img,br,.eq,.cite')) x.append(document.createElement('br'));
  }
  function replace_(all) {
    if (!doc || final_) return;
    const now = hits_[hit_], text = $('f-with').value;
    clearTimeout(finding_);
    hunt_();
    const free = h => turn_ ? h.parts.some(([n]) => !n.parentElement.closest('.raw,.num,.eq,.refs')) : !h.fixed;
    const l = all ? hits_.filter(free) : hits_.filter(h => h.at === now?.at && free(h)), left = hits_.length - l.length;
    if (!l.length) return;
    const field = document.activeElement, top = $('p-scroll').scrollTop;
    mark(true);
    // From the end, so that the places before stay as they were found.
    if (turn_) for (const h of l.reverse()) { for (const [n, a, b] of h.parts.reverse()) if (n.isConnected && !n.parentElement.closest('.raw,.num,.eq,.refs')) tint_(n, a, b, turn_); }
    else for (const h of l.reverse()) swap_(h, text);
    join_(page_);
    touched();
    clearTimeout(finding_);
    getSelection().removeAllRanges();
    if (field?.closest?.('#p-find')) field.focus({ preventScroll: true });
    $('p-scroll').scrollTop = top;
    hunt_();
    if (all) { hit_ = hits_.length ? 0 : -1; paint_(); say(`${l.length} ${turn_ ? l.length === 1 ? 'place has' : 'places have' : ''}${turn_ ? ' the new color' : 'replaced'}.${left ? ` ${left} in citations, equations or the reference list ${left === 1 ? 'was' : 'were'} left as ${left === 1 ? 'it is' : 'they are'}.` : ''}`); }
    else to_hit(hits_.length ? from_at(l[0].at + (turn_ ? 1 : text.length)) : -1);
  }
  $('p-find-open').onmousedown = e => e.preventDefault();
  $('p-find-open').onclick = () => $('p-find').hidden ? find_open() : find_close(true);
  $('f-text').oninput = () => { const at = hits_[hit_]?.at || 0; hunt_(); to_hit(hits_.length ? from_at(at) : -1); };
  $('f-prev').onclick = () => to_hit(hit_ - 1);
  $('f-next').onclick = () => to_hit(hit_ + 1);
  $('f-one').onclick = () => replace_(false);
  $('f-all').onclick = () => replace_(true);
  $('f-shut').onclick = () => find_close(true);
  // The color to look for, from those in this paper, and the color to give. Then the words stay as they are.
  const tone_ = c => Object.values(INKS).find(x => x[1] === c)?.[0] || c;
  function tones_() {
    const a = $('f-color'), b = $('f-turn');
    a.style.setProperty('--dye', sought_ || 'transparent'); a.classList.toggle('on', !!sought_);
    a.title = sought_ ? `Finds text in this color: ${tone_(sought_)}` : 'Find by color';
    b.style.setProperty('--dye', turn_ ? hex_(turn_) : 'transparent'); b.classList.toggle('on', !!turn_);
    b.title = turn_ ? `Gives this color: ${tone_(hex_(turn_))}` : 'Replace the color';
    for (const x of [a, b]) x.setAttribute('aria-label', x.title);
    $('f-with').disabled = !!turn_;
    $('f-with').placeholder = turn_ ? 'Words stay the same' : 'Replace with';
    if (turn_) $('f-with').value = '';
  }
  const again_ = () => { tones_(); const at = hits_[hit_]?.at || 0; hunt_(); to_hit(hits_.length ? from_at(at) : -1); };
  $('f-color').onclick = () => {
    const sum = new Map();
    for (const [n, a, b, c, still] of colors_()) if (!still) { const k = n.data.slice(a, b).replace(/[\s\u200b\u2060]/g, '').length; if (k) sum.set(c, (sum.get(c) || 0) + k); }
    menu($('f-color'), 'Find text in this color', [['any', 'Any color', '', 'bare'], ...[...sum].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([c, k]) => [c, tone_(c), `${k.toLocaleString('en')} characters`, c])], sought_ || 'any', c => { sought_ = c === 'any' ? '' : c; again_(); });
  };
  $('f-turn').onclick = () => {
    const use = c => { turn_ = c; again_(); };
    menu($('f-turn'), 'Change the color to', [['any', 'Keep the color', '', 'bare'], ...['red', 'blue', 'black', ...own_inks()].map(c => [c, INKS[c]?.[0] || hex_(c), '', hex_(c)]), ['dye-add', 'Add a color…', '', 'add']], turn_ || 'any', c => c === 'dye-add' ? palette_(true, use) : use(c === 'any' ? '' : c));
  };
  $('f-case').onclick = () => { const b = $('f-case'); b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); $('f-text').oninput(); };
  $('p-find').addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); find_close(true); }
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (e.target === $('f-with')) { if (!$('f-one').disabled) replace_(false); } else to_hit(hit_ + (e.shiftKey ? -1 : 1)); }
  });
  // The letter gives the color that was used last, the arrow beside it opens the list.
  $('p-ink').onmousedown = $('p-ink-more').onmousedown = e => e.preventDefault();
  function use_ink(c, picked) {
    localStorage.ink = c;
    if (picked) ink_(c); else if (c === 'black') mode('edit'); else { doc.pen = c; mode('rev'); dirty = true; save(); back_(); }
    pen_();
  }
  $('p-ink').onclick = () => {
    const picked = chosen_ink();
    if (!picked && doc.track) return say('Select the text first. What you write in Suggesting is marked with your name instead.');
    use_ink(last_ink(), picked);
  };
  $('p-glow').onmousedown = $('p-glow-more').onmousedown = e => e.preventDefault();
  $('p-glow').onclick = () => glow_(last_glow());
  $('p-glow-more').onclick = () => {
    const l = own_glows(), picked = chosen_ink(), use = c => { localStorage.glow = c; glow_pen(); if (picked) glow_(c); };
    menu($('p-glow-more'), 'Highlight', [...Object.entries(GLOWS).map(([k, [t, x]]) => [k, t, '', x]), ...l.map(c => [c, glow_hex(c), '', glow_hex(c)]), ['dye-add', 'Add a color…', '', 'add'], ...(l.length ? [['dye-less', 'Remove an added color…', '', 'bare']] : []), null, ['no-glow', 'No highlight', '', 'bare']], '', k => {
      if (k === 'no-glow') return glow_('');
      if (k === 'dye-add') return palette_(picked, use, true);
      if (k === 'dye-less') return setTimeout(() => menu($('p-glow-more'), 'Remove an added color', l.map(c => [c, glow_hex(c), '', glow_hex(c)]), '', c => { localStorage.glows = JSON.stringify(own_glows().filter(x => x !== c)); if (localStorage.glow === c) { delete localStorage.glow; glow_pen(); } say('Removed from the list. Text in this color keeps it.'); }));
      use(k);
    });
  };
  $('p-ink-more').onclick = () => {
    const picked = chosen_ink(), blue = localStorage.blue !== 'no';
    menu($('p-ink-more'), picked ? 'Color of the selected text' : 'Color of what you write', [['ink-red', 'Dark red', picked ? '' : 'For your revisions', hex_('red')], ['ink-blue', 'Royal blue', '', hex_('blue')], ['ink-black', 'Black', '', '#1D2022'], ...own_inks().map(c => ['ink-' + c, hex_(c), '', hex_(c)]), ['dye-add', 'Add a color…', '', 'add'], ...(own_inks().length ? [['dye-less', 'Remove an added color…', '', 'bare']] : []), null, ['blue', blue ? 'Citations and figure names in black' : 'Citations and figure names in blue'], ['word', doc.look.blue ? 'Keep them black in the Word file' : 'Make them blue in the Word file too'], ...(page_.querySelector('.rev') ? [null, ['none', 'Make all revisions black', 'When a round of revision is done']] : [])], picked || doc.track ? '' : `ink-${doc.pen || 'black'}`, k => {
      if (k === 'blue') { localStorage.blue = blue ? 'no' : ''; mode(); return; }
      if (k === 'word') { doc.look.blue = !doc.look.blue; dirty = true; return save(); }
      if (k === 'none') { mark(true); for (const e of page_.querySelectorAll('.rev')) e.replaceWith(...e.childNodes); page_.normalize(); return touched(); }
      const use = c => use_ink(c, picked);
      if (k === 'dye-add') return palette_(picked, use);
      if (k === 'dye-less') return setTimeout(() => menu($('p-ink-more'), 'Remove an added color', own_inks().map(c => [c, hex_(c), '', hex_(c)]), '', c => { localStorage.inks = JSON.stringify(own_inks().filter(x => x !== c)); say('Removed from the list. Text in this color keeps it.'); }));
      use(k.slice(4));
    });
  };
  // ---- The palette for a color of one's own: a field for depth and brightness, a bar for the hue, and the value itself.
  let hsv_ = [160, .62, .5];
  const rgb_ = ([h, s, v]) => [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); });
  const code_ = c => '#' + rgb_(c).map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  function hsv_of(x) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16) / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b);
    return [d ? (60 * (v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 360) % 360 : hsv_[0], v ? d / v : 0, v];
  }
  let pale_ = [48, .35, 1];
  function palette_(picked, use, glow) {
    const deep = hsv_;
    if (glow) hsv_ = pale_;
    $('inkd').onclose = () => { if (glow) { pale_ = hsv_; hsv_ = deep; } };
    const field = $('ink-field'), bar = $('ink-hue'), text = $('ink-code');
    const contrast = c => { const [r, g, b] = rgb_(c).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return 1.05 / (.2126 * r + .7152 * g + .0722 * b + .05); };
    const show_ = typed => {
      const [h, s, v] = hsv_, c = code_(hsv_);
      field.style.setProperty('--hue-now', `hsl(${h} 100% 50%)`);
      field.firstElementChild.style.cssText = `left:${s * 100}%;top:${(1 - v) * 100}%;background:${c}`;
      field.setAttribute('aria-valuetext', c);
      bar.value = h;
      $('ink-try').style.cssText = glow ? `background:${c};padding:3px 6px;border-radius:4px` : `color:${c}`;
      if (!typed) text.value = c;
      text.setCustomValidity('');
      $('ink-pale').textContent = glow ? contrast(hsv_) > 3 ? 'This color is dark. The words on it may be hard to read.' : '' : contrast(hsv_) < 4.5 ? 'This color is pale and may be hard to read on paper.' : '';
    };
    const at = e => { const r = field.getBoundingClientRect(), in_ = x => Math.max(0, Math.min(1, x)); hsv_ = [hsv_[0], in_((e.clientX - r.left) / r.width), 1 - in_((e.clientY - r.top) / r.height)]; show_(); };
    field.onpointerdown = e => { if (e.button) return; e.preventDefault(); field.focus(); try { field.setPointerCapture(e.pointerId); } catch {} at(e); field.onpointermove = at; };
    field.onpointerup = field.onpointercancel = () => { field.onpointermove = null; };
    field.onkeydown = e => {
      const d = { ArrowLeft: [-.02, 0], ArrowRight: [.02, 0], ArrowUp: [0, .02], ArrowDown: [0, -.02] }[e.key];
      if (d) { e.preventDefault(); hsv_ = [hsv_[0], ...[1, 2].map(i => Math.max(0, Math.min(1, hsv_[i] + d[i - 1])))]; show_(); }
    };
    bar.oninput = () => { hsv_[0] = +bar.value % 360; show_(); };
    text.oninput = () => { const m = text.value.trim().match(/^#?([0-9a-f]{6})$/i); if (m) { hsv_ = hsv_of('#' + m[1]); show_(true); } else text.setCustomValidity('Six letters or digits, such as #1A7F5A'); };
    $('ink-no').onclick = () => { $('inkd').close(); back_(); };
    $('ink-form').onsubmit = e => {
      e.preventDefault();
      const c = 'x' + code_(hsv_).slice(1).toLowerCase();
      if (glow) { const had = Object.keys(GLOWS).find(k => glow_hex(k).toLowerCase() === '#' + c.slice(1)); if (!had) localStorage.glows = JSON.stringify([...own_glows().filter(x => x !== c), c].slice(-8)); $('inkd').close(); back_(); return use(had || c); }
      const old = Object.keys(INKS).find(k => k !== 'black' && INKS[k][1].toLowerCase() === '#' + c.slice(1));
      if (!old) localStorage.inks = JSON.stringify([...own_inks().filter(x => x !== c), c].slice(-8));
      $('inkd').close();
      use(old || c);
    };
    $('ink-yes').textContent = picked ? 'Add and use on the selected text' : glow ? 'Add' : 'Add and write in it';
    show_();
    $('inkd').showModal();
  }
  $('p-stop').onclick = () => mode(final_ && doc.track ? 'track' : doc.pen ? 'rev' : 'edit');
  // The shortcuts: what they do, the keys, and the button that does the same. Windows has Ctrl for Command and Alt for Option.
  const KEYS = [
    ['Text'], ['Bold', '⌘B', 'p-b'], ['Italic', '⌘I', 'p-i'], ['Superscript', '⇧⌘+', 'p-sup'], ['Subscript', '⌘=', 'p-sub'], ['Highlight', '⇧⌘H'], ['Copy the format', '⌥⌘C'], ['Put the format on other text', '⌥⌘V'],
    ['Paragraphs'], ['Text', '⌥⌘0'], ['Heading 1, 2, 3', '⌥⌘1, 2, 3'], ['Numbered list', '⇧⌘7'], ['Bullets', '⇧⌘8'], ['Align left, center, right', '⌘L, ⌘E, ⌘R'], ['Justify', '⌘J'], ['Indent, or take it back', 'Tab, ⇧Tab'], ['Page break', '⌘↩'], ['Blank page', '⇧⌘↩'],
    ['Paper'], ['Equation', '⌥⌘E', 'p-eq'], ['Cite a work from Zotero', '⌥⌘R', 'p-cite'], ['Comment', '⌥⌘M'], ['Suggesting on or off', '⇧⌘E'], ['Find and replace', '⌘F'],
    ['App'], ['Undo', '⌘Z', 'p-undo'], ['Redo', '⇧⌘Z', 'p-redo'], ['Save', '⌘S'], ['Save as', '⇧⌘S'], ['Zoom in, zoom out, 100%', '⌥⌘+, ⌘−, ⌘0'], ['Close what is in front', '⌘W'], ['This list', '⌘/'],
  ];
  const keyed = k => MAC ? k : k.replace('⇧⌘Z', 'Ctrl+Y').replace(/⌥/g, 'Alt+').replace(/⇧/g, 'Shift+').replace(/((?:Alt\+|Shift\+)*)⌘/g, 'Ctrl+$1').replace(/↩/g, 'Enter');
  $('p-glow').firstElementChild.append(icon('glow'));
  glow_pen();
  for (const [t, k, id] of KEYS) if (id) $(id).title = `${t} (${keyed(k)})`;
  function keys_() {
    $('key-list').replaceChildren(...KEYS.flatMap(([t, k]) => k ? [el('dt', '', t), el('dd', '', keyed(k))] : [el('h2', '', t)]));
    if (!$('keys').open) $('keys').showModal();
  }
  $('key-no').onclick = () => $('keys').close();
  // The same list beside the pointer, while it rests on the small keyboard in the corner.
  const tip_ = $('key-tip'), corner_ = $('p-keys');
  let tip_at = 0;
  corner_.append(icon('keys'));
  const tip_on = () => {
    clearTimeout(tip_at);
    if (tip_.matches(':popover-open')) return;
    const l = [];
    for (const [t, k] of KEYS) if (!k) l.push(el('dl')), l.at(-1).append(el('h2', '', t)); else l.at(-1).append(el('dt', '', t), el('dd', '', keyed(k)));
    tip_.replaceChildren(...l);
    tip_.showPopover();
    const r = in_window(corner_.getBoundingClientRect()), w = tip_.offsetWidth;
    tip_.style.left = `${Math.max(8, Math.min(r.right - w + 30, innerWidth - w - 8))}px`;
    tip_.style.top = `${Math.max(8, r.top - tip_.offsetHeight - 8)}px`;
  };
  const tip_off = now_ => { clearTimeout(tip_at); tip_at = setTimeout(() => tip_.matches(':popover-open') && tip_.hidePopover(), now_ === true ? 0 : 200); };
  for (const x of [corner_, tip_]) { x.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') { clearTimeout(tip_at); tip_at = setTimeout(tip_on, x === corner_ ? 120 : 0); } }); x.addEventListener('pointerleave', tip_off); }
  addEventListener('keydown', () => tip_off(true), true);
  corner_.onclick = () => { tip_off(true); keys_(); };
  $('p-less').onclick = () => bigger(-1);
  $('p-more').onclick = () => bigger(1);
  $('p-zoom').onclick = () => menu($('p-zoom'), '', [['0', 'Fit the window'], ...[.75, 1, 1.25, 1.5, 2].map(z => [String(z), `${z * 100}%`])], String(scale), z => zoom(+z));
  addEventListener('keydown', e => {
    if (!doc || page !== 'papers' || !(e.metaKey || e.ctrlKey) || e.getModifierState('AltGraph') || document.querySelector('dialog[open]')) return;
    if (e.altKey) { const by = { Equal: 1, NumpadAdd: 1, Minus: -1, NumpadSubtract: -1 }[e.code]; if (by) { e.preventDefault(); bigger(by); } return; }
    if (e.shiftKey && e.key.toLowerCase() === 'e' && !final_) { e.preventDefault(); return mode(doc.track ? 'edit' : 'track'); }
    const go_ = { '/': keys_, s: e.shiftKey ? () => MORE.as().catch(e => say(String(e), true)) : store_, '-': () => bigger(-1), 0: () => zoom(1), f: find_open }[e.key.toLowerCase()];
    if (go_) { e.preventDefault(); go_(); }
  });
  $('p-back').onclick = () => go('papers');
  $('p-new').onclick = () => start_in('');
  // The name at the top can be changed in its place. Return or a click elsewhere keeps it, Escape does not.
  $('p-named').append(icon('drafts'));
  let naming_ = null;
  $('p-named').onclick = () => {
    const i = $('p-rename'), old = named_(doc);
    naming_ = doc;
    i.value = old === 'Untitled' ? '' : old;
    i.placeholder = 'Name of this document';
    i.style.width = `${Math.max(240, Math.min(520, $('p-named').offsetWidth + 40))}px`;
    $('p-named').hidden = true; i.hidden = false;
    i.focus(); i.select();
  };
  const named_now = async keep => {
    const d = naming_, i = $('p-rename'), name = i.value.trim();
    if (!d) return;
    naming_ = null;
    i.hidden = true; $('p-named').hidden = false;
    if (!keep || d !== doc || !name || name === named_(d)) return;
    d.label = name;
    $('p-title').textContent = name;
    dirty = true;
    if (!loose_) { await save(); await lists(); }
    tab_(d, loose_);
    draw();
  };
  $('p-rename').onblur = () => named_now(true);
  $('p-rename').onkeydown = e => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); named_now(e.key === 'Enter'); page_.focus({ preventScroll: true }); } };
  $('t-no').onclick = () => $('tpl').close();
  const choose_word = to => { place = to; $('p-pick').accept = to === 'word' && !WEB ? READS : '.docx'; $('p-pick').multiple = true; $('p-pick').click(); };
  $('p-open').onclick = () => open_where($('p-open'));
  $('p-pick').onchange = async () => {
    const all = [...$('p-pick').files], [f] = all;
    $('p-pick').value = '';
    if (!f) return;
    try {
      if (place === 'template') await takeTemplate(f);
      else if (place === 'figure') { to_spot(); await figure(f, series_); }
      else if (place === 'swap') { if (swap_of?.isConnected) await swap_pic(swap_of, f); swap_of = null; }
      else if (place === 'supp') await add_supp(all);
      else { const to = into_; into_ = ''; await take_in(all, to, true); }
    } catch (e) { say(String(e), true); }
  };
  // Buttons above the page must not take the cursor out of the text.
  $('p-bar').onmousedown = e => e.preventDefault();
  // In a very narrow pane the tools can be moved sideways, with the wheel, two fingers or the arrows at the ends.
  const bar_ = $('p-bar'), [less_, more_] = bar_.querySelectorAll('.slide');
  const ends_ = () => { const left = bar_.scrollWidth - bar_.clientWidth; less_.classList.toggle('on', left > 1 && bar_.scrollLeft > 1); more_.classList.toggle('on', left > 1 && bar_.scrollLeft < left - 1); };
  less_.onclick = () => bar_.scrollBy({ left: -160, behavior: 'smooth' });
  more_.onclick = () => bar_.scrollBy({ left: 160, behavior: 'smooth' });
  bar_.addEventListener('scroll', ends_, { passive: true });
  bar_.addEventListener('wheel', e => { if (bar_.scrollWidth > bar_.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { bar_.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  new ResizeObserver(ends_).observe(bar_);
  for (const [id, cmd] of [['p-b', 'bold'], ['p-i', 'italic'], ['p-sup', 'superscript'], ['p-sub', 'subscript']]) $(id).onclick = () => act(cmd);
  $('p-style').onclick = () => menu($('p-style'), '', [['p', 'Text'], ['h1', 'Title'], ['h2', 'Heading 1'], ['h3', 'Heading 2'], ['h4', 'Heading 3']], '', restyle);
  $('p-insert').onmousedown = e => e.preventDefault();
  // Closing a menu puts the caret at the start of the page in some engines, so the place is kept until the last choice is made.
  let mark_at = null;
  const to_spot = () => { if (mark_at && page_.contains(mark_at.startContainer)) { caret = mark_at; back_(); } };
  $('p-insert').onclick = () => { mark_at = caret?.cloneRange(); insert_menu(); };
  const insert_menu = () => menu($('p-insert'), '', [['fig', 'Figure…', 'A picture with a caption'], ...(WEB ? [] : [['draw', 'Draw a figure…', 'Shapes, lines and formulas']]), ['table', 'Table…'], null, ['name', 'Refer to a figure, table or equation…', 'The number follows by itself']], '', k => setTimeout({ draw: () => { spot_drawn = mark_at; Figures.open(); }, fig: () => series_menu($('p-insert'), 'fig', null, figure_), table: () => series_menu($('p-insert'), 'tab', null, size_menu), name: name_menu }[k]));
  let series_, spot_drawn = null;
  // A drawn figure comes into the paper, or takes the place of its earlier state wherever it stands. Gives how many there were.
  async function put_drawn(x, quiet) {
    const old = [...page_.querySelectorAll(`img[data-figure="${CSS.escape(x.id)}"]`)], src = await keepPicture(x.data), wide = `${Math.round(x.mm * 96 / 25.4)}px`;
    let all = old;
    if (!old.length) {
      if (quiet) return 0;
      if (spot_drawn && page_.contains(spot_drawn.startContainer)) { caret = spot_drawn; }
      spot_drawn = null;
      all = [insertBlock(`<figure><img alt="">${caption('figure', 'Describe the figure.')}</figure>`).querySelector('img')];
    } else if (!quiet) mark(true);
    for (const i of all) { i.src = src; i.alt = x.title; i.dataset.figure = x.id; i.dataset.at = x.at; i.dataset.even = '1'; delete i.dataset.xml;
      // A width that was chosen in the paper stays.
      const own = old.length && i.style.width && i.style.width !== (i.dataset.wide || wide);
      if (!own) i.style.width = wide;
      i.dataset.wide = wide; }
    await Promise.all(all.map(i => i.decode?.().catch(() => {})));
    touched();
    await save();
    return old.length;
  }
  // The person wants to keep the picture as it is. They are not asked again for this change.
  function keep_drawn(id, at) { for (const i of page_.querySelectorAll(`img[data-figure="${CSS.escape(id)}"]`)) i.dataset.at = at; touched(); }
  const drawn_in = id => page_.querySelector(`img[data-figure="${CSS.escape(id)}"]`)?.dataset.at;
  page_.addEventListener('dblclick', e => { const i = e.target.closest('img[data-figure]'); if (i && !WEB) { e.preventDefault(); Figures.open(i.dataset.figure); } });
  const figure_ = s => { series_ = s; place = 'figure'; $('p-pick').multiple = false; $('p-pick').accept = 'image/*'; $('p-pick').click(); };
  // A newer picture takes the place of one in the paper. Its number, caption, width and every mention of it stay.
  let swap_of = null;
  const pic_ = e => { const i = e.target.closest?.('#p-page img'); return i && !final_ && !i.closest('.raw,.eq') ? i : null; };
  // The one picture that is chosen, with or without its caption.
  function pic_chosen() {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed) return null;
    const r = s.getRangeAt(0), all = [...page_.querySelectorAll('img')].filter(i => r.intersectsNode(i)), c = document.createElement('div');
    // From one caption to another: the words are chosen, and not only the picture between them.
    if (all.length !== 1 || [r.startContainer, r.endContainer].some(n => (n.nodeType === 3 ? n.parentElement : n).closest('figcaption'))) return null;
    c.append(r.cloneContents());
    c.querySelectorAll('figcaption').forEach(x => x.remove());
    const cap = all[0].closest('figure')?.querySelector('figcaption')?.textContent || '', rest = c.textContent.replace(/[\u200b\u2060]/g, '').trim();
    return !rest || cap.includes(rest) ? all[0] : null;
  }
  async function swap_pic(i, f) {
    try {
      const src = await picture_(f), wide = i.offsetWidth;
      mark(true);
      if (wide) i.style.width = `${wide}px`;
      i.style.height = '';
      for (const k of ['height', 'width']) i.removeAttribute(k);
      for (const k of ['figure', 'at', 'even', 'wide', 'xml']) delete i.dataset[k];
      i.src = src;
      await i.decode?.().catch(() => {});
      touched(); count_();
      say('The picture is replaced. Its number, caption and width stayed. ⌘Z brings the old one back.');
    } catch (e) { say(String(e), true); }
  }
  // A figure of Write & Draw takes the place of a picture. Later changes to it come into the paper too.
  async function swap_drawn(i, at) {
    const here = doc.folder || '', list = (await invoke('papers_list', { kind: 'drawings' })).filter(x => x.id !== i.dataset.figure).sort((a, b) => ((b.folder || '') === here) - ((a.folder || '') === here) || (b.changed || 0) - (a.changed || 0));
    if (!list.length) return say('There are no other figures in Write & Draw yet.');
    menu(at, 'Replace it with', list.map(x => ['=' + x.id, x.title, x.temp ? 'Temporary' : x.folder || 'No project']), '', async k => {
      try {
        const x = await Figures.give(k.slice(1)), src = await keepPicture(x.data), wide = i.offsetWidth;
        if (!i.isConnected) return;
        mark(true);
        if (wide) i.style.width = `${wide}px`;
        i.style.height = '';
        for (const k of ['height', 'width']) i.removeAttribute(k);
        delete i.dataset.xml; delete i.dataset.wide;
        i.src = src; i.alt = x.title;
        Object.assign(i.dataset, { figure: x.id, at: x.at, even: '1' });
        await i.decode?.().catch(() => {});
        touched(); count_();
        say('The picture is replaced. Its number, caption and width stayed. ⌘Z brings the old one back.');
      } catch (e) { say(String(e.message || e), true); }
    });
    // A small view of each figure, as they come.
    const box = $('menu');
    for (const [n, b] of [...box.querySelectorAll('button')].entries()) {
      const v = el('img', 'sight_');
      v.alt = '';
      b.prepend(v);
      Figures.sight(list[n].id).then(u => { v.onload = v.onerror = () => URL.revokeObjectURL(u); v.src = u; }, () => {});
    }
    place_at(box, at);
  }
  const swap_pick = i => { swap_of = i; place = 'swap'; $('p-pick').multiple = false; $('p-pick').accept = 'image/*'; $('p-pick').click(); };
  // ---- A picture that is in the paper already, such as one that was pasted, gets a number and a caption. It stays as it is.
  const top_ = e => { while (e.parentElement && e.parentElement !== page_) e = e.parentElement; return e; };
  const below_ = i => { const b = top_(i).nextElementSibling; return !i.closest('figure') && b?.matches('p') && b.textContent.trim() && !b.querySelector('img,.brk,.eq.wide') && !NUMBERS.caption(b) ? b : null; };
  const may_name = i => !final_ && !i.closest('li,del') && (i.matches('table') || !i.closest('td,th')) && !item_at(i);
  // The line above a table can be its caption already, only without a number.
  const above_ = t => { const b = top_(t).previousElementSibling; return !t.closest('figure') && b?.matches('p') && b.textContent.trim() && b.textContent.length < 400 && !b.querySelector('img,.brk,.eq.wide') && !NUMBERS.caption(b) ? b : null; };
  const cap_line = i => i.matches('table') ? above_(i) : below_(i);
  function name_entry(e) {
    const i = e?.closest('table') || e, x = i && item_at(i), l = i && !x && may_name(i) && cap_line(i);
    if (!i || final_) return [];
    if (x) return [null, ['kind_', 'Change the kind…', 'Extended Data, Supplementary and others']];
    return may_name(i) ? [null, ['name_', 'Add a number and a caption'], ...(l ? [['line_', i.matches('table') ? 'Number it with the line above' : 'Number it with the line below', l.textContent.replace(/\s+/g, ' ').trim().slice(0, 42)]] : [])] : [];
  }
  function name_do(k, e, at) {
    const i = e?.closest('table') || e;
    if (!i?.isConnected) return;
    if (k === 'kind_') { const x = item_at(i), n = x && (x.own || x.el); return n && series_menu(at, x.kind, n, s => change_series(n, s)); }
    name_pic(i, k === 'line_' ? cap_line(i) : undefined);
  }
  function name_pic(i, line) {
    mark(true);
    const tab = i.matches('table'), f = i.closest('figure'), s = getSelection(), own = f?.querySelector('figcaption'), by = e => { if (!doc.track) return e; const n = fresh('ins'); n.append(e); return n; };
    let words, c;
    if (f) {
      const t = document.createElement('template');
      t.innerHTML = caption(tab ? 'table' : 'figure', tab ? 'Describe the table.' : 'Describe the figure.');
      const n = t.content.firstElementChild;
      if (own) { own.prepend(by(n.firstElementChild)); c = own; }
      else { tab ? f.prepend(n) : f.append(n); c = n; words = n.lastChild; if (doc.track) n.append(by(n.firstElementChild), by(words)); }
    } else {
      // As the other captions of this paper are made: a line of text below the picture.
      const like = known_.find(x => x.kind === (tab ? 'tab' : 'fig') && x.form && x.el.matches('p'))?.el, b = el('b', '', label_(tab ? 'tab' : 'fig', 0, doc.main ? 'S' : ''));
      c = line || el('p', 'caption');
      if (line) { const e = by(b); line.prepend(e); }
      else {
        if (like) for (const a of ['style', 'class', 'data-ppr']) like.hasAttribute(a) ? c.setAttribute(a, like.getAttribute(a)) : c.removeAttribute(a);
        words = document.createTextNode(tab ? 'Describe the table.' : 'Describe the figure.');
        c.append(by(b), by(words));
        tab ? top_(i).before(c) : top_(i).after(c);
      }
    }
    touched();
    renumber();
    if (words) s.setBaseAndExtent(words, 0, words, words.length); else s.collapse(c, c.childNodes.length);
    caret = s.getRangeAt(0).cloneRange();
    c.scrollIntoView({ block: 'nearest' });
  }
  const choose_pic = choose_one;
  // A figure with its caption. The places that name it show a question mark, as after any deletion.
  function drop_item(x) {
    const l = x && set_of_(x);
    if (!l) return;
    page_.focus({ preventScroll: true });
    if (doc.track) { for (const b of l) { const r = document.createRange(); r.selectNodeContents(b); getSelection().removeAllRanges(); getSelection().addRange(r); exec_('delete'); } return; }
    mark(true);
    let by = l.at(-1).nextElementSibling;
    l.forEach(b => b.remove());
    if (!by) page_.append(by = Object.assign(el('p'), { innerHTML: '<br>' }));
    getSelection().collapse(by, 0);
    touched();
    renumber();
  }
  // A table has its menu on a right-click too. Over a word the menu of the system stays, for spelling and paste.
  page_.addEventListener('contextmenu', e => {
    const c = e.target.closest?.('#p-page td,#p-page th');
    if (!c || final_ || e.defaultPrevented || pic_(e) || e.target.closest('.eq,.cite') || !getSelection().isCollapsed && getSelection().getRangeAt(0).intersectsNode(c) && getSelection().toString().trim().length > 1 && on_word(e, c)) return;
    if (on_word(e, c)) return;
    e.preventDefault();
    page_.focus({ preventScroll: true });
    if (!c.contains(getSelection().anchorNode)) getSelection().collapse(c, 0);
    at_ = c;
    table_bar();
    table_menu(pointed_(e), c);
  });
  const on_word = (e, c) => { const r = document.createRange(); r.selectNodeContents(c); return [...r.getClientRects()].map(in_window).some(q => q.width > 1 && e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top && e.clientY <= q.bottom); };
  page_.addEventListener('contextmenu', e => {
    const q = break_at(e);
    if (q) { e.preventDefault(); choose_one(q); menu(pointed_(e), '', [['gone', 'Delete']], '', () => setTimeout(() => { if (!q.isConnected) return; choose_one(q); mark(true); drop_break(q, false); touched(); })); return; }
    const i = pic_(e);
    if (!i) return;
    e.preventDefault();
    choose_pic(i);
    const at = pointed_(e);
    menu(at, '', [['swap', WEB ? 'Replace the picture…' : 'Replace with a file…', 'Number, caption and width stay'], ...(WEB ? [] : [['drawn', 'Replace with your own figure…', 'One from Write & Draw']]), ...(i.dataset.figure && !WEB ? [['draw', 'Edit the drawing']] : []), ...name_entry(i), ...(may_move(item_at(i)) ? [['supp', 'Move to the supplement', 'The text follows with its new number']] : []), ...order_entry(item_at(i)), null, ['copy_', 'Copy'], ...(item_at(i) ? [['both_', 'Delete with its caption'], ['gone', 'Delete the picture only']] : [['gone', 'Delete']])], '', k => setTimeout(() => {
      if (k === 'both_') return drop_item(item_at(i));
      if (k === 'swap') return swap_pick(i);
      if (k === 'drawn') return swap_drawn(i, at);
      if (k === 'supp') return to_supp(i);
      if (k === 'kind_' || k === 'name_' || k === 'line_') return name_do(k, i, at);
      if (k === 'order_') return in_order(item_at(i));
      if (k === 'draw') return Figures.open(i.dataset.figure);
      choose_pic(i);
      exec_(k === 'gone' ? 'delete' : 'copy');
    }));
  });
  $('p-supp').onclick = supp_menu;
  $('p-eq').onclick = () => equation();
  $('p-cite').onclick = () => { side = 'refs'; low_open(); panel(); $('z-q').focus(); };
  $('p-note-add').onclick = $('p-say').onclick = comment;
  $('p-say').onmousedown = $('p-better').onmousedown = $('p-ai').onmousedown = e => e.preventDefault();
  $('p-ai').onclick = $('p-better').onclick = polish_;
  if (WEB) { $('p-ai').remove(); $('p-better').remove(); }
  page_.addEventListener('click', e => { const c = e.target.closest('.remark'); if (!c) return; side = 'changes'; low_open(); panel(); tint(c); const k = $('p-panel').querySelector(`[data-of="${noteId(c)}"]`); k?.scrollIntoView({ behavior: smooth(), block: 'center' }); k?.classList.add('flash'); setTimeout(() => k?.classList.remove('flash'), 1200); });
  document.addEventListener('mouseup', () => setTimeout(offer_));
  page_.addEventListener('keyup', e => { if (e.shiftKey || !$('p-say').hidden) offer_(); });
  $('p-scroll').addEventListener('scroll', () => { $('p-say').hidden = true; }, { passive: true });
  document.addEventListener('keydown', e => { if (doc && !$('paper').hidden && (e.metaKey || e.ctrlKey) && e.altKey && e.code === 'KeyM') { e.preventDefault(); comment(); } });
  $('p-undo').onclick = () => step(past, ahead);
  $('p-redo').onclick = () => step(ahead, past);
  document.querySelectorAll('#p-tabs [data-side]').forEach(b => b.onclick = () => { side = b.dataset.side; low_open(); panel(); });
  page_.onclick = e => { const q = e.target.closest('.eq'), no = e.target.closest('.num'), ci = e.target.closest('.cite'); if (ci && !final_ && !ci.closest('del') && ci.dataset.keys && getSelection().isCollapsed) cited_menu(ci); else if (q) { if (!final_ && !q.closest('del')) equation(q); } else if (no && !final_) series_menu(no, no.dataset.kind === 'table' ? 'tab' : 'fig', no, s => change_series(no, s)); else if (!typed_label(e)) lead(e); const a = e.target.closest('a[href]'); if (a && (e.metaKey || e.ctrlKey)) invoke('open_link', { url: a.href }); if (a) e.preventDefault(); };
  addEventListener('blur', () => save());
  if (BESIDE) document.documentElement.classList.add('beside');
  $('p-low').append(icon('tuck'));
  low_(low_at, localStorage.lowshut === 'yes', true);
  $('p-low').onclick = () => low_(low_at, localStorage.lowshut !== 'yes');
  $('h-supp').onclick = () => front_(true);
  $('h-tools').onclick = () => { low_open(); panel(); };
  // What is done in the supplement brings it to the front.
  if (BESIDE) for (const k of ['pointerdown', 'focusin']) $('paper').addEventListener(k, () => front_(true));
  $('g-low').onpointerdown = e => {
    if (e.button) return;
    e.preventDefault();
    const g = $('g-low'), y = e.screenY, h = localStorage.lowshut === 'yes' ? LOW : low_at;
    try { g.setPointerCapture(e.pointerId); } catch {}
    g.onpointermove = e => { const to = h + y - e.screenY; low_(to < 90 ? low_at : to, to < 90); };
    g.onpointerup = g.onpointercancel = () => { g.onpointermove = g.onpointerup = g.onpointercancel = null; };
  };
  $('g-low').ondblclick = () => low_(230, false);
  $('g-low').onkeydown = e => { const d = { ArrowUp: 20, ArrowDown: -20 }[e.key]; if (d) { e.preventDefault(); low_(low_at + d, false); } };
  if (!BESIDE) { const o = new ResizeObserver(level_); for (const e of [$('p-beside'), $('p-body')]) o.observe(e); }
  page_.addEventListener('drop', () => setTimeout(adopt_));
  // Command W closes one thing at a time: the supplement if it is in use, else the document in front.
  async function shut_() {
    if (!doc || $('paper').hidden) return false;
    if (beside_id && document.activeElement === $('p-beside')) { await beside(null); return true; }
    await close_({ id: doc.id, name: named_(doc), loose: loose_ });
    return true;
  }
  let making_ = Promise.resolve();
  const file_of = id => making_ = making_.catch(() => {}).then(async () => {
    // The one that is open is as it stands on the page. Others are opened out of sight.
    if (doc?.id === id) return { name: fileName('docx'), data: await word() };
    if (shares.has(home_.get(id))) await store_held(id, shares.get(home_.get(id)));
    const f = document.createElement('iframe');
    f.className = 'unseen'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    try {
      await new Promise((ok, no) => { const t = setTimeout(() => no('The paper could not be opened.'), 20000); window.beside_ready = () => { clearTimeout(t); ok(); }; f.src = `index.html?beside=${encodeURIComponent(id)}`; document.body.append(f); });
      return await f.contentWindow.Papers.made();
    } finally { f.remove(); }
  });
  return { settle, kind_of, names_back, receive: receive_, give_back: give_back_, elsewhere: elsewhere_, found: found_, to_supp, refine_again: work_again, wording: { passage: passage_, answer: answer_, paint: progress_ }, keys: keys_, folders: folders_, add_folder, is_shared: f => !!share_of(f), put_drawn, keep_drawn, drawn_in, drew, tab_figure, drop_tab, strip: strip_tabs, close_figure: () => { const t = tabs_.find(t => t.id === Figures.doc?.id); return t ? close_(t) : Figures.shut(); }, open_id: openId, join: join_folder, shares, wires, lists, server_, share_what, file_of, made: async () => ({ name: fileName('docx'), data: await word() }), all: () => list.map(p => ({ id: p.id, name: named_(p) + apart(p), folder: p.folder || '' })), area, held, shut: shut_, lines: again => again && lines_() || [every_(), lined_, $('p-lines').children.length], items: () => known_.map(x => ({ kind: x.kind, series: x.series, n: x.n, rest: x.rest })), leap: (kind, n, series) => { const all = known_.filter(x => x.kind === kind && x.n === n), x = all.find(x => series_of(x) === (series || 'S')) || all[0]; if (x) jump(x); }, rename: rename_far, found_again, mend_soon, sights: () => sights_(), close: () => beside(null), beside, front: front_, low: (h, shut) => low_(h, shut, true), renumber, get known() { return known_; }, clean, me, renamed, bin, look: look_, zoom, list: b => { shelf_(b); Figures.shelf(b); }, nav, openFile, openId, leave, begin, fromJournal, word, latex, get doc() { return doc; }, get recent() { return list; }, format, fetchRefs, cite: cite_, page: page_, panel, set side(s) { side = s; panel(); } };
})();
window.openPaper = Papers.openFile;
window.Papers = Papers;
