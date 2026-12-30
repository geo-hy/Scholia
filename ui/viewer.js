'use strict';
// Reads a PDF, slides, a Word file, a sheet, text or a picture beside whatever is open: a message, the list or a paper. Mozilla's pdf.js draws the pages, pptx-renderer the slides; nothing inside a file is run.
const Viewer = (() => {
  const box = $('pdf'), pages = $('v-pages'), GAP = 14;
  let lib, job = null, pdf = null, deck = null, leaf = null, now = null, zoom = 0, sheets = [], seen, wait, turn = 0;
  const SLIDES = /\.(pptx|ppsx|pptm|ppsm|potx)$/i;
  let deck_;
  const load = async () => {
    if (lib) return lib;
    lib = await import('./pdf/pdf.js');
    lib.GlobalWorkerOptions.workerSrc = 'pdf/worker.js';
    return lib;
  };
  // zoom 0 means as wide as the pane.
  const scale_ = s => zoom || Math.max(.2, (pages.clientWidth - 2 * GAP) / s.w);
  const top_ = () => sheets.findLast(s => s.box.offsetTop <= pages.scrollTop + pages.clientHeight / 3) || sheets[0];
  function count() {
    const s = top_();
    if (!s) return;
    if (document.activeElement !== $('v-at')) $('v-at').value = s.n;
    $('v-size').textContent = `${Math.round(scale_(s) * 100)}%`;
  }
  // Word files and the like have no pages here: the words flow in the width of the pane, and only their size changes.
  function lay_leaf() {
    const at = pages.scrollTop / (pages.scrollHeight || 1);
    leaf.style.zoom = zoom || 1;
    $('v-size').textContent = `${Math.round((zoom || 1) * 100)}%`;
    pages.scrollTop = at * pages.scrollHeight;
  }
  // The place in the text stays when the size changes.
  function lay() {
    if (leaf) return lay_leaf();
    const s = top_(), at = s ? (pages.scrollTop - s.box.offsetTop) / s.box.offsetHeight : 0;
    for (const x of sheets) { const k = scale_(x); x.box.style.width = `${Math.floor(x.w * k)}px`; x.box.style.height = `${Math.floor(x.h * k)}px`; }
    if (s) pages.scrollTop = s.box.offsetTop + at * s.box.offsetHeight;
    count();
    clearTimeout(wait);
    wait = setTimeout(() => { for (const x of sheets) if (x.near) draw_(x); }, 120);
  }
  // A slide is drawn once, and only grows and shrinks after that.
  function slide_(s) {
    if (!s.held) { const in_ = el('div', 'slide_'); Object.assign(in_.style, { width: `${s.w}px`, height: `${s.h}px` }); s.box.replaceChildren(in_); s.held = deck.renderSlideToContainer(s.n - 1, in_, 1); s.in_ = in_; }
    s.in_.style.transform = `scale(${scale_(s)})`;
  }
  async function draw_(s) {
    if (deck) { try { slide_(s); } catch (e) { s.box.replaceChildren(el('p', 'empty', `Slide ${s.n} could not be drawn.`)); } return; }
    const k = scale_(s), dpr = Math.min(devicePixelRatio || 1, 3), mark = `${k.toFixed(3)} ${dpr}`;
    if (s.drawn === mark) return;
    s.drawn = mark;
    s.task?.cancel();
    const page = s.page ||= await pdf.getPage(s.n);
    if (s.drawn !== mark) return;
    const v = page.getViewport({ scale: k }), c = document.createElement('canvas');
    // Very large sheets are drawn a little coarser, as a canvas has a limit.
    const fine = Math.min(dpr, Math.sqrt(16e6 / (v.width * v.height)));
    c.width = Math.floor(v.width * fine); c.height = Math.floor(v.height * fine);
    const t = s.task = page.render({ canvasContext: c.getContext('2d'), viewport: v, transform: fine === 1 ? null : [fine, 0, 0, fine, 0, 0] });
    try { await t.promise; } catch (e) { if (e?.name !== 'RenderingCancelledException') { s.drawn = ''; say(`Page ${s.n} could not be drawn.`, true); } return; }
    if (s.drawn !== mark) return;
    const words = el('div', 'words'), links = el('div', 'links_');
    words.style.setProperty('--scale-factor', k);
    s.box.replaceChildren(c, words, links);
    try { await new lib.TextLayer({ textContentSource: page.streamTextContent(), container: words, viewport: v }).render(); } catch {}
    for (const a of await page.getAnnotations().catch(() => [])) {
      if (a.subtype !== 'Link' || !(a.url || a.dest)) continue;
      const [x1, y1, x2, y2] = v.convertToViewportRectangle(a.rect), l = el('a');
      Object.assign(l.style, { left: `${Math.min(x1, x2)}px`, top: `${Math.min(y1, y2)}px`, width: `${Math.abs(x2 - x1)}px`, height: `${Math.abs(y2 - y1)}px` });
      l.href = '#'; l.title = a.url || 'Go to this place';
      l.onclick = e => { e.preventDefault(); a.url ? /^(https?|mailto):/i.test(a.url) && follow(a.url) : jump(a.dest); };
      links.append(l);
    }
  }
  const drop = s => { if (s.held) { try { s.held.dispose(); } catch {} s.held = s.in_ = null; } s.task?.cancel(); s.drawn = ''; s.page?.cleanup(); s.box.replaceChildren(); };
  async function jump(dest) {
    try {
      const d = typeof dest === 'string' ? await pdf.getDestination(dest) : dest, n = typeof d[0] === 'object' ? await pdf.getPageIndex(d[0]) : d[0], s = sheets[n], y = d[1]?.name === 'XYZ' ? d[3] : d[1]?.name === 'FitH' ? d[2] : null;
      s.page ||= await pdf.getPage(n + 1);
      pages.scrollTop = s.box.offsetTop + (y == null ? 0 : s.page.getViewport({ scale: scale_(s) }).convertToViewportPoint(0, y)[1] - 20);
    } catch {}
  }
  // `f` has the name and the data in base64, or a promise of it, so that the pane is there while the file is fetched. `keep` saves the file.
  // `write` opens a Word file in Write.
  // `key` names the row the file was opened from, so that it can be marked. `more` is a menu for what is done less often: [label, what to do].
  let key_ = '';
  const mark = () => { for (const e of document.querySelectorAll('[data-file]')) e.classList.toggle('at_now', !!now && e.dataset.file === key_); };
  async function open(f, keep, write, key = '', more = null) {
    const me = ++turn;
    clear();
    now = { ...f, keep };
    key_ = key; mark();
    $('v-more').hidden = !more;
    if (more) { $('v-more').replaceChildren(icon('more')); $('v-more').onclick = () => menu($('v-more'), '', more.map(([l], i) => [String(i), l]), '', i => more[i][1]()); }
    $('v-write').hidden = !write;
    $('v-write').onclick = async () => { const b = $('v-write'); b.disabled = true; try { await write(); close(); } catch (e) { say(String(e), true); } b.disabled = false; };
    $('v-name').textContent = $('v-name').title = f.name;
    box.hidden = $('g-pdf').hidden = false;
    $('g-pdf').fold?.(false);
    pages.replaceChildren(el('p', 'empty', 'Opening the document.'));
    let given;
    try { given = await f.data; } catch (e) { if (me === turn) pages.replaceChildren(el('p', 'empty', String(e))); return; }
    if (me !== turn) return;
    try {
      if (Leaf.kind(f.name)) {
        const got = await Leaf.make(f.name, given);
        if (me !== turn) return;
        leaf = el('div', 'leaf_ of-' + Leaf.kind(f.name));
        leaf.append(got);
        box.classList.add('leafy');
        pages.replaceChildren(leaf);
        zoom = 0; pages.scrollTop = 0;
        lay();
        return pages.focus({ preventScroll: true });
      }
      const slides = SLIDES.test(f.name), l = slides ? await (deck_ ||= import('./slides/slides.js')) : await load();
      if (me !== turn) return;
      const raw = atob(given), data = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i);
      if (slides) {
        const files = await l.parseZipLazyMedia(data.buffer, l.RECOMMENDED_ZIP_LIMITS), p = l.buildPresentation(files, { lazySlides: true });
        if (me !== turn) return;
        deck = new l.PptxViewer(el('div'), { pdfjs: false });
        deck.load(p);
        sheets = Array.from({ length: deck.slideCount }, (_, i) => ({ n: i + 1, w: deck.slideWidth, h: deck.slideHeight, box: el('div', 'sheet_') }));
        if (!sheets.length) throw new Error('It has no slides.');
        return begin_();
      }
      job = l.getDocument({ data, cMapUrl: 'pdf/cmaps/', cMapPacked: true, standardFontDataUrl: 'pdf/standard_fonts/', isEvalSupported: false, useWorkerFetch: false, enableXfa: false });
      job.onPassword = async (give, why) => { const p = await ask_name('This PDF has a password', why === 2 ? 'That was not right. Password' : 'Password', '', 'Open'); if (p) give(p); else close(); };
      const got = await job.promise;
      if (me !== turn) return got.destroy();
      pdf = got;
      const first = await pdf.getPage(1), v = first.getViewport({ scale: 1 });
      if (me !== turn) return;
      sheets = Array.from({ length: pdf.numPages }, (_, i) => ({ n: i + 1, w: v.width, h: v.height, box: el('div', 'sheet_') }));
      sheets[0].page = first;
      begin_();
      // Pages of another size get their own shape, without holding up the first one.
      for (const s of sheets.slice(1)) {
        s.page ||= await pdf.getPage(s.n);
        if (me !== turn) return;
        const v = s.page.getViewport({ scale: 1 });
        if (Math.abs(v.width - s.w) > 1 || Math.abs(v.height - s.h) > 1) { s.w = v.width; s.h = v.height; s.drawn = ''; lay(); }
      }
    } catch (e) {
      if (me !== turn) return;
      pages.replaceChildren(el('p', 'empty', Leaf.kind(f.name) ? 'This file could not be shown. You can still save it.' : SLIDES.test(f.name) ? 'These slides could not be read. You can still save the file.' : e?.name === 'InvalidPDFException' ? 'This file is damaged or is not a PDF. You can still save it.' : `This PDF could not be shown. You can still save it. ${e?.message || e}`));
    }
  }
  function begin_() {
    pages.replaceChildren(...sheets.map(s => s.box));
    $('v-of').textContent = `of ${sheets.length}`;
    $('v-at').disabled = false;
    zoom = 0; pages.scrollTop = 0;
    lay();
    seen = new IntersectionObserver(l => { for (const e of l) { const s = sheets.find(s => s.box === e.target); if (!s) continue; s.near = e.isIntersecting; s.near ? draw_(s).catch(() => {}) : drop(s); } }, { root: pages, rootMargin: '900px 0px' });
    sheets.forEach(s => seen.observe(s.box));
    pages.focus({ preventScroll: true });
  }
  // Links in slides open as links in messages do.
  pages.addEventListener('click', e => { const a = (deck || leaf) && e.target.closest?.('a[href]'); if (!a) return; e.preventDefault(); e.stopPropagation(); const u = a.getAttribute('href'); if (/^(https?|mailto):/i.test(u)) follow(u); }, true);
  function clear() {
    clearTimeout(wait); seen?.disconnect();
    sheets.forEach(s => { s.task?.cancel(); if (s.held) try { s.held.dispose(); } catch {} });
    try { deck?.destroy(); } catch {}
    deck = leaf = null; box.classList.remove('leafy');
    sheets = []; job?.destroy(); job = pdf = null;
    pages.replaceChildren(); $('v-of').textContent = ''; $('v-at').value = ''; $('v-at').disabled = true; $('v-size').textContent = '';
  }
  function close() { turn++; clear(); now = null; mark(); box.hidden = $('g-pdf').hidden = true; }
  const STEPS = [.25, .33, .5, .67, .8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
  const step = d => { const s = top_(); if (!s && !leaf) return; const k = leaf ? zoom || 1 : scale_(s); zoom = d > 0 ? STEPS.find(z => z > k + .01) || 4 : STEPS.findLast(z => z < k - .01) || .25; lay(); };
  $('v-less').onclick = () => step(-1);
  $('v-plus').onclick = () => step(1);
  $('v-size').onclick = () => { zoom = 0; lay(); };
  $('v-close').onclick = close;
  $('v-save').onclick = async () => { const b = $('v-save'); b.disabled = true; try { say(`Saved in Downloads as ${await now.keep()}.`); } catch (e) { say(String(e), true); } b.disabled = false; };
  $('v-at').onchange = () => { const s = sheets[Math.max(1, Math.min(sheets.length, parseInt($('v-at').value) || 1)) - 1]; if (s) pages.scrollTop = s.box.offsetTop - GAP; $('v-at').blur(); count(); };
  pages.addEventListener('scroll', count, { passive: true });
  // Two fingers apart, or Command and the wheel.
  pages.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const s = top_(); if (s || leaf) { zoom = Math.max(.25, Math.min(4, (leaf ? zoom || 1 : scale_(s)) * Math.exp(-e.deltaY / 150))); lay(); } }, { passive: false });
  box.addEventListener('keydown', e => { if (e.target === $('v-at')) return; if (e.key === 'Escape') { e.stopPropagation(); close(); } if ((e.metaKey || e.ctrlKey) && ['=', '+', '-', '0'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); e.key === '0' ? $('v-size').click() : step(e.key === '-' ? -1 : 1); } });
  let wide = 0;
  new ResizeObserver(() => { if (pages.clientWidth !== wide) { wide = pages.clientWidth; if (!zoom && wide) lay(); } }).observe(pages);
  const reads = name => /\.pdf$/i.test(name) || SLIDES.test(name) || !!Leaf.kind(name);
  return { reads, open, mark, close, get on() { return !!now; } };
})();
