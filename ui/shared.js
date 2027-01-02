'use strict';
// Shared folders: every paragraph is a piece of its own. A change says which version of the piece it was made on.
// The server puts all changes in one order. A change on an older version is refused by everyone, and its writer merges and sends again. So all see the same, and no words are lost.
const SHARE = (() => {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hex = u => [...u].map(b => b.toString(16).padStart(2, '0')).join('');
  const url64 = u => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = n => crypto.getRandomValues(new Uint8Array(n));

  // ---- Keys. The key is only in the link, after the #, which browsers do not send.
  async function keys(key) {
    const k = await crypto.subtle.importKey('raw', un64(key.replace(/-/g, '+').replace(/_/g, '/')), 'HKDF', false, ['deriveKey', 'deriveBits']), way = info => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) });
    return { aes: await crypto.subtle.deriveKey(way('scholia content'), k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), join: hex(new Uint8Array(await crypto.subtle.deriveBits(way('scholia join'), k, 256))) };
  }
  const squeeze = async (u, how) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(how)).arrayBuffer());
  async function lock_(aes, o) { const iv = rand(12), u = await squeeze(enc.encode(typeof o === 'string' ? o : JSON.stringify(o)), new CompressionStream('gzip')), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, u)), all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12); return b64(all); }
  async function open_(aes, s) { const u = un64(s); return dec.decode(await squeeze(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, aes, u.subarray(12))), new DecompressionStream('gzip'))); }

  // ---- Places between places, as text that sorts.
  const D = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  function between(a, b) {
    a ||= ''; let out = '', i = 0;
    for (;; i++) {
      const x = i < a.length ? D.indexOf(a[i]) : 0, y = b != null && i < b.length ? D.indexOf(b[i]) : 62;
      if (x === y) { out += D[x]; continue; }
      if (y - x > 1) { const spread = b == null || y === 62 ? Math.min(y - 1, x + 1 + Math.floor(Math.random() * 3)) : x + Math.floor((y - x) / 2); return out + D[spread] + D[1 + Math.floor(Math.random() * 60)]; }
      out += D[x]; b = null;
    }
  }

  // ---- Two people changed the same paragraph.
  const TAG = /<\/?[a-zA-Z](?:[^>"]|"[^"]*")*>/g;
  // Browsers write the same paragraph in two ways: some leave < and > in attributes as they are. Everyone uses one way here, or each would take the other's for a change.
  const even = h => typeof h === 'string' && h.includes('="') ? h.replace(TAG, t => t.replace(/"[^"]*"/g, a => a.replace(/</g, '&lt;').replace(/>/g, '&gt;'))) : h;
  // A paragraph as a row of words, each with its formatting. What cannot be typed in, such as a citation, is one word. Cells and lines of lists stand in the row themselves.
  const INLINE = /^<\/?(?:span|b|i|u|s|strike|em|strong|sub|sup|ins|del|a|font|mark|small|code)[\s>]/i, FIXED = /\scontenteditable="false"/, VOID = /^<(?:br|img|hr|col|wbr)\b/i;
  function row(h) {
    const out = [], on = [];
    let at = 0, solid = null, deep = 0;
    const words = s => { for (const w of s.match(/&[#\w]+;|\p{Script=Han}|[\p{L}\p{N}]+|\s+|[^]/gu) || []) out.push({ t: w, m: [...on] }); };
    for (const x of h.matchAll(TAG)) {
      const t = x[0], shut = t[1] === '/', void_ = VOID.test(t);
      if (solid) { if (!void_) deep += shut ? -1 : 1; if (!deep) { out.push({ t: h.slice(solid.at, x.index + t.length), m: [...on], solid: solid.tag }); solid = null; at = x.index + t.length; } continue; }
      words(h.slice(at, x.index));
      at = x.index + t.length;
      if (!shut && !void_ && FIXED.test(t)) { solid = { at: x.index, tag: t }; deep = 1; continue; }
      if (INLINE.test(t) && !void_) { shut ? on.pop() : on.push(t); continue; }
      out.push({ t, m: void_ ? [...on] : [], block: !void_ });
    }
    words(h.slice(at));
    return out;
  }
  const letters = l => l.flatMap(x => x.block || x.solid || /^[<&]/.test(x.t) ? [x] : [...x.t].map(t => ({ t, m: x.m })));
  const closing = t => `</${t.match(/^<([\w-]+)/)[1]}>`;
  function text_of(l) {
    let out = '', on = [];
    const to = m => { let k = 0; while (k < on.length && k < m.length && on[k] === m[k]) k++; for (let i = on.length - 1; i >= k; i--) out += closing(on[i]); for (let i = k; i < m.length; i++) out += m[i]; on = m; };
    for (const x of l) { to(x.m); out += x.t; }
    to([]);
    return out;
  }
  // Do the cells and lines still open and close as they should?
  function whole(l) { const on = []; for (const x of l) if (x.block) { const n = x.t.match(/^<\/?([\w-]+)/)[1]; if (x.t[1] !== '/') on.push(n); else if (on.pop() !== n) return false; } return !on.length; }
  function same_runs(a, b) {
    let p = 0, e = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    while (e < a.length - p && e < b.length - p && a.at(-1 - e) === b.at(-1 - e)) e++;
    const x = a.slice(p, a.length - e), y = b.slice(p, b.length - e), pairs = [];
    for (let i = 0; i < p; i++) pairs.push([i, i]);
    if (x.length && y.length && x.length * y.length < 9e6) {
      const w = y.length + 1, t = new Uint16Array((x.length + 1) * w);
      for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
      for (let i = 0, j = 0; i < x.length && j < y.length;) if (x[i] === y[j]) pairs.push([p + i++, p + j++]); else t[(i + 1) * w + j] >= t[i * w + j + 1] ? i++ : j++;
    }
    for (let i = e; i > 0; i--) pairs.push([a.length - i, b.length - i]);
    return pairs;
  }
  // One person added a column while another added a row: every row gets as many cells as the widest.
  function even_rows(h) {
    if (!/<tr[\s>]/.test(h) || /(col|row)span="(?!1")/i.test(h)) return h;
    return h.replace(/<tbody[^>]*>[^]*?<\/tbody>/g, b => { const n = r => (r.match(/<td[\s>]/g) || []).length, most = Math.max(...(b.match(/<tr[\s>][^]*?<\/tr>/g) || ['']).map(n)); return b.replace(/<tr[\s>][^]*?<\/tr>/g, r => r.replace(/<\/tr>$/, '<td><br></td>'.repeat(most - n(r)) + '</tr>')); });
  }
  function merge(base, mine, theirs) {
    if (mine === theirs || theirs === base) return mine;
    if (mine === base) return theirs;
    const B = row(base), M = row(mine), T = row(theirs), w = l => l.map(x => x.solid || (x.block || /^<col\b/.test(x.t) ? x.t.match(/^<\/?[\w-]+/)[0] : x.t)), m = new Map(same_runs(w(B), w(M))), t = new Map(same_runs(w(B), w(T))), out = [];
    let b = 0, i = 0, j = 0;
    const s = l => l.map(x => x.t).join(''), like = (x, y) => s(x) === s(y);
    // The formatting of a word: whoever changed it.
    const dressed = (o, x, y) => { const O = o.m.join(''), X = x.m.join(''), one = o.t === x.t ? y : x; return { ...one, m: X === O ? y.m : x.m }; };
    const both = (o, x, y) => {
      if (like(x, y) || like(y, o)) return x;
      if (like(x, o)) return y;
      const O = s(o), X = s(x), Y = s(y);
      if (!O) return X.endsWith(Y) || X.startsWith(Y) ? x : Y.startsWith(X) || Y.endsWith(X) ? y : [...y, ...x];
      // Letter by letter: what each of them left as it was at the start and at the end. Two changes that do not touch the same letters both count.
      const [a, c, d] = [o, x, y].map(letters), kept_ = l => { let p = 0, e = 0; while (p < a.length && p < l.length && a[p].t === l[p].t) p++; while (e < a.length - p && e < l.length - p && a.at(-1 - e).t === l.at(-1 - e).t) e++; return [p, a.length - e, l.slice(p, l.length - e)]; }, [p, q, n] = kept_(c), [u, v, z] = kept_(d);
      if (q <= u || v <= p) return v <= p ? [...a.slice(0, u), ...z, ...a.slice(v, p), ...n, ...a.slice(q)] : [...a.slice(0, p), ...n, ...a.slice(q, u), ...z, ...a.slice(v)];
      return [...y, ...(Y && X && /(?!\p{Script=Han})[\p{L}\p{N}]$/u.test(Y) && /^(?!\p{Script=Han})[\p{L}\p{N}]/u.test(X) ? [{ t: ' ', m: y.at(-1).m }] : []), ...x];
    };
    while (true) {
      let n = b;
      while (n < B.length && !(m.has(n) && t.has(n))) n++;
      const x = n < B.length ? m.get(n) : M.length, y = n < B.length ? t.get(n) : T.length;
      out.push(...both(B.slice(b, n), M.slice(i, x), T.slice(j, y)));
      if (n >= B.length) break;
      out.push(dressed(B[n], M[x], T[y])); b = n + 1; i = x + 1; j = y + 1;
    }
    if (whole(out)) return even_rows(text_of(out));
    // Two people changed the rows or columns of one table in ways that do not fit together. The table of one stays, and the new words of the other go into its last cell.
    const old = new Set(t.values()), more = T.filter((x, k) => !x.block && !old.has(k) && x.t.trim() && !VOID.test(x.t)), end = M.length - [...M].reverse().findIndex(x => !x.block || /^<(td|li|p)\b/.test(x.t));
    return text_of(more.length ? [...M.slice(0, end), ...more.flatMap(x => [{ t: ' ', m: [] }, x]), ...M.slice(end)] : M);
  }

  // ---- What everyone agrees on. Papers are maps of pieces; the piece "" holds the title, the look and the works cited.
  class Truth {
    constructor() { this.docs = new Map(); this.seq = 0; }
    doc(d) { return this.docs.get(d) || this.docs.set(d, new Map()).get(d); }
    // Returns what changed: [paper, piece, before, after]
    take(seq, ops) {
      const out = [];
      for (const o of ops) {
        const doc = this.doc(o.d), was = doc.get(o.b);
        if ((was?.seq || 0) !== o.r) continue;
        const is = { h: o.b === '' ? o.h : even(o.h), p: o.p, seq };
        doc.set(o.b, is);
        out.push([o.d, o.b, was, is]);
      }
      this.seq = seq;
      return out;
    }
    order(d) { return [...this.doc(d)].filter(([b, x]) => b && x.h !== null).sort((x, y) => x[1].p < y[1].p ? -1 : x[1].p > y[1].p ? 1 : x[0] < y[0] ? -1 : 1); }
    save() { return JSON.stringify({ seq: this.seq, docs: [...this.docs].map(([d, m]) => [d, [...m].map(([b, x]) => [b, x.h, x.p, x.seq])]) }); }
    static load(s) { const o = JSON.parse(s), t = new Truth(); t.seq = o.seq; for (const [d, m] of o.docs) t.docs.set(d, new Map(m.map(([b, h, p, seq]) => [b, { h: b === '' ? h : even(h), p, seq }]))); return t; }
  }

  // ---- A line to one folder. `mine(d)` gives the pieces as they are here now: Map of piece → { h, p }. `show` puts a piece on the page.
  class Line {
    constructor(f, on) { Object.assign(this, { f, on, truth: f.truth ? Truth.load(f.truth) : new Truth(), sent: null, up: false, wait: 800, pics: new Map(), parts: [] }); f.sent = [...(f.sent || [])]; this.todo = Promise.resolve(); }
    async start() {
      this.keys ||= await keys(this.f.key);
      if (this.over) return;
      const ws = this.ws = new WebSocket(`${this.f.server.replace(/^http/, 'ws')}/room/${this.f.id}`);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', id: this.f.id, join: this.keys.join, after: this.truth.seq, make: this.f.make, owner: this.f.owner }));
      // One after the other, as opening what is locked takes time.
      ws.onmessage = e => { this.todo = this.todo.then(() => ws === this.ws && this.hear(JSON.parse(e.data))).catch(x => this.on.trouble?.(x)); };
      ws.onclose = () => { if (ws !== this.ws) return; this.ws = null; this.up = false; this.sent = null; this.on.state?.(); if (!this.over) { this.again = setTimeout(() => this.start(), this.wait * (.7 + Math.random() * .6)); this.wait = Math.min(30000, this.wait * 1.7); } };
      ws.onerror = () => {};
    }
    // A new domain is not known everywhere at once, so it is tried again until it answers.
    async look(home) { clearTimeout(this.later); if (await reach(home)) { if (!this.over) this.on.home?.(home); } else if (!this.over) this.later = setTimeout(() => this.look(home), 60000); }
    stop() { clearTimeout(this.later); this.over = true; clearTimeout(this.again); this.ws?.close(); }
    say(m) { if (this.ws?.readyState === 1) { this.ws.send(JSON.stringify(m)); return true; } return false; }
    async hear(m) {
      if (m.t === 'snap') {
        if (!m.part) this.parts = [];
        this.parts.push(m.body);
        if (this.parts.length < m.parts) return;
        const was = this.truth;
        this.truth = Truth.load((await Promise.all(this.parts.map(p => open_(this.keys.aes, p)))).join(''));
        this.truth.seq = m.upto;
        const all = [];
        for (const [d, map] of this.truth.docs) for (const [b, is] of map) { const w = was.docs.get(d)?.get(b); if (w?.seq !== is.seq) all.push([d, b, w, is]); }
        this.settle(all);
      }
      if (m.t === 'put') {
        await this.on.calm?.();
        if (m.seq <= this.truth.seq) return;
        const got = JSON.parse(await open_(this.keys.aes, m.body)), own = this.f.sent.includes(got.n);
        // A parcel of one's own can also come back after the line was down, or after the app was closed. What it says is on the page already.
        if (own) this.f.sent = this.f.sent.filter(n => n !== got.n);
        const changed = this.truth.take(m.seq, got.ops);
        if (!own) this.settle(changed, got.by); else if (got.n === this.sent) this.sent = null;
        if (this.up) { this.on.kept?.(); this.flush(); }
        if (own && this.up && ++this.count >= 200) this.pack();
      }
      if (m.t === 'ready' && /^https:\/\/[\w.-]+$/.test(m.home || '') && m.home !== this.f.server) this.look(m.home);
      if (m.t === 'ready') { this.up = true; this.wait = 800; this.count = m.log; this.sent = null; this.on.state?.(); this.on.kept?.(); this.flush(); }
      if (m.t === 'here') this.on.here?.(m.who, JSON.parse(await open_(this.keys.aes, m.body)));
      if (m.t === 'come') this.on.come?.();
      if (m.t === 'left') this.on.left?.(m.who);
      if (m.t === 'ended') { this.over = true; this.on.ended?.(); }
      // One piece that is too large must not hold up all the others. In a parcel of several, each goes alone to find it.
      if (m.t === 'no' && m.why === 'large' && this.sent && this.parcel) { this.sent = null; const first = this.large(); setTimeout(() => this.flush(), 0); if (!first) return; }
      // Full: what was not taken waits and is sent again later. Pictures that no paper uses any more make room.
      if (m.t === 'no' && m.why === 'full') {
        this.sent = null;
        clearTimeout(this.rest); this.rest = setTimeout(() => { this.flush(); this.on.kept?.(); }, 60000);
        for (const [k, w] of this.pics) if (k.includes('/')) { this.pics.delete(k); w(true); }
        const first = !(this.full > Date.now());
        this.full = Date.now() + 59000;
        if (first) this.say({ t: 'use', ids: this.used() });
        if (first && !this.told) { this.told = true; this.on.no?.('full'); }
        return;
      }
      if (m.t === 'room') { this.full = 0; this.flush(); this.on.kept?.(); }
      if (m.t === 'lack') this.on.lack?.(String(m.id));
      if (m.t === 'no') { if (['key', 'none', 'code', 'most'].includes(m.why)) this.over = true; this.on.no?.(m.why); }
      if (m.t === 'pic') { const w = this.pics.get(m.id); if (w) { if (!m.parts) { this.pics.delete(m.id); return w.no('The picture is not here yet.'); } w.got.push(m.body); if (w.got.length === m.parts) { this.pics.delete(m.id); w.ok((await Promise.all(w.got.map(p => open_(this.keys.aes, p)))).join('')); } } }
      if (m.t === 'kept') this.pics.get(`${m.id}/${m.part}`)?.();
    }
    // What others changed meets what is not sent yet.
    settle(changed, by) {
      // A paper that was taken out: everyone keeps the copy they have.
      const gone = new Set(changed.filter(c => c[1] === '' && c[3].h === null).map(c => c[0]));
      for (const [d, b, was, is] of changed) {
        if (gone.has(d) && b !== '') continue;
        const here = this.on.mine(d);
        if (!here) { this.on.quiet?.(d, b, is); continue; }
        const x = here.get(b), base = was?.h ?? null, mine = x ? x.h : null;
        if (mine === base || mine === is.h) { if (mine !== is.h || (x && x.p !== is.p && x.p === was?.p) || (x && is.h !== null && x.p !== is.p && !was)) this.on.show(d, b, is, by); continue; }
        if (mine === null) { if (is.h !== null) this.on.show(d, b, is, by); continue; }
        if (is.h === null) continue;
        const h = b === '' ? mix(base, mine, is.h) : merge(base ?? '', mine, is.h);
        this.on.show(d, b, { h, p: x.p === was?.p ? is.p : x.p }, by);
      }
      if (changed.length) this.on.shown?.(new Set(changed.map(c => c[0])));
    }
    // The pictures and Word files that the papers use now, here and for everyone.
    used() {
      const ids = new Set(), look = (b, h) => { if (!h) return; for (const x of h.matchAll(/pic:([\w-]+)/g)) ids.add(x[1]); if (b === '') try { const o = JSON.parse(h); if (o.base) ids.add(o.base); } catch {} };
      for (const m of this.truth.docs.values()) for (const [b, x] of m) look(b, x.h);
      for (const d of this.on.papers()) for (const [b, x] of this.on.mine(d) || []) look(b, x.h);
      return [...ids];
    }
    // True when a piece was found that is too large by itself. It is left out until it changes.
    large() {
      const p = this.parcel;
      this.parcel = null;
      if (p.length > 1) { this.alone_ = p.length; return false; }
      (this.big ||= new Map()).set(`${p[0].d} ${p[0].b}`, p[0].h);
      return true;
    }
    // Sends what is different here, one parcel at a time.
    async flush() {
      if (!this.up || this.sent) return;
      const ops = [];
      for (const d of this.on.papers()) {
        const here = this.on.mine(d), all = this.truth.doc(d);
        if (!here) continue;
        for (const [b, x] of here) { const w = all.get(b); if (!w || w.h !== x.h || w.p !== x.p) if (!this.big || this.big.get(`${d} ${b}`) !== x.h) ops.push({ d, b, h: x.h, p: x.p, r: w?.seq || 0 }); }
        for (const [b, w] of all) if (w.h !== null && !here.has(b)) ops.push({ d, b, h: null, p: w.p, r: w.seq });
      }
      if (!ops.length) return;
      // Nobody is typing here, and still there is always something to send: something is wrong, and it must not go on for ever.
      const t = Date.now();
      if (t - (this.typed || 0) > 5000) { this.alone = (this.alone || []).filter(x => t - x < 60000); if (this.alone.length >= 40) { clearTimeout(this.rest); this.rest = setTimeout(() => this.flush(), 60000); return; } this.alone.push(t); }
      // A long paper goes in several parcels.
      let size = 0, n = 0;
      while (n < ops.length && (n === 0 || !this.alone_ && size + (ops[n].h || '').length < 300_000)) size += (ops[n++].h || '').length;
      if (this.alone_) this.alone_--;
      this.parcel = ops.slice(0, n);
      const id = this.sent = hex(rand(8));
      this.f.sent = [...this.f.sent.slice(-49), id];
      this.on.kept?.();
      const body = await lock_(this.keys.aes, { n: id, by: this.on.name?.(), ops: ops.slice(0, n) });
      if (this.sent !== id) return;
      if (body.length > 1_480_000) { this.sent = null; if (this.large()) this.on.no?.('large'); return this.flush(); }
      if (!this.say({ t: 'put', body })) this.sent = null;
    }
    async pack() {
      this.count = 0;
      const upto = this.truth.seq, s = this.truth.save(), parts = [];
      for (let i = 0; i < s.length; i += 300_000) parts.push(s.slice(i, i + 300_000));
      const locked = await Promise.all(parts.map(p => lock_(this.keys.aes, p)));
      if (locked.reduce((n, p) => n + p.length, 0) < 1_400_000) this.say({ t: 'snap', upto, parts: locked });
    }
    async here(o) { if (this.up) this.say({ t: 'here', body: await lock_(this.keys.aes, o) }); }
    async give(id, data) {
      const n = Math.ceil(data.length / 600_000) || 1;
      for (let i = 0; i < n; i++) { const body = await lock_(this.keys.aes, data.slice(i * 600_000, (i + 1) * 600_000)); if (!this.say({ t: 'pic', id, part: i, parts: n, body })) return false; await new Promise((ok, no) => { const t = setTimeout(() => no('The picture could not be sent.'), 30000); this.pics.set(`${id}/${i}`, full => { clearTimeout(t); this.pics.delete(`${id}/${i}`); full ? no('The shared folder is full.') : ok(); }); }); }
      return true;
    }
    want(id) { return new Promise((ok, no) => { if (!this.say({ t: 'want', id })) return no('Not connected.'); this.pics.set(id, { ok, no, got: [] }); setTimeout(() => { if (this.pics.delete(id)) no('The picture did not arrive.'); }, 30000); }); }
    end() { return this.say({ t: 'end', owner: this.f.owner }); }
  }
  // The title, the look and the works cited: each entry counts for itself.
  function mix(base, mine, theirs) {
    const [b, m, t] = [base, mine, theirs].map(s => s ? JSON.parse(s) : {}), out = {}, plain = x => x && typeof x === 'object' && !Array.isArray(x), eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    const go = (b, m, t, out) => { for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) { const v = plain(m[k]) && plain(t[k]) ? go(plain(b[k]) ? b[k] : {}, m[k], t[k], {}) : eq(m[k], b[k]) ? t[k] : m[k]; if (v !== undefined) out[k] = v; } return out; };
    return JSON.stringify(go(b, m, t, out));
  }
  const make = (server, code) => ({ id: hex(rand(16)), key: url64(rand(32)), owner: hex(rand(24)), server: server.replace(/\/+$/, ''), make: code });
  const link = f => `${f.server}/#${f.id}.${f.key}`;
  const read = s => { const m = String(s).trim().match(/^(https?:\/\/[^/#\s]+)\/?#([0-9a-f]{32})\.([\w-]{43})$/); return m ? { server: m[1], id: m[2], key: m[3] } : null; };
  // The owner of a server gives codes to others. Only a print of the code goes there, so the code itself is seen once.
  const print = async s => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s))));
  const desk = (server, code, m) => new Promise((ok, no) => {
    const ws = new WebSocket(`${server.replace(/^http/, 'ws')}/codes`), t = setTimeout(() => { ws.close(); no('The sharing server does not answer.'); }, 15000);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'desk', code, ...m }));
    ws.onmessage = e => { clearTimeout(t); const r = JSON.parse(e.data); ok(r.t === 'codes' ? r.list : null); ws.close(); };
    ws.onerror = () => { clearTimeout(t); no('The sharing server cannot be reached.'); };
  });
  // Can this server be reached from here?
  const reach = server => new Promise(ok => { const ws = new WebSocket(`${server.replace(/^http/, 'ws')}/codes`), t = setTimeout(() => end(false), 15000), end = yes => { clearTimeout(t); ws.onerror = ws.onopen = null; ok(yes); try { ws.close(); } catch {} }; ws.onopen = () => end(true); ws.onerror = () => end(false); });
  // A code as people get it: the server and the code in one piece.
  const pass = (server, code) => `${server.replace(/^https:\/\//, '')}/${code}`;
  const unpass = s => { const m = String(s).trim().match(/^(https?:\/\/)?([\w.-]+(?::\d+)?)\/([\w-]{6,100})$/); return m ? [(m[1] || 'https://') + m[2], m[3]] : null; };
  const code = () => hex(rand(16));
  return { even, desk, print, pass, unpass, code, Line, Truth, merge, mix, between, keys, make, link, read };
})();
if (typeof module !== 'undefined') module.exports = SHARE;
