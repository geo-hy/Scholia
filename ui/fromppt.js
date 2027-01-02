'use strict';
// Reads the drawings on a PowerPoint slide as shapes, lines, words and formulas for Figures.
// The same marks come from a .pptx file and from shapes copied in PowerPoint.
const FROMPPT = (() => {
  const EMU = 36000, kids = (e, n) => e ? [...e.children].filter(c => c.localName === n) : [], kid = (e, ...path) => path.reduce((x, n) => x && [...x.children].find(c => c.localName === n), e) || null;
  const val = (e, k = 'val') => e?.getAttribute(k) ?? null, num = (e, k, d = 0) => { const v = parseFloat(e?.getAttribute(k)); return Number.isFinite(v) ? v : d; };
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const uid = () => crypto.randomUUID().slice(0, 8);

  // ---- The parts of the file
  function parts(list) {
    const all = new Map(list.map(f => [f.name.replace(/^\//, ''), f.data])), done = new Map();
    const read = n => { if (!done.has(n)) done.set(n, all.has(n) ? xml(new TextDecoder().decode(Uint8Array.from(atob(all.get(n)), c => c.charCodeAt(0)))).documentElement : null); return done.get(n); };
    const rels = n => { const out = new Map(), root = read(n.replace(/([^/]*)$/, '_rels/$1.rels')); for (const r of kids(root, 'Relationship')) { const t = val(r, 'Target') || ''; out.set(val(r, 'Id'), { type: (val(r, 'Type') || '').split('/').pop(), out: val(r, 'TargetMode') === 'External', to: t[0] === '/' ? t.slice(1) : tidy(n.replace(/[^/]*$/, '') + t) }); } return out; };
    const tidy = p => p.split('/').reduce((a, x) => { if (x === '..') a.pop(); else if (x !== '.') a.push(x); return a; }, []).join('/');
    return { all, read, rels, one: (n, type) => [...rels(n).values()].find(r => r.type === type)?.to };
  }
  const relId = (e, k = 'embed') => [...e?.attributes || []].find(a => a.localName === k && a.name.includes(':'))?.value;
  function slides(list) {
    const P = parts(list), main = P.one('', 'officeDocument') || 'ppt/presentation.xml', root = P.read(main);
    if (!root || root.localName !== 'presentation') throw new Error('This file is not a PowerPoint presentation.');
    const rels = P.rels(main), size = kid(root, 'sldSz');
    return { P, w: num(size, 'cx', 12192000), h: num(size, 'cy', 6858000), text: kid(root, 'defaultTextStyle'), all: kids(kid(root, 'sldIdLst'), 'sldId').map(s => rels.get(relId(s, 'id'))?.to).filter(n => P.all.has(n)) };
  }

  // ---- Colors
  const hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase(), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  function hsl([r, g, b]) { const x = Math.max(r, g, b), n = Math.min(r, g, b), l = (x + n) / 2, d = x - n; if (!d) return [0, 0, l]; return [(x === r ? (g - b) / d + (g < b ? 6 : 0) : x === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6, l > .5 ? d / (2 - x - n) : d / (x + n), l]; }
  function back([h, s, l]) { const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; }
  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, gam = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
  const NAMED = { black: '#000000', white: '#FFFFFF', red: '#FF0000', green: '#008000', blue: '#0000FF', yellow: '#FFFF00', gray: '#808080', grey: '#808080', orange: '#FFA500' };
  const OFFICE = { dk1: '#000000', lt1: '#FFFFFF', dk2: '#44546A', lt2: '#E7E6E6', accent1: '#4472C4', accent2: '#ED7D31', accent3: '#A5A5A5', accent4: '#FFC000', accent5: '#5B9BD5', accent6: '#70AD47', hlink: '#0563C1', folHlink: '#954F72' };
  // The color inside e. own is the color a style takes from its shape.
  // With clear, what one sees through a color is left to the caller.
  function color(e, T, own, clear) {
    const c = e && [...e.children].find(c => /Clr$/.test(c.localName));
    if (!c) return null;
    const v = val(c), n = T.map[v] || v;
    let h = c.localName === 'srgbClr' ? '#' + v : c.localName === 'sysClr' ? '#' + (val(c, 'lastClr') || '000000') : c.localName === 'schemeClr' ? v === 'phClr' ? own : T.scheme[n] || T.scheme[{ tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' }[v]] : c.localName === 'prstClr' ? NAMED[v] : null;
    if (!/^#[0-9a-f]{6}$/i.test(h || '')) h = '#000000';
    let x = rgb(h);
    for (const m of c.children) {
      const k = num(m, 'val') / 100000;
      if (m.localName === 'lumMod' || m.localName === 'lumOff') { const q = hsl(x); q[2] = Math.max(0, Math.min(1, m.localName === 'lumMod' ? q[2] * k : q[2] + k)); x = back(q); }
      else if (m.localName === 'shade') x = x.map(a => gam(lin(a) * k));
      else if (m.localName === 'tint') x = x.map(a => gam(lin(a) * k + 1 - k));
      // A line or a letter is not clear here, so its color is mixed with the white of the page.
      else if (m.localName === 'alpha' && !clear) x = x.map(a => a * k + 1 - k);
    }
    return hex(x);
  }
  const seen = e => { const c = e && [...e.children].find(c => /Clr$/.test(c.localName)); return kids(c, 'alpha').reduce((n, m) => n * num(m, 'val', 100000) / 100000, 1); };
  // The filling of a shape: { c, fade, grad }. grad has its colors, each with a place from 0 to 1, and its two ends in the box of the shape: from and to,
  // or the middle and a point of the rim. Or null when nothing is said.
  function filling(e, T, w, h) {
    const s = kid(e, 'solidFill'), g = kid(e, 'gradFill');
    if (s) { const a = seen(s); return a < .005 ? { c: 'none' } : { c: color(s, T, null, true), ...(a < .995 ? { fade: Math.round((1 - a) * 100) } : {}) }; }
    if (!g) { const c = paint(e, T); return c && { c }; }
    const stops = kids(kid(g, 'gsLst'), 'gs').map(x => { const a = seen(x); return [num(x, 'pos') / 100000, color(x, T, null, true) || '#FFFFFF', ...(a < .995 ? [+a.toFixed(2)] : [])]; }).sort((a, b) => a[0] - b[0]);
    if (!stops.length) return { c: '#FFFFFF' };
    const c = hex([0, 1, 2].map(i => stops.reduce((n, x) => n + rgb(x[1])[i], 0) / stops.length)), path = kid(g, 'path');
    if (stops.length === 1) return { c };
    if (path) {
      const f = kid(path, 'fillToRect'), v = n => num(f, n) / 100000, x = (v('l') + 1 - v('r')) / 2, y = (v('t') + 1 - v('b')) / 2, far = Math.max(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => Math.hypot((a - x) * w, (b - y) * h)));
      return { c, grad: { s: stops, p: [x, y, x, y - far / h], round: true } };
    }
    const a = num(kid(g, 'lin'), 'ang') / 60000 * Math.PI / 180, l = (Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))) / 2, [u, z] = [l * Math.cos(a) / w, l * Math.sin(a) / h];
    return { c, grad: { s: stops, p: [.5 - u, .5 - z, .5 + u, .5 + z] }, still: val(g, 'rotWithShape') === '0' };
  }
  // 'none', a color, or null when nothing is said.
  function paint(e, T, own) {
    if (!e) return null;
    if (kid(e, 'noFill')) return 'none';
    if (kid(e, 'solidFill')) return color(kid(e, 'solidFill'), T, own);
    const g = kid(e, 'gradFill', 'gsLst');
    if (g) { const all = kids(g, 'gs').map(s => rgb(color(s, T, own) || '#FFFFFF')); return all.length ? hex([0, 1, 2].map(i => all.reduce((n, c) => n + c[i], 0) / all.length)) : null; }
    if (kid(e, 'pattFill')) return color(kid(e, 'pattFill', 'fgClr'), T, own);
    return kid(e, 'blipFill') ? '#FFFFFF' : null;
  }

  // ---- Formulas, from the notation of Office to TeX
  const SIGNS = { 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'ε': 'varepsilon', 'ϵ': 'epsilon', 'ζ': 'zeta', 'η': 'eta', 'θ': 'theta', 'ϑ': 'vartheta', 'ι': 'iota', 'κ': 'kappa', 'λ': 'lambda', 'μ': 'mu', 'µ': 'mu', 'ν': 'nu', 'ξ': 'xi', 'π': 'pi', 'ρ': 'rho', 'σ': 'sigma', 'ς': 'varsigma', 'τ': 'tau', 'υ': 'upsilon', 'φ': 'varphi', 'ϕ': 'phi', 'χ': 'chi', 'ψ': 'psi', 'ω': 'omega', 'Γ': 'Gamma', 'Δ': 'Delta', 'Θ': 'Theta', 'Λ': 'Lambda', 'Ξ': 'Xi', 'Π': 'Pi', 'Σ': 'Sigma', 'Φ': 'Phi', 'Ψ': 'Psi', 'Ω': 'Omega', '∑': 'sum', '∏': 'prod', '∫': 'int', '∬': 'iint', '∮': 'oint', '∞': 'infty', '×': 'times', '÷': 'div', '≤': 'leq', '≥': 'geq', '≠': 'neq', '±': 'pm', '∓': 'mp', '∂': 'partial', '∇': 'nabla', '∆': 'Delta', '·': 'cdot', '⋅': 'cdot', '∙': 'cdot', '∗': 'ast', '≈': 'approx', '≡': 'equiv', '∼': 'sim', '∝': 'propto', '→': 'to', '←': 'leftarrow', '↔': 'leftrightarrow', '⇒': 'Rightarrow', '⇔': 'Leftrightarrow', '∈': 'in', '∉': 'notin', '⊂': 'subset', '⊆': 'subseteq', '∪': 'cup', '∩': 'cap', '∀': 'forall', '∃': 'exists', '⊙': 'odot', '⊕': 'oplus', '⊗': 'otimes', '∘': 'circ', '°': 'degree', '…': 'ldots', '⋯': 'cdots', '⋮': 'vdots', '∥': 'parallel', '‖': '|', 'ℓ': 'ell', '′': 'prime', '√': 'surd', '⟨': 'langle', '⟩': 'rangle', '\\': 'backslash', '{': '{', '}': '}', '%': '%', '#': '#', '&': '&', '_': '_', '$': 'text{\\char36}', 'ℝ': 'mathbb{R}', 'ℕ': 'mathbb{N}', 'ℤ': 'mathbb{Z}', '𝔼': 'mathbb{E}', 'ℒ': 'mathcal{L}', 'ℱ': 'mathcal{F}' };
  const HATS = { '\u0302': 'hat', '^': 'hat', '\u0303': 'tilde', '~': 'tilde', '\u0304': 'bar', '\u0305': 'overline', '¯': 'bar', '\u0307': 'dot', '\u0308': 'ddot', '\u20D7': 'vec', '\u2192': 'vec', '\u030C': 'check', '\u0306': 'breve' };
  // Letters that were typed in a slanted or bold form of their own become plain ones.
  const FACES = [[0x1D400, 0x1D433, 'mathbf'], [0x1D468, 0x1D49B, 'mathbfit'], [0x1D49C, 0x1D503, 'mathcal'], [0x1D504, 0x1D537, 'mathfrak'], [0x1D538, 0x1D56B, 'mathbb'], [0x1D6A8, 0x1D6E1, 'mathbf'], [0x1D71C, 0x1D755, 'mathbfit']];
  const signs = t => [...t].filter((c, i, all) => !/\s/.test(c) || /[\p{L}\d]/u.test(all[i - 1] || '') && /[\p{L}\d]/u.test(all[i + 1] || '')).map(c => {
    const face = FACES.find(f => c.codePointAt(0) >= f[0] && c.codePointAt(0) <= f[1]), two = [...c.normalize('NFD')], n = SIGNS[c] ? c : c.normalize('NFKC');
    if (face && !SIGNS[c]) return `\\${face[2]}{${signs(n)}}`;
    if (two.length === 2 && HATS[two[1]]) return `\\${HATS[two[1]]}{${two[0]}}`;
    return [...n].map(x => SIGNS[x] ? `\\${SIGNS[x]}${/[a-z]$/i.test(SIGNS[x]) ? ' ' : ''}` : x === '^' ? '\\hat{}' : x === '−' ? '-' : /\s/.test(x) ? '\\ ' : x).join('');
  }).join('');
  function tex(o) {
    // Letters that were lowered or raised by hand, as in a text, follow each other as pieces of one index.
    const lift = e => e.localName === 'r' ? Math.sign(num(kid(e, 'rPr') && [...e.children].find(c => c.localName === 'rPr' && c.hasAttribute('baseline')), 'baseline')) : 0;
    const all = e => { let out = '', now = 0; for (const c of e?.children || []) { const v = lift(c); if (v !== now) { if (now) out += '}'; if (v) out += v > 0 ? '^{' : '_{'; now = v; } out += one(c); } return out + (now ? '}' : ''); }, g = (e, n) => `{${all(kid(e, n))}}`, chr = (e, n, d) => { const c = kid(e, e.localName + 'Pr', n); return c ? [...c.attributes].find(a => a.localName === 'val')?.value ?? '' : d; };
    const wall = c => c === '' ? '.' : signs(c).trim();
    function one(e) {
      switch (e.localName) {
        case 'r': {
          const p = kid(e, 'rPr'), t = kids(e, 't').map(c => c.textContent).join(''), sty = [...kid(p, 'sty')?.attributes || []].find(a => a.localName === 'val')?.value;
          if (!t) return '';
          // A space that stands by itself between two words.
          if (/^\s+$/.test(t)) return /[\p{L}\d]$/u.test(e.previousElementSibling?.textContent || '') && /^[\p{L}\d]/u.test(e.nextElementSibling?.textContent || '') ? '\\ ' : '';
          if (kid(p, 'nor')) return `\\text{${t.replace(/[\\{}$%#&_^~]/g, c => ({ '\\': '/', '^': '\\char94 ', '~': '\\char126 ', '$': '\\char36 ' })[c] || '\\' + c)}}`;
          const b = signs(t), fat = /^(1|true)$/.test(val([...e.children].find(c => c.localName === 'rPr' && c.hasAttribute('b')), 'b') || '');
          return fat && !/^\\mathbf/.test(b) ? `\\${sty === 'p' ? 'mathbf' : 'mathbfit'}{${b}}` : sty === 'p' ? `\\mathrm{${b}}` : sty === 'b' ? `\\mathbf{${b}}` : sty === 'bi' ? `\\mathbfit{${b}}` : b;
        }
        case 'f': return `\\frac${g(e, 'num')}${g(e, 'den')}`;
        case 'sSup': return `${g(e, 'e')}^${g(e, 'sup')}`;
        case 'sSub': return `${g(e, 'e')}_${g(e, 'sub')}`;
        case 'sSubSup': return `${g(e, 'e')}_${g(e, 'sub')}^${g(e, 'sup')}`;
        case 'sPre': return `{}_${g(e, 'sub')}^${g(e, 'sup')}${g(e, 'e')}`;
        case 'rad': return kid(e, 'deg')?.children.length ? `\\sqrt[${all(kid(e, 'deg'))}]${g(e, 'e')}` : `\\sqrt${g(e, 'e')}`;
        case 'd': return `\\left${wall(chr(e, 'begChr', '('))} ${kids(e, 'e').map(all).join(signs(chr(e, 'sepChr', '|')))}\\right${wall(chr(e, 'endChr', ')'))} `;
        case 'nary': { const s = signs(chr(e, 'chr', '∫')); return `${s}${kid(e, 'sub')?.children.length ? `_${g(e, 'sub')}` : ''}${kid(e, 'sup')?.children.length ? `^${g(e, 'sup')}` : ''}${g(e, 'e')}`; }
        case 'func': return `${all(kid(e, 'fName'))}\\,${g(e, 'e')}`;
        case 'limLow': return `\\underset${g(e, 'lim')}${g(e, 'e')}`;
        case 'limUpp': return `\\overset${g(e, 'lim')}${g(e, 'e')}`;
        case 'acc': return `\\${HATS[chr(e, 'chr', '\u0302')] || 'hat'}${g(e, 'e')}`;
        case 'bar': return `\\${chr(e, 'pos', 'bot') === 'top' ? 'overline' : 'underline'}${g(e, 'e')}`;
        case 'm': return `\\begin{matrix}${kids(e, 'mr').map(r => kids(r, 'e').map(all).join('&')).join('\\\\')}\\end{matrix}`;
        // Here "&" is where the lines meet, and what follows "#" is the number at the margin.
        case 'eqArr': {
          const rows = kids(e, 'e').map(x => all(x).replace(/\\#(.*)$/s, (m, no) => no.replace(/\\ |\s/g, '') ? `\\qquad ${no}` : ''));
          return rows.length === 1 ? rows[0].replace(/\\&/g, '') : `\\begin{aligned}${rows.map(x => x.replace(/\\&/g, '&')).join('\\\\')}\\end{aligned}`;
        }
        default: return e.localName.endsWith('Pr') ? '' : all(e);
      }
    }
    return all(o).trim();
  }

  // ---- Shapes that are drawn as a path. Points go from 0 to 1 across the box.
  // An arc of an ellipse in curves. Angles are in degrees, clockwise from the right.
  function bow(cx, cy, rx, ry, from, sweep) {
    const out = [], n = Math.max(1, Math.ceil(Math.abs(sweep) / 60)), k = 4 / 3 * Math.tan(sweep / n * Math.PI / 720), P = a => [Math.cos(a), Math.sin(a)];
    for (let i = 0; i < n; i++) { const [c, s] = P((from + sweep * i / n) * Math.PI / 180), [d, t] = P((from + sweep * (i + 1) / n) * Math.PI / 180); out.push(['C', cx + rx * (c - k * s), cy + ry * (s + k * c), cx + rx * (d + k * t), cy + ry * (t - k * d), cx + rx * d, cy + ry * t]); }
    return out;
  }
  // The angle as DrawingML counts it, on the ellipse itself.
  const onto = (a, rx, ry) => { const t = a * Math.PI / 180, v = Math.atan2(rx * Math.sin(t), ry * Math.cos(t)) * 180 / Math.PI; return v + 360 * Math.round((a - v) / 360); };
  function outline(prst, w, h, adj) {
    const m = Math.min(w, h), a = (n, d) => adj[n] ?? adj[n === 'adj1' ? 'adj' : n] ?? d, X = v => v * m / 100000 / w, Y = v => v * m / 100000 / h, poly = (...p) => [...p.map((q, i) => [i ? 'L' : 'M', ...q]), ['Z']];
    switch (prst) {
      case 'arc': { const s = a('adj1', 16200000) / 60000, e = a('adj2', 0) / 60000, sw = ((e - s) % 360 + 360) % 360 || 360, f = onto(s, w, h), t = onto(s + sw, w, h); return { open: true, path: [['M', .5 + .5 * Math.cos(f * Math.PI / 180), .5 + .5 * Math.sin(f * Math.PI / 180)], ...bow(.5, .5, .5, .5, f, t - f)] }; }
      case 'triangle': case 'flowChartExtract': return { path: poly([a('adj1', 50000) / 100000, 0], [1, 1], [0, 1]) };
      case 'rtTriangle': return { path: poly([0, 0], [1, 1], [0, 1]) };
      case 'diamond': case 'flowChartDecision': return { path: poly([.5, 0], [1, .5], [.5, 1], [0, .5]) };
      case 'parallelogram': case 'flowChartInputOutput': { const x = Math.min(1, prst[0] === 'p' ? X(a('adj1', 25000)) : .2); return { path: poly([x, 0], [1, 0], [1 - x, 1], [0, 1]) }; }
      case 'trapezoid': { const x = Math.min(.5, X(a('adj1', 25000))); return { path: poly([x, 0], [1 - x, 0], [1, 1], [0, 1]) }; }
      case 'pentagon': return { path: poly([.5, 0], [1, .382], [.809, 1], [.191, 1], [0, .382]) };
      case 'hexagon': case 'flowChartPreparation': { const x = Math.min(.5, prst[0] === 'h' ? X(a('adj1', 25000)) : .2); return { path: poly([x, 0], [1 - x, 0], [1, .5], [1 - x, 1], [x, 1], [0, .5]) }; }
      case 'octagon': { const x = X(a('adj1', 29289)), y = Y(a('adj1', 29289)); return { path: poly([x, 0], [1 - x, 0], [1, y], [1, 1 - y], [1 - x, 1], [x, 1], [0, 1 - y], [0, y]) }; }
      case 'plus': { const x = X(a('adj1', 25000)), y = Y(a('adj1', 25000)); return { path: poly([x, 0], [1 - x, 0], [1 - x, y], [1, y], [1, 1 - y], [1 - x, 1 - y], [1 - x, 1], [x, 1], [x, 1 - y], [0, 1 - y], [0, y], [x, y]) }; }
      case 'chevron': { const x = Math.min(1, X(a('adj1', 50000))); return { path: poly([0, 0], [1 - x, 0], [1, .5], [1 - x, 1], [0, 1], [x, .5]) }; }
      case 'homePlate': { const x = Math.min(1, X(a('adj1', 50000))); return { path: poly([0, 0], [1 - x, 0], [1, .5], [1 - x, 1], [0, 1]) }; }
      case 'swooshArrow': {
        const k = Math.tan(Math.PI / 28), e = m / 8, q = Math.max(1, Math.min(75000, a('adj1', 25000))) / 100000 * h, xB = w - a('adj2', 16667) / 100000 * m, yF = e + q, xF = xB + q * k, yE = yF + e, P = (x, y) => [x / w, y / h];
        const bend = (s, c, z) => ['C', ...P(s[0] + (c[0] - s[0]) * 2 / 3, s[1] + (c[1] - s[1]) * 2 / 3), ...P(z[0] + (c[0] - z[0]) * 2 / 3, z[1] + (c[1] - z[1]) * 2 / 3), ...P(...z)];
        return { path: [['M', 0, 1], bend([0, h], [w / 6, h / 3], [xB, e]), ['L', ...P(xB - e * k, 0)], ['L', ...P(w, yE / 2 - h / 20)], ['L', ...P(xF + e * k, yE)], ['L', ...P(xF, yF)], bend([xF, yF], [w / 4, yF + h / 12], [0, h]), ['Z']] };
      }
      case 'star5': return { path: poly(...Array.from({ length: 10 }, (_, i) => { const t = (i * 36 - 90) * Math.PI / 180, k = i % 2 ? .382 : 1; return [.5 + .5257 * k * Math.cos(t), .5528 + .5528 * k * Math.sin(t)]; })) };
    }
    return null;
  }
  // A freehand shape. One whose points are worked out by formulas is not read.
  function freehand(g, w0, h0) {
    const out = [];
    let open = true;
    for (const p of kids(kid(g, 'pathLst'), 'path')) {
      const w = num(p, 'w') || w0 || 1, h = num(p, 'h') || h0 || 1;
      let at = [0, 0];
      if (val(p, 'fill') !== 'none' && p.children.length) open = false;
      for (const c of p.children) {
        const P = kids(c, 'pt').map(t => [parseFloat(val(t, 'x')) / w, parseFloat(val(t, 'y')) / h]);
        if (c.localName === 'close') { out.push(['Z']); continue; }
        if (c.localName === 'moveTo' || c.localName === 'lnTo') out.push([c.localName === 'lnTo' ? 'L' : 'M', ...P[0]]);
        else if (c.localName === 'cubicBezTo') out.push(['C', ...P.flat()]);
        else if (c.localName === 'quadBezTo') { const [q, e] = P; out.push(['C', ...[0, 1].map(i => at[i] + (q[i] - at[i]) * 2 / 3), ...[0, 1].map(i => e[i] + (q[i] - e[i]) * 2 / 3), ...e]); }
        else if (c.localName === 'arcTo') { const [rx, ry, s, sw] = ['wR', 'hR', 'stAng', 'swAng'].map(k => parseFloat(val(c, k))), f = onto(s / 60000, rx, ry), t = onto((s + sw) / 60000, rx, ry), a = f * Math.PI / 180; out.push(...bow(at[0] - rx / w * Math.cos(a), at[1] - ry / h * Math.sin(a), rx / w, ry / h, f, t - f)); }
        at = out.at(-1).slice(-2);
      }
    }
    return out.length && out.flat().every(v => typeof v === 'string' || Number.isFinite(v)) ? { path: out, open: open || !out.some(c => c[0] === 'Z') && undefined } : null;
  }
  // The picture inside an EMF: a PDF, a PNG or JPEG, or plain pixels.
  function emf(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = o => v.getUint32(o, true), text = (o, n) => String.fromCharCode(...b.subarray(o, o + n)), plus = [];
    if (b.length < 88 || u32(0) !== 1 || text(40, 4) !== ' EMF') return null;
    let got = null;
    for (let o = 0; o + 12 <= b.length;) {
      const kind = u32(o), n = u32(o + 4);
      if (n < 8 || o + n > b.length) break;
      if (kind === 70) {
        if (text(o + 12, 4) === 'EMF+') plus.push([o + 16, o + 12 + u32(o + 8)]);
        else for (let i = o + 12; i + 5 < o + n; i++) if (b[i] === 37 && text(i, 5) === '%PDF-') { got = { pdf: b.subarray(i, o + n) }; break; }
      }
      o += n;
    }
    for (const [from, to] of plus) for (let p = from; p + 12 <= to;) {
      const n = u32(p + 4), q = p + 12;
      // An object that is a picture (5), of the sort that is a bitmap (1).
      if (v.getUint16(p, true) === 0x4008 && (v.getUint16(p + 2, true) & 0xFF00) === 0x500 && u32(q + 4) === 1) {
        const [w, h, row, form, sort] = [8, 12, 16, 20, 24].map(i => u32(q + i)), at = q + 28, end = q + u32(p + 8);
        if (sort === 1) { const s = b.subarray(at, end), png = s[0] === 0x89; let t = ''; for (const c of s) t += String.fromCharCode(c); if (png || s[0] === 0xFF) got = { ...got, src: `data:image/${png ? 'png' : 'jpeg'};base64,${btoa(t)}` }; }
        else if (sort === 0 && [0xE200B, 0x26200A, 0x22009].includes(form) && w * h < 5e7 && at + row * h <= end) {
          const px = new Uint8ClampedArray(w * h * 4);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = at + y * row + x * 4, j = (y * w + x) * 4, a = form === 0x22009 ? 255 : b[i + 3], k = form === 0xE200B && a ? 255 / a : 1; px[j] = b[i + 2] * k; px[j + 1] = b[i + 1] * k; px[j + 2] = b[i] * k; px[j + 3] = a; }
          got = { ...got, pixels: px, w, h };
        }
      }
      if (n < 12) break;
      p += n;
    }
    return got;
  }

  // ---- One slide, or what was copied
  const KIND = { rect: 'rect', flowChartProcess: 'rect', flowChartAlternateProcess: 'round', flowChartTerminator: 'round', roundRect: 'round', round2SameRect: 'round', cube: 'cube', can: 'can', flowChartMagneticDisk: 'can', flowChartMagneticDrum: 'can', ellipse: 'ellipse', flowChartConnector: 'ellipse', rightArrow: 'arrow', leftArrow: 'arrow', upArrow: 'arrow', downArrow: 'arrow', leftRightArrow: 'arrow', upDownArrow: 'arrow', bentArrow: 'arrow', rightBrace: 'brace', leftBrace: 'brace' };
  const TURN = { downArrow: 1, upDownArrow: 1, leftArrow: 2, upArrow: 3, leftBrace: 2 };
  // Among copied shapes the words are one step deeper.
  const told = x => kid(x, 'txBody') || kid(x, 'txSp', 'txBody');
  const LEVEL = ['lvl1pPr', 'lvl2pPr', 'lvl3pPr', 'lvl4pPr', 'lvl5pPr', 'lvl6pPr', 'lvl7pPr', 'lvl8pPr', 'lvl9pPr'];
  // Gives { items, notes }, in millimetres. k is how much smaller the page is than the slide, tools are the ways of Figures to measure.
  async function read(S, name, k, F) {
    const { P } = S, root = P.read(name), rels = P.rels(name), notes = new Map(), note = (what, n = 1) => notes.set(what, (notes.get(what) || 0) + n);
    const layout = P.one(name, 'slideLayout'), master = layout && P.one(layout, 'slideMaster'), theme = P.read((master && P.one(master, 'theme')) || P.one(name, 'theme') || [...P.all.keys()].find(n => /theme\/theme\d*\.xml$/.test(n)) || '');
    const T = { map: {}, scheme: { ...OFFICE } }, M = master && P.read(master), L = layout && P.read(layout);
    for (const c of kid(theme, 'themeElements', 'clrScheme')?.children || kid(theme, 'clrScheme')?.children || []) T.scheme[c.localName] = color(c, T) || T.scheme[c.localName];
    for (const a of (kid(root, 'clrMapOvr', 'overrideClrMapping') || kid(M, 'clrMap'))?.attributes || []) T.map[a.name] = a.value;
    const lines = [...kid(theme, 'themeElements', 'fmtScheme', 'lnStyleLst')?.children || []].map(l => num(l, 'w', 9525));
    const items = [], loose = [], glue = new Map(), ends = [], K = k / EMU;

    // A place on the slide that is not said comes from the layout behind it.
    function behind(x) {
      const ph = kid(x, 'nvSpPr', 'nvPr', 'ph') || kid(x, 'nvPicPr', 'nvPr', 'ph');
      if (!ph) return [];
      const type = val(ph, 'type') || 'body', idx = val(ph, 'idx'), same = r => kids(kid(r, 'cSld', 'spTree'), 'sp').find(s => { const q = kid(s, 'nvSpPr', 'nvPr', 'ph'); return q && (idx !== null && val(q, 'idx') === idx || idx === null && (val(q, 'type') || 'body') === type); }) || kids(kid(r, 'cSld', 'spTree'), 'sp').find(s => { const q = kid(s, 'nvSpPr', 'nvPr', 'ph'); return q && (val(q, 'type') || 'body').replace('ctrTitle', 'title') === type.replace('ctrTitle', 'title'); });
      return [L && same(L), M && same(M)].filter(Boolean);
    }
    const looks = (x, up) => {
      const ph = kid(x, 'nvSpPr', 'nvPr', 'ph'), t = val(ph, 'type') || '', kind = !ph ? null : /title/i.test(t) ? 'titleStyle' : ['', 'body', 'subTitle', 'obj'].includes(t) ? 'bodyStyle' : 'otherStyle';
      return [kid(told(x), 'lstStyle'), ...up.map(u => kid(u, 'txBody', 'lstStyle')), kind && kid(M, 'txStyles', kind), S.text].filter(Boolean);
    };

    // The words of a shape: { p, size, align, list }
    function words(x, up) {
      const body = told(x), from = looks(x, up), ref = kid(x, 'style', 'fontRef'), base = ref && color(ref, T), out = [];
      let size = 0, small = 99, align = null, ink = null, first = null, auto = 0, gap = null;
      const shrink = num(kid(body, 'bodyPr', 'normAutofit'), 'fontScale', 100000) / 100000;
      for (const p of kids(body, 'p')) {
        const pr = kid(p, 'pPr'), lvl = LEVEL[num(pr, 'lvl')], chain = [pr, ...from.map(f => kid(f, lvl))].filter(Boolean), defs = chain.map(c => kid(c, 'defRPr')).filter(Boolean), own = [pr, kid(kid(body, 'lstStyle'), lvl)].map(c => kid(c, 'defRPr')), ink_ = list => list.map(e => e && paint(e, T)).find(c => c && c !== 'none');
        const at = (r, k) => [r, ...defs].map(e => val(e, k)).find(v => v !== null && v !== undefined);
        const runs = [];
        let row = runs;
        const rows = [row], put = (t, r) => {
          const c = ink_([r, ...own]) || base || ink_(defs) || T.scheme[T.map.tx1 || 'dk1'], z = parseFloat(at(r, 'sz') || 1800) / 100 * shrink, v = num(r, 'baseline', 0);
          size = Math.max(size, z); if (t.trim()) small = Math.min(small, z);
          const g = { t }; if (/^(1|true)$/.test(at(r, 'b') || '')) g.b = true; if (/^(1|true)$/.test(at(r, 'i') || '')) g.i = true; if (v) g.v = v > 0 ? 1 : -1;
          g.c = c; ink ||= c;
          const l = row.at(-1);
          if (l && !l.b === !g.b && !l.i === !g.i && l.v === g.v && l.c === g.c && !/\$/.test(l.t + g.t)) l.t += t; else row.push(g);
        };
        for (const c of p.children) {
          if (c.localName === 'r' || c.localName === 'fld') { const t = (kid(c, 't')?.textContent || '').replace(/[\r\n\u000b\u00a0]+/g, ' ').replace(/\t/g, '  '); if (/\$[^$]+\$/.test(t)) note('Words between two dollar signs are read as a formula here'); if (t) put(t, kid(c, 'rPr')); }
          else if (c.localName === 'br') rows.push(row = []);
          else {
            const m = c.localName === 'm' ? c : c.localName === 'AlternateContent' ? [...kid(c, 'Choice')?.getElementsByTagName('*') || []].find(e => e.localName === 'm' && e.children.length) : null;
            for (const o of m ? [...m.getElementsByTagName('*')].filter(e => e.localName === 'oMath') : []) { const s = tex(o); if (s) put(`$${s}$`, [...o.getElementsByTagName('*')].find(e => e.localName === 'rPr' && val(e, 'lang') !== null || e.localName === 'rPr' && val(e, 'sz'))); }
          }
        }
        if (runs.length) {
          const mark = chain.find(c => kid(c, 'buNone') || kid(c, 'buChar') || kid(c, 'buAutoNum') || kid(c, 'buBlip'));
          if (mark && kid(mark, 'buAutoNum')) { auto = auto || num(kid(mark, 'buAutoNum'), 'startAt', 1); runs[0] = { ...runs[0] }; runs.unshift({ t: `${auto++}. `, c: runs[0].c }); }
          else { auto = 0; if (mark && !kid(mark, 'buNone')) runs[0].t = runs[0].t.startsWith('$') ? (runs.unshift({ t: '• ', c: runs[0].c }), runs[0].t) : `• ${runs[0].t}`; }
          first ||= p;
          gap ??= (c => c && (kid(c, 'lnSpc', 'spcPct') ? num(kid(c, 'lnSpc', 'spcPct'), 'val', 100000) / 100000 - num(kid(body, 'bodyPr', 'normAutofit'), 'lnSpcReduction') / 100000 : num(kid(c, 'lnSpc', 'spcPts'), 'val') / 100 / (size * 1.15)))(chain.find(c => kid(c, 'lnSpc')?.children.length)) || 1;
          const whole = [...p.getElementsByTagName('*')].find(e => e.localName === 'oMathPara');
          if (whole) align ||= { left: 'left', right: 'right' }[[...kid(whole, 'oMathParaPr', 'jc')?.attributes || []].find(a => a.localName === 'val')?.value] || 'center';
          align ||= { ctr: 'center', r: 'right', l: 'left', just: 'left' }[chain.map(c => val(c, 'algn')).find(Boolean) || 'l'];
        }
        out.push(...rows);
      }
      while (out.length && !out.at(-1).length) out.pop();
      while (out.length && !out[0].length) out.shift();
      if (!out.length) return null;
      // The color most of the words have is that of the shape.
      const many = new Map(); for (const r of out.flat()) many.set(r.c, (many.get(r.c) || 0) + r.t.length);
      ink = [...many].sort((a, b) => b[1] - a[1])[0][0];
      for (const r of out.flat()) if (r.c === ink) delete r.c;
      return { p: out, size: Math.max(4, Math.floor(size * k * 2 + .2) / 2), least: Math.max(4, Math.floor(small * k * 2 + .2) / 2), align: align || 'left', ink, gap: gap || 1, lead: !gap || Math.abs(gap - 1) < .04 ? undefined : Math.min(3, Math.max(.7, Math.round(gap * 1.15 / 1.2 * 20) / 20)) };
    }

    const near = (a, b) => { const x = rgb(a), y = rgb(b); return Math.max(...x.map((v, i) => Math.abs(v - y[i]))) < .035; };
    const alike = (a, b) => a === b || a !== 'none' && b !== 'none' && near(a, b);
    // The meaning whose colors come nearest. What differs is kept as a color of its own.
    function role(o, fill, line, ink) {
      const all = o.t === 'path' ? ['step'] : o.t === 'arrow' ? ['flow'] : o.t === 'text' ? ['text', 'note'] : fill === 'none' && line !== 'none' ? ['frame'] : ['data', 'model', 'result', 'more', 'key', 'step', 'flow'], score = r => { const c = F.roles[r][1]; return (alike(c.fill, fill) ? 0 : 4) + (alike(c.line, line) ? 0 : 1) + (alike(c.ink, ink) ? 0 : o.t === 'text' ? 2 : .5); };
      o.role = all.map(r => [score(r), r]).sort((a, b) => a[0] - b[0])[0][1];
      const c = F.roles[o.role][1];
      if (!alike(c.fill, fill)) o.fill = fill; if (!alike(c.line, line)) o.line = line; if (!alike(c.ink, ink)) o.ink = ink;
    }
    const stroke = (x, pr) => {
      const ln = kid(pr, 'ln'), ref = kid(x, 'style', 'lnRef'), i = num(ref, 'idx'), said = paint(ln, T), c = said || (i > 0 ? color(ref, T) || '#000000' : 'none'), w = num(ln, 'w', i > 0 ? lines[i - 1] || 9525 : 9525);
      return { c, w: Math.max(.5, Math.round(w / 12700 * k * 4) / 4), dash: (v => !v || v === 'solid' ? false : /^(sysDot|dot|sysDash)$/.test(v) ? 'dot' : /Dot/.test(v) ? 'mix' : true)(val(kid(ln, 'prstDash'))), ln };
    };

    async function walk(tree, f, sx, sy, g, mx = false, my = false, lie = 0, G = null) {
      for (let x of tree.children) {
        if (x.localName === 'AlternateContent') { const c = kid(x, 'Choice') || kid(x, 'Fallback'); if (c) await walk(c, f, sx, sy, g, mx, my, lie, G); continue; }
        const nv = x.children[0], c = kid(nv, 'cNvPr');
        if (/^(1|true)$/.test(val(c, 'hidden') || '')) continue;
        if (x.localName === 'grpSp') {
          const t = kid(x, 'grpSpPr', 'xfrm'), [o, e, co, ce] = ['off', 'ext', 'chOff', 'chExt'].map(n => kid(t, n));
          const ax = o && num(ce, 'cx') ? num(e, 'cx') / num(ce, 'cx') : 1, ay = o && num(ce, 'cy') ? num(e, 'cy') / num(ce, 'cy') : 1;
          // In a flipped group everything stands on the other side, and is flipped itself.
          const on = k => /^(1|true)$/.test(val(t, k) || ''), gx = on('flipH'), gy = on('flipV'), side = (v, a, b, flip) => flip ? 2 * num(o, a) + num(e, b) - v : v;
          // A group that stands at an angle turns around its middle, after the flip.
          const r = num(t, 'rot') / 60000, rad = r * Math.PI / 180, mid = o && [num(o, 'x') + num(e, 'cx') / 2, num(o, 'y') + num(e, 'cy') / 2], odd = Math.round(r / 90) % 2 !== 0;
          const go = o ? (X, Y) => { const u = side(num(o, 'x') + (X - num(co, 'x')) * ax, 'x', 'cx', gx) - mid[0], v = side(num(o, 'y') + (Y - num(co, 'y')) * ay, 'y', 'cy', gy) - mid[1]; return f(mid[0] + u * Math.cos(rad) - v * Math.sin(rad), mid[1] + u * Math.sin(rad) + v * Math.cos(rad)); } : f;
          // Shapes that take the filling of their group share one filling over all of it.
          const gp = kid(x, 'grpSpPr'), F_ = filling(gp, T, num(ce, 'cx') || 1, num(ce, 'cy') || 1), G_ = kid(gp, 'grpFill') ? G : F_ && { ...F_, at: (u, v) => go(num(co, 'x') + u * num(ce, 'cx'), num(co, 'y') + v * num(ce, 'cy')).map(n => n * K) };
          await walk(x, go, sx * (odd ? ay : ax), sy * (odd ? ax : ay), g || uid(), mx !== gx, my !== gy, lie + (mx !== my ? -1 : 1) * r, G_);
          continue;
        }
        if (x.localName === 'graphicFrame') {
          const u = val(kid(x, 'graphic', 'graphicData'), 'uri') || '', t = kid(x, 'xfrm');
          // PowerPoint keeps a SmartArt as shapes too, in a part that the data of the SmartArt names.
          if (/diagram/.test(u) && t) {
            const data = rels.get(relId([...kid(x, 'graphic', 'graphicData').children].find(e => e.localName === 'relIds'), 'dm'))?.to, ext = data && [...P.read(data).getElementsByTagName('*')].find(e => e.localName === 'dataModelExt'), to = rels.get(ext && val(ext, 'relId'))?.to, tree = to && P.all.has(to) && kid(P.read(to), 'spTree');
            if (tree) { const o = kid(t, 'off'); await walk(tree, (X, Y) => f(num(o, 'x') + X, num(o, 'y') + Y), sx, sy, g || uid(), mx, my, lie); continue; }
          }
          note(/table/.test(u) ? 'A table was left out' : /chart/.test(u) ? 'A chart was left out' : /diagram/.test(u) ? 'A SmartArt was left out. Convert it to shapes in PowerPoint first' : 'An object was left out'); continue; }
        if (!['sp', 'cxnSp', 'pic'].includes(x.localName)) continue;
        const up = behind(x), pr = kid(x, 'spPr'), t = [pr, ...up.map(u => kid(u, 'spPr'))].map(p => kid(p, 'xfrm')).find(Boolean);
        if (!t) continue;
        const off = kid(t, 'off'), ext = kid(t, 'ext'), [w0, h0] = [num(ext, 'cx'), num(ext, 'cy')], rot = ((lie + num(t, 'rot') / 60000 * (mx !== my ? -1 : 1)) % 360 + 360) % 360, q = Math.round(rot / 90) % 4, flat = q % 2 === 1;
        const mid = f(num(off, 'x') + w0 / 2, num(off, 'y') + h0 / 2).map(v => v * K), W = (flat ? h0 : w0) * sx * K, H = (flat ? w0 : h0) * sy * K, fh = /^(1|true)$/.test(val(t, 'flipH') || '') !== mx, fv = /^(1|true)$/.test(val(t, 'flipV') || '') !== my;
        const skew = Math.min(Math.abs(rot - q * 90), 360 - Math.abs(rot - q * 90)) > .5, box = { x: mid[0] - W / 2, y: mid[1] - H / 2, w: W, h: H }, prst = val(kid(pr, 'prstGeom'), 'prst'), id = uid(), sid = val(c, 'id'), lean = ((rot - q * 90) % 360 + 360) % 360;
        if (x.localName === 'cxnSp' || prst === 'line' || /Connector\d/.test(prst || '')) {
          const [w, h] = flat ? [H, W] : [W, H], r = rot * Math.PI / 180, turn = (u, v) => { u *= fh ? -1 : 1; v *= fv ? -1 : 1; return [u * Math.cos(r) - v * Math.sin(r), u * Math.sin(r) + v * Math.cos(r)]; };
          const pt = (u, v) => { const [a, b] = turn(u * w / 2, v * h / 2); return { x: mid[0] + a, y: mid[1] + b }; }, a = pt(-1, -1), b = pt(1, 1), s = stroke(x, pr), n = parseInt((prst || '').match(/\d$/)?.[0] || 1), bent = /bent|curved/i.test(prst || '');
          const head = n => { const e = kid(s.ln, n); return !!e && (val(e, 'type') || 'none') !== 'none'; }, side = ([u, v]) => Math.abs(u) > Math.abs(v) ? u > 0 ? 'e' : 'w' : v > 0 ? 's' : 'n', opp = { e: 'w', w: 'e', n: 's', s: 'n' };
          const o = { id, t: 'line', role: 'link', kind: bent ? /curved/i.test(prst) ? 'curve' : 'elbow' : 'straight', a, b };
          if (bent) {
            const go = turn(1, 0), last = n % 2 ? go : turn(0, 1);
            a.s = side(go); b.s = opp[side(last)];
            const adj = kids(kid(pr, 'prstGeom', 'avLst'), 'gd').find(g => val(g, 'name') === 'adj1'), part = adj ? parseFloat((val(adj, 'fmla') || '').replace(/^val\s+/, '')) / 100000 : .5;
            if (n === 3 && Number.isFinite(part)) { const i = /[ew]/.test(a.s) ? 'x' : 'y'; if (part < 0 || part > 1) { b.s = part < 0 ? a.s = opp[a.s] : a.s; o.over = (part < 0 ? -part : part - 1) * Math.abs(b[i] - a[i]); } else if (Math.abs(part - .5) > .01) o.m = (part - .5) * (b[i] - a[i]); }
          }
          if (head('headEnd')) o.ha = true; if (!head('tailEnd')) o.hb = false;
          if (s.c === 'none') continue;
          if (!alike(s.c, F.roles.link[1].line)) o.line = s.c;
          o.lw = s.w; if (s.dash) o.dash = s.dash; if (g) o.g = g;
          ends.push([o, 'a', val(kid(nv, 'cNvCxnSpPr', 'stCxn'), 'id')], [o, 'b', val(kid(nv, 'cNvCxnSpPr', 'endCxn'), 'id')]);
          items.push(o);
          continue;
        }
        if (x.localName === 'pic') {
          const r = rels.get(relId(kid(x, 'blipFill', 'blip'))), src = r && !r.out && P.all.get(r.to), pic = src && await F.picture(src, r.to, kid(x, 'blipFill', 'srcRect'), box, q, fh, fv);
          if (pic) items.push({ id, t: 'image', role: 'text', src: pic, ...box, ...(skew ? { turn: lean } : {}), ...(g ? { g } : {}) }); else note('A picture of a kind that cannot be shown was left out');
          continue;
        }
        const L_ = words(x, up), s = stroke(x, pr), ref = kid(x, 'style', 'fillRef'), full = kid(pr, 'grpFill') ? G || { c: 'none' } : filling(pr, T, w0 || 1, h0 || 1) || up.map(u => filling(kid(u, 'spPr'), T, w0 || 1, h0 || 1)).find(Boolean), fill = full?.c || (num(ref, 'idx') > 0 ? color(ref, T) || 'none' : 'none'), body = [kid(told(x), 'bodyPr'), ...up.map(u => kid(u, 'txBody', 'bodyPr'))].filter(Boolean), said = k => body.map(b => val(b, k)).find(v => v !== null);
        const bare = fill === 'none' && s.c === 'none';
        if (bare && !L_) continue;
        const o = { id, t: bare ? 'text' : KIND[prst] || 'rect', ...box };
        if (skew) o.turn = lean;
        const adj = Object.fromEntries(kids(kid(pr, 'prstGeom', 'avLst'), 'gd').map(g => [val(g, 'name'), parseFloat((val(g, 'fmla') || '').replace(/^val\s+/, ''))]));
        const own = bare || KIND[prst] ? null : kid(pr, 'custGeom') ? freehand(kid(pr, 'custGeom'), w0, h0) : outline(prst, flat ? H : W, flat ? W : H, adj);
        if (own) {
          // The points are turned with the shape. Only one with words keeps its angle, so that the words lean too.
          const [w, h] = flat ? [H, W] : [W, H], a = (L_ ? q * 90 : rot) * Math.PI / 180, spin = (u, v) => { const [x, y] = [(fh ? .5 - u : u - .5) * w, (fv ? .5 - v : v - .5) * h]; return [mid[0] + x * Math.cos(a) - y * Math.sin(a), mid[1] + x * Math.sin(a) + y * Math.cos(a)]; };
          const P = own.path.map(c => [c[0], ...Array.from({ length: (c.length - 1) / 2 }, (_, i) => spin(c[2 * i + 1], c[2 * i + 2])).flat()]);
          // The edge of a curve is not where its handles are, so it is measured along the way.
          const xs = [], ys = []; let at = [0, 0];
          for (const c of P) { if (c[0] === 'C') for (let i = 1; i <= 16; i++) { const t = i / 16, n = 1 - t; for (const [k, to] of [[0, xs], [1, ys]]) to.push(n ** 3 * at[k] + 3 * n * n * t * c[1 + k] + 3 * n * t * t * c[3 + k] + t ** 3 * c[5 + k]); } else if (c.length > 1) { xs.push(c[1]); ys.push(c[2]); } if (c.length > 1) at = c.slice(-2); }
          if (!L_) { const [x, y] = [Math.min(...xs), Math.min(...ys)]; Object.assign(o, { x, y, w: Math.max(.2, Math.max(...xs) - x), h: Math.max(.2, Math.max(...ys) - y) }); delete o.turn; }
          o.t = 'path'; o.path = P.map(c => [c[0], ...c.slice(1).map((v, i) => +(i % 2 ? (v - o.y) / o.h : (v - o.x) / o.w).toFixed(4))]);
          if (own.open) { o.open = true; const end = n => (val(kid(s.ln, n), 'type') || 'none') !== 'none'; if (end('headEnd')) o.ha = true; if (end('tailEnd')) o.hb = true; }
        }
        if (!bare) {
          if (!KIND[prst] && !own) { if (kid(pr, 'custGeom') && !L_) { note('A freehand shape was left out'); continue; } note('A shape that Scholia does not have is a box here'); }
          if (o.t === 'can') { if (!flat && !/Drum/.test(prst)) o.dir = 1; }
          else if (prst === 'bentArrow') {
            // Its parts are told in the shorter side: the body, half of the head, the length of the head, and the bend.
            const m = Math.min(flat ? H : W, flat ? W : H), v = (n, d) => (adj[n] ?? d) / 100000 * m, span = 2 * v('adj2', 25000) || 1;
            Object.assign(o, { bow: 'corner', span: +span.toFixed(2), wide: Math.min(1, v('adj1', 25000) / span), tip: v('adj3', 25000) / span, round: +Math.max(0, v('adj4', 43750) - v('adj1', 25000)).toFixed(2) });
            if (q) o.dir = q; if (flat ? fv : fh) o.fx = true; if (flat ? fh : fv) o.fy = true;
          }
          else if (o.t === 'arrow' || o.t === 'brace') {
            if (/^(leftRight|upDown)Arrow$/.test(prst)) o.ha = true;
             let d = TURN[prst] || 0; if (d % 2 ? fv : fh) d += 2; d = (d + q) % 4; if (d) o.dir = d; const b = d % 2 ? o.w : o.h; if (o.t === 'arrow' && adj.adj1 !== undefined) o.wide = Math.max(.02, Math.min(1, adj.adj1 / 100000)); if (o.t === 'arrow' && adj.adj2 !== undefined) o.tip = Math.max(.02, adj.adj2 / 100000 * Math.min(o.w, o.h) / b); }
          if (prst === 'roundRect') o.r = +(Math.min(50000, Math.max(0, adj.adj ?? 16667)) / 100000 * Math.min(W, H)).toFixed(2);
          if (prst === 'flowChartTerminator') o.r = +(Math.min(W, H) / 2).toFixed(2);
          if (s.dash) o.dash = s.dash;
          if (s.c !== 'none') o.lw = s.w;
          if (o.t === 'cube') { const g = kids(kid(pr, 'prstGeom', 'avLst'), 'gd')[0], deep = (g ? parseFloat((val(g, 'fmla') || '').replace(/^val\s+/, '')) / 100000 : .25) * Math.min(W, H); if (deep >= 0 && Math.abs(deep - F.deep(o)) > .3) o.deep = deep; }
        }
        if (L_) {
          o.p = L_.p; o.size = L_.size; o.align = L_.align; o.least = L_.least; if (L_.lead) o.lead = L_.lead;
          const v = said('vert') || 'horz', way = (q === 1 ? 1 : q === 3 ? 3 : 0) + (v === 'vert270' ? 3 : /^(vert|eaVert)$/.test(v) ? 1 : 0);
          if (way % 4 === 1) o.up = 1; else if (way % 4 === 3) o.up = -1;
          const pad = [['lIns', 91440], ['tIns', 45720], ['rIns', 91440], ['bIns', 45720]].map(([n, d]) => parseFloat(said(n) ?? d) * K), va = said('anchor') || 't', none = said('wrap') === 'none';
          if (bare) loose.push({ o, pad, va, none, size: L_.size, gap: L_.gap });
          else if (s.c === 'none' && fill === '#FFFFFF' && !o.up) { const [a, b] = [Math.max(0, pad[0] - 1), Math.max(0, pad[2] - 1)]; if (o.w > a + b + 2) { o.x += a; o.w -= a + b; } if (va === 't') o.va = 'top'; }
          else if (va === 't' && !(o.t === 'can' || o.t === 'cube')) o.va = 'top';
        }
        // The top of a body is lighter than its front, and the side is darker.
        if ((o.t === 'cube' || o.t === 'can') && fill !== 'none') o.shade = true;
        if (full?.fade && fill !== 'none') o.fade = full.fade;
        if (full?.grad && !bare && !o.open) {
          // The ends of the change of color go where the shape goes.
          const [w, h] = flat ? [H, W] : [W, H], own_ = own && !L_, a = (own_ ? rot : full.still ? 0 : q * 90) * Math.PI / 180, { s, p, round } = full.grad;
          const on = full.at ? (u, v) => { const [x, y] = full.at(u, v), b = own_ || !skew ? 0 : -lean * Math.PI / 180, [c, e] = [x - mid[0], y - mid[1]]; return [mid[0] + c * Math.cos(b) - e * Math.sin(b), mid[1] + c * Math.sin(b) + e * Math.cos(b)]; }
            : (u, v) => { const x = (fh ? .5 - u : u - .5) * w, y = (fv ? .5 - v : v - .5) * h; return [mid[0] + x * Math.cos(a) - y * Math.sin(a), mid[1] + x * Math.sin(a) + y * Math.cos(a)]; };
          const ends_ = [on(p[0], p[1]), on(p[2], p[3])].flatMap(([x, y]) => [+((x - o.x) / o.w).toFixed(4), +((y - o.y) / o.h).toFixed(4)]);
          o.grad = { s, p: ends_, ...(round ? { round } : {}) };
        }
        role(o, bare || o.open ? 'none' : fill, bare ? 'none' : s.c, L_?.ink || T.scheme.dk1);
        if (g) o.g = g;
        glue.set(sid, o);
        items.push(o);
      }
    }
    const tree = kid(root, 'cSld', 'spTree') || [...root.getElementsByTagName('*')].find(e => e.localName === 'lockedCanvas') || root;
    await walk(tree, (x, y) => [x, y], 1, 1, null);

    // Words that were put on a shape as a box of their own become the words of that shape.
    const holds = (s, b) => b.x + b.w / 2 > s.x && b.x + b.w / 2 < s.x + s.w && b.y + b.h / 2 > s.y && b.y + b.h / 2 < s.y + s.h, host = new Map();
    for (const l of loose) {
      const under = items.slice(0, items.indexOf(l.o)).filter(o => ['rect', 'round', 'cube', 'can', 'ellipse'].includes(o.t) && !o.p && !o.turn && !l.o.turn && holds(o, l.o)), least = Math.min(...under.map(o => o.w * o.h)), s = under.filter(o => o.w * o.h < least * 1.15).at(-1);
      if (s) host.set(s, [...host.get(s) || [], l]);
    }
    for (const [s, all] of host) {
      const [l] = all, o = l.o, apart = items.some(x => x !== s && x !== o && x.t !== 'line' && x.t !== 'text' && holds(s, x) && x.w * x.h < s.w * s.h);
      if (all.length > 1 || apart || o.w * o.h > s.w * s.h * 2.5) continue;
      // Where they would have to become smaller, they stay a box of their own, as on the slide.
      if (!F.fits({ ...s, p: o.p, size: o.size, align: o.align, ...(o.lead ? { lead: o.lead } : {}), ...(o.up ? { up: o.up } : {}) })) continue;
      Object.assign(s, { p: o.p, size: o.size, align: o.align, least: o.least }); if (o.lead) s.lead = o.lead; if (o.up) s.up = o.up;
      const own = o.ink || F.roles[o.role][1].ink; if (alike(own, F.roles[s.role][1].ink)) delete s.ink; else s.ink = own;
      items.splice(items.indexOf(o), 1); loose.splice(loose.indexOf(l), 1);
      for (const [n, v] of glue) if (v === o) glue.set(n, s);
    }
    // The other boxes lose the empty edge that PowerPoint keeps around words.
    for (const { o, pad, va, none, gap } of loose) {
      if (o.up) { const [a, b] = [pad[0] + pad[2], pad[1] + pad[3]]; o.x += b / 2; o.w = Math.max(1, o.w - b); o.y += a / 2; o.h = Math.max(1, o.h - a); if (none) { const n = F.size(o).w; o.y += (o.h - n) / 2; o.h = n; } continue; }
      let [x, y, w, h] = [o.x + pad[0], o.y + pad[1], Math.max(1, o.w - pad[0] - pad[2]), Math.max(1, o.h - pad[1] - pad[3])];
      // A formula goes on in a next line only where the box has the height for it: the slide shows the others in one line.
      if (!none) { const cut = F.broken(o, w); if (cut.length > o.p.length && F.size({ ...o, p: cut }, w).h <= h * 1.1) o.p = cut; }
      if (/\$/.test(JSON.stringify(o.p))) { const low = Math.max(4, o.size * .85), wide = none ? w * 1.02 : w; while (o.size > low && F.size(o).w > wide) o.size -= .5; }
      const natural = F.size(o).w + .3, room = none || natural < w * 1.12 && natural > w ? natural : w, slack = room - w;
      x -= o.align === 'center' ? slack / 2 : o.align === 'right' ? slack : 0; w = room;
      const tall = F.size(o, w).h;
      // PowerPoint puts the extra room of a wide line above it, above the first line too.
      y += va === 'ctr' ? (h - tall) / 2 : va === 'b' ? h - tall : Math.max(0, gap - 1) * 1.15 * o.size * F.pt;
      Object.assign(o, { x, y, w, h: tall });
    }
    // Lines take hold of the side of the shape they end at.
    const was = new Map(ends.map(([o]) => [o, [{ ...o.a }, { ...o.b }]]));
    for (const [o, e, sid] of ends) {
      const at = o[e], to = sid && glue.get(sid), all = to && items.includes(to) ? [to] : items.filter(x => x.t !== 'line' && x.t !== 'text' && x.t !== 'arrow' && !x.open);
      let best = null;
      for (const x of all) for (const s of 'nesw') { const [a, b] = F.port(x, s), n = Math.hypot(a - at.x, b - at.y); if (!best || n < best[0]) best = [n, x, s]; }
      if (best && best[0] < (to ? Math.max(6, Math.min(best[1].w, best[1].h) * .5) : 1)) o[e] = { id: best[1].id, s: best[2] };
      else if (!bentOf(o)) delete at.s;
    }
    // A line that ran level or upright still does: its ends hold on beside the middle of a side where they must.
    for (const [o, was_] of was) if (o.kind === 'straight') for (const [i, sides] of [['x', 'ns'], ['y', 'ew']]) if (Math.abs(was_[0][i] - was_[1][i]) < .1) {
      const of = e => o[e].id && items.find(x => x.id === o[e].id), place = e => of(e) ? F.port(of(e), o[e].s)[i === 'x' ? 0 : 1] : o[e][i];
      if (Math.abs(place('a') - place('b')) <= .15) continue;
      ['a', 'b'].forEach((e, n) => {
        const t = of(e), by = was_[n][i] - place(e), size = i === 'x' ? 'w' : 'h';
        if (t && !t.turn && sides.includes(o[e].s) && was_[n][i] >= t[i] && was_[n][i] <= t[i] + t[size]) { if (Math.abs(by) > .02) o[e].k = by; }
        else if (t) { o[e] = { ...was_[n] }; delete o[e].s; }
      });
    }
    for (const o of items) if (o.over !== undefined) { if (o.a.s === o.b.s) o.m = o.over - 4; delete o.over; }
    // Letters that are a little too large for their shape here become smaller.
    let less = 0;
    for (const o of items) if (o.p && o.t !== 'text' && o.t !== 'line') { const was = o.size, low = Math.min(5, o.least); if (!F.fits(o)) o.p = F.broken(o); while (o.size > low && !F.fits(o)) o.size -= .5; if (o.size < was) less++; if (!F.fits(o) && was > o.size) o.size = Math.max(low, was - 2); }
    for (const o of items) delete o.least;
    if (less) note('Words are smaller than on the slide, so that they fit their shape', less);
    for (const g of new Set(items.map(o => o.g).filter(Boolean))) if (items.filter(o => o.g === g).length < 2) items.forEach(o => { if (o.g === g) delete o.g; });
    // What lies behind the whole slide. White words need it, and a light color can go.
    const light = h => { const [r, g, b] = rgb(h); return .299 * r + .587 * g + .114 * b; }, [bg, at] = [[root, name], [L, layout], [M, master]].map(([r, n]) => [kid(r, 'cSld', 'bg'), n]).find(x => x[0]) || [];
    let back = null;
    if (bg) {
      const pr = kid(bg, 'bgPr'), blip = kid(pr, 'blipFill'), c = blip ? null : pr ? paint(pr, T) : color(kid(bg, 'bgRef'), T);
      if (c && c !== 'none' && light(c) < .55) back = { fill: c };
      else if (blip) {
        const white = items.some(o => o.p && (o.t === 'text' || o.fill === 'none') && light(/^#/.test(o.ink || '') ? o.ink : F.roles[o.role][1].ink) > .7), r = P.rels(at).get(relId(kid(blip, 'blip'))), src = white && r && !r.out && P.all.get(r.to), pic = src && await F.picture(src, r.to, kid(blip, 'srcRect'), { x: 0, y: 0, w: S.w * K, h: S.h * K }, 0, false, false);
        if (pic) back = { src: pic }; else note('The picture behind the slide was left out');
      }
    }
    return { items, back, notes: [...notes].map(([t, n]) => n > 1 ? `${t} (${n} times)` : t) };
  }
  const bentOf = o => o.kind === 'elbow';
  const title = (S, n) => { const t = kids(kid(S.P.read(n), 'cSld', 'spTree'), 'sp').find(s => /title/i.test(val(kid(s, 'nvSpPr', 'nvPr', 'ph'), 'type') || '')); return t ? [...t.getElementsByTagName('*')].filter(e => e.localName === 't').map(e => e.textContent).join(' ').trim().slice(0, 100) : ''; };
  // Shapes that were copied in PowerPoint: a small file with one drawing.
  const copied = list => { const P = parts(list), n = [...P.all.keys()].find(n => /drawings\/drawing\d*\.xml$/.test(n)); return n ? { P, w: 12192000, h: 6858000, text: null, all: [n] } : null; };
  return { slides, read, title, copied, tex, emf, outline };
})();
