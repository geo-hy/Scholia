'use strict';
// Draws the concept figures of a paper: a few shapes, lines that hold on to them, words and formulas.
// Places and sizes are in millimetres on the printed page, letters and lines in points, so what is seen is what is printed.
const Figures = (() => {
  const PT = 25.4 / 72, PX = 96 / 25.4, W3 = 'http://www.w3.org/2000/svg';
  const ROLES = {
    data: ['Data', { fill: '#F2F2F2', line: '#000000', ink: '#000000' }],
    model: ['Model', { fill: '#FBE5D6', line: '#A5490B', ink: '#000000' }],
    step: ['Step', { fill: '#FFFFFF', line: '#000000', ink: '#000000' }],
    result: ['Result', { fill: '#DAE3F3', line: '#2F5597', ink: '#000000' }],
    more: ['Extra 1', { fill: '#E2F0D9', line: '#548235', ink: '#000000' }],
    key: ['Extra 2', { fill: '#FFF2CC', line: '#BF9000', ink: '#000000' }],
    frame: ['Frame', { fill: 'none', line: '#2F5597', ink: '#000000' }],
    flow: ['Big arrow', { fill: '#B4C7E7', line: 'none', ink: '#000000' }],
    text: ['Text', { fill: 'none', line: 'none', ink: '#000000' }],
    note: ['Note', { fill: 'none', line: 'none', ink: '#843C0C' }],
    link: ['Line', { fill: 'none', line: '#000000', ink: '#843C0C' }],
  };
  // Widths, the size of letters asked for, and the greatest height, from the guides for authors of AGU and Nature. The last number is the height to start with.
  const PAGES = {
    'agu-2': ['AGU, full width', 190, 8, 230, 110], 'agu-1': ['AGU, one column', 95, 8, 230, 70],
    'nature-2': ['Nature, two columns', 183, 7, 170, 110], 'nature-1': ['Nature, one column', 89, 7, 170, 70],
    slide: ['Slide, 16:9', 254, 14, 0, 142.9], own: ['Own size', 0, 8, 0],
  };
  const LEAST = { agu: [6, 'AGU asks for about 8 pt, and 6 pt for subscripts'], nature: [5, 'Nature asks for 5 to 7 pt'] };
  const SIZES = { rect: [36, 12], round: [60, 40], cube: [36, 13], can: [36, 12], ellipse: [10, 10], arrow: [12, 14], brace: [5, 30], text: [36, 5], path: [22, 18] };
  const esc_ = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const now = () => Math.floor(Date.now() / 1000);
  const n_ = x => +x.toFixed(3), uid = () => crypto.randomUUID().slice(0, 8), copy = x => JSON.parse(JSON.stringify(x));

  // ---- Formulas become outlines, so they look the same everywhere.
  const maths = new Map();
  let jax = null;
  const load_math = () => jax ||= new Promise((ok, no) => {
    // Colors, struck out parts, bold signs and chemistry come from files of their own. Loaded late, they would be a mistake in the formula.
    window.MathJax = { loader: { load: ['[tex]/color', '[tex]/cancel', '[tex]/boldsymbol', '[tex]/mhchem', '[tex]/mathtools', '[tex]/braket', '[tex]/upgreek'] }, tex: { packages: { '[+]': ['color', 'cancel', 'boldsymbol', 'mhchem', 'mathtools', 'braket', 'upgreek'] } }, startup: { typeset: false }, svg: { fontCache: 'none' }, options: { enableMenu: false, enableAssistiveMml: false } };
    const s = document.createElement('script');
    s.src = 'math/tex-svg.js';
    s.onload = () => window.MathJax.startup.promise.then(ok, no);
    s.onerror = () => no(new Error('The formulas could not be loaded.'));
    document.head.append(s);
  });
  function math(tex) {
    if (maths.has(tex)) return maths.get(tex);
    if (!window.MathJax?.tex2svg) return null;
    let got = { bad: true };
    try {
      const s = window.MathJax.tex2svg(tex.replace(/(color)\[HTML\]\{([\da-f]{6})\}/gi, '$1{#$2}'), { display: false }).querySelector('svg');
      if (!s.querySelector('[data-mml-node="merror"]')) {
        const [, y, w, h] = s.getAttribute('viewBox').split(' ').map(Number);
        got = { w: w / 1000, up: -y / 1000, down: (h + y) / 1000, body: [...s.childNodes].map(c => new XMLSerializer().serializeToString(c)).join('').replace(/ (xmlns(:\w+)?|data-[\w-]+|aria-[\w-]+|role|focusable)="[^"]*"/g, '') };
      }
    } catch {}
    maths.set(tex, got);
    return got;
  }
  const has_math = d => /\$[^$\n]+\$/.test(JSON.stringify(d.items));

  // ---- Words: paragraphs of runs { t, b, i, v, c }. v is 1 for raised and -1 for lowered letters.
  const pen = document.createElement('canvas').getContext('2d'), wide = new Map();
  function width(t, b, i) {
    const k = `${b ? 1 : 0}${i ? 1 : 0}${t}`;
    if (!wide.has(k)) { pen.font = `${i ? 'italic ' : ''}${b ? 'bold ' : ''}100px Arial, Helvetica, "PingFang SC", "Microsoft YaHei", sans-serif`; wide.set(k, pen.measureText(t).width / 100); }
    return wide.get(k);
  }
  const plain = p => (p || []).map(r => r.map(x => x.t).join('')).join('\n');
  const CJK = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/;
  // Letters that Arial does not have stand alone, so that the PDF keeps Arial for all others.
  const FAR = /([^\u0000-\u024F\u02C6-\u02DD\u0370-\u03FF\u0400-\u045F\u1E00-\u1EFF\u2010-\u203A\u20AC\u2122\u2190-\u2195\u2202-\u221E\u2248\u2260-\u2265]+)/;
  // Breaks the words into lines. Everything is in millimetres.
  // Marks of a list. Each is a letter in the text, and is drawn so that it does not depend on a font.
  const MARK = /^([•✓☐]) /, marked = p => MARK.exec(p?.[0]?.t || '')?.[1], SIGN = { '✓': 'M.08 -.3L.3 -.08L.7 -.64', '☐': 'M.08 -.66H.68V-.06H.08Z' };
  const mark_ = (r, m) => { const t = (r[0]?.t || '').replace(MARK, ''), x = [{ ...(r[0] || {}), t: (m ? m + ' ' : '') + t }, ...r.slice(1)]; return x[0].t ? x : x.slice(1); };
  function flow(paras, room, size, bold, lead = 1) {
    const lines = [];
    for (const runs of paras) {
      const bullet = marked(runs), hang = bullet === '•' ? width('• ', 0, 0) * size : bullet ? 1.02 * size : 0;
      // Chunks that must not be broken: pieces without a space between them.
      const chunks = [];
      let last = null;
      runs.forEach((r, n) => {
        const b = !!(r.b || bold), s = r.v ? size * .75 : size;
        for (const part of (bullet && !n ? r.t.slice(2) : r.t).split(/(\$[^$\n]+\$)/)) {
          if (!part) continue;
          const m = /^\$[^$\n]+\$$/.test(part) ? math(part.slice(1, -1)) : null;
          if (m && !m.bad) { const o = { m, b, s, w: m.w * s, r }; if (last) last.push(o); else chunks.push(last = [o]); continue; }
          for (const w of part.split(/(\s+)/)) {
            if (!w) continue;
            if (/^\s+$/.test(w)) { chunks.push(Object.assign([{ t: w.replace(/\s/g, ' '), b, i: r.i, s, r, w: width(' ', b, r.i) * w.length * s }], { gap: true })); last = null; continue; }
            for (const t of w.split(/([\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF])/)) {
              if (!t) continue;
              const o = { t, b, i: r.i, s, r, w: width(t, b, r.i) * s };
              if (CJK.test(t)) { chunks.push([o]); last = null; } else if (last) last.push(o); else chunks.push(last = [o]);
            }
          }
        }
      });
      let line = [], at = 0;
      const end = () => { while (line.length && line.at(-1).t === ' '.repeat(line.at(-1).t?.length || 0) && line.at(-1).t) at -= line.pop().w; lines.push({ segs: line, w: at + hang, hang, bullet: bullet && !lines.some(l => l.of === runs) && size, mark: bullet, of: runs }); line = []; at = 0; };
      for (const c of chunks) {
        const w = c.reduce((n, o) => n + o.w, 0);
        if (c.gap && !line.length) continue;
        if (!c.gap && line.length && at + w > room - hang + .01) end();
        line.push(...c); at += w;
      }
      end();
    }
    let y = 0;
    for (const l of lines) {
      const ms = l.segs.filter(o => o.m), up = Math.max(.93 * size, ...ms.map(o => o.m.up * o.s + .06 * size)), down = Math.max(.27 * size, ...ms.map(o => o.m.down * o.s + .06 * size));
      if (l !== lines[0]) y += (up + down) * (lead - 1);
      l.y = y + up; y += up + down;
    }
    return { lines, h: y, w: Math.max(0, ...lines.map(l => l.w)) };
  }
  function words(f, x, y, room, align, ink) {
    let out = '';
    for (const l of f.lines) {
      const free = room - l.w;
      let at = x + (align === 'left' ? 0 : align === 'right' ? free : free / 2);
      const by = y + l.y, say_ = (t, x, dy, s, o) => {
        for (const p of t.split(FAR)) { if (!p) continue; out += `<text x="${n_(x)}" y="${n_(by + dy)}" font-size="${n_(s)}"${FAR.test(p) ? ` font-family="'Hiragino Sans GB','Microsoft YaHei',Arial"` : ''}${o.b ? ' font-weight="bold"' : ''}${o.i ? ' font-style="italic"' : ''} fill="${o.r?.c || ink}" xml:space="preserve">${esc_(p)}</text>`; x += width(p, o.b, o.i) * s; }
      };
      if (l.bullet) if (l.mark === '•') say_('•', at, 0, l.bullet, { r: l.of[0] }); else out += `<path transform="translate(${n_(at)} ${n_(by)}) scale(${n_(l.bullet)})" d="${SIGN[l.mark]}" fill="none" stroke="${l.of[0].c || ink}" stroke-width="${l.mark === '✓' ? .1 : .06}" stroke-linecap="round" stroke-linejoin="round"/>`;
      at += l.hang;
      for (let i = 0; i < l.segs.length; i++) {
        const o = l.segs[i];
        if (o.m) { out += `<svg x="${n_(at)}" y="${n_(by - o.m.up * o.s)}" width="${n_(o.w)}" height="${n_((o.m.up + o.m.down) * o.s)}" viewBox="0 ${n_(-o.m.up * 1000)} ${n_(o.m.w * 1000)} ${n_((o.m.up + o.m.down) * 1000)}" overflow="visible">${(o.b ? o.m.body.replace('stroke-width="0"', 'stroke-width="34" stroke-linejoin="round"') : o.m.body).replaceAll('currentColor', o.r.c || ink)}</svg>`; at += o.w; continue; }
        let t = o.t, w = o.w;
        while (l.segs[i + 1] && !l.segs[i + 1].m && l.segs[i + 1].r === o.r) { t += l.segs[++i].t; w += l.segs[i].w; }
        say_(t, at, o.r.v ? (o.r.v > 0 ? -.33 : .16) * o.s / .75 : 0, o.s, o);
        at += w;
      }
    }
    return out;
  }

  // ---- Shapes
  const deep = o => o.t === 'cube' ? o.deep !== undefined ? Math.min(o.deep, Math.min(o.w, o.h) * .8) : Math.min(4, Math.min(o.w, o.h) * .25) : 0;
  const cap = o => Math.min(3, (o.dir ? o.h : o.w) * .1, (o.dir ? o.w : o.h) * .25);
  const look = (d, o, k) => o[k] || d.styles[o.role]?.[k] || ROLES[o.role][1][k];
  const size_ = (d, o) => (o.size || d.size) * PT;
  // How clear a filling or a picture is, in percent.
  const clear = (o, k) => o.fade ? ` ${k}="${n_(1 - o.fade / 100)}"` : '';
  // A point of the page, as it was before the shape was set at an angle, or after.
  function spun(o, x, y, back) {
    if (!o.turn) return [x, y];
    const a = (back ? -o.turn : o.turn) * Math.PI / 180, cx = o.x + o.w / 2, cy = o.y + o.h / 2, [u, v] = [x - cx, y - cy];
    return [cx + u * Math.cos(a) - v * Math.sin(a), cy + u * Math.sin(a) + v * Math.cos(a)];
  }
  const tilt = (o, s) => o.turn ? `<g transform="rotate(${n_(o.turn)} ${n_(o.x + o.w / 2)} ${n_(o.y + o.h / 2)})">${s}</g>` : s;
  // The ends of an open path: the last point, and the one the line comes from.
  function tips(o) {
    const at = (c, i) => [o.x + c.at(i * 2 - 1 + (i > 0 ? 0 : 1)) * o.w, o.y + c.at(i * 2 + (i > 0 ? 0 : 1)) * o.h], P = o.path.filter(c => c.length > 2), last = P.at(-1), one = P[1], end = c => [o.x + c.at(-2) * o.w, o.y + c.at(-1) * o.h];
    return P.length < 2 ? null : [[end(P[0]), at(one, 1)], [end(last), last.length > 3 ? [o.x + last.at(-4) * o.w, o.y + last.at(-3) * o.h] : end(P.at(-2))]];
  }
  function head(x, y, from, len, c) {
    const n = Math.hypot(x - from[0], y - from[1]) || 1, u = [(x - from[0]) / n, (y - from[1]) / n];
    return `<path d="M${n_(x)} ${n_(y)}L${n_(x - u[0] * len - u[1] * len * .38)} ${n_(y - u[1] * len + u[0] * len * .38)}L${n_(x - u[0] * len + u[1] * len * .38)} ${n_(y - u[1] * len - u[0] * len * .38)}Z" fill="${c}"/>`;
  }
  // A big arrow, drawn to the right in a box of a by b: straight, in a curve, or around a corner. span is the width of its head in mm,
  // wide the width of its body and tip the length of its head, both as parts of the span. dot is where the body is made wider, and way points out of it.
  const long_ = o => (o.dir || 0) % 2 ? [o.h, o.w] : [o.w, o.h];
  // Where the heads are: at the start, at the end. A path that is open has none of its own.
  const heads_ = o => [!!o.ha, o.t === 'path' ? !!o.hb : o.hb !== false];
  function sizes_(o) {
    const [a, b] = long_(o), [A, B] = heads_(o), two = A && B, span = o.bow ? Math.min(o.span || b * .5, b * .9, a * .9, ...(A && o.bow === 'corner' ? [Math.min(a, b) * .7] : [])) : b;
    return { a, b, span, wide: span * (o.wide ?? .5), tip: Math.min(span * (o.tip ?? .5), a * (two ? .45 : o.bow ? .5 : o.tip ? 1 : .6), ...(A && o.bow === 'corner' ? [b * .5] : [])) };
  }
  function arrow_(o) {
    const { a, b, span, wide, tip } = sizes_(o), e = wide / 2, [A, B] = heads_(o), s = span / 2, tA = A ? tip : 0, tB = B ? tip : 0;
    if (o.bow === 'corner') {
      const x = A ? s : e, y = B ? s : e, most = Math.max(0, Math.min(b - tA - y - e, a - tB - x - e)), n = Math.min(most, o.round ?? Math.min(wide, most) * .6), ring = (r, back) => { const l = Array.from({ length: 49 }, (_, i) => { const t = i / 48 * Math.PI / 2; return [x + e + n - r * Math.cos(t), y + e + n - r * Math.sin(t)]; }); return back ? l.reverse() : l; };
      return { pts: [[x - e, b - tA], ...ring(n + wide), [a - tB, y - e], ...(B ? [[a - tB, 0], [a, y], [a - tB, span]] : []), [a - tB, y + e], ...ring(n, true), [x + e, b - tA], ...(A ? [[span, b - tA], [x, b], [0, b - tA]] : [])], dot: [x + e, (b - tA + y + e + n) / 2], way: [1, 0], both: !A, round: n, most, turn_: [x + e + n, y + e] };
    }
    if (o.bow) {
      // The middle line is part of a circle, or half an ellipse when the box is high. It is made longer and higher until the arrow fills the box.
      let c = Math.max(1, a - span), h = Math.max(.5, b - s - e), got;
      const draw = () => {
        const r = h < c / 2 ? (c * c / 4 + h * h) / (2 * h) : 0, half = r ? Math.asin(Math.min(1, c / 2 / r)) : Math.PI / 2, N = 72;
        const mid = Array.from({ length: N + 1 }, (_, i) => { const t = -half + 2 * half * i / N; return r ? [r * Math.sin(t), -r * Math.cos(t)] : [c / 2 * Math.sin(t), -h * Math.cos(t)]; });
        const far = (i, p) => Math.hypot(mid[i][0] - p[0], mid[i][1] - p[1]) < tip, end = mid.at(-1), start = mid[0]; let k = N, j = 0; if (B) while (k > 1 && far(k, end)) k--; if (A) while (j < k - 1 && far(j, start)) j++;
        const out = (i, n) => { const p = mid[Math.max(0, i - 1)], q = mid[Math.min(N, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [mid[i][0] + (q[1] - p[1]) / l * n, mid[i][1] - (q[0] - p[0]) / l * n]; };
        // A head stands square to the line from its foot to its point.
        const foot = (i, to, g) => { const f = mid[i], l = Math.hypot(to[0] - f[0], to[1] - f[1]) || 1; return n => [f[0] + g * (to[1] - f[1]) / l * n, f[1] - g * (to[0] - f[0]) / l * n]; }, at = foot(k, end, 1), by = foot(j, start, -1);
        const run = Array.from({ length: (B ? k : N + 1) - (A ? j + 1 : 0) }, (_, i) => i + (A ? j + 1 : 0)), m = Math.max(j + 1, Math.min(k - 1, N / 2));
        return { pts: [...(A ? [by(e)] : []), ...run.map(i => out(i, e)), ...(B ? [at(e), at(s), end, at(-s), at(-e)] : []), ...run.reverse().map(i => out(i, -e)), ...(A ? [by(-e), by(-s), start, by(s)] : [])], dot: out(m, e), to: out(m, e + 1) };
      };
      for (let i = 0; i < 12; i++) { got = draw(); const x = got.pts.map(p => p[0]), y = got.pts.map(p => p[1]); got.box = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; c = Math.max(1, c + a - got.box[2] + got.box[0]); h = Math.max(.5, h + b - got.box[3] + got.box[1]); }
      const [x0, y0, x1, y1] = got.box, fit = ([x, y]) => [(x - x0) * a / (x1 - x0), (y - y0) * b / (y1 - y0)], [d, f] = [fit(got.dot), fit(got.to)], n = Math.hypot(f[0] - d[0], f[1] - d[1]) || 1;
      return { pts: got.pts.map(fit), dot: d, way: [(f[0] - d[0]) / n, (f[1] - d[1]) / n] };
    }
    return { pts: [[tA, s - e], [a - tB, s - e], ...(B ? [[a - tB, 0], [a, s], [a - tB, b]] : []), [a - tB, s + e], [tA, s + e], ...(A ? [[tA, b], [0, s], [tA, 0]] : [])], dot: [B ? a - tB : A ? tA : a / 2, s - e], way: [0, -1], along: B ? 1 : A ? -1 : 0 };
  }
  // A new form keeps the widths, and the box grows or shrinks with it.
  function bow_(o, to) {
    if ((o.bow || '') === to) return;
    const { a, b, span } = sizes_(o), high = to === 'curve' ? Math.max(o.bow ? b : 0, span + a * .25) : to ? Math.max(o.bow ? b : 0, span + a * .35) : span, k = (o.dir || 0) % 2 ? 'w' : 'h', x = k === 'w' ? 'x' : 'y';
    o[x] += (o[k] - high) / 2; o[k] = high;
    if (to) { o.bow = to; o.span = +Math.min(span, high * .9, a * .9).toFixed(2); } else { delete o.bow; delete o.span; delete o.round; }
  }
  // How much it bends: the radius of the corner, or how high the curve goes. Its ends stay where they are.
  function bend_(o, v) {
    if (o.bow === 'corner') o.round = +Math.min(v, arrow_(o).most).toFixed(2);
    else if (o.bow) { const k = o.dir || 0, [s, x, f] = k % 2 ? ['w', 'x', 'fx'] : ['h', 'y', 'fy'], to = Math.max(sizes_(o).span * .6, v), far = (k === 0 || k === 3) !== !!o[f]; if (far) o[x] += o[s] - to; o[s] = to; }
  }
  function shape(o) {
    // A path is kept in parts of its box: M, L and C with points from 0 to 1, and Z.
    if (o.t === 'path') return [[o.open ? 'l' : 'b', o.path.map(c => c[0] + c.slice(1).map((v, i) => n_(i % 2 ? o.y + v * o.h : o.x + v * o.w)).join(' ')).join('')]];
    const { x, y, w, h } = o, d = deep(o), p = (...a) => a.map(v => typeof v === 'number' ? n_(v) : v).join(' ');
    if (o.t === 'rect' && !o.r) return [['b', `M${p(x, y)}H${n_(x + w)}V${n_(y + h)}H${n_(x)}Z`]];
    if (o.t === 'round' || o.t === 'rect') { const r = corner(o); if (!r) return shape({ ...o, t: 'rect', r: 0 }); return [['b', `M${p(x + r, y)}H${n_(x + w - r)}A${p(r, r, 0, 0, 1, x + w, y + r)}V${n_(y + h - r)}A${p(r, r, 0, 0, 1, x + w - r, y + h)}H${n_(x + r)}A${p(r, r, 0, 0, 1, x, y + h - r)}V${n_(y + r)}A${p(r, r, 0, 0, 1, x + r, y)}Z`]]; }
    if (o.t === 'cube') return [['b', `M${p(x, y + d)}L${p(x + d, y)}H${n_(x + w)}V${n_(y + h - d)}L${p(x + w - d, y + h)}H${n_(x)}Z`], ['l', `M${p(x, y + d)}H${n_(x + w - d)}V${n_(y + h)}M${p(x + w - d, y + d)}L${p(x + w, y)}`]];
    if (o.t === 'ellipse') return [['b', `M${p(x, y + h / 2)}A${p(w / 2, h / 2, 0, 1, 1, x + w, y + h / 2)}A${p(w / 2, h / 2, 0, 1, 1, x, y + h / 2)}Z`]];
    if (o.t === 'can') {
      const c = cap(o);
      return o.dir ? [['b', `M${p(x, y + c)}A${p(w / 2, c, 0, 0, 1, x + w, y + c)}V${n_(y + h - c)}A${p(w / 2, c, 0, 0, 1, x, y + h - c)}Z`], ['l', `M${p(x, y + c)}A${p(w / 2, c, 0, 0, 0, x + w, y + c)}`]]
        : [['b', `M${p(x + c, y)}H${n_(x + w - c)}A${p(c, h / 2, 0, 0, 1, x + w - c, y + h)}H${n_(x + c)}A${p(c, h / 2, 0, 0, 1, x + c, y)}Z`], ['l', `M${p(x + w - c, y)}A${p(c, h / 2, 0, 0, 0, x + w - c, y + h)}`]];
    }
    // The others are drawn to the right and then turned.
    const k = o.dir || 0, [a, b] = k % 2 ? [h, w] : [w, h], at = (u, v) => { const [s, t] = [[u, v], [w - v, u], [w - u, h - v], [v, h - u]][k]; return p(x + s, y + t); };
    if (o.t === 'arrow') return [['b', `M${arrow_(o).pts.map(q => at(...q)).join('L')}Z`]];
    if (o.t === 'brace') { const r = Math.min(a / 2, b / 6), m = a / 2; return [['l', `M${at(0, 0)}Q${at(m, 0)} ${at(m, r)}L${at(m, b / 2 - r)}Q${at(m, b / 2)} ${at(a, b / 2)}Q${at(m, b / 2)} ${at(m, b / 2 + r)}L${at(m, b - r)}Q${at(m, b)} ${at(0, b)}`]]; }
    return [];
  }
  // How round the corners of a box are, in mm.
  const corner = o => o.r !== undefined ? Math.min(o.r, o.w / 2, o.h / 2) : o.t === 'round' ? Math.min(3, o.w / 4, o.h / 4) : 0, boxy = o => o.t === 'rect' || o.t === 'round';
  // Where the words of a shape stand: on the front of a cube, beside the end of a cylinder.
  function inside(o) {
    const pad = Math.min(1, o.w * .06, o.h * .1), d = deep(o), c = o.t === 'can' ? cap(o) : 0;
    let [x, y, w, h] = [o.x, o.y, o.w, o.h];
    if (d) { y += d; w -= d; h -= d; }
    if (c) { if (o.dir) { y += 2 * c; h -= 2.6 * c; } else { x += c * .5; w -= 2.7 * c; } }
    if (boxy(o) && corner(o) > 3) { const e = Math.min((corner(o) - 3) * .3, w / 6); x += e; w -= 2 * e; }
    if (o.t === 'ellipse') { x += w * .12; w *= .76; y += h * .12; h *= .76; }
    if (o.fx) x = 2 * o.x + o.w - x - w;
    if (o.fy) y = 2 * o.y + o.h - y - h;
    if (o.t === 'text') return { x, y, w, h };
    return { x: x + pad, y: y + pad, w: Math.max(1, w - 2 * pad), h: Math.max(1, h - 2 * pad) };
  }
  function lettering(d, o) {
    if (!plain(o.p).trim()) return null;
    const r = inside(o), side = !!o.up, room = side ? r.h : r.w, f = flow(o.p, room, size_(d, o), o.bold, o.lead);
    return { r, f, room, tall: side ? r.w : r.h, side };
  }
  function lettered(d, o) {
    const l = lettering(d, o);
    if (!l) return '';
    const { r, f, room, tall, side } = l, top = o.va === 'top' || o.t === 'text' && !side ? 0 : (tall - f.h) / (o.va === 'bottom' ? 1 : 2), ink = look(d, o, 'ink'), align = o.align || (o.t === 'text' ? 'left' : 'center');
    if (!side) return words(f, r.x, r.y + top, room, align, ink);
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    return `<g transform="translate(${n_(cx)} ${n_(cy)}) rotate(${o.up > 0 ? 90 : -90})">${words(f, -room / 2, -tall / 2 + top, room, align, ink)}</g>`;
  }
  const DASH = { dash: [3.2, 2.4], dot: [1, 1.6], mix: [4, 1.8, 1, 1.8] };
  const dashes = (o, w) => o.dash ? ` stroke-dasharray="${(DASH[o.dash] || DASH.dash).map(x => n_(w * x)).join(' ')}"` : '';
  function drawn(d, o, bare) {
    if (o.t === 'line') return lined(d, o, bare);
    return tilt(o, upright(d, o, bare));
  }
  // Flipped: the drawing is seen in a mirror, its words are not.
  const mirror = (o, s) => o.fx || o.fy ? `<g transform="translate(${n_(o.fx ? 2 * o.x + o.w : 0)} ${n_(o.fy ? 2 * o.y + o.h : 0)}) scale(${o.fx ? -1 : 1} ${o.fy ? -1 : 1})">${s}</g>` : s;
  // A filling that goes from one color to another. Its two ends are places in the box of the shape, or its middle and a point of the rim.
  function dye(o) {
    const { s, p, round } = o.grad, [x1, y1, x2, y2] = p.map((v, i) => i % 2 ? o.y + v * o.h : o.x + v * o.w), stops = s.map(([at, c, a]) => `<stop offset="${n_(at)}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('');
    return `<defs>${round ? `<radialGradient id="g-${o.id}" gradientUnits="userSpaceOnUse" cx="${n_(x1)}" cy="${n_(y1)}" r="${n_(Math.hypot(x2 - x1, y2 - y1))}">${stops}</radialGradient>` : `<linearGradient id="g-${o.id}" gradientUnits="userSpaceOnUse" x1="${n_(x1)}" y1="${n_(y1)}" x2="${n_(x2)}" y2="${n_(y2)}">${stops}</linearGradient>`}</defs>`;
  }
  // The top of a body in a lighter tone, and its side in a darker one.
  function sides(o) {
    const { x, y, w, h } = o, d = deep(o), k = 1 - (o.fade || 0) / 100, P = (c, a, p) => `<path d="${p}" fill="${c}" fill-opacity="${n_(a * k)}"/>`;
    if (o.t === 'cube') return P('#FFFFFF', .2, `M${n_(x)} ${n_(y + d)}L${n_(x + d)} ${n_(y)}H${n_(x + w)}L${n_(x + w - d)} ${n_(y + d)}Z`) + P('#000000', .2, `M${n_(x + w - d)} ${n_(y + d)}L${n_(x + w)} ${n_(y)}V${n_(y + h - d)}L${n_(x + w - d)} ${n_(y + h)}Z`);
    if (o.t !== 'can') return '';
    const c = cap(o), [u, v, a, b] = o.dir ? [x + w / 2, y + c, w / 2, c] : [x + w - c, y + h / 2, c, h / 2];
    return P('#FFFFFF', .4, `M${n_(u - a)} ${n_(v)}A${n_(a)} ${n_(b)} 0 1 1 ${n_(u + a)} ${n_(v)}A${n_(a)} ${n_(b)} 0 1 1 ${n_(u - a)} ${n_(v)}Z`);
  }
  // A change of color across a shape, in one of eight ways or from the middle.
  const grad_ = (o, a, b, way) => { const s = [[0, a], [1, b]]; if (way === 'round') return { s, p: [.5, .5, 1, 1], round: true }; const t = way * Math.PI / 180, x = Math.cos(t), y = Math.sin(t), l = (Math.abs(x) + Math.abs(y)) / 2; return { s, p: [.5 - l * x, .5 - l * y, .5 + l * x, .5 + l * y].map(v => +v.toFixed(4)) }; };
  function upright(d, o, bare) {
    if (o.t === 'image') return mirror(o, `<image x="${n_(o.x)}" y="${n_(o.y)}" width="${n_(o.w)}" height="${n_(o.h)}" preserveAspectRatio="none"${clear(o, 'opacity')} href="${o.src}"/>`);
    const fill = look(d, o, 'fill'), line = look(d, o, 'line'), w = (o.lw || d.lw) * PT, full = o.grad && fill !== 'none' ? `url(#g-${o.id})` : fill, body = k => `fill="${k === 'b' ? full : 'none'}"${k === 'b' && fill !== 'none' ? clear(o, 'fill-opacity') : ''}`;
    const edge = line === 'none' ? '' : ` stroke="${line}" stroke-width="${n_(w)}" stroke-linejoin="round"${dashes(o, w)}`, S = shape(o), dark = o.shade && fill !== 'none' ? sides(o) : '';
    return mirror(o, (full === fill ? '' : dye(o)) + (dark ? `<path d="${S[0][1]}" ${body('b')}/>${dark}` : '') + S.map(([k, p]) => `<path d="${p}" ${dark ? 'fill="none"' : body(k)}${edge}/>`).join('') + (o.open && (o.ha || o.hb) && line !== 'none' ? (t => t ? t.map(([p, q], i) => (i ? o.hb : o.ha) ? head(...p, q, Math.max(1.7, w * 4.2), line) : '').join('') : '')(tips(o)) : '')) + (bare ? '' : lettered(d, o));
  }

  // ---- Lines. An end is a place { x, y }, or a shape { id, s } with a side, or without one: then the nearer side is taken.
  const DIR = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
  const heart = o => { const c = deep(o); return [o.x + (o.w - (o.fx ? -c : c)) / 2, o.y + (o.h + (o.fy ? -c : c)) / 2]; };
  // The sides of a shape at an angle look another way on the page.
  const quarter = o => ((Math.round((o.turn || 0) / 90) % 4) + 4) % 4, round_ = 'nesw', faced = (s, q) => round_[(round_.indexOf(s) + q + 4) % 4];
  function port(o, s) {
    const [cx, cy] = heart(o);
    return spun(o, ...{ n: [cx, o.y], s: [cx, o.y + o.h], w: [o.x, cy], e: [o.x + o.w, cy] }[s]);
  }
  function ends(d, l) {
    const A = l.a.id && d.items.find(o => o.id === l.a.id), B = l.b.id && d.items.find(o => o.id === l.b.id);
    const box = (o, e) => o ? o.turn ? bounds(d, o) : o : { x: e.x, y: e.y, w: 0, h: 0 }, a = box(A, l.a), b = box(B, l.b);
    const down = Math.max(b.y - a.y - a.h, a.y - b.y - b.h), over = Math.max(b.x - a.x - a.w, a.x - b.x - b.w), up = down >= over;
    const [ax, ay] = A ? spun(A, ...heart(A)) : [l.a.x, l.a.y], [bx, by] = B ? spun(B, ...heart(B)) : [l.b.x, l.b.y];
    const qa = A ? quarter(A) : 0, qb = B ? quarter(B) : 0;
    const sa = l.a.s && faced(l.a.s, qa) || (up ? by >= ay ? 's' : 'n' : bx >= ax ? 'e' : 'w'), sb = l.b.s && faced(l.b.s, qb) || (up ? by >= ay ? 'n' : 's' : bx >= ax ? 'w' : 'e');
    // An end can hold on beside the middle of a side: k says how far, in millimetres.
    const grip = (o, s, k) => { const p = port(o, s), i = s === 'n' || s === 's' ? 0 : 1; if (k && !o.turn) p[i] = Math.max(i ? o.y : o.x, Math.min(i ? o.y + o.h : o.x + o.w, p[i] + k)); return p; };
    return { p: A ? grip(A, faced(sa, -qa), l.a.k) : [l.a.x, l.a.y], q: B ? grip(B, faced(sb, -qb), l.b.k) : [l.b.x, l.b.y], sa, sb };
  }
  function route(d, l) {
    const { p, q, sa, sb } = ends(d, l), G = 4, m = l.m || 0, V = s => s === 'n' || s === 's';
    if (l.kind === 'straight') return { pts: [p, q] };
    let pts, hold = null;
    if (V(sa) === V(sb)) {
      const v = V(sa), i = v ? 1 : 0, j = 1 - i, sg = DIR[sa][i], sh = DIR[sb][i], P = (a, c) => v ? [c, a] : [a, c];
      if (sg !== sh && (q[i] - p[i]) * sg > .5) {
        const lo = Math.min(p[i], q[i]) + .3, hi = Math.max(p[i], q[i]) - .3, k = Math.max(lo, Math.min(hi, (p[i] + q[i]) / 2 + m));
        pts = Math.abs(p[j] - q[j]) < .05 ? [p, q] : [p, P(k, p[j]), P(k, q[j]), q];
        if (pts.length > 2) hold = [P(k, (p[j] + q[j]) / 2), i];
      } else if (sg !== sh) {
        const a = p[i] + sg * G, b = q[i] + sh * G, c = (p[j] + q[j]) / 2 + m;
        pts = [p, P(a, p[j]), P(a, c), P(b, c), P(b, q[j]), q];
        hold = [P((a + b) / 2, c), j];
      } else {
        const k = (sg > 0 ? Math.max(p[i], q[i]) + G : Math.min(p[i], q[i]) - G) + m;
        pts = [p, P(k, p[j]), P(k, q[j]), q];
        hold = [P(k, (p[j] + q[j]) / 2), i];
      }
    } else {
      const v = V(sa), c = v ? [p[0], q[1]] : [q[0], p[1]], a = DIR[sa], b = DIR[sb];
      if ((c[0] - p[0]) * a[0] + (c[1] - p[1]) * a[1] > 0 && (c[0] - q[0]) * b[0] + (c[1] - q[1]) * b[1] > 0) pts = [p, c, q];
      else { const e = [p[0] + a[0] * G, p[1] + a[1] * G], f = [q[0] + b[0] * G, q[1] + b[1] * G]; pts = v ? [p, e, [f[0], e[1]], [f[0], q[1]], q] : [p, e, [e[0], f[1]], [q[0], f[1]], q]; }
    }
    return { pts: pts.filter((x, i) => !i || Math.hypot(x[0] - pts[i - 1][0], x[1] - pts[i - 1][1]) > .01), hold };
  }
  // The way of a line: straight parts, or for a curve one bend after the other with the corners as handles.
  const way_ = (l, P) => l.kind !== 'curve' || P.length < 3 ? `M${P.map(p => p.map(n_).join(' ')).join('L')}` : `M${P[0].map(n_).join(' ')}` + P.slice(1, -1).map((p, i, all) => { const q = i === all.length - 1 ? P.at(-1) : [(p[0] + all[i + 1][0]) / 2, (p[1] + all[i + 1][1]) / 2]; return `Q${p.map(n_).join(' ')} ${q.map(n_).join(' ')}`; }).join('');
  // The words of a line stand beside its longest part.
  function beside(d, l, pts) {
    let best = [0, 0], long = -1;
    for (let i = 1; i < pts.length; i++) { const n = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * (pts[i][0] === pts[i - 1][0] ? 1.5 : 1); if (n > long) { long = n; best = [i - 1, i]; } }
    const [a, b] = best.map(i => pts[i]), f = flow(l.p, 60, size_(d, l), l.bold, l.lead), flat = Math.abs(a[1] - b[1]) < Math.abs(a[0] - b[0]);
    const x = (a[0] + b[0]) / 2 + (flat ? -f.w / 2 : 1.4) + (l.lx || 0), y = (a[1] + b[1]) / 2 + (flat ? -f.h - .8 : -f.h / 2) + (l.ly || 0);
    return { f, x, y, w: f.w, h: f.h };
  }
  function lined(d, l, bare) {
    const { pts } = route(d, l), w = (l.lw || d.lw) * PT, c = look(d, l, 'line'), len = Math.max(1.7, w * 4.2);
    let heads = '';
    const line = pts.map(p => [...p]);
    for (const [on, i, k] of [[l.ha, 0, 1], [l.hb !== false, line.length - 1, line.length - 2]]) if (on && line.length > 1) {
      const [x, y] = pts[i], from = pts[k], n = Math.hypot(x - from[0], y - from[1]) || 1, u = [(x - from[0]) / n, (y - from[1]) / n], e = Math.min(len, n * .7);
      line[i] = [x - u[0] * e * .8, y - u[1] * e * .8];
      heads += `<path d="M${n_(x)} ${n_(y)}L${n_(x - u[0] * e - u[1] * e * .38)} ${n_(y - u[1] * e + u[0] * e * .38)}L${n_(x - u[0] * e + u[1] * e * .38)} ${n_(y - u[1] * e - u[0] * e * .38)}Z" fill="${c}"/>`;
    }
    let out = `<path d="${way_(l, line)}" fill="none" stroke="${c}" stroke-width="${n_(w)}" stroke-linejoin="round"${dashes(l, w)}/>${heads}`;
    if (!bare && plain(l.p).trim()) { const b = beside(d, l, pts); out += words(b.f, b.x, b.y, b.w, 'left', look(d, l, 'ink')); }
    return out;
  }
  function bounds(d, o) {
    if (o.t !== 'line') {
      if (!o.turn) return { x: o.x, y: o.y, w: o.w, h: o.h };
      const c = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => spun(o, o.x + u * o.w, o.y + v * o.h)), x = Math.min(...c.map(p => p[0])), y = Math.min(...c.map(p => p[1]));
      return { x, y, w: Math.max(...c.map(p => p[0])) - x, h: Math.max(...c.map(p => p[1])) - y };
    }
    const p = route(d, o).pts, xs = p.map(a => a[0]), ys = p.map(a => a[1]);
    if (plain(o.p).trim()) { const b = beside(d, o, p); xs.push(b.x, b.x + b.w); ys.push(b.y, b.y + b.h); }
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  // ---- The finished figure
  const svg = (d, white) => `<svg xmlns="${W3}" width="${n_(d.w)}mm" height="${n_(d.h)}mm" viewBox="0 0 ${n_(d.w)} ${n_(d.h)}"${white ? ' preserveAspectRatio="none"' : ''} font-family="Arial">${white ? '<rect width="100%" height="100%" fill="#fff"/>' : ''}${d.items.map(o => drawn(d, o)).join('')}</svg>`;
  const ready = async d => { if (has_math(d)) await load_math(); };
  // The resolution is written into the picture, so that Word and journals see its true size.
  function with_dpi(raw, dpi) {
    const c = new Uint8Array(21), v = new DataView(c.buffer), per = Math.round(dpi / .0254);
    v.setUint32(0, 9); c.set([112, 72, 89, 115], 4); v.setUint32(8, per); v.setUint32(12, per); c[16] = 1;
    let crc = -1;
    for (const b of c.subarray(4, 17)) { crc ^= b; for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xEDB88320 : crc >>> 1; }
    v.setUint32(17, ~crc >>> 0);
    const out = new Uint8Array(raw.length + 21);
    out.set(raw.subarray(0, 33)); out.set(c, 33); out.set(raw.subarray(33), 54);
    return out;
  }
  const b64 = raw => { let s = ''; for (let i = 0; i < raw.length; i += 32768) s += String.fromCharCode(...raw.subarray(i, i + 32768)); return btoa(s); };
  // Some shapes as one picture with nothing behind them, cut close to what is drawn: { src, x, y, w, h }.
  async function cutout(d, all) {
    await ready({ ...d, items: all });
    const b = all.map(o => bounds(d, o)), edge = 6, x = Math.min(...b.map(b => b.x)) - edge, y = Math.min(...b.map(b => b.y)) - edge, w = Math.max(...b.map(b => b.x + b.w)) + edge - x, h = Math.max(...b.map(b => b.y + b.h)) + edge - y;
    const u = URL.createObjectURL(new Blob([`<svg xmlns="${W3}" width="${n_(w)}mm" height="${n_(h)}mm" viewBox="${n_(x)} ${n_(y)} ${n_(w)} ${n_(h)}" preserveAspectRatio="none" font-family="Arial">${d.items.filter(o => all.includes(o)).map(o => drawn(d, o)).join('')}</svg>`], { type: 'image/svg+xml' })), i = new Image(), c = document.createElement('canvas');
    try {
      await new Promise((ok, no) => { i.onload = ok; i.onerror = () => no(new Error('The figure could not be drawn.')); i.src = u; });
      // Fine enough to be made larger later, and not too large for a canvas.
      const k = Math.min(600 / 25.4, 4000 / Math.max(w, h)), g = c.getContext('2d', { willReadFrequently: true });
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      const put = () => { g.clearRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); };
      put();
      if (all.some(o => o.t === 'image')) { await new Promise(r => setTimeout(r, 300)); put(); }
      const px = g.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height;
      let l = W, r = -1, top = H, foot = -1;
      for (let n = 3, yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++, n += 4) if (px[n]) { if (xx < l) l = xx; if (xx > r) r = xx; if (yy < top) top = yy; foot = yy; }
      if (r < 0) throw new Error('There is nothing to see in these shapes.');
      const o = document.createElement('canvas'); o.width = r - l + 1; o.height = foot - top + 1;
      o.getContext('2d').drawImage(c, -l, -top);
      return { src: o.toDataURL('image/png'), x: x + l / k, y: y + top / k, w: o.width / k, h: o.height / k };
    } finally { URL.revokeObjectURL(u); }
  }
  async function png(d, dpi) {
    await ready(d);
    const u = URL.createObjectURL(new Blob([svg(d, true)], { type: 'image/svg+xml' })), i = new Image(), c = document.createElement('canvas');
    try {
      await new Promise((ok, no) => { i.onload = ok; i.onerror = () => no(new Error('The figure could not be drawn.')); i.src = u; });
      c.width = Math.round(d.w / 25.4 * dpi); c.height = Math.round(d.h / 25.4 * dpi);
      // White to the last pixel: a clear edge shows as a gray line beside the figure.
      const x = c.getContext('2d'), put = () => x.drawImage(i, 0, 0, c.width, c.height);
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      put();
      // Some engines are late with pictures inside a drawing.
      if (d.items.some(o => o.t === 'image')) { await new Promise(r => setTimeout(r, 250)); put(); }
      const b = await new Promise(r => c.toBlob(r, 'image/png'));
      if (!b) throw new Error('The figure is too large for a picture of this resolution.');
      return b64(with_dpi(new Uint8Array(await b.arrayBuffer()), dpi));
    } finally { URL.revokeObjectURL(u); }
  }

  // ---- What a journal would send back
  function checks(d) {
    const out = [], kind = d.page?.split('-')[0], least = LEAST[kind], P = PAGES[d.page], some = (o, text) => out.push({ id: o?.id, text });
    const name = o => { const t = plain(o.p).replace(/\s+/g, ' ').trim(); return t ? `“${t.length > 24 ? t.slice(0, 23) + '…' : t}”` : o.t === 'line' ? 'A line' : 'A shape'; };
    if (P?.[3] && d.h > P[3] + .01) some(null, `The page is higher than ${P[3]} mm`);
    for (const o of d.items) {
      const pt = o.size || d.size, b = bounds(d, o);
      if (plain(o.p).trim()) {
        const s = o.p.flat().some(r => r.v) ? pt * .75 : pt;
        if (least && s < least[0] - .01) some(o, `${name(o)} has ${+s.toFixed(1)} pt. ${least[1]}`);
        if (o.t !== 'line' && o.t !== 'text') { const l = lettering(d, o); if (l && (l.f.h > l.tall + .3 || l.f.w > l.room + .3)) some(o, `${name(o)} does not fit its shape`); }
        for (const [, tex] of plain(o.p).matchAll(/\$([^$\n]+)\$/g)) if (math(tex)?.bad) some(o, `The formula ${tex} has a mistake`);
      }
      // An end may be loose on purpose. One that stops just beside a shape is not.
      if (o.t === 'line' && ['a', 'b'].some(k => !o[k].id && d.items.some(x => { if (x.t === 'line' || x.t === 'text' || x.open) return false; const q = bounds(d, x), [u, v] = [o[k].x, o[k].y], m = Math.hypot(Math.max(q.x - u, 0, u - q.x - q.w), Math.max(q.y - v, 0, v - q.y - q.h)); return m > .05 && m < 1.5; }))) some(o, `${name(o)} has a loose end`);
      if (b.x < -.1 || b.y < -.1 || b.x + b.w > d.w + .1 || b.y + b.h > d.h + .1) some(o, `${name(o)} runs over the page`);
    }
    return out;
  }

  // ---- The page where it is drawn
  let d = null, sel = new Set(), tool = 'pick', zoom = 1, past = [], ahead = [], dirty = false, timer = 0, writing = null, clip = [], guides = [], band = null, hover = null, from_paper = false, saving_ = Promise.resolve();
  const one = () => sel.size === 1 ? d.items.find(o => sel.has(o.id)) : null, chosen = () => d.items.filter(o => sel.has(o.id));
  const I = (p, f) => `<svg viewBox="0 0 20 20" width="20" height="20" fill="${f || 'none'}" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${p}</svg>`;
  const TOOLS = [
    ['pick', 'Select and move (V)', I('<path d="M5 3l10 6.5-4.6.9L8 15z" fill="currentColor"/>')], null,
    ['rect', 'Rectangle', I('<path d="M3 5h14v10H3z"/>')], ['round', 'Frame around a part', I('<rect x="3" y="4" width="14" height="12" rx="3"/>')],
    ['cube', 'Cube', I('<path d="M3 7l3-3h11v9l-3 3H3zM3 7h11v9M14 7l3-3"/>')], ['can', 'Cylinder', I('<path d="M5 5h10a2 5 0 0 1 0 10H5A2 5 0 0 1 5 5M15 5a2 5 0 0 0 0 10"/>')],
    ['ellipse', 'Circle', I('<circle cx="10" cy="10" r="6.5"/>')], ['arrow', 'Big arrow', I('<path d="M3 8h7V4.500l7 5.500-7 5.500V12H3z"/>')], ['brace', 'Brace', I('<path d="M7 3q3 0 3 2.500v2q0 2.500 3 2.500-3 0-3 2.500v2Q10 17 7 17"/>')], 'more', null,
    ['elbow', 'Line with corners (L)', I('<path d="M3 4h7v11h6M13 12l3 3-3 3"/>')], ['straight', 'Straight line', I('<path d="M4 16L16 4M10.500 4H16v5.500"/>')], ['curve', 'Curved line', I('<path d="M3 4q7 0 7 5.500T16 15M13 12l3 3-3 3"/>')], null,
    ['text', 'Text (T)', I('<path d="M4 5h12M10 5v11"/>')], ['formula', 'Formula', I('<path d="M3 11l2-1 2.500 5L11 4h6M11 9l5 6M16 9l-5 6"/>')], ['image', 'Picture', I('<path d="M3 4h14v12H3zM3 14l4-4 3 3 3-4 4 5"/>')],
  ];
  // Shapes that are drawn as a path, with the outlines of PowerPoint.
  const MORE_ = [['triangle', 'Triangle'], ['rtTriangle', 'Right triangle'], ['diamond', 'Diamond'], ['parallelogram', 'Parallelogram'], ['trapezoid', 'Trapezoid'], ['pentagon', 'Pentagon'], ['hexagon', 'Hexagon'], ['octagon', 'Octagon'], ['plus', 'Plus'], ['star5', 'Star'], ['chevron', 'Chevron'], ['homePlate', 'Arrow block'], ['swooshArrow', 'Swoosh arrow']];
  const path_ = (k, w, h) => FROMPPT.outline(k, w, h, {}).path, thumb_ = k => I(`<path transform="translate(3 4)" d="${path_(k, 14, 12).map(c => c[0] + c.slice(1).map((v, i) => +(v * (i % 2 ? 12 : 14)).toFixed(1)).join(' ')).join('')}"/>`);
  const box = document.createElement('section');
  box.id = 'fig'; box.hidden = true;
  box.innerHTML = `<header><button type="button" class="back" id="fg-back">Back</button><input id="fg-title" aria-label="Name of the figure" maxlength="120" autocomplete="off" spellcheck="false"><span class="grow"></span><span id="fg-saved" class="small saved_" role="status"></span><button type="button" class="soft drop" id="fg-export" aria-haspopup="menu">Export</button><button type="button" class="go" id="fg-put">Put in paper</button></header>
<div id="fg-bar" role="toolbar" aria-label="Drawing tools"><button type="button" id="fg-undo" title="Undo" aria-label="Undo">↶</button><button type="button" id="fg-redo" title="Redo" aria-label="Redo">↷</button><i></i>${TOOLS.map(t => t === 'more' ? `<button type="button" class="drop" id="fg-shapes" aria-haspopup="menu" title="More shapes" aria-label="More shapes">${I('<path d="M3 15.500L7 8l4 7.500zM10.500 7a3 3 0 1 1 6 0 3 3 0 0 1-6 0M13 12.500h4v4h-4z"/>')}</button>` : t ? `<button type="button" data-tool="${t[0]}" title="${t[1]}" aria-label="${t[1]}">${t[2]}</button>` : '<i></i>').join('')}<i></i><button type="button" class="drop" id="fg-align" aria-label="Align" title="Align" aria-haspopup="menu">${I('<path d="M3.500 3v14M6.500 5.500h10v3h-10zM6.500 11.500h6v3h-6z"/>')}<span>Align</span></button><button type="button" class="drop" id="fg-same" aria-label="Same size" aria-haspopup="menu" title="Give the others the size of the one you chose first">${I('<path d="M3.500 3.500h7v5h-7zM9.500 11.500h7v5h-7z"/>')}<span>Same size</span></button><button type="button" class="drop" id="fg-pose" aria-label="Rotate" aria-haspopup="menu" title="Rotate or flip what you chose">${I('<path d="M16 4v4h-4M15.700 8A6.300 6.300 0 1 0 16 12"/>')}<span>Rotate</span></button><button type="button" id="fg-group" aria-label="Group" title="Group">${I('<path d="M3 3h3M3 3v3M17 3h-3M17 3v3M3 17h3M3 17v-3M17 17h-3M17 17v-3M6 6h5v5H6zM9.500 13.500h4.500V9"/>')}<span>Group</span></button><button type="button" class="drop" id="fg-order" aria-label="Arrange" title="Arrange" aria-haspopup="menu">${I('<path d="M3.500 3.500h8v8h-8zM14 8.500h2.500v8h-8V14"/>')}<span>Arrange</span></button></div>
<div id="fg-body"><div id="fg-desk" tabindex="0" aria-label="Drawing"><div id="fg-page"></div></div><aside id="fg-side" aria-label="Look of the figure"></aside></div><footer><span id="fg-hint" class="small"></span><span class="grow"></span><button type="button" id="fg-less" aria-label="Smaller">−</button><button type="button" id="fg-zoom" title="Show in print size"></button><button type="button" id="fg-more" aria-label="Larger">+</button><button type="button" id="fg-fit">Fit</button></footer><span id="fg-spot" hidden></span><input type="file" id="fg-pick" accept="image/*" hidden>`;
  document.querySelector('main').append(box);
  const q = id => box.querySelector('#fg-' + id), desk = q('desk'), sheet = q('page'), scale = () => zoom * PX;

  // Pictures are large and do not change, so the steps of undo only name them.
  let pics_ = [];
  const state_ = () => JSON.stringify([d.items, d.styles, d.w, d.h, d.page, d.size, d.lw], (k, v) => { if (k !== 'src' || typeof v !== 'string' || v.length < 200) return v; let i = pics_.indexOf(v); if (i < 0) i = pics_.push(v) - 1; return '@' + i; });
  const again_ = s => JSON.parse(s, (k, v) => k === 'src' && typeof v === 'string' && v[0] === '@' ? pics_[+v.slice(1)] : v);
  function note_() { past.push(state_()); if (past.length > 200) past.shift(); ahead = []; }
  function changed() { dirty = true; d.changed = now(); d.rev = Date.now(); saved_(q('saved'), 'Saving…'); soon_(); paint(); side(); }
  // Saves in the next pause, and after five seconds also when there is none.
  let since_ = 0;
  function soon_() { since_ ||= Date.now(); clearTimeout(timer); timer = setTimeout(save, Math.max(0, Math.min(700, since_ + 5000 - Date.now()))); }
  const act = f => { note_(); f(); changed(); };
  function step(a, b) {
    if (writing) finish();
    if (!a.length) return;
    b.push(state_());
    [d.items, d.styles, d.w, d.h, d.page, d.size, d.lw] = again_(a.pop());
    sel = new Set([...sel].filter(id => d.items.some(o => o.id === id)));
    changed();
  }
  let stored = false, failed_ = '';
  function save() {
    clearTimeout(timer);
    if (!d || !dirty) return saving_;
    dirty = false; stored = true; since_ = 0; failed_ = '';
    const doc = copy(d);
    // Words that are still being written are saved as well.
    if (writing) { const o = doc.items.find(o => o.id === writing.o.id), { p, plain_, left } = written(writing.o, writing.e); if (o) { if (plain_) delete o.bold; if (left) o.align = 'left'; if (plain(p).trim()) o.p = p; else delete o.p; } }
    return saving_ = saving_.then(() => invoke('paper_save', { kind: 'drawings', doc })).then(() => { Papers.drew({ id: doc.id, title: doc.title, kind: 'figure', changed: doc.changed, folder: doc.folder, temp: doc.temp }); if (d?.id === doc.id) saved_(q('saved'), dirty ? 'Saving…' : 'Saved', now()); }, e => { if (d?.id === doc.id) { dirty = true; failed_ = String(e?.message || e); saved_(q('saved'), 'Not saved'); } say(`The figure could not be saved: ${e}`, true); });
  }

  let asked = 0;
  const paint = () => { if (!asked) asked = requestAnimationFrame(() => { asked = 0; if (d) render(); }); };
  function render() {
    const s = scale(), u = 1 / s, line = `stroke="#2F6FDE" stroke-width="${n_(1.2 * u)}"`;
    let top = '';
    const hot = d.items.map(o => {
      const hit = o.t === 'line' ? `<path d="${way_(o, route(d, o).pts)}" fill="none" stroke="transparent" stroke-width="${n_(12 * u)}"/>${plain(o.p).trim() ? (b => `<rect x="${n_(b.x)}" y="${n_(b.y)}" width="${n_(b.w)}" height="${n_(b.h)}" fill="transparent" data-label="1"/>`)(beside(d, o, route(d, o).pts)) : ''}`
        : look(d, o, 'fill') === 'none' && o.t !== 'text' && o.t !== 'image' || o.bow ? mirror(o, `<path d="${shape(o).map(x => x[1]).join('')}" fill="${o.bow ? 'transparent' : 'none'}" stroke="transparent" stroke-width="${n_(12 * u)}"/>`) : `<rect x="${n_(o.x)}" y="${n_(o.y)}" width="${n_(o.w)}" height="${n_(o.h)}" fill="transparent"/>`;
      return `<g data-id="${o.id}">${drawn(d, o, writing?.o.id === o.id)}${tilt(o, hit)}</g>`;
    }).join('');
    for (const o of chosen()) {
      const b = bounds(d, o);
      if (o.t === 'line') {
        const r = route(d, o), P = r.pts;
        top += `<path d="${way_(o, P)}" fill="none" ${line} opacity=".55"/>`;
        if (sel.size === 1) {
          for (const [k, p] of [['a', P[0]], ['b', P.at(-1)]]) top += `<circle data-end="${k}" cx="${n_(p[0])}" cy="${n_(p[1])}" r="${n_(4.5 * u)}" fill="${o[k].id ? '#2F6FDE' : '#fff'}" fill-opacity="${o[k].id ? .3 : 1}" ${line}/>`;
          // The squares move a part of the line beside itself.
          const H = (p, q, x) => top += `<rect ${x} x="${n_((p[0] + q[0]) / 2 - 4 * u)}" y="${n_((p[1] + q[1]) / 2 - 4 * u)}" width="${n_(8 * u)}" height="${n_(8 * u)}" rx="${n_(2 * u)}" fill="#fff" ${line}/>`;
          if (o.kind !== 'straight' && P.length > 2) for (const [k, p, q] of [['a', P[0], P[1]], ['b', P.at(-1), P.at(-2)]]) { const on = d.items.find(i => i.id === o[k].id); if ((!on || edged(on)) && Math.hypot(p[0] - q[0], p[1] - q[1]) * s > 26) H(p, q, `data-slide="${k}" data-way="${Math.abs(p[0] - q[0]) < .01 ? 0 : 1}"`); }
          if (r.hold) top += `<rect data-hold="${r.hold[1]}" x="${n_(r.hold[0][0] - 4 * u)}" y="${n_(r.hold[0][1] - 4 * u)}" width="${n_(8 * u)}" height="${n_(8 * u)}" rx="${n_(2 * u)}" fill="#fff" ${line}/>`;
        }
      } else top += tilt(o, `<rect x="${n_(o.x)}" y="${n_(o.y)}" width="${n_(o.w)}" height="${n_(o.h)}" fill="none" ${line} pointer-events="none"/>`);
    }
    const o = one();
    if (o && o.t !== 'line' && !writing) {
      for (const [k, x, y] of [['nw', 0, 0], ['n', .5, 0], ['ne', 1, 0], ['e', 1, .5], ['se', 1, 1], ['s', .5, 1], ['sw', 0, 1], ['w', 0, .5]]) if (o.t !== 'text' || !/[ns]/.test(k) || o.up) top += tilt(o, `<rect data-size="${k}" x="${n_(o.x + o.w * x - 3.5 * u)}" y="${n_(o.y + o.h * y - 3.5 * u)}" width="${n_(7 * u)}" height="${n_(7 * u)}" fill="#fff" ${line}/>`);
      // The dot inside a corner makes the corners more or less round.
      if (boxy(o) && o.w * s > 44 && o.h * s > 44) { const at = corner(o) * .5 + 11 * u; top += tilt(o, `<circle data-bend="1" cx="${n_(o.x + o.w - at)}" cy="${n_(o.y + at)}" r="${n_(4 * u)}" fill="#E3B04B" stroke="#fff" stroke-width="${n_(1.2 * u)}"><title>Round the corners</title></circle>`); }
      if (o.t === 'arrow' && o.w * s > 24 && o.h * s > 24) {
        const A = arrow_(o), dot = ([x, y], k, title) => { const q = [[x, y], [o.w - y, x], [o.w - x, o.h - y], [y, o.h - x]][o.dir || 0]; top += tilt(o, `<circle data-bend="${k}" cx="${n_(o.x + (o.fx ? o.w - q[0] : q[0]))}" cy="${n_(o.y + (o.fy ? o.h - q[1] : q[1]))}" r="${n_(4 * u)}" fill="#E3B04B" stroke="#fff" stroke-width="${n_(1.2 * u)}"><title>${title}</title></circle>`); };
        dot(A.dot, 1, 'Make the arrow wider or narrower');
        if (A.turn_) dot(A.turn_, 'turn', 'Make the bend rounder or sharper');
      }
      // From these a line can be pulled to another shape.
      for (const s of 'nesw') { const [x, y] = port(o, s), [a, b] = spun({ ...o, x: 0, y: 0, w: 0, h: 0 }, ...DIR[s]); top += `<circle data-port="${s}" cx="${n_(x + a * 16 * u)}" cy="${n_(y + b * 16 * u)}" r="${n_(4.5 * u)}" fill="#2F6FDE" opacity=".45"><title>Pull a line from here</title></circle>`; }
    }
    if (hover) { const h = d.items.find(o => o.id === hover.id); if (h) for (const s of 'nesw') { const [x, y] = port(h, s); top += `<circle cx="${n_(x)}" cy="${n_(y)}" r="${n_((hover.s === s && !hover.k ? 6 : 3.5) * u)}" fill="${hover.s === s && !hover.k ? '#2F6FDE' : '#fff'}" ${line} pointer-events="none"/>`; } }
    if (hover?.k) { const h = d.items.find(o => o.id === hover.id), p = h && port(h, hover.s); if (p) { p[/[ns]/.test(hover.s) ? 0 : 1] += hover.k; top += `<circle cx="${n_(p[0])}" cy="${n_(p[1])}" r="${n_(6 * u)}" fill="#2F6FDE" ${line} pointer-events="none"/>`; } }
    // Where things line up, and gaps of the same size.
    const hint_ = p => { top += `<path d="${p}" fill="none" stroke="#C2557A" stroke-width="${n_(u)}" pointer-events="none"/>`; }, t_ = 4 * u;
    for (const g of guides) {
      const a = n_(g.at);
      if (g.gap === undefined) hint_(g.v ? `M${a} ${n_(g.lo - 2 * t_)}V${n_(g.hi + 2 * t_)}` : `M${n_(g.lo - 2 * t_)} ${a}H${n_(g.hi + 2 * t_)}`);
      else { const f = n_(g.from), t = n_(g.to), lo = n_(g.at - t_), hi = n_(g.at + t_); hint_(g.gap ? `M${lo} ${f}H${hi}M${lo} ${t}H${hi}M${a} ${f}V${t}` : `M${f} ${lo}V${hi}M${t} ${lo}V${hi}M${f} ${a}H${t}`); }
    }
    if (band) top += `<rect x="${n_(band.x)}" y="${n_(band.y)}" width="${n_(band.w)}" height="${n_(band.h)}" fill="#2F6FDE" fill-opacity=".08" ${line}/>`;
    sheet.style.width = `${d.w * s}px`; sheet.style.height = `${d.h * s}px`;
    let v = sheet.querySelector('svg.fg-v');
    if (!v) { v = document.createElementNS(W3, 'svg'); v.classList.add('fg-v'); sheet.prepend(v); }
    v.setAttribute('viewBox', `0 0 ${n_(d.w)} ${n_(d.h)}`);
    v.setAttribute('font-family', 'Arial');
    v.innerHTML = hot + top;
    q('zoom').textContent = `${Math.round(zoom * 100)}%`;
    q('undo').disabled = !past.length; q('redo').disabled = !ahead.length;
    box.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
    const many = chosen().filter(o => o.t !== 'line').length;
    q('align').disabled = !many; q('same').disabled = many < 2; q('order').disabled = q('pose').disabled = !sel.size;
    const held = chosen().some(o => o.g);
    q('group').disabled = !held && sel.size < 2; { const w = held ? 'Ungroup' : 'Group', s = q('group').querySelector('span'); if (s.textContent !== w) { s.textContent = w; q('group').title = w; q('group').setAttribute('aria-label', w); } }
    q('shapes').setAttribute('aria-pressed', String(tool.startsWith('path:')));
    desk.dataset.tool = tool;
    q('hint').textContent = writing ? 'The formula button turns this line into a formula, written between dollar signs. Press Esc when you are done.' : line_() ? 'Pull from one shape to another. The line stays with them.' : tool !== 'pick' ? 'Press on the page, or pull to the size you want.' : one()?.t === 'line' ? `Pull the line to move it, an end to make it longer, a square to move that part. ${MAC_ ? '⌥' : 'Alt'} keeps an end loose.` : sel.size ? 'Type to write in it, or double-click. Pull a blue dot to another shape for a line.' : `Shown in print size at 100%. The page is ${n_(d.w)} × ${n_(d.h)} mm.`;
  }
  const line_ = () => ['elbow', 'straight', 'curve'].includes(tool);
  function use(t) { if (writing) finish(); tool = t; hover = null; paint(); }

  const SIGNS_ = {
    Fill: '<path d="M4 9.500 9.500 4l5.500 5.500-5 5a1 1 0 0 1-1.400 0L4 10.400a.6.6 0 0 1 0-.9zM4.200 9.800h10.500M7.500 2.500l3 3M16.500 12.500q1.500 2 0 3-1.500-1 0-3z"/>',
    Line: '<path d="M4 15l.8-3.200L13 3.500 15.500 6l-8.300 8.200zM11.500 5 14 7.500"/>', Text: '<path d="M5 15.500 10 3.500l5 12M6.800 11.500h6.400"/>',
  };
  const DYES = ['#000000', '#404040', '#7F7F7F', '#BFBFBF', '#E7E6E6', '#FFFFFF', '#1F3864', '#843C0C', '#C00000', '#E60000', '#ED7D31', '#FFC000', '#70AD47', '#00A3A3', '#2F5597', '#7030A0', '#F4B6B6', '#FBE5D6', '#FFF2CC', '#E2F0D9', '#D5E8E8', '#DAE3F3', '#B4C7E7', '#E4D7F0', '#8FA3A6', '#A8B5A2', '#C9B8A8', '#C4A69D', '#B5A7B8', '#9DA9BC', '#D8D2C4', '#6F7F84'];
  const HEADS = [['', 'No arrowhead', '<path d="M3 10h14"/>'], ['b', 'At the end', '<path d="M3 10h13M12 6l4 4-4 4"/>'], ['a', 'At the start', '<path d="M17 10H4M8 6l-4 4 4 4"/>'], ['ab', 'At both ends', '<path d="M4 10h12M7.500 6.500 4 10l3.500 3.500M12.500 6.500 16 10l-3.500 3.500"/>']];
  const stroke_ = (w, dash) => `<svg class="icon" viewBox="0 0 40 20" width="40" height="20" aria-hidden="true"><path d="M2 10h36" fill="none" stroke="currentColor" stroke-width="${w}"${dash ? ` stroke-dasharray="${DASH[dash].map(x => n_(x * w)).join(' ')}"` : ''}/></svg>`;
  const set_heads = (all, k) => { for (const o of all) { const [a, b] = [k.includes('a'), k.includes('b')]; if (a) o.ha = true; else delete o.ha; if (o.t === 'path') { if (b) o.hb = true; else delete o.hb; } else if (b) delete o.hb; else o.hb = false; } };
  const head_now = o => { const [a, b] = heads_(o); return (a ? 'a' : '') + (b ? 'b' : ''); };
  // ---- The side: what the chosen parts mean, and how they look
  const el_ = (t, c, s) => { const e = document.createElement(t); if (c) e.className = c; if (s !== undefined) e.textContent = s; return e; };
  function side() {
    const s = q('side'), at = s.scrollTop, all = chosen(), o = all[0], parts = [];
    if (s.contains(document.activeElement) && document.activeElement.matches('input[type=color],input[type=number]')) return checks_();
    const part = (name, ...x) => { const p = el_('div', 'fg-part'); p.append(el_('h3', '', name), ...x); parts.push(p); return p; };
    const press = (t, on, f, title) => { const b = el_('button', 'fg-b'); b.type = 'button'; b.innerHTML = t; b.setAttribute('aria-pressed', String(!!on)); if (title) { b.title = title; b.setAttribute('aria-label', title); } b.onmousedown = e => e.preventDefault(); b.onclick = f; return b; };
    const row = (...x) => { const r = el_('div', 'fg-row'); r.append(...x); return r; };
    const number = (name, v, min, max, by, f) => { const l = el_('label', 'fg-num', name), i = el_('input'); Object.assign(i, { type: 'number', min, max, step: by, value: +(+v).toFixed(1) }); i.onchange = () => { const n = parseFloat(i.value); if (n >= min && n <= max) act(() => f(n)); i.blur(); side(); }; l.append(i); return l; };
    // A color: its sign with the color as a bar below it, as in PowerPoint. A press opens the colors. mine says that f keeps the letters that are selected.
    const color = (name, v, f, none, sign, all_) => {
      const l = el_('label', 'fg-color'), b = el_('button'), i = el_('input'), bar = el_('i');
      b.type = 'button'; b.title = v === 'none' ? none : name; b.setAttribute('aria-label', name); b.setAttribute('aria-haspopup', 'menu'); b.innerHTML = I(SIGNS_[sign || name] || ''); b.append(bar, el_('span', '', v === 'none' ? none : name));
      if (!SIGNS_[sign || name]) b.classList.add('mere');
      l.classList.toggle('blank', v === 'none'); if (v !== 'none') bar.style.background = all_ || v;
      i.type = 'color'; i.tabIndex = -1; i.setAttribute('aria-hidden', 'true'); i.value = v === 'none' ? '#fefefe' : v;
      let at = null, first = true;
      const give = c => { if (!(name === 'Text' && dye_(c, at))) return false; at = picked_(); writing.e.oninput(); return true; };
      i.oninput = () => { if (name === 'Text' && give(i.value)) return; if (first) note_(); first = false; f(i.value); changed(); }; i.onchange = () => { first = true; i.blur(); side(); };
      b.onmousedown = e => e.preventDefault();
      b.onclick = e => {
        e.preventDefault(); at = name === 'Text' ? picked_() : null;
        const use_ = c => { if (!(name === 'Text' && c !== 'none' && give(c))) act(() => f(c)); };
        menu(b, '', [...(none ? [['none', none, '', 'bare']] : []), ['dyes', 'More colors…', '', 'add']], v, c => { if (c === 'dyes') { i.focus({ preventScroll: true }); i.click(); } else use_(c); });
        const m = $('menu'), have = [...new Set(d.items.flatMap(o => [look(d, o, 'fill'), look(d, o, 'line'), look(d, o, 'ink'), ...(o.p || []).flat().map(r => r.c)]).filter(c => /^#/.test(c || '')).map(c => c.toUpperCase()))].slice(0, 16), box = el_('div');
        for (const [t, list] of [['Colors', DYES], ...(have.length ? [['In this figure', have]] : [])]) {
          const g = el_('div', 'fg-dyes'); box.append(el_('p', '', t), g);
          for (const c of list) { const s = el_('button'); s.type = 'button'; s.style.background = c; s.title = c; s.setAttribute('aria-label', c); s.setAttribute('aria-checked', c.toUpperCase() === String(v).toUpperCase()); s.onclick = () => { m.hidePopover(); use_(c); }; g.append(s); }
        }
        m.prepend(box);
      };
      l.append(b, i); return l;
    };
    // One of a few, each a small picture.
    const choice = (now, list, f) => list.map(([k, name, p]) => press(I(p), now === k, () => act(() => f(k)), name));
    // A list that opens, with a picture on the button.
    const drop = (name, p, now, list, f) => { const b = press(p, false, () => { menu(b, '', list.map(x => x.slice(0, 2)), now, k => act(() => f(k))); [...$('menu').querySelectorAll('button')].forEach((x, i) => x.insertAdjacentHTML('afterbegin', list[i][2])); }, name); b.classList.add('drop'); b.removeAttribute('aria-pressed'); b.setAttribute('aria-haspopup', 'menu'); return b; };
    if (o) {
      const lines = all.every(o => o.t === 'line'), pictures = all.every(o => o.t === 'image');
      if (!lines && !pictures) {
        const g = el_('div', 'fg-roles');
        for (const [k, [name]] of Object.entries(ROLES)) {
          if (k === 'link' || (all.every(o => o.t === 'text') ? !['text', 'note'].includes(k) : ['text', 'note'].includes(k))) continue;
          const st = { ...ROLES[k][1], ...d.styles[k] }, b = press(name, all.every(o => o.role === k), () => act(() => { for (const o of all) if (o.t !== 'line' && o.t !== 'image') { o.role = k; delete o.fill; delete o.line; delete o.ink; delete o.grad; } }));
          b.style.cssText = `background:${st.fill === 'none' ? '#fff' : st.fill};color:${st.ink};border-color:${st.line === 'none' ? '#CFCAC0' : st.line}`;
          g.append(b);
        }
        part('Meaning', g);
      }
      const arrows = all.filter(o => o.t === 'arrow');
      if (arrows.length) {
        const z = sizes_(arrows[0]), [A, B] = heads_(arrows[0]), form = (k, name, p) => press(I(p), (arrows[0].bow || '') === k, () => act(() => arrows.forEach(o => bow_(o, k))), name);
        part('Arrow', row(form('', 'Straight', '<path d="M3 8h7V4.500l7 5.500-7 5.500V12H3z"/>'), form('curve', 'Curved', '<path d="M2.500 14C4 6 12 4 15 9.500l2-.8-1.200 6.300-5.800-3.200 2-.9C10 7.500 6.500 9.500 5.500 14.500z"/>'), form('corner', 'Around a corner', '<path d="M3 16V9q0-3 3-3h5V3l6 5-6 5v-3H8q-1 0-1 1v5z"/>')),
          row(...choice(head_now(arrows[0]), HEADS, k => set_heads(arrows, k))),
          row(number('Body, mm', z.wide, .2, 400, .5, v => { for (const o of arrows) o.wide = Math.min(1, v / sizes_(o).span); }), ...(A || B ? [number('Head, mm', z.span, .5, 400, .5, v => { for (const o of arrows) { const q = sizes_(o); if (o.bow) { o.span = v; o.span = +sizes_(o).span.toFixed(2); } else { const k = (o.dir || 0) % 2 ? 'w' : 'h', x = k === 'w' ? 'x' : 'y'; o[x] += (o[k] - v) / 2; o[k] = v; } const n = sizes_(o).span; o.wide = Math.min(1, q.wide / n); o.tip = q.tip / n; } })] : []),
            ...(A || B ? [number('Tip, mm', z.tip, .2, 400, .5, v => { for (const o of arrows) o.tip = v / sizes_(o).span; })] : []), ...(arrows[0].bow ? [number('Bend, mm', arrows[0].bow === 'corner' ? arrow_(arrows[0]).round : z.b, 0, 400, 1, v => { for (const o of arrows) bend_(o, v); })] : [])));
      }
      if (!pictures) {
        const set = key => v => {
          // Words with a color of their own take the new color too.
          if (key === 'ink') { for (const o of all) o.p?.flat().forEach(r => { delete r.c; }); if (writing) { writing.e.style.color = v; for (const x of writing.e.querySelectorAll('[data-c]')) { delete x.dataset.c; x.style.color = ''; } } }
          for (const o of all) o[key] = v;
        };
        const inks = new Set((o.p || []).flat().map(r => r.c || '')), ink = inks.size === 1 && [...inks][0] || look(d, o, 'ink');
        const g = o.t !== 'line' && o.t !== 'text' && !o.open && o.grad && look(d, o, 'fill') !== 'none' ? o.grad : null, full = all.filter(o => o.t !== 'line' && o.t !== 'text' && o.t !== 'image' && !o.open);
        const paint_ = v => { for (const o of full) { o.fill = v; delete o.grad; } };
        part('Colors', row(...(o.t === 'line' || o.t === 'text' || o.open ? [] : [color('Fill', look(d, o, 'fill'), paint_, 'No fill', '', g && `linear-gradient(to right,${g.s.map(s => s[1]).join()})`)]), ...(o.t === 'text' ? [] : [color('Line', look(d, o, 'line'), set('line'), all.some(o => o.t === 'line' || o.open) ? '' : 'No line')]), color('Text', ink, set('ink'), '')));
        // From one color to another. What lies between them stays as it came from PowerPoint until the colors are set.
        if (full.length && look(d, full[0], 'fill') !== 'none') {
          const now = look(d, full[0], 'fill'), pale = '#' + [1, 3, 5].map(i => Math.round(255 - (255 - parseInt(now.slice(i, i + 2), 16)) * .15).toString(16).padStart(2, '0')).join('').toUpperCase();
          const way = !g ? '' : g.round ? 'round' : String(((Math.round(Math.atan2(g.p[3] - g.p[1], g.p[2] - g.p[0]) / Math.PI * 4) * 45) + 360) % 360);
          const turn_ = k => { for (const o of full) { if (!k) { delete o.grad; continue; } const c = look(d, o, 'fill'), s = o.grad?.s || [[0, c === 'none' ? now : c], [1, pale]]; o.grad = { ...grad_(o, s[0][1], s.at(-1)[1], k === 'round' ? k : +k), s: copy(s) }; } };
          const end_ = i => v => { for (const o of full) if (o.grad) { const s = o.grad.s.at(i); s[1] = v; s.length = 2; const c = [o.grad.s[0][1], o.grad.s.at(-1)[1]]; o.fill = '#' + [1, 3, 5].map(n => Math.round((parseInt(c[0].slice(n, n + 2), 16) + parseInt(c[1].slice(n, n + 2), 16)) / 2).toString(16).padStart(2, '0')).join('').toUpperCase(); } };
          part('Gradient', row(...choice(way, [['', 'One color', '<path d="M3.500 4.500h13v11h-13z"/>'], ['90', 'Downward', '<path d="M10 3.500v13M5.500 12l4.500 4.500 4.500-4.500"/>'], ['270', 'Upward', '<path d="M10 16.500v-13M5.500 8 10 3.500 14.500 8"/>'], ['0', 'To the right', '<path d="M3.500 10h13M12 5.500l4.500 4.500-4.500 4.500"/>'], ['45', 'Across', '<path d="M5 5l10 10M15 8.500V15H8.500"/>'], ['round', 'From the middle', '<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="1.800"/>']], turn_)), ...(g ? [row(color('First color', g.s[0][1], end_(0)), color('Last color', g.s.at(-1)[1], end_(-1)))] : []));
        }
        const cmd = (c, key) => () => { if (writing) { if (c === 'bold') whole_(); document.execCommand(c); } else if (key) { const on = all.every(o => o[key] || (o.p || []).flat().every(r => r[key === 'bold' ? 'b' : 'i'])); act(() => { const tight = snug(all); for (const o of all) { if (key === 'bold') { o.bold = !on; if (on) o.p?.flat().forEach(r => delete r.b); } else o.p?.flat().forEach(r => { r.i = !on; }); } fit_text(all); hug(tight); }); } else say('Double-click the text and select the letters first.'); };
        const al = o.align || (o.t === 'text' ? 'left' : 'center'), align = k => press({ left: I('<path d="M4 5h12M4 10h7M4 15h10"/>'), center: I('<path d="M4 5h12M6.500 10h7M5 15h10"/>'), right: I('<path d="M4 5h12M9 10h7M6 15h10"/>') }[k], al === k, () => act(() => { if (writing) { writing.left = false; writing.e.style.textAlign = k; } all.forEach(o => { o.align = k; }); }), { left: 'Left', center: 'Center', right: 'Right' }[k]);
        part('Text', row(number('Size, pt', o.size || d.size, 3, 72, .5, v => { const tight = snug(all); all.forEach(o => { o.size = v; }); fit_text(all); hug(tight); }), number('Line spacing', o.lead || 1, .7, 3, .1, v => { all.forEach(o => { if (v === 1) delete o.lead; else o.lead = v; }); fit_text(all); })),
          row(press('<b>B</b>', o.bold || o.p?.flat().length && o.p.flat().every(r => r.b), cmd('bold', 'bold'), 'Bold'), press('<em>I</em>', o.p?.flat().length && o.p.flat().every(r => r.i), cmd('italic', 'it'), 'Italic'), press('x²', false, cmd('superscript'), 'Superscript'), press('x₂', false, cmd('subscript'), 'Subscript'),
            ...(all.length === 1 ? [press(I('<path d="M3 11h2l2.500 5L11 4h6M11.500 9l4.500 6M16 9l-4.500 6"/>'), false, () => formula_(o), 'Formula: the selected words, or this line')] : [])),
          ...(o.t === 'line' ? [row(list_(all))] : [row(align('left'), align('center'), align('right'), ...(o.t === 'text' ? [] : choice(o.va || '', [['top', 'Text at the top', '<path d="M4 3.500h12M7 7h6M7 10h6"/>'], ['', 'Text in the middle', '<path d="M4 3.500h12M4 16.500h12M7 8.500h6M7 11.500h6"/>'], ['bottom', 'Text at the bottom', '<path d="M4 16.500h12M7 10h6M7 13h6"/>']], k => all.forEach(o => { if (o.t === 'line' || o.t === 'text') return; if (k) o.va = k; else delete o.va; })))),
            row(list_(all), press(I('<path d="M6 16V4M3 7l3-3 3 3M12 5h5M12 10h5M12 15h5"/>'), o.up, () => act(() => all.forEach(o => { const was = !!o.up; if (was) delete o.up; else o.up = -1; if (o.t === 'text') { [o.w, o.h] = [o.h, o.w]; } })), 'Upright, along the shape'))]));
        const edged_ = all.filter(o => o.t !== 'text' && o.t !== 'image'), lw = o.lw || d.lw, dash = o.dash ? DASH[o.dash] ? o.dash : 'dash' : '', open = edged_.filter(o => o.t === 'line' || o.open);
        if (o.t !== 'text') part('Line', row(drop('Width of the line', `${stroke_(Math.min(6, lw * 1.33))}<span>${lw} pt</span>`, lw, [...new Set([.5, .75, 1, 1.5, 2.25, 3, 4.5, 6, lw])].sort((a, b) => a - b).map(v => [v, `${v} pt`, stroke_(v * 1.33)]), v => edged_.forEach(o => { o.lw = v; })),
          drop('Solid or dashed', stroke_(1.6, dash), dash, [['', 'Solid', stroke_(1.6)], ['dash', 'Dashed', stroke_(1.6, 'dash')], ['dot', 'Dotted', stroke_(1.6, 'dot')], ['mix', 'Dash and dot', stroke_(1.6, 'mix')]], k => edged_.forEach(o => { if (k) o.dash = k; else delete o.dash; }))),
          ...(lines ? [row(...choice(o.kind || 'elbow', [['straight', 'Straight', '<path d="M4 16 16 4"/>'], ['elbow', 'With corners', '<path d="M3 4h7v12h7"/>'], ['curve', 'Curved', '<path d="M3 4q7 0 7 6t7 6"/>']], k => { for (const o of all) { if (k === 'straight' || o.kind === 'straight') delete o.m; o.kind = k; } }))] : []),
          ...(open.length ? [row(...choice(head_now(open[0]), HEADS, k => set_heads(open, k)))] : []));
      }
      const solid = all.filter(o => o.t === 'cube' || o.t === 'can');
      if (solid.length) part('Sides', row(...choice(solid[0].shade ? 'y' : '', [['', 'All in one color', '<path d="M3 7l3-3h11v9l-3 3H3zM3 7h11v9M14 7l3-3"/>'], ['y', 'Shaded', '<path d="M3 7l3-3h11v9l-3 3H3zM3 7h11v9M14 7l3-3"/><path d="M14 7l3-3v9l-3 3z" fill="currentColor" fill-opacity=".45" stroke="none"/>']], k => solid.forEach(o => { if (k) o.shade = true; else delete o.shade; }))));
      const boxes = all.filter(boxy);
      if (boxes.length) part('Corners', row(number('Round, mm', corner(boxes[0]), 0, 200, .5, v => { for (const o of boxes) o.r = Math.min(v, o.w / 2, o.h / 2); })));
      const filled = all.filter(o => o.t === 'image' || o.t !== 'line' && o.t !== 'text' && !o.open && look(d, o, 'fill') !== 'none');
      if (filled.length) part('Transparency', row(number(pictures ? 'Picture, %' : 'Fill, %', filled[0].fade || 0, 0, 100, 10, v => { for (const o of filled) if (v) o.fade = v; else delete o.fade; })));
      if (o.t === 'line' && all.length === 1) {
        const { p, q, sa, sb } = ends(d, o), go = i => v => { const to = [...q]; to[i] = p[i] + (q[i] < p[i] ? -v : v); o.b = { x: to[0], y: to[1], ...(o.kind === 'straight' ? {} : { s: sb }) }; if (o.kind !== 'straight' && !o.a.id) o.a.s ||= sa; };
        part('Size', row(number('Width, mm', Math.abs(q[0] - p[0]), 0, 400, .5, go(0)), number('Height, mm', Math.abs(q[1] - p[1]), 0, 400, .5, go(1))));
      }
      if (o.t !== 'line' && all.length === 1) part('Size', row(number('Width, mm', o.w, 1, 400, .5, v => { if (o.t === 'image') o.h *= v / o.w; o.w = v; fit_text([o]); }), number('Height, mm', o.h, 1, 400, .5, v => { if (o.t === 'image') o.w *= v / o.h; o.h = v; })), row(number('Angle, °', o.turn > 180 ? o.turn - 360 : o.turn || 0, -180, 180, 1, v => { const t = (v + 360) % 360; if (t) o.turn = t; else delete o.turn; })));
      if (o.t !== 'line' && all.length === 1) part('Place', row(number('From the left, mm', o.x, -400, 800, .5, v => { o.x = v; }), number('From the top, mm', o.y, -400, 800, .5, v => { o.y = v; })));
    }
    if (!o) {
      const p = el_('select'); p.setAttribute('aria-label', 'Size of the page');
      // The same template again puts back its size.
      p.dataset.again = 1;
      p.append(...Object.entries(PAGES).map(([k, v]) => new Option(v[1] ? `${v[0]}, ${v[1]} mm` : v[0], k)));
      p.value = d.page;
      p.onchange = () => act(() => { const v = PAGES[p.value]; d.page = p.value; if (v[1]) fit_page(v[1], v[2], v[4]); });
      part('Page', p, row(number('Width, mm', d.w, 20, 400, 1, v => { d.w = v; d.page = 'own'; }), number('Height, mm', d.h, 10, 400, 1, v => { d.h = v; })), press('Fit the height to the drawing', false, () => { if (d.items.length) act(fit_height); }));
      part('Usual look', row(number('Text, pt', d.size, 3, 72, .5, v => { d.size = v; fit_text(d.items); }), number('Line, pt', d.lw, .25, 6, .25, v => { d.lw = v; })));
    }
    const c = part('Checks'); c.id = 'fg-checks';
    s.replaceChildren(...parts);
    s.scrollTop = at;
    checks_();
  }
  function checks_() {
    const c = box.querySelector('#fg-checks');
    if (!c) return;
    // The same remark about several parts is said once. A press chooses all of them.
    const many = new Map(); for (const x of checks(d)) many.set(x.text, [...many.get(x.text) || [], x.id]);
    const all = [...many].map(([text, ids]) => ({ text, ids: ids.filter(Boolean) }));
    c.replaceChildren(el_('h3', '', 'Checks'), ...(all.length ? all.slice(0, 12).map(x => { const b = el_('button', 'fg-check', x.text); b.type = 'button'; if (x.ids.length > 1) b.append(el_('span', '', ` × ${x.ids.length}`)); b.onclick = () => { if (x.ids.length) { sel = new Set(x.ids); paint(); side(); } }; return b; }) : [el_('p', 'small', d.items.length ? 'Nothing to correct.' : 'What a journal could send back is listed here.')]));
    if (all.length > 12) c.append(el_('p', 'small', `And ${all.length - 12} more`));
  }
  // Another journal: the whole drawing takes the new width, and the letters its size.
  // A template sets the width and the height, also when they were changed by hand. The page is only higher where the drawing needs it.
  function fit_page(w, size, h) {
    const k = w / d.w, f = size / d.size;
    d.w = w; d.size = size;
    for (const o of d.items) {
      if (o.t === 'line') { for (const e of [o.a, o.b]) if (!e.id) { e.x *= k; e.y *= k; } else if (e.k) e.k *= k; for (const x of ['m', 'lx', 'ly']) if (o[x]) o[x] *= k; }
      else { for (const x of 'xywh') o[x] *= k; if (o.deep) o.deep *= k; }
      if (o.size) o.size = Math.round(o.size * f * 2) / 2;
    }
    fit_text(d.items);
    const low = Math.max(0, ...d.items.map(o => { const b = bounds(d, o); return b.y + b.h; }));
    d.h = low + 2 > h ? Math.ceil(low + 2) : h;
    zoom_fit();
  }
  function fit_height() { const b = d.items.map(o => bounds(d, o)), y0 = Math.min(...b.map(b => b.y)), y1 = Math.max(...b.map(b => b.y + b.h)), up = 2 - y0; for (const o of d.items) shift(o, 0, up); d.h = Math.max(10, Math.ceil(y1 - y0 + 4)); }
  // A text without a shape is as high as its words.
  function fit_text(all) { for (const o of all) if (o.t === 'text' && !o.up && plain(o.p).trim()) o.h = Math.max(2, flow(o.p, o.w, size_(d, o), o.bold, o.lead).h); }
  // A box that is as wide as its text stays so when the text changes.
  const natural = o => flow(o.p, 1e4, size_(d, o), o.bold).w + .4;
  const snug = all => all.filter(o => o.t === 'text' && !o.up && plain(o.p).trim() && Math.abs(natural(o) - o.w) < .8);
  function hug(all) { for (const o of all) if (o.p) { const w = Math.max(4, Math.min(natural(o), Math.max(o.w, d.w - 10))), k = { center: .5, right: 1 }[o.align] || 0; o.x += (o.w - w) * k; o.w = w; } fit_text(all); }
  function shift(o, x, y) { if (o.t === 'line') { for (const e of [o.a, o.b]) if (!e.id) { e.x += x; e.y += y; } } else { o.x += x; o.y += y; } }

  // Marks for the lines of a text. While writing, only for the lines that are selected. A shape without words opens with the first mark.
  function spot_() {
    const w = writing, g = getSelection();
    if (!w || !g.rangeCount || !w.e.contains(g.anchorNode)) return null;
    const kids = [...w.e.children], line = (n, at) => { if (n === w.e) return Math.min(at, kids.length - 1); while (n && n.parentNode !== w.e) n = n.parentNode; return Math.max(0, kids.indexOf(n)); }, n = g.getRangeAt(0);
    return [line(n.startContainer, n.startOffset), line(n.endContainer, n.endOffset)];
  }
  const mark_now = (all, span) => { const now = all.flatMap(o => (writing?.o === o ? read_words(writing.e) : o.p || []).filter((_, i) => !span || i >= span[0] && i <= span[1])).map(marked); return now.length && now.every(m => m === now[0]) ? now[0] || '' : null; };
  function put_marks(all, m, span) {
    if (!writing && all.length === 1 && !plain(all[0].p).trim()) { if (!m) return; write(all[0], false); }
    const o = writing?.o;
    if (writing) {
      if (!plain(read_words(writing.e)).trim()) { writing.e.focus(); if (m) { writing.left = true; writing.e.style.textAlign = 'left'; } document.execCommand('selectAll'); document.execCommand(m ? 'insertText' : 'delete', false, m ? m + '\u00a0' : undefined); return; }
      finish();
    }
    act(() => { const tight = snug(all); for (const o of all) if (o.p) { o.p = o.p.map((r, i) => span && (i < span[0] || i > span[1]) ? r : mark_(r, m)); if (m) o.align = 'left'; } fit_text(all); hug(tight); });
    if (o) { write(o, false); const c = writing.e.children[span?.[1]]; if (c) getSelection().selectAllChildren(c), getSelection().collapseToEnd(); }
  }
  // Dots on, or off when they are there.
  const dots_ = all => { const span = spot_(); put_marks(all, mark_now(all, span) === '•' ? '' : '•', span); };
  function list_(all) {
    const b = el_('button', 'fg-b drop'); b.innerHTML = I('<path d="M8 5h9M8 10h9M8 15h9"/><circle cx="4" cy="5" r=".9" fill="currentColor"/><circle cx="4" cy="10" r=".9" fill="currentColor"/><circle cx="4" cy="15" r=".9" fill="currentColor"/>');
    b.type = 'button'; b.title = MAC_ ? 'Bullets (⇧⌘8)' : 'Bullets (Ctrl+Shift+8)'; b.setAttribute('aria-label', 'Bullets'); b.setAttribute('aria-haspopup', 'menu'); b.onmousedown = e => e.preventDefault();
    b.onclick = () => { const span = spot_(); menu(b, '', [['•', 'Dot'], ['✓', 'Check mark'], ['☐', 'Box'], null, ['', 'No list']], mark_now(all, span), m => put_marks(all, m, span)); };
    return b;
  }

  // A formula is bold as a whole: the selection grows over the formulas that it touches.
  function whole_() {
    const { e } = writing, g = getSelection(), own = x => { while (x && x !== e && x.parentNode !== e) x = x.parentNode; return x; };
    if (!g.rangeCount || !e.contains(g.anchorNode)) return;
    const n = g.getRangeAt(0), at = own(n.startContainer), len = (c, k) => { const m = document.createRange(); m.selectNodeContents(at); m.setEnd(c, k); return m.toString().length; };
    if (!at || at === e && e.children.length || own(n.endContainer) !== at) return;
    const a = len(n.startContainer, n.startOffset), b = len(n.endContainer, n.endOffset), hit = [...at.textContent.matchAll(/\$[^$\n]+\$/g)].map(m => [m.index, m.index + m[0].length]).filter(([x, y]) => a === b ? a >= x && a <= y : a < y && b > x);
    if (hit.length) letters_(at, Math.min(a === b ? 1e9 : a, hit[0][0]), Math.max(a === b ? 0 : b, hit.at(-1)[1]));
  }
  // Selects letters a to b of a line.
  function letters_(at, a, b) {
    const g = getSelection(), n = document.createRange(), w = document.createTreeWalker(at, NodeFilter.SHOW_TEXT);
    let k = 0, t, on = false;
    while ((t = w.nextNode())) { const l = t.data.length; if (!on && a <= k + l) { n.setStart(t, a - k); on = true; } if (on && b <= k + l) { n.setEnd(t, b - k); break; } k += l; }
    g.removeAllRanges(); g.addRange(n);
  }
  // The selected words, or else the line where the writer is, become a formula. Once more makes them words again.
  function formula_(o) {
    if (!writing) { write(o, false); if (plain(o.p).trim()) document.execCommand('insertParagraph'); }
    const { e } = writing, g = getSelection();
    if (!e.contains(g.anchorNode)) { g.selectAllChildren(e.lastElementChild || e); g.collapseToEnd(); }
    const own = x => { while (x && x !== e && x.parentNode !== e) x = x.parentNode; return x; };
    let at = own(g.anchorNode); if (at === e) at = e.children[Math.min(g.anchorOffset, e.children.length - 1)] || e;
    const put = t => document.execCommand('insertText', false, t), line = at.textContent.replace(/\u00a0/g, ' '), picked = g.toString();
    const pick = (a, b) => letters_(at, a, b);
    const lead = (MARK.exec(line) || [''])[0].length, body = line.slice(lead).trim();
    if (picked.trim() && !/\n/.test(picked.trim()) && picked.trim() !== body) put(/^\$[^$]+\$$/.test(picked.trim()) ? picked.trim().slice(1, -1) : `$${picked.replaceAll('$', '').trim()}$`);
    else if (!body) { const x = '\\hat{y} = f(x)'; put(`$${x}$`); const end = at.textContent.length; pick(end - 1 - x.length, end - 1); }
    else { const from = line.indexOf(body, lead), was = /^\$[^$]+\$$/.test(body); pick(from, from + body.length); put(was ? body.slice(1, -1) : `$${body.replaceAll('$', '')}$`); }
    e.oninput();
  }

  // ---- Writing on the drawing
  const BREAK = /^(DIV|P|LI)$/;
  // A color as the page gives it back, rgb(…) or #…, as six letters.
  const hex_ = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c.toUpperCase() : (m => m ? '#' + m.slice(0, 3).map(x => (+x).toString(16).padStart(2, '0')).join('').toUpperCase() : '')(/^rgb/.test(c || '') && c.match(/[\d.]+/g));
  // While writing, the letters that are selected take the color alone. A formula takes it as a whole.
  function dye_(v, at) {
    if (!writing || !at) return false;
    const g = getSelection(); writing.e.focus(); g.removeAllRanges(); g.addRange(at);
    whole_(); document.execCommand('styleWithCSS', false, true); document.execCommand('foreColor', false, v); document.execCommand('styleWithCSS', false, false);
    return true;
  }
  const picked_ = () => { const g = getSelection(); return writing && g.rangeCount && !g.isCollapsed && writing.e.contains(g.anchorNode) ? g.getRangeAt(0).cloneRange() : null; };
  function read_words(e, bold) {
    const out = [[]];
    const walk = (n, f) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { const t = c.data.replace(/\u00a0/g, ' ').replace(/[\u200b\u2060\r]/g, ''); t.split('\n').forEach((x, i) => { if (i) out.push([]); if (x) out.at(-1).push({ t: x, ...f }); }); continue; }
        if (c.nodeType !== 1) continue;
        if (c.tagName === 'BR') { if (c.nextSibling || !BREAK.test(n.tagName)) if (c.nextSibling) out.push([]); continue; }
        if (BREAK.test(c.tagName) && (c.previousSibling || out.at(-1).length)) out.push([]);
        const g = { ...f }, w = c.style.fontWeight;
        if (/^(B|STRONG)$/.test(c.tagName) || w === 'bold' || +w >= 600) g.b = true;
        if (w === 'normal' || w === '400') delete g.b;
        if (/^(I|EM)$/.test(c.tagName) || c.style.fontStyle === 'italic') g.i = true;
        if (c.tagName === 'SUP' || c.style.verticalAlign === 'super') g.v = 1;
        if (c.tagName === 'SUB' || c.style.verticalAlign === 'sub') g.v = -1;
        const k = hex_(c.style.color || c.getAttribute('color')) || c.dataset.c; if (k) g.c = k;
        walk(c, g);
      }
    };
    walk(e, bold ? { b: true } : {});
    while (out.length > 1 && !out.at(-1).length) out.pop();
    return out.map(r => r.reduce((a, x) => { const l = a.at(-1); if (l && !l.b === !x.b && !l.i === !x.i && l.v === x.v && l.c === x.c) l.t += x.t; else a.push(x); return a; }, []));
  }
  const as_html = p => (p?.length ? p : [[]]).map(r => `<div>${r.map(x => { let s = esc_(x.t); if (x.b) s = `<b>${s}</b>`; if (x.i) s = `<i>${s}</i>`; if (x.v) s = x.v > 0 ? `<sup>${s}</sup>` : `<sub>${s}</sub>`; return x.c ? `<span data-c="${x.c}" style="color:${x.c}">${s}</span>` : s; }).join('') || '<br>'}</div>`).join('');
  function write(o, all, fresh) {
    if (writing) finish();
    if (o.t === 'image') return;
    sel = new Set([o.id]);
    // First words: the name of a frame stands above what it holds, all others stand in the middle.
    if (o.role === 'frame' || o.t === 'round') if (!plain(o.p).trim()) { if (d.items.some(i => i !== o && i.t !== 'line' && i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h)) o.va = 'top'; else delete o.va; }
    const e = el_('div', 'fg-write'), s = scale(), size = size_(d, o) * s;
    let r;
    if (o.t === 'line') { const b = beside(d, { ...o, p: plain(o.p).trim() ? o.p : [[{ t: 'Label' }]] }, route(d, o).pts); r = { x: b.x, y: b.y, w: Math.max(30, b.w + 4), h: b.h }; }
    else { r = inside(o); if (o.up) { const [cx, cy] = [r.x + r.w / 2, r.y + r.h / 2], w = Math.max(r.h, 24); r = { x: cx - w / 2, y: cy - 3, w, h: 6 }; } }
    e.contentEditable = 'true'; e.spellcheck = false; e.setAttribute('role', 'textbox'); e.setAttribute('aria-label', 'Text');
    e.innerHTML = as_html(o.p);
    Object.assign(e.style, { left: `${r.x * s}px`, width: `${r.w * s}px`, fontSize: `${size}px`, fontWeight: o.bold ? 'bold' : '', lineHeight: 1.2 * (o.lead || 1), textAlign: o.align || (o.t === 'text' || o.t === 'line' ? 'left' : 'center'), color: look(d, o, 'ink') });
    const place = () => { const h = e.offsetHeight; e.style.top = `${o.t === 'text' || o.t === 'line' || o.va === 'top' ? r.y * s : o.va === 'bottom' ? (r.y + r.h) * s - h : (r.y + r.h / 2) * s - h / 2}px`; };
    e.oninput = () => { place(); dirty = true; d.changed = now(); d.rev = Date.now(); saved_(q('saved'), 'Saving…'); soon_(); };
    e.onpaste = x => { x.preventDefault(); document.execCommand('insertText', false, x.clipboardData.getData('text/plain')); };
    e.onkeydown = x => { x.stopPropagation();
      if ((x.metaKey || x.ctrlKey) && x.key.toLowerCase() === 'b') { x.preventDefault(); whole_(); document.execCommand('bold'); return; }
      if ((x.metaKey || x.ctrlKey) && x.shiftKey && x.code === 'Digit8') { x.preventDefault(); dots_([o]); return; }
      // A hyphen or a star and a space at the start of a line make a dot.
      if (x.key === ' ' && !x.isComposing && getSelection().isCollapsed) { const at = spot_(), g = getSelection(), line = at && (e.children[at[0]] || e), before = document.createRange(); if (line?.contains(g.anchorNode)) { before.selectNodeContents(line); before.setEnd(g.anchorNode, g.anchorOffset); if (/^[-*]$/.test(before.toString())) { x.preventDefault(); document.execCommand('delete'); document.execCommand('insertText', false, '•\u00a0'); writing.left = true; e.style.textAlign = 'left'; return; } } }
      // A list goes on in the next line. Return in an empty line of a list ends it.
      if (x.key === 'Enter' && !x.isComposing && !x.shiftKey) { let n = getSelection().anchorNode; while (n && n !== e && n.parentNode !== e) n = n.parentNode; const t = (n && n !== e ? n : e).textContent.replace(/\u00a0/g, ' '), m = MARK.exec(t.length === 1 ? t + ' ' : t); if (m) { x.preventDefault(); if (t.trim() === m[1]) for (let i = t.length; i; i--) document.execCommand('delete'); else { document.execCommand('insertParagraph'); document.execCommand('insertText', false, m[1] + '\u00a0'); } place(); return; } }
      if (x.key === 'Escape') { x.preventDefault(); finish(); desk.focus(); } if ((x.metaKey || x.ctrlKey) && x.key === 's') { x.preventDefault(); finish(); save(); } };
    writing = { o, e, fresh };
    sheet.append(e); place(); e.focus();
    document.execCommand('styleWithCSS', false, false);
    const g = getSelection(), n = document.createRange(); n.selectNodeContents(all ? e : e.lastElementChild || e); if (!all) n.collapse(false); g.removeAllRanges(); g.addRange(n);
    paint(); side();
  }
  const bare = p => (p || [[]]).map(r => r.map(({ b, ...x }) => x));
  // In a bold box every word is bold until it is made plain. Then each word keeps what it is, and the box is not bold any more.
  function written(o, e) {
    const p = read_words(e, o.bold), plain_ = !!o.bold && p.flat().some(x => !x.b && x.t.trim());
    return { p: o.bold && !plain_ ? bare(p) : p, plain_, left: !!writing?.left && p.some(r => MARK.test(r.map(x => x.t).join('').replace(/\u00a0/g, ' '))) };
  }
  function finish() {
    if (!writing) return;
    const { o, e, fresh } = writing, { p, plain_, left } = written(o, e);
    writing = null;
    e.remove();
    if (/\$[^$]+\$/.test(plain(p)) && !window.MathJax?.tex2svg) load_math().then(() => { if (d) { if (fresh && o.t === 'text') hug([o]); fit_text(d.items); changed(); } }, e => say(String(e.message || e), true));
    if (!plain_ && JSON.stringify(p) === JSON.stringify(o.bold ? bare(o.p) : o.p || [[]])) { if (fresh && !plain(o.p).trim() && o.t === 'text') { d.items = d.items.filter(x => x !== o); sel.clear(); changed(); } paint(); side(); return; }
    // The first words of a new text belong to the step that made it.
    if (!fresh) note_();
    const tight = fresh ? [] : snug([o]);
    if (plain_) delete o.bold;
    if (left) o.align = 'left';
    if (plain(p).trim()) o.p = p; else { delete o.p; if (o.t === 'text') { d.items = d.items.filter(x => x !== o); sel.clear(); } }
    if (o.t === 'text' && fresh && o.p) { const f = flow(o.p, Math.min(80, d.w - o.x), size_(d, o), o.bold, o.lead); o.w = Math.max(4, f.w + .4); }
    fit_text([o]); hug(tight.filter(o => o.p));
    changed();
  }

  // ---- Pointer
  const at_ = e => { const r = sheet.getBoundingClientRect(); return [(e.clientX - r.left) / scale(), (e.clientY - r.top) / scale()]; };
  const under = (X, Y, not) => [...d.items].reverse().find(o => { const [x, y] = o.t === 'line' ? [X, Y] : spun(o, X, Y, true); return o.t !== 'line' && !o.open && o.id !== not && x >= o.x - .6 && x <= o.x + o.w + .6 && y >= o.y - .6 && y <= o.y + o.h + .6 && (o.role !== 'frame' || Math.min(x - o.x, o.x + o.w - x, y - o.y, o.y + o.h - y) < 1.2); });
  // Near the middle of a side the line keeps to that side, and elsewhere on the edge of a box to that place. Inside a shape it takes the side that is nearer.
  const edged = o => !o.turn && (boxy(o) || o.t === 'image' || o.t === 'text');
  function hold(x, y, not) {
    const near = 9 / scale();
    for (const o of [...d.items].reverse()) if (o.t !== 'line' && !o.open && o.id !== not) for (const s of 'nesw') { const p = port(o, s); if (Math.hypot(p[0] - x, p[1] - y) < near) return { id: o.id, s }; }
    const o = [...d.items].reverse().find(o => o.t !== 'line' && !o.open && o.id !== not && edged(o) && x > o.x - near && x < o.x + o.w + near && y > o.y - near && y < o.y + o.h + near && Math.min(Math.abs(x - o.x), Math.abs(x - o.x - o.w), Math.abs(y - o.y), Math.abs(y - o.y - o.h)) < near * .8);
    if (o) {
      const [, s] = [[Math.abs(y - o.y), 'n'], [Math.abs(y - o.y - o.h), 's'], [Math.abs(x - o.x), 'w'], [Math.abs(x - o.x - o.w), 'e']].sort((a, b) => a[0] - b[0])[0], flat = s === 'n' || s === 's', m = port(o, s), half = (flat ? o.w : o.h) / 2;
      return { id: o.id, s, k: +Math.max(-half, Math.min(half, flat ? x - m[0] : y - m[1])).toFixed(2) };
    }
    const u = under(x, y, not);
    return u ? { id: u.id } : null;
  }
  // Where an end of a line goes: to a shape, or with Alt or Command anywhere. A loose end lines up with the other end and with shapes.
  let aimed = new Set();
  function aim(x, y, not, [X, Y], e) {
    const free = e.altKey || e.metaKey || e.ctrlKey, h = free ? null : hold(x, y, not), near = 6 / scale();
    hover = h; guides = [];
    if (h) return h;
    if (e.shiftKey) { const n = Math.hypot(x - X, y - Y), a = Math.round(Math.atan2(y - Y, x - X) / (Math.PI / 12)) * Math.PI / 12; return { x: X + n * Math.cos(a), y: Y + n * Math.sin(a) }; }
    if (free) return { x, y };
    const s = snap(x, y, 0, 0, aimed, [0], [0]);
    return { x: Math.abs(x - X) < near ? X : x + s[0], y: Math.abs(y - Y) < near ? Y : y + s[1] };
  }
  // A line that is moved by itself lets go of its shapes. It keeps its form.
  function let_go(ids) {
    for (const l of d.items) if (l.t === 'line' && sel.has(l.id) && ids.has(l.id) && (l.a.id || l.b.id) && !ids.has(l.a.id) && !ids.has(l.b.id)) { const { p, q, sa, sb } = ends(d, l); l.a = { x: p[0], y: p[1], s: sa }; l.b = { x: q[0], y: q[1], s: sb }; }
  }
  const mates = ids => new Set(d.items.filter(o => ids.has(o.id) || o.g && d.items.some(x => x.g === o.g && ids.has(x.id))).map(o => o.id));
  // What the moved part can line up with: every shape, every group, and shapes that lines join, each as one box.
  const fields = new WeakMap();
  function field(not) {
    if (fields.has(not)) return fields.get(not);
    const all = d.items.filter(o => o.t !== 'line' && !not.has(o.id)), up = new Map(all.map(o => [o.id, o.id])), top = i => { while (up.get(i) !== i) i = up.get(i); return i; };
    const boxes = new Map(all.map(o => [o.id, bounds(d, o)])), one = os => { const b = os.map(o => boxes.get(o.id)), x = Math.min(...b.map(b => b.x)), y = Math.min(...b.map(b => b.y)); return { x, y, w: Math.max(...b.map(b => b.x + b.w)) - x, h: Math.max(...b.map(b => b.y + b.h)) - y }; };
    const sets = f => { const m = new Map(); for (const o of all) { const k = f(o); if (k) m.set(k, [...(m.get(k) || []), o]); } return [...m.values()].filter(l => l.length > 1); }, groups = sets(o => o.g);
    for (const l of groups) for (const o of l) up.set(top(o.id), top(l[0].id));
    for (const l of d.items) if (l.t === 'line' && up.has(l.a.id) && up.has(l.b.id)) up.set(top(l.a.id), top(l.b.id));
    const many = [...groups, ...sets(o => top(o.id))].map(one);
    const f = {
      lines: [...all.map(o => { const b = boxes.get(o.id), m = spun(o, ...heart(o)); return { b, x: [b.x, m[0], b.x + b.w], y: [b.y, m[1], b.y + b.h] }; }), ...many.map(b => ({ b, x: [b.x, b.x + b.w / 2, b.x + b.w], y: [b.y, b.y + b.h / 2, b.y + b.h] }))],
      apart: [...all.filter(o => !o.g).map(o => boxes.get(o.id)), ...many],
    };
    fields.set(not, f);
    return f;
  }
  // Places where the gap to a neighbour is the same as between two others, or the same on both sides.
  function gaps(b, not, k) {
    const [p, s, q, t] = k ? ['y', 'h', 'x', 'w'] : ['x', 'w', 'y', 'h'], end = a => a[p] + a[s], out = [];
    const row = field(not).apart.filter(a => a[q] < b[q] + b[t] && a[q] + a[t] > b[q] && !(a[p] <= b[p] && end(a) >= end(b))), at = l => { const lo = Math.max(...l.map(a => a[q])), hi = Math.min(...l.map(a => a[q] + a[t])); return hi > lo ? (lo + hi) / 2 : l.at(-1)[q] + l.at(-1)[t] / 2; };
    const add = (to, l) => row.every(a => end(a) <= to + .01 || a[p] >= to + b[s] - .01) && out.push({ n: to - b[p], show: () => { const c = { ...b, [p]: to }, m = at([...l, c]); return [...l, c].sort((a, e) => a[p] - e[p]).slice(1).map((a, i, r) => ({ gap: k, from: end(i ? r[i - 1] : [...l, c].sort((a, e) => a[p] - e[p])[0]), to: a[p], at: m })); } });
    for (const a of row) {
      const later = row.filter(e => e[p] >= end(a) - .01), first = Math.min(...later.map(e => e[p]));
      for (const next of later) if (next[p] < first + .01) {
        const g = next[p] - end(a);
        if (g > .2) { add(end(next) + g, [a, next]); add(a[p] - g - b[s], [a, next]); }
        if (g > b[s] + .2) add((end(a) + next[p] - b[s]) / 2, [a, next]);
      }
    }
    return out;
  }
  function snap(x, y, w, h, not, xs = [0, .5, 1], ys = [0, .5, 1], c = 0) {
    // c is the depth of a cube: its front counts as the middle.
    const near = 6 / scale(), got = [0, 0], shown = [], { lines } = field(not);
    for (const k of [0, 1]) {
      const fs = k ? ys : xs, me = { x: x + got[0], y, w, h }, mine = f => k ? f === .5 ? y + (h + c) / 2 : y + h * f : f === .5 ? x + (w - c) / 2 : x + w * f, tries = [];
      if (!fs.length) continue;
      for (const l of [...lines, null]) for (const g of l ? l[k ? 'y' : 'x'] : [k ? d.h / 2 : d.w / 2]) for (const f of fs) { const n = g - mine(f); if (Math.abs(n) < near) tries.push({ n, show: () => [{ v: !k, at: g, b: l?.b }] }); }
      if (w && h) tries.push(...gaps(me, not, k).filter(t => Math.abs(t.n) < near));
      if (!tries.length) continue;
      const best = tries.reduce((a, t) => Math.abs(t.n) < Math.abs(a.n) - 1e-6 ? t : a);
      got[k] = best.n;
      shown.push(...tries.filter(t => Math.abs(t.n - best.n) < .02).slice(0, 12));
    }
    const X = x + got[0], Y = y + got[1];
    guides = shown.flatMap(t => t.show()).map(g => g.gap !== undefined ? g : g.v ? { ...g, lo: g.b ? Math.min(Y, g.b.y) : 0, hi: g.b ? Math.max(Y + h, g.b.y + g.b.h) : d.h } : { ...g, lo: g.b ? Math.min(X, g.b.x) : 0, hi: g.b ? Math.max(X + w, g.b.x + g.b.w) : d.w });
    return got;
  }
  desk.onpointerdown = e => {
    // On a Mac a press with Control may count as one of the right button.
    const ctrl = e.ctrlKey && (!e.button || e.button === 2), more = e.shiftKey || e.metaKey || ctrl;
    if (!d || e.button && !ctrl || e.target.closest('.fg-write')) return;
    if (writing) { finish(); render(); }
    const [x0, y0] = at_(e), t = e.target;
    let id = t.closest?.('[data-id]')?.dataset.id;
    // Control, Command or Shift and a press adds one thing to the chosen ones, or takes it out. The dots for lines are not in the way.
    if (tool === 'pick' && (ctrl || e.metaKey) && !t.dataset.size && !t.dataset.bend && !t.dataset.end && !t.dataset.hold && !t.dataset.slide) {
      if (t.dataset.port) id = under(x0, y0)?.id;
      e.preventDefault(); desk.focus({ preventScroll: true });
      press_ = { t: -1e9, x: 0, y: 0 };
      if (id) { const was = sel.has(id); for (const i of mates(new Set([id]))) if (was) sel.delete(i); else sel.add(i); paint(); side(); return; }
      if (ctrl && MAC_) return;
    }
    let moved = false, live = null, done = null;
    aimed = new Set();
    const was_ = state_(), had_ = [new Set(sel), [...past], [...ahead]];
    // Twice on anything, or once on a text that is chosen already, opens its words.
    const twice = tool === 'pick' && !more && !t.dataset.port && !t.dataset.end && !t.dataset.size && !t.dataset.bend && !t.dataset.hold && !t.dataset.slide && (e.timeStamp - press_.t < 500 && Math.hypot(e.clientX - press_.x, e.clientY - press_.y) < 6 || one()?.t === 'text' && one().id === id);
    press_ = tool === 'pick' && !twice ? { t: e.timeStamp, x: e.clientX, y: e.clientY } : { t: -1e9, x: 0, y: 0 };
    const drag = (f, end) => { live = f; done = end; };
    e.preventDefault(); desk.focus({ preventScroll: true });
    if (t.dataset.port || line_()) {
      const o = t.dataset.port && one(), a = o ? { id: o.id, s: t.dataset.port } : hold(x0, y0) || { x: x0, y: y0 };
      note_();
      const l = { id: uid(), t: 'line', role: 'link', kind: t.dataset.port ? 'elbow' : tool, a, b: { x: x0, y: y0 } };
      d.items.push(l); sel = new Set([l.id]);
      drag((x, y, e) => { l.b = aim(x, y, a.id, ends(d, l).p, e); }, () => {
        hover = null; guides = [];
        const p = ends(d, l);
        if (Math.hypot(p.p[0] - p.q[0], p.p[1] - p.q[1]) < 1.5) { d.items.pop(); past.pop(); sel.clear(); }
        tool = 'pick'; changed();
      });
    } else if (tool !== 'pick') {
      const kind = tool === 'formula' ? 'text' : tool.startsWith('path:') ? 'path' : tool, o = { id: uid(), t: kind, ...(kind === 'path' ? { path: path_(tool.slice(5), 22, 18) } : {}), role: { round: 'frame', arrow: 'flow', text: 'text', cube: 'data', can: 'model', brace: 'step' }[kind] || 'step', x: x0, y: y0, w: 0, h: 0 };
      note_();
      // A frame goes behind what it holds.
      if (kind === 'round') d.items.unshift(o); else d.items.push(o);
      sel = new Set([o.id]);
      drag((x, y, e) => { o.x = Math.min(x, x0); o.y = Math.min(y, y0); o.w = Math.abs(x - x0); o.h = Math.abs(y - y0); if (e.shiftKey) o.h = o.w; }, () => {
        const [w, h] = SIZES[kind];
        if (o.w < 2 && o.h < 2) Object.assign(o, { x: x0 - (kind === 'text' ? 0 : w / 2), y: y0 - h / 2, w, h }); else { o.w = Math.max(o.w, 2); o.h = Math.max(o.h, 2); }
        guides = [];
        const f = tool === 'formula'; tool = 'pick'; changed();
        if (f) { o.p = [[{ t: '$\\hat{y} = f(x)$' }]]; write(o, true, true); } else if (kind === 'text') write(o, false, true);
      });
    } else if (t.dataset.end) {
      const l = one(), k = t.dataset.end, other = l[k === 'a' ? 'b' : 'a']; note_();
      drag((x, y, e) => { l[k] = aim(x, y, other.id, ends(d, l)[k === 'a' ? 'q' : 'p'], e); }, () => { hover = null; guides = []; changed(); });
    } else if (t.dataset.slide) {
      // The first or the last part of a line moves beside itself, and its end goes along: on the side of its shape, or free.
      const l = one(), k = t.dataset.slide, i = +t.dataset.way, now = ends(d, l), o = d.items.find(o => o.id === l[k].id), at = now[k === 'a' ? 'p' : 'q'][i]; note_();
      for (const [e, s] of [['a', now.sa], ['b', now.sb]]) { const h = d.items.find(x => x.id === l[e].id); l[e] = { ...l[e], s: h ? faced(s, -quarter(h)) : s }; }
      const mid = o && port(o, l[k].s)[i], half = o && (i ? o.h : o.w) / 2;
      drag((x, y) => { const to = at + (i ? y - y0 : x - x0); if (!o) l[k][i ? 'y' : 'x'] = to; else { const n = Math.max(-half, Math.min(half, to - mid)); l[k].k = Math.abs(n) < 4 / scale() ? 0 : n; } }, () => changed());
    } else if (t.dataset.hold) {
      const l = one(), i = +t.dataset.hold, m = l.m || 0; note_();
      drag((x, y) => { l.m = m + (i ? y - y0 : x - x0); if (Math.abs(l.m) < 4 / scale()) l.m = 0; }, () => changed());
    } else if (t.dataset.bend && one().t === 'arrow') {
      const o = one(), { a, span, wide, tip } = sizes_(o), { way, along, both, round, most } = arrow_(o), bend = t.dataset.bend === 'turn', [u0, v0] = spun(o, x0, y0, true); note_();
      drag((x, y) => {
        let [X, Y] = spun(o, x, y, true); X = (X - u0) * (o.fx ? -1 : 1); Y = (Y - v0) * (o.fy ? -1 : 1);
        const [m, n] = [[X, Y], [Y, -X], [-X, -Y], [-Y, X]][o.dir || 0];
        if (bend) { o.round = +Math.max(0, Math.min(most, round + m)).toFixed(2); return; }
        o.wide = +Math.max(.05, Math.min(1, (wide + (m * way[0] + n * way[1]) * (both ? 1 : 2)) / span)).toFixed(3);
        if (along) o.tip = +Math.max(.05, Math.min(a, tip - m * along) / span).toFixed(3);
      }, () => changed());
    } else if (t.dataset.bend) {
      const o = one(), r0 = corner(o), [u0, v0] = spun(o, x0, y0, true); note_();
      drag((x, y) => { const [u, v] = spun(o, x, y, true); o.r = +Math.max(0, Math.min(o.w / 2, o.h / 2, r0 + u0 - u + v - v0)).toFixed(2); }, () => changed());
    } else if (t.dataset.size) {
      const o = one(), k = t.dataset.size, b = { x: o.x, y: o.y, w: o.w, h: o.h }, not = new Set([o.id]); note_();
      drag((x, y, e) => {
        let [l, u, r, n] = [b.x, b.y, b.x + b.w, b.y + b.h];
        [x, y] = spun({ ...b, turn: o.turn }, x, y, true);
        const [sx, sy] = o.turn ? [0, 0] : snap(x, y, 0, 0, not, /[ew]/.test(k) ? [0] : [], /[ns]/.test(k) ? [0] : []);
        x += sx; y += sy;
        if (k.includes('w')) l = Math.min(x, r - 1); if (k.includes('e')) r = Math.max(x, l + 1); if (k.includes('n')) u = Math.min(y, n - 1); if (k.includes('s')) n = Math.max(y, u + 1);
        if (o.t === 'image' || e.shiftKey) { const f = b.w / b.h; if (/[ew]/.test(k)) { const h = (r - l) / f; if (k.includes('n')) u = n - h; else n = u + h; } else { r = l + (n - u) * f; } }
        Object.assign(o, { x: l, y: u, w: r - l, h: n - u }); fit_text([o]);
        // The corner on the other side stays where it is.
        if (o.turn) { const [cx, cy] = spun({ ...b, turn: o.turn }, o.x + o.w / 2, o.y + o.h / 2); o.x = cx - o.w / 2; o.y = cy - o.h / 2; }
      }, () => { guides = []; changed(); });
    } else if (id) {
      // A press on one of several chosen things chooses that one, and one more press in a group its part alone.
      const held = sel.size > 1 && sel.has(id) && !e.shiftKey && !e.altKey;
      const o = d.items.find(o => o.id === id);
      if (e.shiftKey) { const m = mates(new Set([id])); for (const i of m) if (sel.has(id) && i !== id || !sel.has(id)) sel.add(i); else sel.delete(i); if (e.shiftKey && o.g && !sel.has(id)) for (const i of m) sel.delete(i); }
      else if (e.altKey) sel = new Set([id]);
      else if (!sel.has(id)) sel = mates(new Set([id]));
      const label = t.dataset.label && o.t === 'line' && sel.size === 1;
      const all = e.altKey ? new Set(sel) : carried();
      const mine = d.items.filter(o => all.has(o.id)), was = mine.map(copy), boxes = mine.filter(o => o.t !== 'line').map(o => bounds(d, o)), X = Math.min(...boxes.map(b => b.x)), Y = Math.min(...boxes.map(b => b.y)), W = Math.max(...boxes.map(b => b.x + b.w)) - X, H = Math.max(...boxes.map(b => b.y + b.h)) - Y, before = state_();
      drag((x, y, e) => {
        if (!moved) { past.push(before); ahead = []; if (!label) { let_go(all); mine.forEach((o, i) => { if (o.t === 'line') was[i] = copy(o); }); } }
        if (label) { o.lx = (was[0].lx || 0) + x - x0; o.ly = (was[0].ly || 0) + y - y0; return; }
        let dx = x - x0, dy = y - y0;
        if (e.shiftKey) if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0;
        if (boxes.length && !e.metaKey) { const s = snap(X + dx, Y + dy, W, H, all, undefined, undefined, mine.length === 1 && !mine[0].fx && !mine[0].fy && !mine[0].turn ? deep(mine[0]) : 0); if (!e.shiftKey || dx) dx += s[0]; if (!e.shiftKey || dy) dy += s[1]; }
        mine.forEach((o, i) => { const w = was[i]; if (o.t === 'line') { for (const k of 'ab') if (!o[k].id) { o[k].x = w[k].x + dx; o[k].y = w[k].y + dy; } } else { o.x = w.x + dx; o.y = w.y + dy; } });
      }, () => { guides = []; if (moved) changed(); else { if (held) { const m = mates(new Set([id])); sel = m.size < sel.size ? m : new Set([id]); } paint(); side(); } });
    } else {
      const had = more ? new Set(sel) : new Set();
      sel = new Set(had);
      drag((x, y) => { band = { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) }; sel = mates(new Set([...had, ...d.items.filter(o => { const b = bounds(d, o); return b.x >= band.x && b.y >= band.y && b.x + b.w <= band.x + band.w && b.y + b.h <= band.y + band.h; }).map(o => o.id)])); }, () => { band = null; paint(); side(); });
    }
    try { desk.setPointerCapture(e.pointerId); } catch {}
    const go = e => { const [x, y] = at_(e); if (!moved && Math.hypot(x - x0, y - y0) * scale() < 3) return; live(x, y, e); moved = true; paint(); };
    const off = () => { desk.removeEventListener('pointermove', go); desk.removeEventListener('pointerup', up); desk.removeEventListener('pointercancel', up); document.removeEventListener('keydown', esc, true); };
    // Escape while the button is held: everything is as it was before the press.
    const esc = k => { if (k.key !== 'Escape') return; k.preventDefault(); k.stopImmediatePropagation(); off(); if (!d) return; [d.items, d.styles, d.w, d.h, d.page, d.size, d.lw] = again_(was_); [sel, past, ahead] = had_; hover = band = null; guides = []; tool = 'pick'; paint(); side(); };
    const up = u => { off(); done(); if (twice && !moved && u.type === 'pointerup') open_words(e); };
    desk.addEventListener('pointermove', go); desk.addEventListener('pointerup', up); desk.addEventListener('pointercancel', up); document.addEventListener('keydown', esc, true);
    paint();
  };
  const MAC_ = /Mac/.test(navigator.platform);
  let run_ = null;
  // The right button: what PowerPoint offers there and a figure needs.
  desk.addEventListener('contextmenu', e => {
    if (e.target.closest('.fg-write')) return;
    e.preventDefault();
    if (!d || MAC_ && e.ctrlKey && e.button !== 2) return;
    if (writing) finish();
    tool = 'pick';
    const id = e.target.closest('[data-id]')?.dataset.id || under(...at_(e))?.id;
    if (id ? !sel.has(id) : !e.target.closest('[data-size],[data-port],[data-end],[data-bend],[data-hold],[data-slide]')) sel = id ? mates(new Set([id])) : new Set();
    paint(); side(); desk.focus({ preventScroll: true });
    const o = one(), held = chosen().some(o => o.g), K = k => MAC_ ? k : k.replace('⌥⌘', 'Ctrl+Alt+').replace('⇧⌘', 'Ctrl+Shift+').replace('⌘', 'Ctrl+');
    const all = sel.size ? [['d-cut', 'Cut', '⌘X'], ['d-copy', 'Copy', '⌘C'], ['d-paste', 'Paste', '⌘V'], ['o-twin', 'Duplicate', '⌘D'], null,
      ...(o?.t === 'image' ? [['d-swap', 'Change the picture…']] : o ? [['d-write', 'Edit the text', '↩']] : []), ...(o?.was ? [['d-parts', 'Back to shapes']] : []), ...(o?.t === 'image' ? [] : [['d-flat', 'Turn into a picture']]), ['d-photo', 'Copy as a picture'], null, ['d-look', 'Copy the look', '⌥⌘C'], ...(look_ ? [['d-use', 'Use the copied look', '⌥⌘V']] : []), null,
      ['o-front', 'Bring to the front'], ['o-up', 'Bring forward'], ['o-down', 'Send backward'], ['o-back', 'Send to the back'], null,
      ...(held || sel.size > 1 ? [['d-group', held ? 'Ungroup' : 'Group', held ? '' : '⌘G'], null] : []), ['o-drop', 'Delete', '⌫']]
      : [['d-paste', 'Paste', '⌘V'], ['d-all', 'Select all', '⌘A']];
    const x = e.clientX, y = e.clientY;
    menu(q('spot'), '', all.map(i => i && i.slice(0, 2)), '', k => ({ 'd-cut': () => { take(); remove(); }, 'd-copy': take, 'd-paste': paste_here, 'o-twin': () => { take(); paste(); }, 'd-swap': () => { swap_ = o.id; q('pick').click(); }, 'd-write': () => write(o, true), 'd-flat': () => as_picture(), 'd-photo': () => as_picture(true), 'd-parts': as_shapes, 'd-look': copy_look, 'd-use': use_look, 'o-front': () => lift(true), 'o-back': () => lift(false), 'o-up': () => step_(true), 'o-down': () => step_(false), 'd-group': group, 'o-drop': remove, 'd-all': () => { sel = new Set(d.items.map(o => o.id)); paint(); side(); } })[k]());
    const keys_ = all.filter(Boolean); [...$('menu').querySelectorAll('button')].forEach((b, i) => { if (keys_[i]?.[2]) b.append(el_('kbd', '', K(keys_[i][2]))); });
    place_at($('menu'), new DOMRect(x, y, 1, 1));
  });
  // Pasting from a menu has no event of its own, so a picture is asked for.
  async function paste_here() {
    const c = WEB ? null : await invoke('copied', { look: true }).catch(() => null);
    if (!(clip.length && (WEB || c && c.count === mine))) try { for (const i of await navigator.clipboard.read()) { const t = i.types.find(t => t.startsWith('image/')); if (t) return picture(await i.getType(t)); } } catch {}
    paste_any();
  }
  let swap_ = null;
  desk.addEventListener('pointermove', e => { if (!d || e.buttons || !line_()) return; const h = hold(...at_(e)); if (h?.id !== hover?.id || h?.s !== hover?.s) { hover = h; paint(); } });
  // The page is drawn anew at each press, so the system does not see a double click here. Two presses at one place are counted instead.
  let press_ = { t: 0, x: 0, y: 0 };
  function open_words(e) {
    const [x, y] = at_(e), hit = document.elementsFromPoint(e.clientX, e.clientY).map(n => n.closest?.('#fg-page [data-id]')).find(Boolean), o = hit && d.items.find(o => o.id === hit.dataset.id) || under(x, y)
      || d.items.filter(o => o.role === 'frame' && x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (o) write(o, false);
  }
  desk.ondblclick = e => { if (!writing && tool === 'pick' && !e.target.closest('.fg-write')) open_words(e); };
  desk.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom_to(zoom * Math.exp(-e.deltaY / 200), e); }, { passive: false });
  function zoom_to(z, e) {
    if (writing) finish();
    const r = desk.getBoundingClientRect(), px = e ? e.clientX : r.left + r.width / 2, py = e ? e.clientY : r.top + r.height / 2, b = sheet.getBoundingClientRect(), x = (px - b.left) / scale(), y = (py - b.top) / scale();
    zoom = Math.max(.2, Math.min(6, z)); render();
    const a = sheet.getBoundingClientRect(); desk.scrollLeft += a.left + x * scale() - px; desk.scrollTop += a.top + y * scale() - py;
  }
  function zoom_fit() { const w = desk.clientWidth - 72, h = desk.clientHeight - 72; if (w > 50) { zoom = Math.max(.2, Math.min(2.5, w / (d.w * PX), h / (d.h * PX))); paint(); } }

  // ---- Commands
  const lift = up => act(() => { const s = chosen(), r = d.items.filter(o => !sel.has(o.id)); d.items = up ? [...r, ...s] : [...s, ...r]; });
  // One step: past the next thing that lies over or under what is chosen.
  function step_(up) {
    const ids = carried(), s = d.items.filter(o => ids.has(o.id)), b = s.map(o => bounds(d, o)), meets = o => { const q = bounds(d, o); return b.some(a => a.x < q.x + q.w && q.x < a.x + a.w && a.y < q.y + q.h && q.y < a.y + a.h); }, at = s.map(o => d.items.indexOf(o)), rest = d.items.map((o, i) => [o, i]).filter(([o]) => !ids.has(o.id));
    const next = up ? rest.find(([o, i]) => i > Math.min(...at) && meets(o) && i > at.find(n => n > Math.min(...at) - 1)) : rest.filter(([o, i]) => i < Math.max(...at) && meets(o)).at(-1);
    if (!next) return;
    act(() => { const l = rest.map(([o]) => o), i = l.indexOf(next[0]); l.splice(up ? i + 1 : i, 0, ...s); d.items = l; });
  }
  // The look of one shape for others: its colors, line and letters, without its words and size.
  let look_ = null;
  function copy_look() {
    const o = one() || chosen()[0]; if (!o) return;
    look_ = { line: o.t === 'line', text: o.t === 'text', fill: look(d, o, 'fill'), edge: look(d, o, 'line'), ink: look(d, o, 'ink'), ...copy(Object.fromEntries(['grad', 'fade', 'shade', 'lw', 'dash', 'size', 'bold', 'align', 'va', 'lead', 'ha', 'hb'].filter(k => o[k] !== undefined).map(k => [k, o[k]]))) };
  }
  function use_look() {
    if (!look_) return;
    const l = look_, put = (o, ...ks) => { for (const k of ks) if (l[k] === undefined) delete o[k]; else o[k] = copy(l[k]); };
    act(() => {
      const all = chosen().filter(o => o.t !== 'image'), tight = snug(all);
      for (const o of all) {
        if (o.t !== 'text' && !l.text) { o.line = l.edge; put(o, 'lw', 'dash'); if (o.t === 'line' && l.line) put(o, 'ha', 'hb'); }
        if (o.t !== 'line' && o.t !== 'text' && !o.open && !l.line && !l.text) { o.fill = l.fill; put(o, 'grad', 'fade'); if (o.t === 'cube' || o.t === 'can') put(o, 'shade'); }
        o.ink = l.ink; o.p?.flat().forEach(r => { delete r.c; }); put(o, 'size', 'bold'); if (o.t !== 'line') put(o, 'align', 'lead'); if (o.t !== 'line' && o.t !== 'text') put(o, 'va');
      }
      fit_text(all); hug(tight);
    });
  }
  function align(k) {
    const all = chosen().filter(o => o.t !== 'line'), units = [];
    for (const o of all) { const u = o.g && units.find(u => u[0].g === o.g); if (u) u.push(o); else units.push([o]); }
    const b = units.map(l => { const u = l, e = l.map(o => bounds(d, o)), x = Math.min(...e.map(o => o.x)), y = Math.min(...e.map(o => o.y)), h = u.length === 1 ? spun(u[0], ...heart(u[0])) : null, w = Math.max(...e.map(o => o.x + o.w)) - x, t = Math.max(...e.map(o => o.y + o.h)) - y; return { u, x, y, w, h: t, cx: h ? h[0] : x + w / 2, cy: h ? h[1] : y + t / 2 }; });
    // One thing alone is set against the page.
    const X = b.length > 1 ? Math.min(...b.map(b => b.x)) : 0, Y = b.length > 1 ? Math.min(...b.map(b => b.y)) : 0, R = b.length > 1 ? Math.max(...b.map(b => b.x + b.w)) : d.w, D = b.length > 1 ? Math.max(...b.map(b => b.y + b.h)) : d.h, by = (b, x, y) => { for (const o of b.all) shift(o, x, y); };
    for (const x of b) x.all = [...x.u, ...within_(x.u).filter(o => !sel.has(o.id))];
    act(() => {
      if (k === 'across' || k === 'down') {
        if (b.length < 3) return;
        const [p, s] = k === 'across' ? ['x', 'w'] : ['y', 'h']; b.sort((a, c) => a[p] - c[p]);
        const gap = (b.at(-1)[p] + b.at(-1)[s] - b[0][p] - b.reduce((n, b) => n + b[s], 0)) / (b.length - 1);
        let at = b[0][p]; for (const x of b) { by(x, p === 'x' ? at - x.x : 0, p === 'y' ? at - x.y : 0); at += x[s] + gap; }
        return;
      }
      const mx = b.length > 1 ? b.reduce((n, b) => n + b.cx, 0) / b.length : d.w / 2, my = b.length > 1 ? b.reduce((n, b) => n + b.cy, 0) / b.length : d.h / 2;
      for (const x of b) by(x, { left: X - x.x, center: mx - x.cx, right: R - x.x - x.w }[k] || 0, { top: Y - x.y, middle: my - x.cy, bottom: D - x.y - x.h }[k] || 0);
    });
  }
  function turn() { act(() => { for (const o of chosen()) if (['can', 'arrow', 'brace'].includes(o.t)) { const cx = o.x + o.w / 2, cy = o.y + o.h / 2; o.dir = o.t === 'can' ? o.dir ? 0 : 1 : ((o.dir || 0) + 1) % 4; [o.w, o.h] = [o.h, o.w]; o.x = cx - o.w / 2; o.y = cy - o.h / 2; } }); }
  // What stands inside a frame goes with it.
  const inside_ = (x, f) => { const b = bounds(d, x); return x !== f && b.x >= f.x - .1 && b.y >= f.y - .1 && b.x + b.w <= f.x + f.w + .1 && b.y + b.h <= f.y + f.h + .1; };
  // What lies in a frame goes along with it. Where two frames lie over each other, a thing goes with its own: the last frame behind it, else the first before it.
  function within_(l) {
    const mine = l.filter(f => f.role === 'frame'), all = d.items.filter(f => f.role === 'frame'), at = new Map(d.items.map((o, i) => [o, i]));
    const nearer = (g, f, x) => { const [i, j, k] = [at.get(g), at.get(f), at.get(x)]; return i < k ? j > k || i > j : j > k && i < j; };
    return d.items.filter(x => mine.some(f => inside_(x, f) && !all.some(g => g !== f && g !== x && inside_(x, g) && !inside_(g, f) && !inside_(f, g) && nearer(g, f, x))));
  }
  // A frame that is chosen together with things in it, as after pasting or in a group, takes those and nothing else.
  const carried = () => { const l = chosen(); return new Set([...sel, ...within_(l.filter(f => f.role === 'frame' && !l.some(x => inside_(x, f)))).map(o => o.id)]); };
  // A quarter turn or a flip of everything chosen, around its middle. Words turn with their shape, but are never mirrored.
  function pose(k) {
    const ids = carried(), all = d.items.filter(o => ids.has(o.id)), body = all.filter(o => o.t !== 'line'), e = (body.length ? body : all).map(o => bounds(d, o));
    const X = (Math.min(...e.map(b => b.x)) + Math.max(...e.map(b => b.x + b.w))) / 2, Y = (Math.min(...e.map(b => b.y)) + Math.max(...e.map(b => b.y + b.h))) / 2;
    const q = { left: -1, right: 1 }[k] || 0, h = k === 'h';
    const at = (x, y) => q ? [X - q * (y - Y), Y + q * (x - X)] : h ? [2 * X - x, y] : [x, 2 * Y - y];
    const other = s => s && (q ? faced(s, q) : h ? { e: 'w', w: 'e' }[s] || s : { n: 's', s: 'n' }[s] || s);
    act(() => {
      // How a line runs is asked before anything moves.
      const runs = new Map(all.filter(o => o.t === 'line' && o.m).map(l => [l, route(d, l).hold?.[1]]));
      for (const l of d.items) if (l.t === 'line') {
        const mine = ids.has(l.id), held = ['a', 'b'].every(e => l[e].id && ids.has(l[e].id));
        if (!mine && !held) continue;
        for (const e of [l.a, l.b]) {
          if (!e.id) { [e.x, e.y] = at(e.x, e.y); if (e.s) e.s = other(e.s); } else if (!q && ids.has(e.id) && e.s) { if (e.k && h === (e.s === 'n' || e.s === 's')) e.k = -e.k; e.s = other(e.s); }
        }
        const i = runs.get(l);
        if (l.m && i !== undefined && (q ? q > 0 === (i === 1) : h === (i === 0))) l.m = -l.m;
        delete l.lx; delete l.ly;
      }
      for (const o of body) {
        const [cx, cy] = at(o.x + o.w / 2, o.y + o.h / 2), t = (((q ? (o.turn || 0) + q * 90 : -(o.turn || 0)) % 360) + 360) % 360;
        o.x = cx - o.w / 2; o.y = cy - o.h / 2;
        if (t) o.turn = t; else delete o.turn;
        // Turned upside down and mirrored both ways a plain box is the same, so nothing is noted.
        if (!q && !['rect', 'round', 'ellipse', 'text'].includes(o.t)) { const f = h ? 'fx' : 'fy'; if (o[f]) delete o[f]; else o[f] = true; }
      }
    });
  }
  const sized = () => [...sel].map(id => d.items.find(o => o.id === id)).filter(o => o && o.t !== 'line');
  function same(k) { const [a, ...r] = sized(); if (r.length) act(() => { for (const o of r) { const [cx, cy] = [o.x + o.w / 2, o.y + o.h / 2], w = k === 'h' ? o.w : a.w, h = k === 'w' ? o.h : a.h; Object.assign(o, { x: cx - w / 2, y: cy - h / 2, w, h }); } fit_text(r); }); }
  function group() { const all = chosen(); act(() => { if (all.some(o => o.g)) all.forEach(o => { delete o.g; }); else { const g = uid(); all.forEach(o => { o.g = g; }); } }); }
  function remove() {
    if (!sel.size) return;
    act(() => {
      // A line whose shape is gone keeps its place with a loose end.
      for (const l of d.items) if (l.t === 'line' && !sel.has(l.id)) { const p = ends(d, l); if (l.a.id && sel.has(l.a.id)) l.a = { x: p.p[0], y: p.p[1] }; if (l.b.id && sel.has(l.b.id)) l.b = { x: p.q[0], y: p.q[1] }; }
      d.items = d.items.filter(o => !sel.has(o.id)); sel.clear();
    });
  }
  // The chosen shapes as one picture, in their place or only to be pasted. It remembers the shapes, so that they can be changed again.
  async function as_picture(stay) {
    const at = d, all = d.items.filter(o => sel.has(o.id));
    if (!all.length) return;
    try {
      const c = await cutout(d, all);
      if (d !== at || all.some(o => !d.items.includes(o))) return;
      const o = { id: uid(), t: 'image', role: 'text', ...c, was: loose_ends(copy(all)) };
      if (stay) { take(); clip = [o]; return say('Copied as a picture. Paste it here or in another figure.'); }
      const next = d.items.slice(d.items.indexOf(all.at(-1)) + 1).find(o => !sel.has(o.id));
      remove();
      // One step back undoes both.
      d.items.splice(next ? d.items.indexOf(next) : d.items.length, 0, o); sel = new Set([o.id]); changed();
    } catch (e) { say(String(e.message || e), true); }
  }
  function as_shapes() {
    const o = one();
    if (!o?.was) return;
    act(() => {
      const ids = new Map(o.was.map(x => [x.id, uid()])), gs = new Map(), fresh = copy(o.was), e = extent(fresh);
      for (const x of fresh) { x.id = ids.get(x.id); if (x.g) { if (!gs.has(x.g)) gs.set(x.g, uid()); x.g = gs.get(x.g); } if (x.t === 'line') for (const k of 'ab') if (x[k].id) x[k].id = ids.get(x[k].id); shift(x, o.x + o.w / 2 - e.x - e.w / 2, o.y + o.h / 2 - e.y - e.h / 2); }
      d.items.splice(d.items.indexOf(o), 1, ...fresh); sel = new Set(fresh.map(x => x.id));
    });
  }
  let late = 0;
  // A line that is copied without the shapes it holds on to remembers where its ends are.
  const loose_ends = l => { const in_ = new Set(l.map(o => o.id)); for (const o of l) if (o.t === 'line') { const p = ends(d, o); for (const [k, at, s] of [['a', p.p, p.sa], ['b', p.q, p.sb]]) if (o[k].id && !in_.has(o[k].id)) o[k] = { x: at[0], y: at[1], s }; } return l; };
  const take = () => { clip = loose_ends(copy(chosen())); mine = null; if (!WEB) invoke('copied', { look: false }).then(c => { mine = c.count; }, () => {}); };
  // The last copy counts: shapes from here, shapes from PowerPoint, or a picture.
  let mine = null;
  async function paste_any(f) {
    const at = d, c = WEB ? null : await invoke('copied', { look: true }).catch(() => null);
    if (d !== at) return;
    if (clip.length && c && c.count === mine) return paste();
    const S = c?.files && FROMPPT.copied(c.files);
    if (S) try { if (await paste_shapes(S)) return; } catch (e) { console.error(e); }
    if (d !== at) return;
    if (f) picture(f); else paste();
  }
  async function paste_shapes(S) {
    const at = d;
    await load_math();
    let k = d.w / (S.w / 36000), got = await FROMPPT.read(S, S.all[0], k, TOOLS_);
    if (!got.items.length || d !== at) return false;
    let e = extent(got.items);
    if (e.w > d.w - 4) { k *= (d.w - 4) / e.w; got = await FROMPPT.read(S, S.all[0], k, TOOLS_); e = extent(got.items); if (d !== at) return false; }
    for (const o of got.items) { shift(o, (d.w - e.w) / 2 - e.x, Math.max(2, (d.h - e.h) / 2) - e.y); rounded(o); }
    act(() => { d.items.push(...got.items); sel = new Set(got.items.map(o => o.id)); });
    say(got.notes.length ? `Pasted from PowerPoint. ${got.notes.join('. ')}.` : 'Pasted from PowerPoint');
    return true;
  }
  function paste(by = 5) {
    if (!clip.length) return;
    act(() => {
      const ids = new Map(clip.map(o => [o.id, uid()])), gs = new Map(), fresh = copy(clip);
      for (const o of fresh) { o.id = ids.get(o.id); if (o.g) { if (!gs.has(o.g)) gs.set(o.g, uid()); o.g = gs.get(o.g); } if (o.t === 'line') for (const k of 'ab') { const e = o[k]; if (e.id) { if (ids.has(e.id)) e.id = ids.get(e.id); else o[k] = { x: e.x ?? d.w / 2, y: e.y ?? d.h / 2 }; } } shift(o, by, by); }
      // A picture that is larger than this page becomes smaller.
      if (fresh.length === 1 && fresh[0].t === 'image' && !fresh[0].turn) { const o = fresh[0], k = Math.min(1, d.w * .9 / o.w, d.h * .9 / o.h); if (k < 1 && (o.w > d.w || o.h > d.h)) Object.assign(o, { w: o.w * k, h: o.h * k, x: d.w * (1 - o.w * k / d.w) / 2, y: d.h * (1 - o.h * k / d.h) / 2 }); }
      // What was copied on a larger page comes onto this one.
      const e = extent(fresh);
      if (e.x > d.w - 3 || e.y > d.h - 3 || e.x + e.w < 3 || e.y + e.h < 3) for (const o of fresh) shift(o, Math.max(0, (d.w - e.w) / 2) - e.x, Math.max(0, (d.h - e.h) / 2) - e.y);
      d.items.push(...fresh); sel = new Set(fresh.map(o => o.id)); clip = loose_ends(copy(fresh));
    });
  }
  async function picture(f) {
    try {
      const src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); }), i = new Image();
      await new Promise((ok, no) => { i.onload = ok; i.onerror = () => no(new Error('This picture cannot be shown. Use PNG, JPEG or SVG.')); i.src = src; });
      let data = src;
      const k = Math.min(1, 3000 / Math.max(i.naturalWidth, i.naturalHeight));
      if (k < 1 || !/^data:image\/(png|jpeg)/.test(src)) { const c = document.createElement('canvas'), up = /svg/.test(f.type) ? 3 : k; c.width = i.naturalWidth * up; c.height = i.naturalHeight * up; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); data = c.toDataURL('image/png'); }
      // Another picture in the place of one: as wide as it was.
      const old = swap_ && d.items.find(o => o.id === swap_); swap_ = null;
      if (old) return act(() => { const h = old.w * i.naturalHeight / i.naturalWidth; old.y += (old.h - h) / 2; old.h = h; old.src = data; delete old.was; });
      const w = Math.min(d.w * .4, i.naturalWidth / PX), h = w * i.naturalHeight / i.naturalWidth, o = { id: uid(), t: 'image', role: 'text', src: data, x: (d.w - w) / 2, y: Math.max(0, (d.h - h) / 2), w, h };
      act(() => { d.items.push(o); sel = new Set([o.id]); });
    } catch (e) { say(String(e.message || e), true); }
  }
  // Keys belong to a menu that is open, and to the file in the pane on the right after a press there.
  let elsewhere_ = false;
  document.addEventListener('pointerdown', e => { elsewhere_ = !!e.target.closest?.('#pdf'); }, true);
  const other_ = e => $('menu').matches(':popover-open') || !$('pdf').hidden && ($('pdf').contains(e.target) || elsewhere_ && !box.contains(e.target));
  function keys(e) {
    if (!d || box.hidden || writing || other_(e) || document.querySelector('dialog[open]') || e.target.matches?.('input,select,textarea,[contenteditable=true]')) return;
    // Enter and Space on a button that the keyboard reached press that button.
    if ((e.key === 'Enter' || e.key === ' ') && (e.target.closest?.('[popover],[role=menu]') || e.target.closest?.('button')?.matches(':focus-visible'))) return;
    const c = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), stop = f => { e.preventDefault(); e.stopPropagation(); f(); };
    if (c && k === 'z') return stop(() => e.shiftKey ? step(ahead, past) : step(past, ahead));
    if (c && k === 'y') return stop(() => step(ahead, past));
    if (c && k === 's') return stop(save);
    if (c && k === 'a') return stop(() => { sel = new Set(d.items.map(o => o.id)); paint(); side(); });
    if (c && e.altKey && e.code === 'KeyC' && sel.size) return stop(copy_look);
    if (c && e.altKey && e.code === 'KeyV') return stop(use_look);
    if (c && k === 'c' && sel.size) return stop(take);
    if (c && k === 'x' && sel.size) return stop(() => { take(); remove(); });
    if (c && k === 'd' && sel.size) return stop(() => { take(); paste(); });
    // A menu that sees nothing to paste into keeps the paste event to itself.
    if (c && k === 'v' && clip) { clearTimeout(late); late = setTimeout(() => paste_any(), 150); return; }
    if (c && k === 'g' && (sel.size > 1 || e.shiftKey && chosen().some(o => o.g))) return stop(group);
    if (c && e.shiftKey && e.code === 'Digit8' && chosen().some(o => o.t !== 'image')) return stop(() => dots_(chosen().filter(o => o.t !== 'image')));
    if (c && (k === '=' || k === '+' || k === '-' || k === '0')) return stop(() => k === '0' ? zoom_to(1) : zoom_to(zoom * (k === '-' ? .8 : 1.25)));
    if (c) return;
    if ((k === 'delete' || k === 'backspace') && sel.size) return stop(remove);
    if (k === 'escape') return stop(() => { tool = 'pick'; hover = null; sel.clear(); paint(); side(); });
    if (k === 'enter' && one()) return stop(() => write(one(), true));
    const way = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    // One press is one point of the screen, so a closer look gives finer steps. With Shift it is ten. A run of presses is undone at once.
    if (way && sel.size) return stop(() => {
      const by = (e.shiftKey ? 10 : 1) / scale(), all = carried(), on = [...sel].join();
      if (!(run_ && run_.on === on && past.length && past.at(-1) === run_.was && Date.now() - run_.at < 800)) { note_(); let_go(all); }
      for (const o of d.items) if (all.has(o.id)) shift(o, way[0] * by, way[1] * by);
      run_ = { on, was: past.at(-1), at: Date.now() };
      changed();
    });
    // Letters go into the shape that is chosen. The box for them opens before the letter arrives.
    if (e.key.length === 1 && k !== ' ' && !e.altKey && one() && !['image', 'line'].includes(one().t)) return write(one(), false);
    const t = { v: 'pick', l: 'elbow', t: 'text' }[k];
    if (t && !e.altKey) stop(() => use(t));
  }
  document.addEventListener('keydown', keys, true);
  document.addEventListener('beforepaste', e => { if (d && !box.hidden && !writing && !other_(e) && !e.target.matches?.('input,textarea,[contenteditable=true]')) e.preventDefault(); });
  document.addEventListener('paste', e => {
    clearTimeout(late);
    if (!d || box.hidden || writing || other_(e) || e.target.matches?.('input,textarea,[contenteditable=true]')) return;
    const f = [...e.clipboardData?.files || []].find(f => f.type.startsWith('image/'));
    e.preventDefault(); e.stopPropagation();
    paste_any(f);
  }, true);
  box.querySelectorAll('[data-tool]').forEach(b => { if (b.dataset.tool === 'formula') b.onmousedown = e => { if (writing) e.preventDefault(); }; b.onclick = () => b.dataset.tool === 'image' ? q('pick').click() : b.dataset.tool === 'formula' && writing ? formula_(writing.o) : use(tool === b.dataset.tool ? 'pick' : b.dataset.tool); });
  q('pick').addEventListener('cancel', () => { swap_ = null; });
  q('pick').onchange = () => { const f = q('pick').files[0]; q('pick').value = ''; if (f) picture(f); };
  desk.ondragover = e => e.preventDefault();
  desk.ondrop = e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(f => f.type.startsWith('image/')); if (f) picture(f); };
  q('undo').onclick = () => step(past, ahead);
  q('redo').onclick = () => step(ahead, past);
  q('same').onclick = () => { const a = sized()[0], t = plain(a.p).replace(/\s+/g, ' ').trim(); menu(q('same'), `As large as ${t ? `“${t.slice(0, 24)}${t.length > 24 ? '…' : ''}”` : 'the one you chose first'}`, [['s-w', 'Same width'], ['s-h', 'Same height'], ['s-both', 'Same width and height']], '', k => same(k.slice(2))); };
  q('pose').onclick = () => menu(q('pose'), '', [['t-left', 'Rotate left'], ['t-right', 'Rotate right'], null, ['t-h', 'Flip left to right'], ['t-v', 'Flip top to bottom'], ...(chosen().some(o => ['can', 'arrow', 'brace'].includes(o.t)) ? [null, ['t-shape', 'Turn, but keep the words level']] : [])], '', k => k === 't-shape' ? turn() : pose(k.slice(2)));
  q('group').onclick = group;
  q('shapes').onclick = () => { menu(q('shapes'), '', MORE_, tool.slice(5), k => use('path:' + k)); [...$('menu').querySelectorAll('button')].forEach((b, i) => { b.insertAdjacentHTML('afterbegin', thumb_(MORE_[i][0])); b.firstChild.classList.add('icon'); b.title = MORE_[i][1]; }); };
  q('align').onclick = () => menu(q('align'), chosen().filter(o => o.t !== 'line').length > 1 ? '' : 'On the page', [['a-left', 'Left'], ['a-center', 'Center'], ['a-right', 'Right'], null, ['a-top', 'Top'], ['a-middle', 'Middle'], ['a-bottom', 'Bottom'], null, ['a-across', 'Same space across'], ['a-down', 'Same space down']], '', k => align(k.slice(2)));
  q('order').onclick = () => menu(q('order'), '', [['o-front', 'Bring to the front'], ['o-up', 'Bring forward'], ['o-down', 'Send backward'], ['o-back', 'Send to the back'], null, ['o-twin', 'Duplicate'], ['o-drop', 'Delete']], '', k => ({ front: () => lift(true), back: () => lift(false), up: () => step_(true), down: () => step_(false), twin: () => { take(); paste(); }, drop: remove })[k.slice(2)]());
  q('less').onclick = () => zoom_to(zoom * .8);
  q('more').onclick = () => zoom_to(zoom * 1.25);
  q('zoom').onclick = () => zoom_to(1);
  q('fit').onclick = zoom_fit;
  q('title').onchange = () => { d.title = q('title').value.trim() || 'Figure'; q('title').value = d.title; changed(); Papers.tab_figure(d); };
  q('title').onkeydown = e => { if (e.key === 'Enter') q('title').blur(); };

  const file_ = ext => `${d.title || 'Figure'}.${ext}`;
  async function save_as(k) {
    if (writing) finish();
    q('export').disabled = true;
    try {
      await ready(d);
      const at = k === 'pdf' || k === 'svg' ? await invoke('export_figure', { name: file_(k), svg: svg(d) }) : await invoke('export_figure', { name: file_('png'), data: await png(d, +k) });
      if (at) say(`Saved as ${at.split(/[\\/]/).pop()}`);
    } catch (e) { say(String(e.message || e), true); }
    q('export').disabled = false;
  }
  q('export').onclick = () => menu(q('export'), '', [['pdf', 'PDF', 'For journals and LaTeX. Lines and words stay sharp'], ['svg', 'SVG', 'For other drawing programs'], null, ['600', 'PNG, 600 dpi', 'For Word and journals'], ['300', 'PNG, 300 dpi', 'Smaller file']], '', save_as);

  // ---- Into the paper
  const for_paper = async x => ({ id: x.id, at: x.rev, title: x.title, mm: x.w, data: `data:image/png;base64,${await png(x, 600)}` });
  // A figure of Write & Draw for a picture that stands in the open paper.
  async function give(id) {
    const x = await invoke('paper_load', { kind: 'drawings', id }), paper = Papers.doc?.id, mine = Papers.all().find(p => p.id === paper)?.folder;
    const r = await for_paper(x);
    if (x.temp) { delete x.temp; if (mine) x.folder = mine; x.papers = [...new Set([...(x.papers || []), paper])]; await invoke('paper_save', { kind: 'drawings', doc: x }); } else await belongs(x, paper);
    return r;
  }
  const sight = async id => { const f = await invoke('paper_load', { kind: 'drawings', id }); await ready(f); return URL.createObjectURL(new Blob([svg(f)], { type: 'image/svg+xml' })); };
  async function put() {
    if (writing) finish();
    if (!d.items.length) return say('Draw something first.');
    const go = async paper => {
      q('put').disabled = true;
      try {
        const x = await for_paper(d);
        // A figure of a paper is no longer a temporary one. It goes to the folder of the paper.
        const mine = Papers.all().find(p => p.id === (paper || Papers.doc?.id))?.folder;
        if (d.temp) { delete d.temp; if (mine) d.folder = mine; dirty = true; }
        if (!d.papers?.includes(paper || Papers.doc?.id)) { await belongs(d, paper || Papers.doc?.id); dirty = true; }
        await save();
        if (paper) { await Papers.open_id(paper); if (Papers.doc?.id !== paper) return; }
        const n = await Papers.put_drawn(x);
        await shut(true);
        say(n ? 'The figure in the paper is up to date.' : 'The figure is in the paper. Write its caption below it.');
      } catch (e) { say(String(e.message || e), true); } finally { q('put').disabled = false; }
    };
    if (Papers.doc) return go();
    const all = Papers.all();
    if (!all.length) return say('Start a paper in Write & Draw first. The figure is saved.');
    menu(q('put'), 'Put it in', all.slice(0, 12).map(p => ['=' + p.id, p.name]), '', k => go(k.slice(1)));
  }
  q('put').onclick = put;
  async function shut(put_) {
    if (!d) return;
    if (writing) finish();
    await save();
    // What is not saved yet is not closed without a word.
    for (let n = 0; d && dirty && n < 50; n++) {
      if (failed_) { const yes = await ask('The last changes are not saved', `${failed_} Without them the figure closes as it was saved before.`, 'Try again', 'Close anyway'); if (!yes) return false; if (yes !== true) { clearTimeout(timer); dirty = false; break; } }
      await save();
    }
    if (!d) return;
    const x = d;
    // What was changed here is changed in the paper too.
    if (!put_ && Papers.doc && Papers.drawn_in(x.id) && Papers.drawn_in(x.id) !== String(x.rev)) try { await Papers.put_drawn(await for_paper(x)); } catch (e) { say(String(e.message || e), true); }
    d = null; sel.clear(); past = []; ahead = []; box.hidden = true;
    $('paper').prepend($('p-open-tabs'));
    // A figure in which nothing was drawn does not exist, so its tab goes too.
    if (stored) Papers.strip(); else Papers.drop_tab(x.id);
    if (!Papers.doc) draw(); else Papers.nav();
  }
  q('back').onclick = () => shut();

  async function open(id, folder) {
    if (d && await shut() === false) return false;
    try {
      d = id ? await invoke('paper_load', { kind: 'drawings', id }) : { id: crypto.randomUUID(), kind: 'figure', title: Tongue.now === 'zh' ? '未命名图' : 'New figure', ...(folder ? { folder } : { temp: true }), changed: now(), page: 'agu-2', w: 190, h: 110, size: 8, lw: 1, styles: {}, items: [] };
    } catch { Papers.drop_tab(id); return say('This figure was drawn on another computer, or it was deleted. It stays in the paper as a picture.', true); }
    sel = new Set(); past = []; ahead = []; pics_ = []; elsewhere_ = false; tool = 'pick'; dirty = false; stored = !!id; from_paper = !!Papers.doc;
    box.hidden = false;
    box.prepend($('p-open-tabs')); Papers.tab_figure(d); Papers.nav();
    q('title').value = d.title; saved_(q('saved'), d.changed ? 'Saved' : '', d.changed);
    q('back').textContent = from_paper ? 'Paper' : 'Write & Draw';
    sheet.replaceChildren();
    zoom_fit(); render(); side(); desk.focus();
    if (has_math(d)) load_math().then(() => { if (d) { paint(); checks_(); } }, e => say(String(e.message || e), true));
  }
  // ---- From PowerPoint
  // What the reader needs to know about shapes here.
  const TOOLS_ = {
    roles: ROLES, port, deep,
    // A formula that is too wide goes on in the next line, before one of its equal signs.
    broken: (o, room) => o.p.flatMap(runs => {
      const r = runs.length === 1 && runs[0], tex = r && r.t.match(/^\$(.*)\$$/)?.[1];
      if (!tex || flow([runs], 1e6, (o.size || 8) * PT, o.bold).w <= (room || lettering({ size: 8 }, o).room) + .3) return [runs];
      let depth = 0, at = -1;
      for (let i = 0; i < tex.length; i++) { if (tex.startsWith('\\left', i) && !/[a-z]/i.test(tex[i + 5]) || tex[i] === '{' || tex.startsWith('\\begin', i)) depth++; else if (tex.startsWith('\\right', i) && !/[a-z]/i.test(tex[i + 6]) || tex[i] === '}' || tex.startsWith('\\end{', i)) depth--; else if (i && tex[i] === '=' && !depth) { at = i; break; } }
      return at < 0 ? [runs] : [[{ ...r, t: `$${tex.slice(0, at).trim()}$` }], [{ ...r, t: `$${tex.slice(at).trim()}$` }]];
    }),
    pt: PT, size: (o, room) => flow(o.p, room || 1e6, (o.size || 8) * PT, o.bold, o.lead),
    fits: o => { const l = lettering({ size: 8 }, o); return !l || l.f.h <= l.tall + .3 && l.f.w <= l.room + .3; },
    // A picture as PNG or JPEG, cut and turned as on the slide.
    picture: async (data, name, cut, r, q, fh, fv) => {
      const type = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', bmp: 'bmp', webp: 'webp', svg: 'svg+xml', tif: 'tiff', tiff: 'tiff' }[name.split('.').pop().toLowerCase()];
      const src = type ? `data:image/${type};base64,${data}` : await metafile(data, name, r, cut), i = new Image();
      if (!src) return null;
      if (!await new Promise(ok => { i.onload = () => ok(true); i.onerror = () => ok(false); i.src = src; }) || !i.naturalWidth) return null;
      const of = k => parseFloat(cut?.getAttribute(k) || 0) / 100000, [l, t] = [of('l'), of('t')], w = i.naturalWidth * (1 - l - of('r')), h = i.naturalHeight * (1 - t - of('b'));
      if (!(w > 0 && h > 0)) return null;
      if (/^(png|jpeg)$/.test(type || 'png') && !q && !fh && !fv && !cut?.attributes.length && Math.max(w, h) <= 3000) return src;
      const s = Math.min(type === 'svg+xml' ? 3 : 1, 3000 / Math.max(w, h)), c = document.createElement('canvas'), g = c.getContext('2d'), [a, b] = [Math.max(1, w * s), Math.max(1, h * s)];
      c.width = q % 2 ? b : a; c.height = q % 2 ? a : b;
      g.translate(c.width / 2, c.height / 2); g.rotate(q * Math.PI / 2); g.scale(fh ? -1 : 1, fv ? -1 : 1);
      g.drawImage(i, i.naturalWidth * l, i.naturalHeight * t, w, h, -a / 2, -b / 2, a, b);
      return c.toDataURL(type === 'jpeg' ? 'image/jpeg' : 'image/png', .92);
    },
  };
  const extent = all => { const b = all.map(o => bounds({ items: all, size: 8, lw: 1, styles: {} }, o)), x = Math.min(...b.map(b => b.x)), y = Math.min(...b.map(b => b.y)); return { x, y, w: Math.max(...b.map(b => b.x + b.w)) - x, h: Math.max(...b.map(b => b.y + b.h)) - y }; };
  function rounded(o) { for (const e of [o, o.a, o.b]) if (e) for (const x of ['x', 'y', 'w', 'h', 'm', 'k', 'deep']) if (typeof e[x] === 'number') e[x] = n_(e[x]); }
  // An EMF of a Mac holds the same picture as a PDF, which is drawn here in print quality. Without one its bitmap is taken.
  async function metafile(data, name, r, cut) {
    const raw = Uint8Array.from(atob(data), c => c.charCodeAt(0)), got = /\.pdf$/i.test(name) ? { pdf: raw } : /\.emf$/i.test(name) ? FROMPPT.emf(raw) : null;
    if (got?.pdf) try {
      const lib = await import('./pdf/pdf.js');
      lib.GlobalWorkerOptions.workerSrc = 'pdf/worker.js';
      const job = lib.getDocument({ data: got.pdf.slice(), cMapUrl: 'pdf/cmaps/', cMapPacked: true, standardFontDataUrl: 'pdf/standard_fonts/', isEvalSupported: false, useWorkerFetch: false, enableXfa: false });
      try {
        const page = await (await job.promise).getPage(1), one = page.getViewport({ scale: 1 }), part = 1 - (parseFloat(cut?.getAttribute('l') || 0) + parseFloat(cut?.getAttribute('r') || 0)) / 100000;
        const view = page.getViewport({ scale: Math.min(3000 / Math.max(one.width, one.height), Math.max(1, r.w / Math.max(.05, part) / 25.4 * 600 / one.width)) }), c = document.createElement('canvas');
        c.width = Math.ceil(view.width); c.height = Math.ceil(view.height);
        await page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: view, background: 'rgba(0,0,0,0)' }).promise;
        return c.toDataURL('image/png');
      } finally { job.destroy(); }
    } catch (e) { console.error(e); }
    if (got?.src) return got.src;
    if (!got?.pixels) return null;
    const c = document.createElement('canvas'); c.width = got.w; c.height = got.h;
    c.getContext('2d').putImageData(new ImageData(got.pixels, got.w, got.h), 0, 0);
    return c.toDataURL('image/png');
  }
  // A slide as a figure of the full width of a page. What is drawn fills the page, not the empty edge of the slide.
  async function from_slide(S, name, title, w = 190) {
    await load_math();
    let k = w / (S.w / 36000), got = await FROMPPT.read(S, name, k, TOOLS_);
    if (!got.items.length) return null;
    // A slide with a dark background stays as large as it is, with that color behind it.
    if (got.back) {
      const h = n_(S.h / 36000 * k);
      got.items.forEach(rounded);
      got.items.unshift({ id: uid(), x: 0, y: 0, w, h, ...(got.back.src ? { t: 'image', role: 'text', src: got.back.src } : { t: 'rect', role: 'data', fill: got.back.fill, line: 'none' }) });
      return { doc: { id: crypto.randomUUID(), kind: 'figure', title: title || 'Figure from PowerPoint', temp: true, changed: now(), rev: Date.now(), page: 'agu-2', w, h, size: 8, lw: 1, styles: {}, items: got.items }, notes: [...got.notes, 'The background of the slide is the lowest shape. Delete it for a white page, and change the color of white words'] };
    }
    k = Math.min(1, k * (w - 4) / Math.max(1, extent(got.items).w));
    got = await FROMPPT.read(S, name, k, TOOLS_);
    const e = extent(got.items);
    for (const o of got.items) shift(o, (w - e.w) / 2 - e.x, 2 - e.y);
    got.items.forEach(rounded);
    return { doc: { id: crypto.randomUUID(), kind: 'figure', title: title || 'Figure from PowerPoint', temp: true, changed: now(), rev: Date.now(), page: 'agu-2', w, h: Math.max(10, Math.ceil(e.h + 4)), size: 8, lw: 1, styles: {}, items: got.items }, notes: got.notes };
  }
  const deck = document.createElement('input');
  deck.type = 'file'; deck.accept = '.pptx,.pptm,.ppsx'; deck.hidden = true; deck.id = 'fg-deck';
  document.body.append(deck);
  deck.onchange = () => { const f = deck.files[0]; deck.value = ''; if (f) from_file(f); };
  async function from_file(f) {
    const box = el_('dialog', 'fg-from'), h = el_('h1', '', 'From PowerPoint'), p = el_('p', 'small', 'Reading the file…'), list = el_('div', 'fg-list'), end = el_('div', 'end'), go = el_('button', 'go', 'Import'), no = el_('button', 'soft', 'Cancel');
    go.type = no.type = 'button'; go.disabled = true;
    end.append(go, no); box.append(h, p, list, end); document.body.append(box);
    no.onclick = () => box.close(); box.onclose = () => box.remove(); box.showModal();
    const name = f.name.replace(/\.[^.]+$/, ''), done = new Map(), picked = new Set();
    try {
      const data = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1] || ''); r.onerror = () => bad(new Error('The file could not be read.')); r.readAsDataURL(f); });
      const S = FROMPPT.slides(await invoke('unpack', { data }));
      if (!S.all.length) throw new Error('There is no slide in this file.');
      const make = i => { if (!done.has(i)) done.set(i, from_slide(S, S.all[i], S.all.length > 1 ? `${name}, slide ${i + 1}` : name)); return done.get(i); };
      const count = () => { go.disabled = !picked.size; go.textContent = picked.size > 1 ? `Import ${picked.size} slides` : 'Import'; };
      p.textContent = S.all.length > 1 ? 'Choose the slides. Each one becomes a figure that you can change here. Your file stays as it is.' : 'The slide becomes a figure that you can change here. Your file stays as it is.';
      const cards = S.all.map((n, i) => {
        const c = el_('div', 'fg-card'), b = el_('button'), pic = el_('span', 'fg-pic');
        b.type = 'button'; b.setAttribute('aria-pressed', 'false'); const foot = el_('span', 'fg-foot'); foot.append(el_('b', '', `Slide ${i + 1}`), el_('span', 'small', FROMPPT.title(S, n))); b.append(pic, foot);
        b.onclick = () => { const on = !picked.has(i); on ? picked.add(i) : picked.delete(i); b.setAttribute('aria-pressed', on); count(); };
        c.append(b); list.append(c);
        return { b, pic };
      });
      if (cards.length === 1) cards[0].b.click();
      go.onclick = async () => {
        go.disabled = true; p.textContent = 'Drawing…';
        const made = [], notes = [];
        try {
          for (const i of [...picked].sort((a, b) => a - b)) {
            const g = await make(i);
            if (!g) { notes.push(`Slide ${i + 1}: there is nothing on it that can be drawn here`); continue; }
            if (!box.open) return;
            made.push(g.doc); notes.push(...g.notes.map(t => picked.size > 1 ? `Slide ${i + 1}: ${t}` : t));
          }
          // Nothing is kept before all of it is ready, so that Cancel leaves nothing behind.
          if (!box.open) return;
          no.disabled = true;
          for (const g of made) await invoke('paper_save', { kind: 'drawings', doc: g });
          no.disabled = false;
        } catch (e) { p.textContent = String(e.message || e); go.disabled = no.disabled = false; return; }
        if (made.length === 1) await open(made[0].id); else draw();
        if (!notes.length) { box.close(); return say(made.length === 1 ? 'Imported from PowerPoint' : `${made.length} figures imported from PowerPoint`); }
        p.textContent = made.length ? 'Imported. Some things look different from the slide:' : 'Nothing was imported.';
        const ul = el_('ul'); ul.append(...notes.map(t => el_('li', '', t))); list.replaceWith(ul);
        go.remove(); no.textContent = 'Done'; no.className = 'go'; no.focus();
      };
      // The pictures come one after the other, so that a long presentation can be used at once.
      for (let i = 0; i < cards.length && box.open; i++) {
        const g = await make(i).catch(() => null);
        if (!g) { cards[i].pic.append(el_('span', 'small', 'Nothing to draw')); continue; }
        const im = new Image(); im.alt = ''; im.src = URL.createObjectURL(new Blob([svg(g.doc, true)], { type: 'image/svg+xml' })); im.onload = () => URL.revokeObjectURL(im.src);
        cards[i].pic.append(im);
        await new Promise(r => setTimeout(r));
      }
    } catch (e) { p.textContent = /zip|archive|unpack/i.test(String(e)) ? 'This file could not be opened. Save it as .pptx in PowerPoint and try again.' : String(e.message || e); }
  }
  // Figures of a paper that were changed since are drawn again when it is opened.
  // A figure can stand in several papers, such as a copy for another journal. What was changed for one of them does not change the others unasked.
  async function renew(root) {
    const paper = Papers.doc?.id, ask_ = [], here = () => Papers.doc?.id === paper;
    for (const id of new Set([...root.querySelectorAll('img[data-figure]')].map(i => i.dataset.figure))) try {
      const x = await invoke('paper_load', { kind: 'drawings', id });
      if (!here()) return;
      const others = (x.papers || []).some(p => p !== paper);
      await belongs(x, paper);
      // Pictures made before 0.33 had clear edges. They are made again, without a question.
      const is = root.querySelector(`img[data-figure="${CSS.escape(id)}"]`), same = is?.dataset.at === String(x.rev);
      if (same && is.dataset.even) continue;
      if (others && !same) ask_.push(x); else await Papers.put_drawn(await for_paper(x), true);
    } catch {}
    if (!ask_.length || !here() || document.querySelector('dialog[open]')) return;
    const names = ask_.map(x => `“${x.title}”`).join(', '), yes = await ask(ask_.length > 1 ? 'Update the figures in this paper?' : 'Update the figure in this paper?', `${names} also stands in another paper, and was changed since. This paper still shows it as it was.`, 'Update', 'Keep as it is');
    if (!yes || !here()) return;
    for (const x of ask_) try { if (yes === 'other') Papers.keep_drawn(x.id, x.rev); else await Papers.put_drawn(await for_paper(x), true); } catch (e) { say(String(e.message || e), true); }
  }
  async function belongs(x, paper) { if (!paper || x.papers?.includes(paper)) return; x.papers = [...(x.papers || []), paper]; if (x !== d) await invoke('paper_save', { kind: 'drawings', doc: x }); }
  // For a LaTeX project: the figures as PDF.
  async function pdfs(root) {
    const out = {};
    for (const id of new Set([...root.querySelectorAll('img[data-figure]')].map(i => i.dataset.figure))) try { const x = await invoke('paper_load', { kind: 'drawings', id }); await ready(x); out[id] = await invoke('figure_pdf', { svg: svg(x) }); } catch {}
    return out;
  }
  // A figure as a file of its own.
  async function printed(id) { const x = await invoke('paper_load', { kind: 'drawings', id }); await ready(x); return { name: `${x.title || 'Figure'}.pdf`, data: await invoke('figure_pdf', { svg: svg(x) }) }; }
  async function into(id, at) {
    const f = await invoke('paper_load', { kind: 'drawings', id });
    delete f.temp; delete f.folder;
    if (at === 'temp') f.temp = true; else if (at[0] === '=' && at[1]) f.folder = at.slice(1);
    await invoke('paper_save', { kind: 'drawings', doc: f });
  }
  // A folder got another name, or was removed.
  async function refolder(from, to) { for (const x of await invoke('papers_list', { kind: 'drawings' })) if (x.folder === from) await into(x.id, x.temp ? 'temp' : '=' + to); }
  // A small picture of a figure for the list. It is drawn once for each state of the figure.
  const thumbs = new Map();
  function thumb(x) {
    const had = thumbs.get(x.id);
    if (had?.at === x.changed) return had.url;
    const url = invoke('paper_load', { kind: 'drawings', id: x.id }).then(async f => { await ready(f); return URL.createObjectURL(new Blob([svg(f, true)], { type: 'image/svg+xml' })); });
    thumbs.set(x.id, { at: x.changed, url });
    url.catch(() => thumbs.delete(x.id));
    had?.url.then(u => setTimeout(() => URL.revokeObjectURL(u), 5000), () => {});
    return url;
  }
  // The list under Write & Draw.
  async function shelf(to) {
    if (WEB) return;
    const s = el_('section', 'folder'), h = el_('div', 'folder-head'), t = el_('div'), area = to.querySelector('.area_');
    const ppt = el_('button', 'soft', 'From PowerPoint'); ppt.type = 'button'; ppt.title = 'Make a figure of a slide'; ppt.onclick = () => deck.click();
    const name_ = el_('div', 'plain'); name_.append(icon('figure'), el_('b', '', 'Figures')); h.append(name_, ppt);
    // The temporary area stays the last one. It holds new figures as well as new papers.
    s.append(h, t); area ? area.before(s) : to.append(s);
    let all = [];
    try { all = await invoke('papers_list', { kind: 'drawings' }); } catch (e) { return say(String(e), true); }
    Papers.drew(all);
    // The list was drawn again in the meantime: that round adds the figures, not this one.
    if (s.parentNode !== to) return;
    // A figure is in a project of papers, in the temporary area, or in Figures.
    const known = Papers.folders(), place = x => area && x.temp ? 'temp' : known.includes(x.folder) ? '=' + x.folder : 'keep';
    const move = async (x, at) => {
      if (place(x) === at) return;
      const name = at[0] === '=' ? at.slice(1) : '';
      try { await into(x.id, at); } catch (e) { return say(String(e), true); }
      draw(); say(name && Papers.is_shared(name) ? `${x.title} is in ${name}. The others see it once it is in a paper.` : `${x.title} is in ${name || (at === 'temp' ? Papers.area() : 'Figures')}.`);
    };
    const drops = (box, at) => {
      const ours = e => e.dataTransfer.types.includes('text/scholia-figure');
      Carry.takes(box, 'figure', id => { const x = all.find(x => x.id === id); if (x) move(x, at); });
      box.addEventListener('dragover', e => { if (ours(e)) { e.preventDefault(); box.classList.add('over'); } });
      box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('over'); });
      box.addEventListener('drop', e => { if (!ours(e)) return; e.preventDefault(); box.classList.remove('over'); const x = all.find(x => x.id === e.dataTransfer.getData('text/scholia-figure')); if (x) move(x, at); });
    };
    const card = x => {
      const c = el_('div', 'item doc-row'), b = el_('button', 'paper-row'), m = el_('button', 'soft dots'), p = el_('span', 'sheet thumb_');
      m.append(icon('more')); c.dataset.when = x.changed;
      b.type = m.type = 'button'; m.setAttribute('aria-label', `More for ${x.title}`); m.setAttribute('aria-haspopup', 'menu');
      b.title = x.title; b.append(p, el_('b', 'theirs', x.title), el_('span', 'kind_', 'Figure'), el_('span', 'time_', since(x.changed)));
      c.oncontextmenu = e => { e.preventDefault(); m.click(); place_at($('menu'), new DOMRect(e.clientX, e.clientY, 1, 1)); };
      b.onclick = () => open(x.id);
      Carry.row(c, 'figure', x.id, x.title, () => printed(x.id));
      m.onclick = () => menu(m, '', [['move', 'Move to…'], ['twin', 'Duplicate'], ['post', 'Send by email', 'As a PDF'], null, ['drop', 'Remove']], '', async k => {
        if (k === 'post') return Carry.mail(() => printed(x.id), x.title);
        if (k === 'move') return setTimeout(() => menu(m, 'Move to', [...known.map(f => ['=' + f, f]), ['keep', 'Figures'], ...(area ? [['temp', Papers.area()]] : []), null, ['new', 'New project…']], place(x), at => at === 'new' ? Papers.add_folder(f => move(x, '=' + f)) : move(x, at)));
        try {
          if (k === 'drop') { await invoke('paper_drop', { kind: 'drawings', id: x.id }); Papers.drop_tab(x.id); }
          else { const f = await invoke('paper_load', { kind: 'drawings', id: x.id }); await invoke('paper_save', { kind: 'drawings', doc: { ...f, id: crypto.randomUUID(), title: `${f.title} copy`, changed: now() } }); }
        } catch (e) { say(String(e), true); }
        draw();
      });
      c.append(b, m);
      thumb(x).then(u => { const i = new Image(); i.alt = ''; i.draggable = false; i.src = u; p.append(i); }).catch(() => {});
      return c;
    };
    const at_ = p => all.filter(x => place(x) === p), temp = at_('temp'), kept = at_('keep');
    t.append(...kept.map(card));
    if (!kept.length) t.append(el_('p', 'small none', all.length ? 'Empty. Drag a figure here to keep it.' : 'Draw the concept figure of a paper here.'));
    drops(s, 'keep');
    // The figures of a folder stand below its papers.
    const add = (box, at) => {
      drops(box, at);
      const mine = at_(at), n = box.querySelector('.folder-head .small');
      if (!mine.length) return;
      n.textContent = +n.textContent + mine.length;
      if (box.querySelector('.folder-head .plain').getAttribute('aria-expanded') === 'false') return;
      box.querySelector(':scope > .none')?.remove();
      const few = box.querySelector('.few');
      if (!few) return box.append(...mine.map(card));
      // In the temporary area the newest stands first, whatever it is. What was not saved stays on top.
      few.append(...[...few.children].filter(r => r.dataset.when).concat(mine.map(card)).sort((a, b) => b.dataset.when - a.dataset.when));
      few.scrollTop = few.want;
    };
    for (const box of to.querySelectorAll('[data-folder]')) add(box, '=' + box.dataset.folder);
    if (area) add(area, 'temp');
  }
  $('p-draw').onclick = () => open();
  addEventListener('blur', () => { if (d) save(); });
  // Everything is on the disk, or why not.
  async function settle() {
    if (!d) return '';
    if (writing) finish();
    await saving_;
    for (let n = 0; d && dirty && n < 20; n++) { await save(); if (failed_) return failed_; }
    return '';
  }
  return { settle, open, shut, shelf, give, sight, refolder, renew, pdfs, svg, png, checks, ready, get doc() { return d; } };
})();
window.Figures = Figures;
