// The facts of a cited work as an object. Zotero may send them as text that holds a list of one, and versions before 0.32 kept and wrote them that way.
const work_of = w => {
  if (w && typeof w === 'object' && !Array.isArray(w) && typeof w[0] === 'string' && typeof w[1] === 'string') w = Object.keys(w).filter(k => /^\d+$/.test(k)).sort((a, b) => a - b).map(k => w[k]).join('');
  if (typeof w === 'string') try { w = JSON.parse(w); } catch { return undefined; }
  if (w?.items) w = w.items;
  return Array.isArray(w) ? w[0] : w || undefined;
};
// Word documents: read into the editor's HTML, and written back. Whatever the editor cannot show stays in the
// HTML as raw XML (data-xml, data-ppr, data-rpr) and goes back unchanged, so a co-author's file keeps its look.
const DOCX = (() => {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', M = 'http://schemas.openxmlformats.org/officeDocument/2006/math', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS = `xmlns:w="${W}" xmlns:m="${M}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`;
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const text = b64 => new TextDecoder().decode(bytes(b64));
  const pack64 = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 32768) o += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(o); };
  const xml = s => { const d = new DOMParser().parseFromString(s, 'application/xml'); if (d.querySelector('parsererror')) throw 'This Word document is damaged.'; return d; };
  // Characters that XML does not allow would make the file unreadable.
  const esc = s => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\u200b\u2060]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // Replies and "resolved" live in a part of their own, tied to the last paragraph of each comment.
  const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml', W15 = 'http://schemas.microsoft.com/office/word/2012/wordml';
  const paraId = c => [...(c?.children || [])].filter(p => p.localName === 'p').at(-1)?.getAttributeNS(W14, 'paraId') || '';
  function threads(all, ext) {
    const ids = new Map([...(all?.documentElement.children || [])].map(c => [paraId(c), val(c, 'id')]).filter(x => x[0])), out = new Map();
    for (const e of ext?.documentElement.children || []) { const id = ids.get(e.getAttributeNS(W15, 'paraId')); if (id) out.set(id, { parent: ids.get(e.getAttributeNS(W15, 'paraIdParent')) || '', done: /^(1|true)$/.test(e.getAttributeNS(W15, 'done') || '') }); }
    return out;
  }
  // WebKit writes the XML declaration for a whole document, and a second one would make the file unreadable.
  const raw = e => new XMLSerializer().serializeToString(e).replace(/^\s*<\?xml[^>]*\?>\s*/, '');
  // ---- A table with widths, heights or lines that were set here. What else its file says about it stays.
  const LINE = (n, on, z = 4) => `<w:${n} w:val="${on ? 'single' : 'nil'}" w:sz="${z}" w:space="0" w:color="auto"/>`;
  const borders = k => `<w:tblBorders>${k === 'all' ? ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(n => LINE(n, true)).join('') : k === 'none' ? ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(n => LINE(n, false)).join('') : LINE('top', true, 8) + LINE('left', false) + LINE('bottom', true, 8) + LINE('right', false) + LINE('insideH', false) + LINE('insideV', false)}</w:tblBorders>`;
  const kind_of = s => { const b = s.match(/<w:tblBorders>[^]*?<\/w:tblBorders>/)?.[0]; return b ? (/<w:insideV\b[^>]*w:val="(?!nil|none)/.test(b) ? 'all' : '') : /<w:tblStyle\b[^>]*grid/i.test(s) ? 'all' : ''; };
  const lined = (s, k) => !k || kind_of(s) === k ? s : put_in(s.replace(/<w:tblBorders>[^]*?<\/w:tblBorders>/, ''), borders(k), 'shd|tblLayout|tblCellMar|tblLook|tblCaption|tblDescription|tblPrChange');
  // Word wants the parts in its own order: before the first of the ones that come later.
  const put_in = (s, x, later) => { const end = s.indexOf('</w:tblPr>'), head = end < 0 ? '<w:tblPr>' : s.slice(0, end), i = head.search(new RegExp(`<w:(${later})\\b`)); return end < 0 ? `<w:tblPr>${x}</w:tblPr>` + s : i < 0 ? head + x + s.slice(end) : head.slice(0, i) + x + s.slice(i); };
  function table_sized(c, rows, grid, blocks) {
    const k = c.dataset.lines || (c.dataset.tpr ? '' : 'three');
    let pr = c.dataset.tpr || '<w:tblPr><w:tblW w:w="0" w:type="auto"/><w:jc w:val="center"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>';
    const relined = !c.dataset.tpr || c.dataset.had !== c.dataset.lines && lined(pr, c.dataset.lines) !== pr;
    if (relined) pr = lined(pr, k);
    if (grid) {
      const sum = grid.reduce((a, b) => a + b, 0), w = `<w:tblW w:w="${sum}" w:type="dxa"/>`;
      pr = /<w:tblW\b[^>]*\/>/.test(pr) ? pr.replace(/<w:tblW\b[^>]*\/>/, w) : put_in(pr, w, 'jc|tblCellSpacing|tblInd|tblBorders|shd|tblLayout|tblCellMar|tblLook|tblCaption|tblDescription|tblPrChange');
      pr = put_in(pr.replace(/<w:tblLayout\b[^>]*\/>/, ''), '<w:tblLayout w:type="fixed"/>', 'tblCellMar|tblLook|tblCaption|tblDescription|tblPrChange');
      pr = pr.replace(/<w:tblGrid\b[^]*?<\/w:tblGrid>|<w:tblGrid\b[^>]*\/>/, '') + `<w:tblGrid>${grid.map(x => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>`;
    }
    return `<w:tbl>${pr}${rows.map((r, y) => {
      const h = parseFloat(r.style.height), tall = h ? `<w:trHeight w:val="${Math.round(h * 15)}" w:hRule="atLeast"/>` : '', own = (r.dataset.rpr || '').replace(h ? /<w:trHeight\b[^>]*\/>/ : /$^/, '');
      let x = 0;
      return `<w:tr>${tall ? (/<\/w:trPr>/.test(own) ? own.replace(/<\/w:trPr>/, tall + '</w:trPr>') : `<w:trPr>${tall}</w:trPr>`) : own}${[...r.cells].map(d => {
        let p = d.dataset.cpr || `<w:tcPr>${d.colSpan > 1 ? `<w:gridSpan w:val="${d.colSpan}"/>` : ''}</w:tcPr>`;
        if (grid) { const w = `<w:tcW w:w="${grid.slice(x, x + d.colSpan).reduce((a, b) => a + b, 0)}" w:type="dxa"/>`; p = /<w:tcW\b[^>]*\/>/.test(p) ? p.replace(/<w:tcW\b[^>]*\/>/, w) : p.replace(/<w:tcPr[^>]*>(<w:cnfStyle\b[^>]*\/>)?/, a => a + w); }
        x += d.colSpan;
        if (relined) { p = p.replace(/<w:tcBorders>[^]*?<\/w:tcBorders>/, ''); if (k === 'three' && !y) p = p.replace(/^(<w:tcPr[^>]*>(?:<w:(?:cnfStyle|tcW|gridSpan|hMerge|vMerge)\b[^>]*\/>)*)/, `$1<w:tcBorders>${LINE('bottom', true)}</w:tcBorders>`); }
        return `<w:tc>${p}${blocks(d) || '<w:p/>'}</w:tc>`;
      }).join('')}</w:tr>`;
    }).join('')}</w:tbl>`;
  }
  const kid = (e, n) => e && [...e.children].find(c => c.localName === n);
  const val = (e, n = 'val') => e?.getAttributeNS(W, n) || e?.getAttribute('w:' + n) || '';
  const on = e => !!e && !['0', 'false', 'none', 'off'].includes(val(e));
  const make = (tag, data = {}, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; for (const k in data) if (data[k]) e.dataset[k] = data[k]; return e; };
  const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', bmp: 'image/bmp', webp: 'image/webp' };

  // ---- Equations. Word has its own notation; the page uses MathML.
  // The color of a piece of an equation. Black is that of the text, and is not said.
  const tint = r => { const p = [...r.children].find(c => c.tagName === 'w:rPr'), c = (val(kid(p, 'color')) || '').toUpperCase(); return /^[\dA-F]{6}$/.test(c) && c !== '000000' ? `#${c}` : ''; };
  function toMath(o) {
    const all = e => e ? [...e.children].map(one).join('') : '', part = (e, n) => `<mrow>${all(kid(e, n))}</mrow>`;
    const chr = (e, n, d) => { const c = kid(kid(e, e.localName + 'Pr'), n); return c ? c.getAttributeNS(M, 'val') || c.getAttribute('m:val') || '' : d; };
    function one(e) {
      switch (e.localName) {
        case 'r': {
          const s = [...e.children].filter(c => c.localName === 't').map(c => c.textContent).join('');
          const c = tint(e), on = x => c && x ? `<mstyle mathcolor="${c}">${x}</mstyle>` : x;
          return on((s.match(/\d+(\.\d+)?|\p{L}\p{M}*|\s+|[^\d\p{L}\s]/gu) || []).map(t => /^\d/.test(t) ? `<mn>${t}</mn>` : /^\p{L}/u.test(t) ? `<mi>${esc(t)}</mi>` : /^\s/.test(t) ? '<mspace width="0.25em"/>' : `<mo>${esc(t)}</mo>`).join(''));
        }
        case 'f': return `<mfrac>${part(e, 'num')}${part(e, 'den')}</mfrac>`;
        case 'sSup': return `<msup>${part(e, 'e')}${part(e, 'sup')}</msup>`;
        case 'sSub': return `<msub>${part(e, 'e')}${part(e, 'sub')}</msub>`;
        case 'sSubSup': return `<msubsup>${part(e, 'e')}${part(e, 'sub')}${part(e, 'sup')}</msubsup>`;
        case 'rad': return kid(e, 'deg')?.children.length ? `<mroot>${part(e, 'e')}${part(e, 'deg')}</mroot>` : `<msqrt>${all(kid(e, 'e'))}</msqrt>`;
        case 'd': return `<mrow><mo>${esc(chr(e, 'begChr', '('))}</mo>${[...e.children].filter(c => c.localName === 'e').map(c => `<mrow>${all(c)}</mrow>`).join(`<mo>${esc(chr(e, 'sepChr', '|'))}</mo>`)}<mo>${esc(chr(e, 'endChr', ')'))}</mo></mrow>`;
        case 'nary': return `<munderover><mo>${esc(chr(e, 'chr', '∫'))}</mo>${part(e, 'sub')}${part(e, 'sup')}</munderover>${part(e, 'e')}`;
        case 'func': return part(e, 'fName') + part(e, 'e');
        case 'limLow': return `<munder>${part(e, 'e')}${part(e, 'lim')}</munder>`;
        case 'limUpp': return `<mover>${part(e, 'e')}${part(e, 'lim')}</mover>`;
        case 'acc': return `<mover accent="true">${part(e, 'e')}<mo>${esc(chr(e, 'chr', '\u0302'))}</mo></mover>`;
        case 'bar': return chr(e, 'pos', 'bot') === 'top' ? `<mover accent="true">${part(e, 'e')}<mo>¯</mo></mover>` : `<munder accentunder="true">${part(e, 'e')}<mo stretchy="true">‾</mo></munder>`;
        case 'm': return `<mtable>${[...e.children].filter(c => c.localName === 'mr').map(r => `<mtr>${[...r.children].map(c => `<mtd>${all(c)}</mtd>`).join('')}</mtr>`).join('')}</mtable>`;
        case 'eqArr': return `<mtable>${[...e.children].filter(c => c.localName === 'e').map(c => `<mtr><mtd>${all(c)}</mtd></mtr>`).join('')}</mtable>`;
        case 'rPr': case 'ctrlPr': case 'sSubPr': case 'sSupPr': case 'fPr': case 'dPr': return '';
        default: return e.localName.endsWith('Pr') ? '' : all(e);
      }
    }
    return `<math>${all(o)}</math>`;
  }
  // Word writes the number of an equation as "#(1)" at its end. The page shows it at the right margin.
  // Returns the equation without its number, and the number.
  function split(xmlText) {
    if (!xmlText.includes('#')) return null;
    const o = xml(`<x ${NS}>${xmlText}</x>`).documentElement.firstElementChild, t = [...o.getElementsByTagNameNS(M, 't')].findLast(t => t.textContent.includes('#'));
    let r = t?.parentElement;
    if (!r) return null;
    // The sign can stand in a group of its own. The number is all that follows it in the line.
    const line = r.closest ? [...ups(r)].find(e => e.localName === 'e' && e.parentElement.localName === 'eqArr') || [...ups(r)].find(e => e.localName === 'oMath') : null;
    if (!line) return null;
    while (r.parentElement !== line) r = r.parentElement;
    let no = t.textContent.split('#').pop();
    for (let n = r.nextSibling; n;) { const next = n.nextSibling; if (!/^(bookmark|comment)/.test(n.localName || '')) { no += said(n); n.remove(); } n = next; }
    const own = r === t.parentElement ? '' : said(r).split('#').pop();
    no = (own || no).replace(/[\s()[\]]/g, '');
    if (!/^[\p{L}\d.\-′']{1,8}$/u.test(no)) return null;
    t.textContent = t.textContent.slice(0, t.textContent.lastIndexOf('#'));
    return { o, line, no };
  }
  function* ups(e) { for (let p = e; p; p = p.parentElement) yield p; }
  const said = n => n.nodeType !== 1 ? '' : n.localName === 't' ? n.textContent : [...n.childNodes].map(said).join('');
  const MRUN = s => `<m:r><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t>${esc(s)}</m:t></m:r>`;
  // The signs above letters, in all the forms that Word, KaTeX and other programs use: the name in LaTeX, and the form in Word.
  const SIGN = {};
  for (const [name, word, forms] of [['hat', '\u0302', '^\u02c6'], ['tilde', '\u0303', '~\u02dc'], ['bar', '\u0305', '\u00af\u02c9\u203e\u0304'], ['vec', '\u20d7', '\u2192'], ['dot', '\u0307', '\u02d9'], ['ddot', '\u0308', '\u00a8'], ['check', '\u030c', '\u02c7'], ['breve', '\u0306', '\u02d8']]) for (const x of word + forms) SIGN[x] = [name, word];
  // The fonts do not make a bar as long as what is under it, and put some signs too high. The page draws the bar as a line (style.css).
  function signs(root) {
    for (const e of root.querySelectorAll('mover')) {
      const n = e.children[1]?.localName === 'mo' && SIGN[e.children[1].textContent.trim()]?.[0], c = n === 'bar' ? 'bar_' : e.getAttribute('accent') === 'true' && !e.children[1].hasAttribute('stretchy') && (/^d?dot$/.test(n) || /^[\u0303\u0306\u030c\u20d7]$/.test(e.children[1].textContent.trim())) ? 'low_' : '';
      if (c && !e.classList.contains(c)) e.classList.add(c);
    }
  }
  // Fills an equation of the page from the notation of Word.
  function equation(e, from) {
    const cut = split(e.dataset.xml);
    if (cut) { e.dataset.no = cut.no; e.classList.add('wide'); }
    e.innerHTML = toMath(cut ? cut.o : from || xml(`<x ${NS}>${e.dataset.xml}</x>`).documentElement.firstElementChild);
    signs(e);
    number(e);
  }
  function number(e) {
    e.querySelector('.eq-no')?.remove();
    if (!e.dataset.no) return;
    const s = document.createElement('span');
    s.className = 'eq-no';
    s.textContent = `(${e.dataset.no})`;
    e.append(s);
  }
  // The equation for Word, with its number.
  const GLOW = { yellow: '#FFF2A8', green: '#CBEFC4', cyan: '#C5EEF2', magenta: '#F5C9EC', red: '#F6BDB5' };
  function equated(e) {
    const no = e.dataset.no || '';
    if (e.dataset.xml) {
      const cut = split(e.dataset.xml);
      if ((cut?.no || '') === no) return e.dataset.xml;
      if (cut) { if (no) { for (const c of [...xml(`<x ${NS}>${MRUN(`#(${no})`)}</x>`).documentElement.children]) cut.line.append(cut.line.ownerDocument.importNode(c, true)); } return raw(cut.o); }
    }
    const m = toWord(e.querySelector('math'));
    return no ? m.replace(/^<m:oMath>([\s\S]*)<\/m:oMath>$/, (a, x) => `<m:oMath><m:eqArr><m:eqArrPr><m:maxDist m:val="1"/></m:eqArrPr><m:e>${x}${MRUN(`#(${no})`)}</m:e></m:eqArr></m:oMath>`) : m;
  }
  const BIG = '∑∏∐∫∬∭∮⋃⋂⋁⋀';
  function toWord(math) {
    // Bold and the other alphabets stay what they are.
    const LOOK = { bold: '<m:sty m:val="b"/>', 'bold-italic': '<m:sty m:val="bi"/>', 'double-struck': '<m:scr m:val="double-struck"/><m:sty m:val="p"/>', script: '<m:scr m:val="script"/><m:sty m:val="p"/>', fraktur: '<m:scr m:val="fraktur"/><m:sty m:val="p"/>', 'sans-serif': '<m:scr m:val="sans-serif"/><m:sty m:val="p"/>', monospace: '<m:scr m:val="monospace"/><m:sty m:val="p"/>' };
    const run = (s, plain, e) => s ? `<m:r>${LOOK[e?.getAttribute('mathvariant')] ? `<m:rPr>${LOOK[e.getAttribute('mathvariant')]}</m:rPr>` : plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : ''}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>${dye ? `<w:color w:val="${dye}"/>` : ''}</w:rPr><m:t xml:space="preserve">${esc(s)}</m:t></m:r>` : '';
    const big = e => e?.localName === 'mo' && BIG.includes(e.textContent.trim()) && e.textContent.trim();
    const w = (n, s) => `<m:${n}>${s}</m:${n}>`;
    function row(list) {
      let out = '';
      const l = [...list];
      for (let i = 0; i < l.length; i++) {
        const e = l[i], n = big(e) ? e : /^(munderover|msubsup|munder|msub)$/.test(e.localName) && big(e.children[0]) ? e.children[0] : null;
        if (n) {
          const both = /munderover|msubsup/.test(e.localName), sub = e === n ? '' : one(e.children[1]), sup = both ? one(e.children[2]) : '';
          const next = l[++i];
          out += `<m:nary><m:naryPr><m:chr m:val="${n.textContent.trim()}"/><m:limLoc m:val="${/^mu/.test(e.localName) ? 'undOvr' : 'subSup'}"/>${sub ? '' : '<m:subHide m:val="1"/>'}${sup ? '' : '<m:supHide m:val="1"/>'}</m:naryPr>${w('sub', sub)}${w('sup', sup)}${w('e', next ? one(next) : '')}</m:nary>`;
        } else out += one(e);
      }
      return out;
    }
    let dye = '';
    // A color holds for all that is in the piece. The name of a color becomes its number.
    function one(e) {
      const c = e.getAttribute('mathcolor'), was = dye;
      if (c) { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = '#000000'; x.fillStyle = c; dye = /^#[\da-f]{6}$/i.test(x.fillStyle) && x.fillStyle !== '#000000' ? x.fillStyle.slice(1).toUpperCase() : ''; }
      try { return piece(e); } finally { dye = was; }
    }
    function piece(e) {
      const c = [...e.children], t = e.textContent.trim();
      switch (e.localName) {
        case 'mi': return run(t, t.length > 1 || e.getAttribute('mathvariant') === 'normal', e);
        case 'mn': return run(t, false, e);
        case 'mo': return run(e.textContent.replace(/[\u2061-\u2064]/g, ''));
        case 'mtext': return run(e.textContent, true);
        case 'mspace': return run(parseFloat(e.getAttribute('width')) > 0 ? ' ' : '');
        case 'mfrac': return `<m:f>${w('num', one(c[0]))}${w('den', one(c[1]))}</m:f>`;
        case 'msup': return `<m:sSup>${w('e', one(c[0]))}${w('sup', one(c[1]))}</m:sSup>`;
        case 'msub': return `<m:sSub>${w('e', one(c[0]))}${w('sub', one(c[1]))}</m:sSub>`;
        case 'msubsup': return `<m:sSubSup>${w('e', one(c[0]))}${w('sub', one(c[1]))}${w('sup', one(c[2]))}</m:sSubSup>`;
        case 'msqrt': return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>${w('e', row(c))}</m:rad>`;
        case 'mroot': return `<m:rad>${w('deg', one(c[1]))}${w('e', one(c[0]))}</m:rad>`;
        case 'mover': { const s = SIGN[c[1].textContent.trim()]; return s && (e.getAttribute('accent') === 'true' || s[0] !== 'vec') ? `<m:acc><m:accPr><m:chr m:val="${s[1]}"/></m:accPr>${w('e', one(c[0]))}</m:acc>` : `<m:limUpp>${w('e', one(c[0]))}${w('lim', one(c[1]))}</m:limUpp>`; }
        case 'munder': return /^[¯‾_\u0332]$/.test(c[1].textContent.trim()) ? `<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr>${w('e', one(c[0]))}</m:bar>` : `<m:limLow>${w('e', one(c[0]))}${w('lim', one(c[1]))}</m:limLow>`;
        case 'munderover': return `<m:limUpp>${w('e', `<m:limLow>${w('e', one(c[0]))}${w('lim', one(c[1]))}</m:limLow>`)}${w('lim', one(c[2]))}</m:limUpp>`;
        case 'mtable': return `<m:m>${c.map(r => w('mr', [...r.children].map(d => w('e', row(d.children))).join(''))).join('')}</m:m>`;
        case 'annotation': return '';
        default: {
          const a = c[0], z = c.at(-1);
          if (c.length > 1 && a.localName === 'mo' && z.localName === 'mo' && a.getAttribute('fence') === 'true' && z.getAttribute('fence') === 'true') return `<m:d><m:dPr><m:begChr m:val="${esc(a.textContent.trim())}"/><m:endChr m:val="${esc(z.textContent.trim())}"/></m:dPr>${w('e', row(c.slice(1, -1)))}</m:d>`;
          return row(c);
        }
      }
    }
    return `<m:oMath>${one(math)}</m:oMath>`;
  }

  // ---- The notation of Word as LaTeX, to edit an equation from a Word file as it stands.
  const TEX = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ϵ: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ϑ: 'vartheta', ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', µ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ϖ: 'varpi', ρ: 'rho', ϱ: 'varrho', σ: 'sigma', ς: 'varsigma', τ: 'tau', υ: 'upsilon', φ: 'varphi', ϕ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega', Γ: 'Gamma', Δ: 'Delta', '∆': 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Υ: 'Upsilon', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega',
    '∑': 'sum', '∏': 'prod', '∐': 'coprod', '∫': 'int', '∬': 'iint', '∭': 'iiint', '∮': 'oint', '⋃': 'bigcup', '⋂': 'bigcap', '⋁': 'bigvee', '⋀': 'bigwedge', '∞': 'infty', '∂': 'partial', '∇': 'nabla', '∀': 'forall', '∃': 'exists', '∅': 'emptyset', ℓ: 'ell', '…': 'ldots', '⋯': 'cdots', '⋮': 'vdots', '⋱': 'ddots', '′': 'prime', '°': 'degree', '∠': 'angle',
    '×': 'times', '·': 'cdot', '⋅': 'cdot', '∙': 'cdot', '±': 'pm', '∓': 'mp', '÷': 'div', '∗': 'ast', '∘': 'circ', '⊗': 'otimes', '⊕': 'oplus', '∪': 'cup', '∩': 'cap', '∧': 'wedge', '∨': 'vee', '∖': 'setminus',
    '≤': 'leq', '≥': 'geq', '≠': 'neq', '≈': 'approx', '∼': 'sim', '~': 'sim', '≃': 'simeq', '≅': 'cong', '≡': 'equiv', '∝': 'propto', '≪': 'll', '≫': 'gg', '∈': 'in', '∉': 'notin', '⊂': 'subset', '⊆': 'subseteq', '⊃': 'supset', '⊇': 'supseteq', '→': 'to', '←': 'leftarrow', '↔': 'leftrightarrow', '⇒': 'Rightarrow', '⇐': 'Leftarrow', '⇔': 'Leftrightarrow', '↦': 'mapsto', '∣': 'mid', '∥': 'parallel', '⊥': 'perp',
    '⟨': 'langle', '〈': 'langle', '⟩': 'rangle', '〉': 'rangle', '⌊': 'lfloor', '⌋': 'rfloor', '⌈': 'lceil', '⌉': 'rceil', '‖': '|', '{': '{', '}': '}', '#': '#', '%': '%', '&': '&', $: '$', _: '_', '\\': 'backslash' };
  const NAMED = /^(ln|log|exp|sin|cos|tan|cot|sec|csc|sinh|cosh|tanh|coth|arcsin|arccos|arctan|lim|max|min|sup|inf|det|dim|gcd|arg|ker|Pr|limsup|liminf)$/;
  const SPACED = 'leq|geq|neq|approx|sim|simeq|cong|equiv|propto|ll|gg|in|notin|subset|subseteq|supset|supseteq|to|leftarrow|leftrightarrow|Rightarrow|Leftarrow|Leftrightarrow|mapsto|mid|times|cdot|pm|mp|div|ast|circ|otimes|oplus|cup|cap|wedge|vee|sum|prod|int|left|right';
  const SPACE = '\u0001';
  function toTex(o) {
    const at = (e, n, d) => { const c = kid(kid(e, e.localName + 'Pr'), n); return c ? c.getAttributeNS(M, 'val') || c.getAttribute('m:val') || '' : d; };
    // Neighbours of one color share it.
    const all = (e, up) => {
      let out = '', on = '';
      for (const c of e?.children || []) { const s = one(c, up), k = c.localName === 'r' && s.trim() ? tint(c) : ''; if (k !== on) { if (on) out += '}'; if (k) out += `{\\color{${k}}`; on = k; } out += s; }
      return out + (on ? '}' : '');
    }, clean = s => s.replaceAll(SPACE, ' ').trim();
    const g = (e, n, up) => `{${all(kid(e, n), up).trim()}}`;
    // What an index stands on, and the index itself: braces only where they are needed.
    const base = (e, n = 'e') => { const s = clean(all(kid(e, n))); return /^([A-Za-z]|[\d.]+|\\[A-Za-z]+|\\[A-Za-z]+\{[^{}]*\})$/.test(s) || (kid(e, n)?.children.length === 1 && kid(e, n).firstElementChild.localName === 'd') ? s : `{${s}}`; };
    const index = (e, n) => { const s = all(kid(e, n), n === 'sup').trim(); return /^[A-Za-z\d]$/.test(s) ? s : `{${s}}`; };
    const upper = e => said(kid(e, 'sup')).trim() === '′' ? "'" : `^${index(e, 'sup')}`;
    const text = s => `\\text{${s.replace(/[\\{}#%&$_^~]/g, c => ({ '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' })[c] || '\\' + c)}}`;
    const sign = c => TEX[c] ? `\\${TEX[c]}${/[a-z]/i.test(TEX[c]) ? ' ' : ''}` : c === '−' || c === '‐' || c === '–' ? '-' : c === '^' ? text(c) : c;
    const edge = c => !c ? '.' : TEX[c] ? `\\${TEX[c]}` : c;
    // Letters that are themselves italic or bold in Unicode.
    const letter = c => { const n = c.codePointAt(0); return c === 'ℎ' ? ['h'] : n >= 0x1d400 && n < 0x1d434 ? [c.normalize('NFKC'), 'mathbf'] : n >= 0x1d434 && n < 0x1d468 || n >= 0x1d6e2 && n < 0x1d71c ? [c.normalize('NFKC')] : [c]; };
    function run(e, up) {
      const p = kid(e, 'rPr'), of = n => { const c = p && [...p.children].find(x => x.localName === n && x.namespaceURI === M); return c && (c.getAttributeNS(M, 'val') || c.getAttribute('m:val') || 'on'); };
      const s = [...e.children].filter(c => c.localName === 't').map(c => c.textContent).join('').replace(/[\u200b\u2060\u2061-\u2064]/g, ''), nor = of('nor'), scr = of('scr'), sty = of('sty');
      if (!s) return '';
      if (nor && !/^(off|0|false)$/.test(nor)) return /^[\d\s.,()=+\-]*$/.test(s) ? s.replace(/\s+/g, SPACE) : NAMED.test(s.trim()) ? `\\${s.trim()} ` : text(s);
      const font = { 'double-struck': 'mathbb', script: 'mathscr', fraktur: 'mathfrak', 'sans-serif': 'mathsf', monospace: 'mathtt' }[scr] || { p: 'mathrm', b: 'mathbf', bi: 'boldsymbol' }[sty];
      return (s.match(/[\d.]*\d|\s+|(?:\p{L}\p{M}*)+|[^]/gu) || []).map(t => {
        if (/^\s/.test(t)) return SPACE;
        if (/^[\d.]*\d$/.test(t)) return font && font !== 'mathrm' ? `\\${font}{${t}}` : t;
        if (!/^\p{L}/u.test(t)) return t === '′' && !up ? "'" : t === '″' ? "''" : sign(t);
        if (sty === 'p' && !scr && NAMED.test(t)) return `\\${t} `;
        // Letters that LaTeX has no sign for are text. The others keep the look they have in Word.
        let out = '';
        for (const [, part] of t.matchAll(/((?:[A-Za-z]|[\u{1d400}-\u{1d7ff}ℎ])+|[^A-Za-z\u{1d400}-\u{1d7ff}ℎ])/gu)) {
          if (TEX[part]) { out += font && font !== 'mathrm' ? `\\boldsymbol{\\${TEX[part]}}` : sign(part); continue; }
          if (/^[A-Za-z]+$/.test(part)) { out += font ? `\\${font}{${part}}` : part; continue; }
          for (const c of part) { const [x, f] = letter(c); out += f ? `\\${f}{${x}}` : TEX[x] ? sign(x) : /^([\x21-\x7e]|[\u{1d400}-\u{1d7ff}])$/u.test(x) ? x : text(x); }
        }
        return out.replace(/\}\\text\{/g, (m, i) => /\\text\{[^{}]*$/.test(out.slice(0, i)) ? '' : m);
      }).join('');
    }
    const rows = (l, cells) => l.map(r => cells(r).map(s => s.trim()).join(' & ')).join(' \\\\ ');
    // The sign & in a list of equations is where they line up.
    const lines = e => [...e.children].filter(c => c.localName === 'e');
    const lined_up = l => rows(l, c => all(c).split('\\&'));
    function one(e, up) {
      switch (e.localName) {
        case 'r': return run(e, up);
        case 'f': { const t = at(e, 'type', 'bar'); return t === 'lin' ? `${base(e, 'num')}/${base(e, 'den')}` : t === 'noBar' ? `\\genfrac{}{}{0pt}{}${g(e, 'num')}${g(e, 'den')}` : `\\frac${g(e, 'num')}${g(e, 'den')}`; }
        case 'sSup': return base(e) + upper(e);
        case 'sSub': return `${base(e)}_${index(e, 'sub')}`;
        case 'sSubSup': return `${base(e)}_${index(e, 'sub')}${upper(e)}`;
        case 'sPre': return `{}_${index(e, 'sub')}^${index(e, 'sup')}${g(e, 'e')}`;
        case 'rad': return said(kid(e, 'deg') || e.ownerDocument.createElement('x')).trim() ? `\\sqrt[${all(kid(e, 'deg')).trim()}]${g(e, 'e')}` : `\\sqrt${g(e, 'e')}`;
        case 'd': {
          const a = at(e, 'begChr', '('), z = at(e, 'endChr', ')'), l = lines(e), only = l.length === 1 && l[0].children.length === 1 && l[0].firstElementChild, tall = e.getElementsByTagNameNS(M, '*');
          if (a === '{' && !z && only?.localName === 'eqArr') return `\\begin{cases}${lined_up(lines(only))}\\end{cases}`;
          const high = !a || !z || [...tall].some(x => /^(f|nary|m|eqArr|rad|limLow|limUpp|sSubSup|sSup|acc|bar|groupChr)$/.test(x.localName)), sep = at(e, 'sepChr', '|'), inner = l.map(x => all(x)).join(sep === '|' ? '\\mid ' : sign(sep));
          return high ? `\\left${edge(a)} ${inner.trim()} \\right${edge(z)} ` : `${sign(a).trim()}${/^\\[a-z]/i.test(sign(a)) ? ' ' : ''}${inner}${sign(z)}`;
        }
        case 'nary': { const s = n => said(kid(e, n) || o).trim() && kid(e, n)?.children.length ? index(e, n) : '', x = s('sub'), y = s('sup'); return `\\${TEX[at(e, 'chr', '∫')] || nope(at(e, 'chr', ''))}${x && '_' + x}${y && '^' + y} ${all(kid(e, 'e'))}`; }
        case 'func': { const n = all(kid(e, 'fName')).trim(), plain = said(kid(e, 'fName')).trim(); return (NAMED.test(plain) ? `\\${plain}` : /^\p{L}{2,}$/u.test(plain) ? `\\operatorname{${plain}}` : n) + ' ' + all(kid(e, 'e')); }
        case 'limLow': { const n = said(kid(e, 'e')).trim(); return NAMED.test(n) ? `\\${n}_${index(e, 'lim')}` : all(kid(e, 'e')).trim().startsWith('\\underbrace') ? `${all(kid(e, 'e')).trim()}_${index(e, 'lim')}` : `\\underset${g(e, 'lim')}${g(e, 'e')}`; }
        case 'limUpp': return all(kid(e, 'e')).trim().startsWith('\\overbrace') ? `${all(kid(e, 'e')).trim()}^${index(e, 'lim')}` : `\\overset${g(e, 'lim')}${g(e, 'e')}`;
        case 'acc': { const n = SIGN[at(e, 'chr', '\u0302')]?.[0] || nope(at(e, 'chr', '')), long = said(kid(e, 'e')).trim().length > 1; return `\\${long && { bar: 'overline', hat: 'widehat', tilde: 'widetilde', vec: 'overrightarrow' }[n] || n}${g(e, 'e')}`; }
        case 'bar': return `\\${at(e, 'pos', 'bot') === 'top' ? 'overline' : 'underline'}${g(e, 'e')}`;
        case 'groupChr': { const c = at(e, 'chr', '⏟'); return `\\${{ '⏟': 'underbrace', '⏞': 'overbrace', '→': 'overrightarrow', '←': 'overleftarrow' }[c] || nope(c)}${g(e, 'e')}`; }
        case 'borderBox': return `\\boxed${g(e, 'e')}`;
        case 'phant': return `\\phantom${g(e, 'e')}`;
        case 'm': return `\\begin{matrix}${rows([...e.children].filter(c => c.localName === 'mr'), r => lines(r).map(c => all(c)))}\\end{matrix}`;
        case 'eqArr': { const l = lines(e); return l.length === 1 ? all(l[0]).replaceAll('\\&', '') : `\\begin{aligned}${lined_up(l)}\\end{aligned}`; }
        case 'del': case 'moveFrom': return '';
        default: return e.localName.endsWith('Pr') ? '' : all(e, up);
      }
    }
    function nope(c) { throw `No LaTeX for ${c}`; }
    let s = all(o);
    // A space that was typed in Word counts only between words. Around signs LaTeX sets its own.
    s = s.replace(/ *\u0001[\u0001 ]*/g, (m, i) => { const a = s.slice(0, i).trimEnd(), b = s.slice(i + m.length); return !a || !b || /[=+\-<>,;:/(\[|&{*]$/.test(a) || /^[=+\-<>,;:/)\]|&}*]/.test(b) || new RegExp(`\\\\(${SPACED})$`).test(a) || new RegExp(`^\\\\(${SPACED}|\\\\)(?![A-Za-z])`).test(b) ? ' ' : '\\ '; });
    s = s.replace(/\\([A-Za-z]+) +(?![A-Za-z ])/g, (m, n) => new RegExp(`^(${SPACED})$`).test(n) ? m : `\\${n}`).replace(/ {2,}/g, ' ');
    let deep = 0;
    return [...s].map(c => { if (c === '{') deep++; if (c === '}') deep--; return c === '=' && !deep ? ' = ' : c; }).join('').replace(/ {2,}/g, ' ').trim();
  }
  // The LaTeX of an equation on the page. Nothing when it would not say the same as the equation.
  function texOf(e) {
    if (e.dataset.tex) return e.dataset.tex;
    try {
      const cut = split(e.dataset.xml), t = toTex(cut ? cut.o : xml(`<x ${NS}>${e.dataset.xml}</x>`).documentElement.firstElementChild), box = document.createElement('div');
      box.innerHTML = katex.renderToString(t, { output: 'mathml', displayMode: true, strict: false });
      box.querySelectorAll('annotation').forEach(a => a.remove());
      const same = s => s.normalize('NFKD').replace(/[∆µ]/g, c => ({ '∆': 'Δ', µ: 'μ' })[c]).replace(/[^\p{Lu}\p{Ll}\p{Lt}\p{Lo}\p{N}]/gu, '');
      return t && [...same(box.textContent)].sort().join('') === [...same(e.querySelector('math').textContent)].sort().join('') ? t : '';
    } catch { return ''; }
  }

  // ---- Reading
  // `whole` keeps the list of references as it stands in the file, for reading only.
  function read(list, whole) {
    const files = new Map(list.map(f => [f.name.replace(/^\//, ''), f.data])), part = n => files.has(n) ? xml(text(files.get(n))) : null;
    const root = part('_rels/.rels'), main = [...(root?.documentElement.children || [])].find(r => /\/officeDocument$/.test(r.getAttribute('Type')))?.getAttribute('Target')?.replace(/^\//, '') || 'word/document.xml';
    const doc = part(main);
    if (!doc) throw 'This is not a Word document.';
    const near = n => main.replace(/[^/]*$/, n), rels = new Map([...(part(near('_rels/') + main.split('/').pop() + '.rels')?.documentElement.children || [])].map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
    const styles = new Map();
    for (const s of part(near('styles.xml'))?.documentElement.children || []) if (s.localName === 'style') styles.set(val(s, 'styleId'), { name: val(kid(s, 'name')).toLowerCase(), base: val(kid(s, 'basedOn')), out: kid(kid(s, 'pPr'), 'outlineLvl'), num: kid(kid(s, 'pPr'), 'numPr'), type: val(s, 'type') });
    const formats = new Map(), nums = part(near('numbering.xml'))?.documentElement;
    if (nums) {
      const kinds = new Map([...nums.children].filter(a => a.localName === 'abstractNum').map(a => [val(a, 'abstractNumId'), [...a.children].filter(l => l.localName === 'lvl').map(l => val(kid(l, 'numFmt')))]));
      for (const n of nums.children) if (n.localName === 'num') formats.set(val(n, 'numId'), kinds.get(val(kid(n, 'abstractNumId'))) || []);
    }
    const notes = new Map(), talk = threads(part(near('comments.xml')), part(near('commentsExtended.xml')));
    for (const c of part(near('comments.xml'))?.documentElement.children || []) notes.set(val(c, 'id'), { ...talk.get(val(c, 'id')), at: val(c, 'date'), who: val(c, 'author'), text: [...c.children].map(p => { let s = ''; for (const n of p.getElementsByTagName('*')) s += n.localName === 't' ? n.textContent : /^(br|cr)$/.test(n.localName) ? '\n' : n.localName === 'tab' && n.parentNode.localName === 'r' ? ' ' : n.localName === 'noBreakHyphen' ? '-' : ''; return s; }).join('\n') });
    const feet = new Map();
    for (const c of part(near('footnotes.xml'))?.documentElement.children || []) feet.set(val(c, 'id'), c.textContent.trim());
    const refs = {}, info = { changes: 0, comments: notes.size, footnotes: Math.max(0, feet.size - 2), objects: 0 };
    let field = [], quiet = 0, bibl = false;

    const chip = (x, label, title) => { const s = make('span', { xml: typeof x === 'string' ? x : raw(x) }, label ? 'raw seen' : 'raw'); s.contentEditable = 'false'; if (label) s.textContent = label; if (title) s.title = title; return s; };
    const level = id => { for (let i = 0, s; i < 12 && (s = styles.get(id)); i++, id = s.base) { const m = s.name.match(/^heading (\d)$/); if (m) return +m[1]; if (s.name === 'title') return 'title'; if (s.name === 'caption') return 'caption'; if (s.name === 'bibliography') return 'bib'; if (s.out) return +val(s.out) + 1; } return 0; };

    function cited(code) {
      const at = code.indexOf('{');
      let j = null;
      try { j = JSON.parse(code.slice(at, code.lastIndexOf('}') + 1)); } catch { return null; }
      const keys = (j.citationItems || []).map(c => {
        const uri = (c.uris || c.uri || [])[0] || '', key = uri.split('/').pop() || 'item' + (c.id ?? Math.random().toString(36).slice(2));
        if (c.itemData) c.itemData = work_of(c.itemData);
        refs[key] = { ...refs[key], csl: { ...c.itemData, id: key }, uri };
        return key;
      });
      const s = make('span', { keys: keys.join(' '), json: JSON.stringify(j) }, 'cite');
      s.contentEditable = 'false';
      return keys.length ? s : null;
    }
    // Fields are spread over several runs: begin, code, separate, result, end. Citations by Zotero become chips.
    function step(r, out) {
      const c = kid(r, 'fldChar'), type = c && val(c, 'fldCharType'), code = kid(r, 'instrText'), f = field.at(-1);
      if (type === 'begin') { field.push({ code: '', runs: [raw(r)], open: true }); if (quiet) quiet++; return true; }
      if (code && f) { f.code += code.textContent; f.runs.push(raw(r)); return true; }
      if (type === 'separate' && f) {
        f.open = false;
        if (quiet) return true;
        const s = /ZOTERO_ITEM/.test(f.code) && cited(f.code);
        if (s) { out.append(s); quiet = 1; f.chip = s; } else if (!whole && /ZOTERO_BIBL/.test(f.code)) { quiet = 1; bibl = true; } else { out.append(chip(f.runs.join('') + raw(r))); f.kept = true; }
        return true;
      }
      if (type === 'end' && f) {
        field.pop();
        if (quiet) { quiet--; return true; }
        out.append(chip((f.kept ? '' : f.runs.join('')) + raw(r)));
        return true;
      }
      return !!type;
    }
    const FLAGS = ['b', 'bCs', 'i', 'iCs', 'strike', 'vertAlign', 'lang', 'noProof', 'webHidden'];
    function run(r, out) {
      if (kid(r, 'fldChar') || kid(r, 'instrText')) return step(r, out);
      const f = field.at(-1);
      if (quiet) { if (f?.chip) f.chip.append(r.textContent); return; }
      if (f?.open) return f.runs.push(raw(r));
      const p = kid(r, 'rPr'), box = document.createDocumentFragment(), only = c => { const n = r.cloneNode(false); if (p) n.append(p.cloneNode(true)); n.append(c.cloneNode(true)); return n; };
      for (const c of r.children) {
        switch (c.localName) {
          case 'rPr': case 'lastRenderedPageBreak': break;
          case 't': case 'delText': box.append(c.textContent); break;
          case 'tab': box.append('\t'); break;
          case 'cr': box.append(document.createElement('br')); break;
          case 'br': box.append(val(c, 'type') ? chip(only(c), 'Page break') : document.createElement('br')); break;
          case 'noBreakHyphen': box.append('\u2011'); break;
          case 'softHyphen': box.append('\u00ad'); break;
          case 'commentReference': { let s_; const n = notes.get(val(c, 'id')); s_ = chip(only(c), '💬', n ? `${n.who}: ${n.text}` : 'Comment'); if (n?.at) s_.dataset.at = n.at; if (n?.parent) s_.dataset.parent = n.parent; if (n?.done) s_.dataset.done = '1'; box.append(s_); break; }
          case 'footnoteReference': case 'endnoteReference': box.append(chip(only(c), '†', feet.get(val(c, 'id')) || 'Note')); break;
          default: {
            const blip = c.getElementsByTagName('a:blip')[0], id = blip?.getAttributeNS(R, 'embed'), t = id && rels.get(id), name = t && (t.startsWith('/') ? t.slice(1) : near(t)), type = name && TYPES[name.split('.').pop().toLowerCase()];
            if (type && files.has(name)) {
              const i = make('img', { xml: raw(only(c)) }), size = c.getElementsByTagName('wp:extent')[0];
              i.src = `data:${type};base64,${files.get(name)}`;
              if (size) i.style.width = `${Math.round(+size.getAttribute('cx') / 9525)}px`;
              box.append(i);
            } else { info.objects++; box.append(chip(only(c), c.localName === 'sym' ? '◦' : 'Object')); }
          }
        }
      }
      if (!box.childNodes.length) return;
      let e = box;
      const wrap = (t, d) => { const n = make(t, d); n.append(e); e = n; return n; };
      if (p) {
        const rest = [...p.children].filter(c => !FLAGS.includes(c.localName) || (['b', 'i'].includes(c.localName) && !on(c)));
        if (rest.length) {
          const s = wrap('span', { rpr: raw(p) }), color = val(kid(p, 'color')), mark = val(kid(p, 'highlight')), shade = val(kid(p, 'shd'), 'fill');
          if (/^[0-9a-f]{6}$/i.test(color)) s.style.color = '#' + color;
          if (mark && mark !== 'none') s.style.background = GLOW[mark] || '#E5E2DC';
          else if (/^[0-9a-f]{6}$/i.test(shade) && !/^f{6}$/i.test(shade)) s.style.background = '#' + shade;
          if (on(kid(p, 'u'))) s.style.textDecoration = 'underline';
          if (on(kid(p, 'smallCaps'))) s.style.fontVariant = 'small-caps';
        }
        const v = val(kid(p, 'vertAlign'));
        if (v === 'superscript') wrap('sup');
        if (v === 'subscript') wrap('sub');
        if (on(kid(p, 'strike'))) wrap('s');
        if (on(kid(p, 'i'))) wrap('i');
        if (on(kid(p, 'b'))) wrap('b');
      }
      out.append(e);
    }
    function inline(node, out) {
      for (const c of node.children) {
        switch (c.localName) {
          case 'r': run(c, out); break;
          case 'ins': case 'del': case 'moveTo': case 'moveFrom': {
            const e = make(c.localName === 'ins' || c.localName === 'moveTo' ? 'ins' : 'del', { by: val(c, 'author'), at: val(c, 'date') });
            inline(c, e);
            if (e.childNodes.length) { out.append(e); info.changes++; }
            break;
          }
          case 'hyperlink': {
            const a = make('a', { xml: raw(c.cloneNode(false)) }), id = c.getAttributeNS(R, 'id');
            if (id && /^https?:|^mailto:/i.test(rels.get(id) || '')) a.href = rels.get(id);
            inline(c, a);
            if (a.childNodes.length) out.append(a);
            break;
          }
          case 'oMath': case 'oMathPara': {
            if (quiet) break;
            // A formula that is highlighted as a whole lies in a highlight, like the words beside it.
            const marks = c.localName === 'oMath' ? [...c.getElementsByTagName('m:r')].map(r => { const p = kid(r, 'rPr') && [...r.children].find(x => x.tagName === 'w:rPr'), h = val(kid(p, 'highlight')), f = val(kid(p, 'shd'), 'fill'); return h && h !== 'none' ? h : /^[0-9a-f]{6}$/i.test(f) && !/^f{6}$/i.test(f) ? '#' + f : ''; }) : [], lit = marks[0] && marks.every(m => m === marks[0]) ? marks[0] : '';
            const e = make('span', { xml: lit ? raw(c).replace(/<w:(?:highlight|shd)\b[^>]*\/>/g, '') : raw(c) }, c.localName === 'oMath' ? 'eq' : 'eq wide');
            e.contentEditable = 'false';
            equation(e, c);
            if (lit) {
              const g = make('span', { rpr: `<w:rPr>${lit[0] === '#' ? `<w:shd w:val="clear" w:color="auto" w:fill="${lit.slice(1)}"/>` : `<w:highlight w:val="${lit}"/>`}</w:rPr>` }, 'glow_');
              g.style.backgroundColor = lit[0] === '#' ? lit : GLOW[lit] || '#E5E2DC';
              g.append(e); out.append(g);
            } else out.append(e);
            break;
          }
          case 'sdt': inline(kid(c, 'sdtContent') || c, out); break;
          case 'smartTag': case 'customXml': case 'dir': case 'bdo': inline(c, out); break;
          case 'pPr': case 'proofErr': case 'permStart': case 'permEnd': case 'sdtPr': break;
          case 'fldSimple': if (!quiet) out.append(chip(c, c.textContent || 'Field')); break;
          default: if (!quiet) out.append(chip(c));
        }
      }
    }
    function blocks(node, out) {
      let list = null;
      const deep_ = [];
      for (const c of node.children) {
        if (c.localName === 'sdt') { blocks(kid(c, 'sdtContent') || c, out); list = null; continue; }
        if (c.localName === 'tbl') {
          list = null;
          const t = make('table', { tpr: ['tblPr', 'tblGrid'].map(n => kid(c, n)).filter(Boolean).map(raw).join('') }), b = document.createElement('tbody');
          for (const r of c.children) if (r.localName === 'tr') {
            const tr = make('tr', { rpr: kid(r, 'trPr') ? raw(kid(r, 'trPr')) : '' });
            for (const d of r.children) if (d.localName === 'tc') {
              const pr = kid(d, 'tcPr'), td = make('td', { cpr: pr ? raw(pr) : '' }), span = +val(kid(pr, 'gridSpan')) || 1;
              if (span > 1) td.colSpan = span;
              blocks(d, td);
              tr.append(td);
            }
            b.append(tr);
          }
          // Widths and lines as Word shows them.
          const grid = [...(kid(c, 'tblGrid')?.children || [])].map(g => +val(g, 'w') || 0), sum = grid.reduce((x, y) => x + y, 0), lines = kid(kid(c, 'tblPr'), 'tblBorders'), on = n => { const v = val(kid(lines, n)); return v && !/^(nil|none)$/.test(v); };
          const side = [...b.querySelectorAll('td')].filter(d => /<w:tcBorders>[^]*?<w:(left|start)\b[^>]*w:val="(?!nil|none)/.test(d.dataset.cpr || '')).length;
          if (on('insideV') || (!lines && /grid/i.test(val(kid(kid(c, 'tblPr'), 'tblStyle')) || '')) || side * 2 > b.querySelectorAll('td').length) t.dataset.lines = t.dataset.had = 'all';
          if (sum && grid.every(Boolean) && [...b.rows].every(r => [...r.cells].reduce((n, d) => n + d.colSpan, 0) === grid.length)) { const g = document.createElement('colgroup'); for (const w of grid) { const k = document.createElement('col'); k.setAttribute('style', `width:${(w / sum * 100).toFixed(2)}%`); g.append(k); } t.append(g); t.setAttribute('style', `width:${Math.min(100, sum / 9360 * 100).toFixed(1)}%`); }
          t.append(b);
          out.append(t);
          continue;
        }
        if (c.localName !== 'p') continue;
        const before = bibl, pr = kid(c, 'pPr'), id = val(kid(pr, 'pStyle')), l = level(id), num = kid(pr, 'numPr') || styles.get(id)?.num, numId = num && val(kid(num, 'numId'));
        const own = kid(pr, 'outlineLvl'), deep = typeof l === 'number' && !l && own && +val(own) < 9 ? +val(own) + 1 : l, listed = !deep && numId && numId !== '0' && formats.has(numId);
        const e = make(deep === 'title' ? 'h1' : typeof deep === 'number' && deep ? 'h' + Math.min(4, deep + 1) : listed ? 'li' : 'p', { ppr: pr ? raw(pr) : '' }, deep === 'caption' ? 'caption' : '');
        const center = val(kid(pr, 'jc'));
        if (center === 'center' || center === 'right') e.style.textAlign = center;
        inline(c, e);
        if (bibl && !before) { const d = make('div', {}, 'refs'); d.contentEditable = 'false'; out.append(d); list = null; }
        if (bibl) { if (!quiet) bibl = false; if (!e.textContent.trim() && !(pr && kid(pr, 'sectPr'))) continue; }
        if (!e.childNodes.length) e.append(document.createElement('br'));
        if (listed) {
          const lvl = +val(kid(num, 'ilvl')) || 0;
          // Each level is a list inside the line above it.
          if (!list) deep_.length = 0;
          const of = formats.get(numId), tag = (of[lvl] ?? of[0]) === 'bullet' ? 'UL' : 'OL';
          while (deep_.length && deep_.at(-1).lvl > lvl) deep_.pop();
          let top = deep_.at(-1);
          if (top && top.lvl === lvl && (top.num !== numId || top.el.tagName !== tag)) { deep_.pop(); top = null; }
          if (!top || top.lvl < lvl) {
            const in_ = deep_.at(-1)?.el.lastElementChild, l = document.createElement(tag);
            if (!in_ && lvl) e.style.marginLeft = `${lvl * 24}px`;
            (in_ || out).append(l); deep_.push({ lvl, el: l, num: numId });
          }
          list = deep_.at(-1).el;
          list.append(e);
        } else { list = null; out.append(e); }
      }
    }
    const box = document.createElement('div');
    blocks(kid(doc.documentElement, 'body'), box);
    if (!box.children.length) box.innerHTML = '<p><br></p>';
    box.normalize();
    return { box, refs, info, main };
  }

  // ---- Writing
  const ORDER = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang'];
  // How the notes of a document are marked: with numbers, letters or signs, and which of them are in italics.
  function feet(list) {
    const files = new Map(list.map(f => [f.name, f.data])), get = n => files.has(n) ? xml(text(files.get(n))) : null, out = { foot: 'decimal', end: 'lowerRoman', italic: [] };
    for (const d of [get('word/settings.xml'), get('word/document.xml')]) for (const [k, t] of [['foot', 'w:footnotePr'], ['end', 'w:endnotePr']]) { const f = val(kid(d?.getElementsByTagName(t)[0], 'numFmt')); if (f) out[k] = f; }
    for (const k of ['foot', 'end']) for (const n of get(`word/${k}notes.xml`)?.documentElement.children || []) { const r = [...n.getElementsByTagName('w:r')].filter(r => kid(r, 't')?.textContent.trim()); if (r.length && r.every(r => kid(kid(r, 'rPr'), 'i') && val(kid(kid(r, 'rPr'), 'i')) !== '0')) out.italic.push(k + val(n, 'id')); }
    return out;
  }
  function write(page, o) {
    // o: base (files of the original, or nothing), template, font, size, spacing, page, lines, refs, field(keys, json)
    const files = new Map((o.base || own(o)).map(f => [f.name.replace(/^\//, ''), f.data]));
    const root = files.has('_rels/.rels') ? xml(text(files.get('_rels/.rels'))) : null;
    const main = [...(root?.documentElement.children || [])].find(r => /\/officeDocument$/.test(r.getAttribute('Type')))?.getAttribute('Target')?.replace(/^\//, '') || 'word/document.xml';
    const near = n => main.replace(/[^/]*$/, n), relName = near('_rels/') + main.split('/').pop() + '.rels', was = text(files.get(main)), old = xml(was);
    const relDoc = files.has(relName) ? xml(text(files.get(relName))) : xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');
    const types = xml(text(files.get('[Content_Types].xml')));
    const styles = new Map();
    if (files.has(near('styles.xml'))) for (const s of xml(text(files.get(near('styles.xml')))).documentElement.children) if (s.localName === 'style' && val(s, 'type') === 'paragraph') styles.set(val(kid(s, 'name')).toLowerCase(), val(s, 'styleId'));
    let id = 90000, pics = 0, lists = [];
    // Older versions repeated a section break when its paragraph was split in two. Only the later half ends the section. Equal breaks further apart are all meant.
    const again = new Set([...page.querySelectorAll('[data-ppr*="<w:sectPr"]')].filter(e => e.nextElementSibling?.dataset.ppr === e.dataset.ppr));
    const relate = (type, target, ext) => { const r = relDoc.createElementNS('http://schemas.openxmlformats.org/package/2006/relationships', 'Relationship'), n = `rIdS${++id}`; r.setAttribute('Id', n); r.setAttribute('Type', `${R}/${type}`); r.setAttribute('Target', target); if (ext) r.setAttribute('TargetMode', 'External'); relDoc.documentElement.append(r); return n; };
    const declare = (tag, key, k, type) => { if ([...types.documentElement.children].some(t => t.getAttribute(key)?.toLowerCase() === k.toLowerCase())) return; const t = types.createElementNS(types.documentElement.namespaceURI, tag); t.setAttribute(key, k); t.setAttribute('ContentType', type); tag === 'Default' ? types.documentElement.prepend(t) : types.documentElement.append(t); };

    // Half a field would make the file unreadable, so a deleted half takes the other one along.
    const marks = [...page.querySelectorAll('.raw[data-xml*="fldChar"]')];
    let depth = 0, ok = true;
    for (const m of marks) for (const t of m.dataset.xml.matchAll(/fldCharType="(begin|end)"/g)) { depth += t[1] === 'begin' ? 1 : -1; if (depth < 0) ok = false; }
    const broken = !ok || depth !== 0;

    function props(at, extra) {
      const got = new Map(), off = new Set();
      for (let e = at; e && e !== page; e = e.parentElement) {
        if (e.dataset?.rpr && e.tagName === 'SPAN') for (const c of xml(`<x ${NS}>${e.dataset.rpr}</x>`).documentElement.firstElementChild.children) if (!got.has(c.localName) && !['vertAlign', 'strike'].includes(c.localName) && !(['b', 'i', 'bCs', 'iCs'].includes(c.localName) && on(c))) got.set(c.localName, raw(c));
        const put = (k, v) => got.set(k, `<w:${k}${v ? ` w:val="${v}"` : ''}/>`);
        // Words made plain in a bold or italic paragraph say so themselves.
        if (!/^(P|LI|H\d|FIGCAPTION|TD|TH)$/.test(e.tagName)) for (const [k, v] of [['b', /^(normal|400)$/.test(e.style?.fontWeight)], ['i', e.style?.fontStyle === 'normal']]) if (v && !off.has(k) && !got.has(k)) { off.add(k); put(k, '0'); }
        if (/^(B|STRONG)$/.test(e.tagName) && !off.has('b')) put('b');
        if (/^(I|EM)$/.test(e.tagName) && !off.has('i')) put('i');
        if (e.tagName === 'U') put('u', 'single');
        if (/^(S|STRIKE)$/.test(e.tagName)) put('strike');
        if (e.tagName === 'SUP') put('vertAlign', 'superscript');
        if (e.tagName === 'SUB') put('vertAlign', 'subscript');
        if (/^(P|LI|H\d|FIGCAPTION|TD|TH)$/.test(e.tagName)) break;
      }
      if (extra) for (const k in extra) got.set(k, extra[k]);
      const list = [...got].sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]));
      return list.length ? `<w:rPr>${list.map(x => x[1]).join('')}</w:rPr>` : '';
    }
    const words = (s, pr, gone) => s.split(/(\t|\n)/).filter(Boolean).map(t => t === '\t' ? `<w:r>${pr}<w:tab/></w:r>` : t === '\n' ? `<w:r>${pr}<w:t xml:space="preserve"> </w:t></w:r>` : `<w:r>${pr}<w:${gone ? 'delText' : 't'} xml:space="preserve">${esc(t)}</w:${gone ? 'delText' : 't'}></w:r>`).join('');
    const fld = (code, result, pr = '') => `<w:r>${pr}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${pr}<w:instrText xml:space="preserve"> ${esc(code)} </w:instrText></w:r><w:r>${pr}<w:fldChar w:fldCharType="separate"/></w:r>${result}<w:r>${pr}<w:fldChar w:fldCharType="end"/></w:r>`;
    function picture(i) {
      const m = pictured(i).match(/^data:image\/(png|jpeg|gif);base64,(.+)$/);
      if (!m) return '';
      const n = ++pics, ext = m[1], name = `media/scholia${n}.${ext}`, w0 = i.naturalWidth || 600, h0 = i.naturalHeight || 400, wide = Math.min(parseFloat(i.style.width) || w0, 600), cx = Math.round(wide * 9525), cy = Math.round(wide * h0 / w0 * 9525);
      files.set(near(name), m[2]);
      declare('Default', 'Extension', ext, `image/${ext}`);
      const r = relate('image', name), alt = esc(i.alt || `Figure ${n}`);
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${9000 + n}" name="Picture ${n}" descr="${alt}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${9000 + n}" name="Picture ${n}" descr="${alt}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${r}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }
    // A highlight goes into each run of the formula, as Word writes it.
    function glowing(m, c) {
      const g = c.closest('.glow_'), put = g && g.dataset.rpr?.match(/<w:(?:highlight|shd)\b[^>]*\/>/)?.[0];
      if (!put) return m;
      const late = put.startsWith('<w:shd') ? 'fitText|vertAlign|rtl|cs|em|lang|eastAsianLayout|specVanish|oMath' : 'u|effect|bdr|shd|fitText|vertAlign|rtl|cs|em|lang|eastAsianLayout|specVanish|oMath';
      return m.replace(/<m:r(\s[^>]*)?>([\s\S]*?)<\/m:r>/g, (all, a = '', x) => {
        if (/<w:rPr\b[^>]*\/>/.test(x)) x = x.replace(/<w:rPr\b[^>]*\/>/, '<w:rPr></w:rPr>');
        if (!/<w:rPr\b/.test(x)) x = x.replace(/^(\s*<m:rPr\b[^>]*\/>|\s*<m:rPr\b[\s\S]*?<\/m:rPr>)?/, p => `${p || ''}<w:rPr></w:rPr>`);
        return `<m:r${a}>${x.replace(/(<w:rPr\b[^>]*>)([\s\S]*?)<\/w:rPr>/, (_, h, y) => { const at = y.search(new RegExp(`<w:(?:${late})\\b`)); return `${h}${at < 0 ? y + put : y.slice(0, at) + put + y.slice(at)}</w:rPr>`; })}</m:r>`;
      });
    }
    function inline(node, gone) {
      let out = '';
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { out += words(c.data, props(c.parentElement), gone); continue; }
        if (c.nodeType !== 1) continue;
        if (c.matches('.raw')) { if (!(broken && /fldChar|instrText/.test(c.dataset.xml))) out += c.dataset.xml; continue; }
        if (c.matches('.cite')) {
          const flags = { sup: '<w:vertAlign w:val="superscript"/>' };
          const pr = props(c.parentElement), text = [...c.childNodes].map(n => { const up = c.classList.contains('sup') || n.nodeName === 'SUP'; return `<w:r>${props(c.parentElement, up ? { vertAlign: flags.sup } : n.nodeName === 'I' ? { i: '<w:i/>' } : null)}<w:${gone ? 'delText' : 't'} xml:space="preserve">${esc(n.textContent)}</w:${gone ? 'delText' : 't'}></w:r>`; }).join('');
          out += gone ? text : fld(o.field(c), text, pr);
          continue;
        }
        if (c.matches('.eq')) { out += glowing(equated(c), c); continue; }
        if (c.tagName === 'IMG') { out += c.dataset.xml || picture(c); continue; }
        if (c.tagName === 'BR') { if (c.nextSibling || (c.previousSibling && node.tagName === 'SPAN')) out += '<w:r><w:br/></w:r>'; continue; }
        if (c.tagName === 'INS' || c.tagName === 'DEL') {
          const t = c.tagName.toLowerCase(), inner = inline(c, gone || t === 'del');
          // The ends of a comment stand between changes, not inside one.
          // An insertion inside another one stands beside its parts in the file.
          for (const piece of inner.split(t === 'ins' ? /(<w:commentRange(?:Start|End)\b[^>]*\/>|<w:ins\b[^>]*>[\s\S]*?<\/w:ins>)/ : /(<w:commentRange(?:Start|End)\b[^>]*\/>)/)) if (piece) out += /^<w:(commentRange|ins\b)/.test(piece) || (gone && t === 'del') ? piece : `<w:${t} w:id="${++id}" w:author="${esc(c.dataset.by || 'Author')}" w:date="${esc(c.dataset.at || new Date().toISOString().slice(0, 19) + 'Z')}">${piece}</w:${t}>`;
          continue;
        }
        if (c.tagName === 'A') {
          const inner = inline(c, gone);
          if (c.dataset.xml) out += c.dataset.xml.replace(/\/>$/, '></w:hyperlink>').replace(/<\/[^>]*>$/, () => inner + '</w:hyperlink>');
          else out += /^https?:/i.test(c.getAttribute('href') || '') ? `<w:hyperlink r:id="${relate('hyperlink', c.getAttribute('href'), true)}">${inner}</w:hyperlink>` : inner;
          continue;
        }
        out += inline(c, gone);
      }
      return out;
    }
    const style = (...names) => { for (const n of names) if (styles.has(n)) return `<w:pStyle w:val="${styles.get(n)}"/>`; return ''; };
    function ppr(e, made) {
      if (!e.dataset.was) return ppr_(e, made);
      // The style that the paragraph had before, as Word keeps it.
      const w = JSON.parse(e.dataset.was), p = ppr_(e, made).replace(/<w:pPrChange\b[\s\S]*?<\/w:pPrChange>/, '') || '<w:pPr></w:pPr>', n = +w.t[1], was = w.p ? w.p.replace(/^<w:pPr[^>]*?(\/>|>)|<\/w:pPr>$/g, '').replace(/<w:(rPr|sectPr|pPrChange)\b[\s\S]*$/, '') : n ? n === 1 ? style('title', 'heading 1') : style(`heading ${n - 1}`) : '';
      return p.replace(/<\/w:pPr>$/, `<w:pPrChange w:id="${++id}" w:author="${esc(e.dataset.by || 'Author')}" w:date="${esc(e.dataset.at || '')}"><w:pPr>${was}</w:pPr></w:pPrChange></w:pPr>`);
    }
    function ppr_(e, made) {
      let p = e.dataset.ppr;
      if (!p) return made ? `<w:pPr>${made}</w:pPr>` : '';
      if (again.has(e)) p = p.replace(/<w:sectPr[\s\S]*<\/w:sectPr>/, '');
      // A paragraph that has only a spacing, an indent or an alignment of its own keeps the style of its sort.
      if (made && /^<w:pPr>(<w:spacing [^>]*\/>)?(<w:ind [^>]*\/>)?(<w:jc [^>]*\/>)?(<w:sectPr\b[\s\S]*<\/w:sectPr>)?<\/w:pPr>$/.test(p)) return p.replace('<w:pPr>', `<w:pPr>${made}`);
      return p;
    }
    const tally = [0, 0, 0];
    // What was put in while changes were tracked: the words, the ends of the paragraphs and the rows are marked as new.
    function born(e, blocks) {
      const c = e.cloneNode(true), a = e.querySelectorAll('img'), says = () => `w:id="${++id}" w:author="${esc(e.dataset.by || 'Author')}" w:date="${esc(e.dataset.at || new Date().toISOString().slice(0, 19) + 'Z')}"`;
      c.querySelectorAll('img').forEach((i, n) => { for (const k of ['naturalWidth', 'naturalHeight']) Object.defineProperty(i, k, { value: a[n][k] }); });
      for (const k of ['new', 'by', 'at']) delete c.dataset[k];
      const wrap = (...l) => { const i = document.createElement('ins'); i.dataset.by = e.dataset.by || 'Author'; i.dataset.at = e.dataset.at || ''; l[0].before(i); i.append(...l); };
      const sole = c.matches('p') && c.querySelector('.eq.wide');
      for (const x of c.matches('figure') ? [...c.children].filter(x => !x.matches('table')).concat(...c.querySelectorAll('td,th')) : [c]) {
        if (sole) break;
        if (x.matches('img,.raw')) wrap(x);
        else for (const p of x.querySelector('p,li') ? x.querySelectorAll('p,li') : [x]) if (p.childNodes.length) wrap(...p.childNodes);
      }
      return blocks({ childNodes: [c], children: [c], tagName: 'DIV' })
        .replace(/<w:p>(<w:pPr>([\s\S]*?)<\/w:pPr>)?/g, (m, has, p = '') => { const i = `<w:ins ${says()}/>`, at = p.search(/<w:(sectPr|pPrChange)\b/); return `<w:p><w:pPr>${/<w:rPr>/.test(p) ? p.replace('<w:rPr>', `<w:rPr>${i}`) : at < 0 ? `${p}<w:rPr>${i}</w:rPr>` : `${p.slice(0, at)}<w:rPr>${i}</w:rPr>${p.slice(at)}`}</w:pPr>`; })
        .replace(/<w:tr>(<w:trPr>([\s\S]*?)<\/w:trPr>)?/g, (m, has, p = '') => `<w:tr><w:trPr>${p}<w:ins ${says()}/></w:trPr>`)
        .replace(/<m:oMathPara>[\s\S]*?<\/m:oMathPara>/g, m => sole ? `<w:ins ${says()}>${m}</w:ins>` : m);
    }
    const block = e => /^(P|DIV|H\d|UL|OL|TABLE|FIGURE|BLOCKQUOTE|SECTION|PRE)$/.test(e.tagName);
    function blocks(node, depth = 0) {
      let out = '', loose = null;
      const flush = () => { if (loose) { const s = inline(loose); const j = /^T[DH]$/.test(node.tagName) && { left: 'left', center: 'center', right: 'right', justify: 'both' }[node.style.textAlign], h = /^T[DH]$/.test(node.tagName) && parseFloat(node.style.lineHeight) / 1.17; if (s) out += `<w:p>${j || h ? `<w:pPr>${h ? `<w:spacing w:line="${Math.round(h * 240)}" w:lineRule="auto"/>` : ''}${j ? `<w:jc w:val="${j}"/>` : ''}</w:pPr>` : ''}${s}</w:p>`; loose = null; } };
      for (const c of node.childNodes) {
        if (c.nodeType === 3 ? c.data.trim() : c.nodeType === 1 && !block(c)) { (loose ||= document.createElement('p')).append(c.cloneNode(true)); continue; }
        if (c.nodeType !== 1) continue;
        flush();
        if (c.dataset.new) { out += born(c, blocks); continue; }
        if (c.matches('.refs')) { out += bibliography(c); continue; }
        const h = c.tagName.match(/^H(\d)$/);
        if (h) { if (o.typed && h[1] > 1 && !c.matches('.plain')) { const k = h[1] - 2; tally[k]++; tally.fill(0, k + 1); } out += `<w:p>${ppr(c, h[1] === '1' ? style('title', 'heading 1') : style(`heading ${h[1] - 1}`) + (o.numbered && !o.base && c.matches('.plain') ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>' : ''))}${o.typed && h[1] > 1 && !c.matches('.plain') ? `<w:r><w:t xml:space="preserve">${tally.slice(0, h[1] - 1).join('.')} </w:t></w:r>` : ''}${inline(c)}</w:p>`; }
        else if (c.tagName === 'UL' || c.tagName === 'OL') {
          let num = 0;
          for (const li of c.children) {
            if (li.matches('ul,ol')) { out += blocks({ childNodes: [li] }, Math.min(8, depth + 1)); continue; }
            if (!li.dataset.ppr && !num) { num = 9100 + lists.length; lists.push([c.tagName === 'OL', depth]); }
            const under = [...li.children].filter(x => x.matches('ul,ol'));
            const plain = li.cloneNode(true);
            [...plain.children].filter(x => x.matches('ul,ol')).forEach(x => x.remove());
            out += `<w:p>${ppr(li, `${style('list paragraph')}<w:numPr><w:ilvl w:val="${depth}"/><w:numId w:val="${num}"/></w:numPr>`)}${inline(plain)}</w:p>`;
            if (under.length) out += blocks({ childNodes: under }, Math.min(8, depth + 1));
          }
        } else if (c.tagName === 'TABLE') {
          const rows = [...c.rows], cols = Math.max(1, ...rows.map(r => [...r.cells].reduce((n, d) => n + d.colSpan, 0))), w = Math.floor(9000 / cols), own = [...c.querySelectorAll(':scope>colgroup>col')].map(k => parseFloat(k.style.width) || 0), sized = c.dataset.sized || !c.dataset.tpr, all = c.dataset.lines;
          const total = 9000 * (parseFloat(c.style.width) || 100) / 100, grid = own.length === cols && own.every(Boolean) ? own.map(x => Math.round(total * x / 100)) : null;
          if (grid && sized || rows.some(r => r.style.height) || c.dataset.sized) { out += table_sized(c, rows, grid || Array(cols).fill(w), blocks); if (!c.nextElementSibling || c.nextElementSibling.tagName === 'TABLE') out += '<w:p/>'; continue; }
          if (all && !c.dataset.tpr) { out += table_sized(c, rows, Array(cols).fill(w), blocks); if (!c.nextElementSibling || c.nextElementSibling.tagName === 'TABLE') out += '<w:p/>'; continue; }
          if (all && c.dataset.had !== all && c.dataset.tpr !== lined(c.dataset.tpr, all)) { out += table_sized(c, rows, null, blocks); if (!c.nextElementSibling || c.nextElementSibling.tagName === 'TABLE') out += '<w:p/>'; continue; }
          out += `<w:tbl>${c.dataset.tpr || `<w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="auto"/><w:bottom w:val="single" w:sz="8" w:space="0" w:color="auto"/></w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(cols)}</w:tblGrid>`}${rows.map((r, i) => `<w:tr>${r.dataset.rpr || ''}${[...r.cells].map(d => `<w:tc>${d.dataset.cpr || `<w:tcPr><w:tcW w:w="${w * d.colSpan}" w:type="dxa"/>${d.colSpan > 1 ? `<w:gridSpan w:val="${d.colSpan}"/>` : ''}${!i && !c.dataset.tpr ? '<w:tcBorders><w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tcBorders>' : ''}</w:tcPr>`}${blocks(d) || '<w:p/>'}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
          // Word needs a paragraph between two tables and after the last one.
          if (!c.nextElementSibling || c.nextElementSibling.tagName === 'TABLE') out += '<w:p/>';
        } else if (c.tagName === 'FIGURE') {
          for (const x of c.children) out += x.tagName === 'FIGCAPTION' ? `<w:p>${ppr(x, style('caption'))}${inline(x)}</w:p>` : x.tagName === 'TABLE' ? blocks({ childNodes: [x] }) : `<w:p><w:pPr><w:keepNext/><w:jc w:val="center"/></w:pPr>${inline({ childNodes: [x], tagName: 'P' })}</w:p>`;
        } else if ([...c.children].some(block)) out += blocks(c);
        else {
          const wide = c.children.length === 1 && c.firstElementChild.matches('.eq.wide') && !c.textContent.replace(c.firstElementChild.textContent, '').trim() && !c.firstElementChild.dataset.xml;
          out += wide ? `<w:p>${ppr(c)}<m:oMathPara>${equated(c.firstElementChild)}</m:oMathPara></w:p>` : `<w:p>${ppr(c, c.matches('.caption') ? style('caption') : c.matches('.lead') ? style('summary') : c.matches('.authors') ? style('authors', 'author') : c.matches('.affil') ? style('affiliations', 'affiliation') : '')}${inline(c)}</w:p>`;
        }
      }
      flush();
      return out;
    }
    // Notes that were reworded keep the look of their first words.
    for (const c of page.querySelectorAll('.raw[data-text]')) {
      const [, k, n] = c.dataset.xml.match(/<w:(foot|end)noteReference\b[^>]*?w:id="(-?\d+)"/) || [], name = near(`${k}notes.xml`);
      if (!k || !files.has(name)) continue;
      const d = xml(text(files.get(name))), at = [...d.documentElement.children].find(x => val(x, 'id') === n), t = [...(at?.getElementsByTagName('w:t') || [])].filter((x, i) => i || x.textContent.trim());
      if (!t.length) continue;
      const lead = t[0].textContent.match(/^\s*/)[0];
      t[0].textContent = lead + c.dataset.text;
      t[0].setAttribute('xml:space', 'preserve');
      t.slice(1).forEach(x => x.remove());
      files.set(name, pack64(HEAD + raw(d.documentElement)));
    }
    // Comments: those written here are added, and those whose mark is gone from the text are taken out.
    function remarks(s) {
      const has = k => new Set([...s.matchAll(new RegExp(`<w:comment${k}\\b[^>]*?w:id="(\\d+)"`, 'g'))].map(m => m[1])), a = has('RangeStart'), b = has('RangeEnd'), c = has('Reference');
      s = s.replace(/<w:commentRange(?:Start|End)\b[^>]*?w:id="(\d+)"[^>]*\/>/g, (m, n) => a.has(n) && b.has(n) && c.has(n) ? m : '');
      const name = near('comments.xml'), mine = [...page.querySelectorAll('.remark[data-note]')];
      if (!files.has(name) && !mine.length) return s;
      const all = xml(files.has(name) ? text(files.get(name)) : `<w:comments ${NS}/>`), own_ = new Set(mine.map(m => m.dataset.note));
      for (const x of [...all.documentElement.children]) if (!c.has(val(x, 'id')) || own_.has(val(x, 'id'))) x.remove();
      const add = mine.filter((m, i) => mine.findIndex(x => x.dataset.note === m.dataset.note) === i).map(m => `<w:comment w:id="${m.dataset.note}" w:author="${esc(m.dataset.by)}" w:date="${esc(m.dataset.at)}" w:initials="${esc(m.dataset.by.split(/\s+/).map(x => x[0]).join('').slice(0, 3))}">${m.dataset.text.split('\n').map(l => `<w:p><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`).join('')}</w:comment>`).join('');
      for (const x of [...xml(`<x ${NS}>${add}</x>`).documentElement.children]) all.documentElement.append(all.importNode(x, true));
      const chips = new Map([...page.querySelectorAll('.remark')].map(m => [m.dataset.xml.match(/w:id="(\d+)"/)?.[1], m.dataset])), extName = near('commentsExtended.xml');
      const was_ = threads(all, files.has(extName) ? xml(text(files.get(extName))) : null), key = new Map(), used = new Set([...all.documentElement.children].map(paraId));
      let next = 0x5C000000;
      for (const x of all.documentElement.children) {
        let k = paraId(x);
        const p = [...x.children].filter(e => e.localName === 'p').at(-1);
        if (!k && p) { do k = (++next).toString(16).toUpperCase(); while (used.has(k)); p.setAttributeNS(W14, 'w14:paraId', k); }
        if (k) key.set(val(x, 'id'), k);
      }
      const talk = [...key].map(([n, k]) => { const d = chips.get(n), up = key.get(d?.parent || was_.get(n)?.parent), done = d?.done ? d.done === '1' : was_.get(n)?.done; return `<w15:commentEx w15:paraId="${k}"${up ? ` w15:paraIdParent="${up}"` : ''} w15:done="${done ? 1 : 0}"/>`; }).join('');
      files.set(extName, pack64(`${HEAD}<w15:commentsEx xmlns:w15="${W15}">${talk}</w15:commentsEx>`));
      declare('Override', 'PartName', `/${extName}`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml');
      if (![...relDoc.documentElement.children].some(r => /\/commentsExtended$/.test(r.getAttribute('Type')))) { const n = relate('comments', 'commentsExtended.xml'); [...relDoc.documentElement.children].find(r => r.getAttribute('Id') === n).setAttribute('Type', 'http://schemas.microsoft.com/office/2011/relationships/commentsExtended'); }
      files.set(name, pack64(HEAD + raw(all.documentElement)));
      declare('Override', 'PartName', `/${name}`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml');
      if (![...relDoc.documentElement.children].some(r => /\/comments$/.test(r.getAttribute('Type')))) relate('comments', 'comments.xml');
      return s;
    }
    function bibliography(d) {
      const list = [...d.querySelectorAll('.ref')], pr = o.map ? `<w:pPr>${o.map.ref ? `<w:pStyle w:val="${o.map.ref}"/>` : '<w:ind w:left="480" w:hanging="480"/>'}</w:pPr>` : `<w:pPr>${style('bibliography')}${styles.has('bibliography') ? '' : '<w:ind w:left="480" w:hanging="480"/>'}</w:pPr>`;
      if (!list.length) return '';
      const open = `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ADDIN ZOTERO_BIBL {"uncited":[],"omitted":[],"custom":[]} CSL_BIBLIOGRAPHY </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
      return list.map((x, i) => `<w:p>${pr}${i ? '' : open}${inline(x)}${i === list.length - 1 ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : ''}</w:p>`).join('');
    }
    const body = remarks(blocks(page)), sect = kid(old.documentElement, 'body') && [...kid(old.documentElement, 'body').children].filter(c => c.localName === 'sectPr').at(-1);
    // Line numbers that were turned on or off here.
    if (sect && o.by !== undefined) {
      const old_ = kid(sect, 'lnNumType');
      if (!o.by) old_?.remove();
      else {
        const n = old_ || sect.ownerDocument.createElementNS(W, 'w:lnNumType');
        n.setAttributeNS(W, 'w:countBy', o.by);
        if (!old_) { n.setAttributeNS(W, 'w:restart', 'continuous'); const after = ['pgBorders', 'paperSrc', 'pgMar', 'pgSz'].map(k => kid(sect, k)).find(Boolean); after ? after.after(n) : sect.append(n); }
      }
    }
    const top = was.slice(was.search(/<w:document[\s>]/)).match(/^<w:document[^>]*>/)?.[0] || `<w:document ${NS}>`;
    // The names used in new parts are declared even when the original did not need them.
    const head = NS.split(/ (?=xmlns)/).filter(n => !top.includes(n.split('=')[0] + '=')).reduce((s, n) => s.replace(/>$/, ` ${n}>`), top);
    files.set(main, pack64(`${HEAD}${head}<w:body>${body}${sect ? raw(sect) : ''}</w:body></w:document>`));
    if (lists.length) {
      const n = near('numbering.xml');
      if (!files.has(n)) { files.set(n, pack64(`${HEAD}<w:numbering ${NS}></w:numbering>`)); relate('numbering', 'numbering.xml'); declare('Override', 'PartName', '/' + n, 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml'); }
      const lvl = (i, fmt, t) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${t}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`, nine = f => [0, 1, 2, 3, 4, 5, 6, 7, 8].map(f).join('');
      const kinds = `<w:abstractNum w:abstractNumId="9001"><w:multiLevelType w:val="hybridMultilevel"/>${nine(i => lvl(i, 'bullet', '•◦▪'[i % 3]))}</w:abstractNum><w:abstractNum w:abstractNumId="9002"><w:multiLevelType w:val="hybridMultilevel"/>${nine(i => lvl(i, ['decimal', 'lowerLetter', 'lowerRoman'][i % 3], `%${i + 1}.`))}</w:abstractNum>`;
      const made = lists.map(([o, d], i) => `<w:num w:numId="${9100 + i}"><w:abstractNumId w:val="${o ? 9002 : 9001}"/>${o ? `<w:lvlOverride w:ilvl="${d}"><w:startOverride w:val="1"/></w:lvlOverride>` : ''}</w:num>`).join('');
      let s = text(files.get(n)).replace(/<w:numbering([^>]*)\/>/, '<w:numbering$1></w:numbering>');
      const at = s.search(/<w:num[ >]/);
      s = at < 0 ? s.replace(/<\/w:numbering>/, kinds + '</w:numbering>') : s.slice(0, at) + kinds + s.slice(at);
      const end = s.search(/<w:numIdMacAtCleanup/);
      s = end < 0 ? s.replace(/<\/w:numbering>/, made + '</w:numbering>') : s.slice(0, end) + made + s.slice(end);
      files.set(n, pack64(s));
    }
    // A template is no longer a template once there is a paper in it.
    const kind = [...types.documentElement.children].find(t => t.getAttribute('PartName') === '/' + main);
    if (kind) kind.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml');
    files.set('[Content_Types].xml', pack64(HEAD + raw(types)));
    files.set(relName, pack64(HEAD + raw(relDoc)));
    // Word wants the list of types first.
    // One font for everything. Text that has its own font by choice keeps it, and so do symbols and equations.
    if (o.face) {
      const f = esc(o.face), put = s => s.replace(/<w:rFonts\b[^>]*\/>/g, x => /w:hint="default"|Math|Symbol|dings/i.test(x) ? x : `<w:rFonts${x.match(/\sw:hint="[^"]*"/)?.[0] || ''} w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"${x.match(/\sw:eastAsia(?:Theme)?="[^"]*"/)?.[0] || ''}/>`), sheet_ = near('styles.xml');
      for (const n of [main, sheet_, near('footnotes.xml'), near('endnotes.xml')]) if (files.has(n)) files.set(n, pack64(put(text(files.get(n)))));
      if (files.has(sheet_)) files.set(sheet_, pack64(text(files.get(sheet_)).replace(/<w:rPrDefault>\s*<w:rPr>(?!\s*<w:rFonts)|<w:rPrDefault\s*\/>/, x => /\/>$/.test(x) ? `<w:rPrDefault><w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/></w:rPr></w:rPrDefault>` : `<w:rPrDefault><w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>`)));
    }
    // Another size or line spacing for the whole paper goes into the styles. What has its own in the text was changed there.
    if (o.shift || o.even) {
      const at = near('styles.xml');
      if (files.has(at)) {
        let s = text(files.get(at));
        if (o.shift) {
          const bare = !/<w:sz\s/.test(s.match(/<w:rPrDefault>[\s\S]*?<\/w:rPrDefault>/)?.[0] || '');
          s = s.replace(/<w:(sz|szCs)(\s+w:val=")(\d+)"/g, (m, k, v, n) => `<w:${k}${v}${Math.max(2, +n + o.shift * 2)}"`);
          // Without a size in the file, Word takes 10 points.
          if (bare) { const z = `<w:sz w:val="${20 + o.shift * 2}"/>`; s = /<w:rPrDefault>\s*<w:rPr>/.test(s) ? s.replace(/(<w:rPrDefault>\s*<w:rPr>[\s\S]*?)(?=<w:(?:szCs|highlight|u|effect|bdr|shd|fitText|vertAlign|rtl|cs|em|lang|eastAsianLayout|specVanish|oMath)[\s/>]|<\/w:rPr>)/, `$1${z}`) : s.replace(/<w:rPrDefault\s*\/>|<w:rPrDefault>\s*(?:<w:rPr\s*\/>)?\s*<\/w:rPrDefault>/, '').replace(/<w:docDefaults\s*\/>/, '<w:docDefaults></w:docDefaults>').replace('<w:docDefaults>', `<w:docDefaults><w:rPrDefault><w:rPr>${z}</w:rPr></w:rPrDefault>`); }
        }
        if (o.even) {
          const line = ` w:line="${Math.round(o.even * 240)}" w:lineRule="auto"`;
          s = s.replace(/<w:spacing(?=[\s/>])[^>]*>/g, x => x.replace(/\s+w:(line|lineRule)="[^"]*"/g, ''));
          const has = s.match(/<w:pPrDefault>[\s\S]*?<\/w:pPrDefault>|<w:pPrDefault\s*\/>/)?.[0] || '', body = has.match(/<w:pPr>([\s\S]*)<\/w:pPr>/)?.[1] || '';
          const cut = body.search(/<w:(ind|contextualSpacing|mirrorIndents|suppressOverlap|jc|textDirection|textAlignment|outlineLvl)(?=[\s/>])/), own = /<w:spacing(?=[\s/>])/.test(body) ? body.replace(/<w:spacing(?=[\s/>])/, `<w:spacing${line}`) : `${cut < 0 ? body : body.slice(0, cut)}<w:spacing${line}/>${cut < 0 ? '' : body.slice(cut)}`, put = `<w:pPrDefault><w:pPr>${own}</w:pPr></w:pPrDefault>`;
          s = has ? s.replace(has, () => put) : s.replace('</w:docDefaults>', () => put + '</w:docDefaults>');
        }
        files.set(at, pack64(s));
      }
    }
    return [...files].sort((a, b) => (b[0] === '[Content_Types].xml') - (a[0] === '[Content_Types].xml')).map(([name, data]) => ({ name, data }));
  }

  // A new document with the look of a journal's manuscript.
  function own(o) {
    const line = Math.round(240 * o.spacing), font = esc(o.font), sz = Math.round(o.size * 2);
    const st = (id, name, next, p, r) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${next ? '<w:next w:val="Normal"/>' : ''}<w:qFormat/><w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`;
    const hd = (n, extra) => st('Heading' + n, 'heading ' + n, true, `<w:keepNext/>${o.numbered ? `<w:numPr><w:ilvl w:val="${n - 1}"/><w:numId w:val="1"/></w:numPr>` : ''}<w:spacing w:before="${n === 1 ? 320 : 240}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/>`, extra);
    const styles = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="${line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
      + st('Summary', 'Summary', false, '', '<w:b/>') + st('Title', 'Title', true, `<w:spacing w:after="200"/>${o.centered ? '<w:jc w:val="center"/>' : ''}`, `<w:b/><w:sz w:val="${sz + 8}"/>`) + hd(1, `<w:b/><w:sz w:val="${sz + 2}"/>`) + hd(2, '<w:b/>') + hd(3, '<w:b/><w:i/>')
      + st('Authors', 'Authors', false, `<w:spacing w:after="80"/>${o.centered ? '<w:jc w:val="center"/>' : ''}`, '') + st('Affiliations', 'Affiliations', false, `<w:spacing w:after="80"/>${o.centered ? '<w:jc w:val="center"/>' : ''}`, `<w:sz w:val="${sz - 2}"/>`) + st('Caption', 'caption', false, '<w:spacing w:before="80" w:after="200"/>', `<w:sz w:val="${sz - 2}"/>`)
      + st('Bibliography', 'Bibliography', false, '<w:ind w:left="480" w:hanging="480"/>', '') + st('ListParagraph', 'List Paragraph', false, '<w:ind w:left="720"/><w:contextualSpacing/>', '') + '</w:styles>';
    const size = o.page === 'letter' ? 'w:w="12240" w:h="15840"' : 'w:w="11906" w:h="16838"';
    const files = {
      '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`,
      '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
      'word/_rels/document.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="${R}/footer" Target="footer1.xml"/><Relationship Id="rId4" Type="${R}/settings" Target="settings.xml"/></Relationships>`,
      'word/styles.xml': styles,
      'word/numbering.xml': `${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="multilevel"/>${[1, 2, 3].map(n => `<w:lvl w:ilvl="${n - 1}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:pStyle w:val="Heading${n}"/><w:lvlText w:val="${[1, 2, 3].slice(0, n).map(i => '%' + i).join('.')}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="0" w:firstLine="0"/></w:pPr></w:lvl>`).join('')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
      'word/footer1.xml': `${HEAD}<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`,
      // Without this Word takes the file for one of 2007 and sets justified lines in the old way.
      'word/settings.xml': `${HEAD}<w:settings ${NS}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
      'word/document.xml': `${HEAD}<w:document ${NS}><w:body><w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz ${size}/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>${o.lines ? '<w:lnNumType w:countBy=\"' + (o.by || 1) + '\" w:restart="continuous"/>' : ''}</w:sectPr></w:body></w:document>`,
    };
    return Object.entries(files).map(([name, s]) => ({ name, data: pack64(s) }));
  }
  return { texOf, SIGN, signs, feet, read, write, toMath, toWord, text, pack64, equation, number };
})();

// ---- The look of a Word document on the page: sizes, spacing and page width, from the properties kept on each piece of text.
const PICTURES = new Map();
window.PICTURES = PICTURES; // The other half of the window looks here when a picture is dragged over.
// The page holds pictures by a short link, so that typing never has to copy them. This gives the picture itself.
const pictured = i => PICTURES.get(i.src)?.data || i.src;
const WORDLOOK = (() => {
  const attr = (s, tag, a = 'val') => s.match(new RegExp(`<w:${tag}(?=[\\s/>])[^>]*?\\sw:${a}="([^"]*)"`))?.[1], has = (s, tag) => new RegExp(`<w:${tag}(?=[\\s/>])`).test(s), yes = (s, tag) => has(s, tag) ? !/^(0|false|none|off)$/.test(attr(s, tag) || '') : null;
  const plain = s => s.replace(/<w:rPr[\s>][\s\S]*?<\/w:rPr>|<w:rPr\/>/g, '');
  const text = s => { const o = {}, z = +attr(s, 'sz') / 2, f = attr(s, 'rFonts', 'ascii'), c = attr(s, 'color'); if (z) o.size = z; if (f) o.font = f; if (yes(s, 'b') !== null) o.b = yes(s, 'b'); if (yes(s, 'i') !== null) o.i = yes(s, 'i'); if (/^[0-9a-f]{6}$/i.test(c || '')) o.color = c; if (yes(s, 'caps')) o.caps = true; return o; };
  const para = s => { const o = {}, t = s.match(/<w:spacing(?=[\s/>])[^>]*>/)?.[0] || '', g = s.match(/<w:ind(?=[\s/>])[^>]*>/)?.[0] || '', n = (x, a) => { const v = x.match(new RegExp(`\\sw:${a}="(-?\\d+)"`)); return v ? v[1] / 20 : undefined; }, put = (k, v) => { if (v !== undefined) o[k] = v; }; put('before', n(t, 'before')); put('after', n(t, 'after')); if (!/lineRule="(exact|atLeast)"/.test(t) && n(t, 'line')) o.line = n(t, 'line') / 12; put('left', n(g, 'left') ?? n(g, 'start')); put('first', n(g, 'firstLine')); const h = n(g, 'hanging'); if (h !== undefined) o.first = -h; put('right', n(g, 'right') ?? n(g, 'end')); const j = attr(s, 'jc'); if (j) o.jc = { both: 'justify', center: 'center', right: 'right', end: 'right' }[j] || 'left'; return o; };
  // The styles of the file, worked out once and kept with the paper.
  function sheet(files) {
    const get = n => { const f = files.find(x => x.name === n); return f ? DOCX.text(f.data) : ''; }, css = get('word/styles.xml'), body = get('word/document.xml'), raw = {}, out = {};
    let normal = '';
    for (const m of css.matchAll(/<w:style\s[^>]*>[\s\S]*?<\/w:style>/g)) {
      const s = m[0], open = s.slice(0, s.indexOf('>')), id = open.match(/w:styleId="([^"]*)"/)?.[1], kind = open.match(/w:type="([^"]*)"/)?.[1];
      if (!id) continue;
      if (kind === 'paragraph' && /w:default="(1|true)"/.test(open)) normal = id;
      raw[id] = { base: attr(s, 'basedOn'), own: { ...text(s.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] || ''), ...para(plain(s.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || '')) } };
    }
    const d = css.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/)?.[0] || '', first = { size: 10, ...text(d.match(/<w:rPrDefault>[\s\S]*?<\/w:rPrDefault>/)?.[0] || ''), ...para(plain(d.match(/<w:pPrDefault>[\s\S]*?<\/w:pPrDefault>/)?.[0] || '')) };
    const of = (id, n = 0) => raw[id] && n < 12 ? { ...of(raw[id].base, n + 1), ...raw[id].own } : { ...first };
    for (const id in raw) out[id] = of(id);
    const w = body.match(/<w:pgSz\s[^>]*?w:w="(\d+)"/)?.[1] / 15, l = body.match(/<w:pgMar\s[^>]*?w:left="(\d+)"/)?.[1] / 15, r = body.match(/<w:pgMar\s[^>]*?w:right="(\d+)"/)?.[1] / 15;
    const ln = body.match(/<w:lnNumType\b[^>]*>/g)?.at(-1), by = +ln?.match(/countBy="(\d+)"/)?.[1] || 0, gap = +ln?.match(/distance="(\d+)"/)?.[1] / 15 || 24;
    const mode = +get('word/settings.xml').match(/<w:compatSetting\b[^>]*compatibilityMode[^>]*>/)?.[0].match(/w:val="(\d+)"/)?.[1] || 12;
    return { mode, lines: by ? { by, gap } : null, styles: out, normal: out[normal] || first, page: w > 300 && w < 1600 && l + r < w - 150 ? [w, l, r].map(Math.round) : null };
  }
  function dress(page, sheet) {
    const n = sheet.normal, face = f => `"${f.replace(/["\\]/g, '')}", "Times New Roman", "Songti SC", serif`;
    for (const e of page.querySelectorAll('[data-ppr],p,h1,h2,h3,h4,li')) {
      if (e.closest('.refs')) continue;
      const src = e.dataset.ppr || '', own = para(plain(src)), s = { ...(sheet.styles[attr(src, 'pStyle')] || n), ...own }, y = e.style, listed = e.tagName === 'LI', near = x => x && x.closest('td') === e.closest('td') ? x : null;
      if (!src && /^H\d$/.test(e.tagName)) continue;
      y.fontSize = !e.textContent.trim() && !e.querySelector('img') ? `${text(src.match(/<w:rPr[\s>][\s\S]*<\/w:rPr>/)?.[0] || '').size || s.size}pt` : s.size !== n.size || /^H\d$/.test(e.tagName) ? `${s.size}pt` : '';
      y.fontWeight = /^H\d$/.test(e.tagName) || s.b ? (s.b ? '700' : '400') : '';
      y.fontStyle = /^H\d$/.test(e.tagName) || s.i ? (s.i ? 'italic' : 'normal') : '';
      if (s.font && s.font !== n.font) y.fontFamily = face(s.font);
      if (s.color) y.color = '#' + s.color;
      if (s.jc) y.textAlign = s.jc;
      y.marginTop = `${s.before || 0}pt`;
      y.marginBottom = `${s.after || 0}pt`;
      if (s.line) y.lineHeight = (1.17 * s.line).toFixed(3);
      if (!listed) { y.marginLeft = s.left ? `${s.left}pt` : ''; y.textIndent = s.first ? `${s.first}pt` : ''; if (s.right) y.marginRight = `${s.right}pt`; }
    }
    for (const e of page.querySelectorAll('span[data-rpr]')) {
      const t = text(e.dataset.rpr), y = e.style, p = e.closest('[data-ppr]'), s = sheet.styles[attr(p?.dataset.ppr || '', 'pStyle')] || n;
      if (t.size) y.fontSize = `${t.size}pt`;
      if (t.font && t.font !== n.font) y.fontFamily = face(t.font);
      if (t.b === false && s.b) y.fontWeight = '400';
      if (t.i === false && s.i) y.fontStyle = 'normal';
    }
    for (const c of page.querySelectorAll('.raw.seen')) if (c.textContent === '💬') { c.textContent = ''; c.classList.add('remark'); if (c.dataset.parent) c.classList.add('answer'); }
  }
  return { sheet, dress };
})();
