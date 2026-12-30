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
  const cut = s => s.match(/<[^>]*>|&[#\w]+;|\p{Script=Han}|[\p{L}\p{N}]+|\s+|[^]/gu) || [];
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
  function merge(base, mine, theirs) {
    if (mine === theirs || theirs === base) return mine;
    if (mine === base) return theirs;
    const B = cut(base), M = cut(mine), T = cut(theirs), m = new Map(same_runs(B, M)), t = new Map(same_runs(B, T)), out = [];
    let b = 0, i = 0, j = 0;
    const both = (o, x, y) => {
      const O = o.join(''), X = x.join(''), Y = y.join('');
      if (X === Y || Y === O) return X;
      if (X === O) return Y;
      // One side only added to the start or the end.
      if (!O) return X.endsWith(Y) || X.startsWith(Y) ? X : Y.startsWith(X) || Y.endsWith(X) ? Y : Y + X;
      if (X.startsWith(O) && !Y.includes(O)) return Y + X.slice(O.length);
      if (Y.startsWith(O) && !X.includes(O)) return X + Y.slice(O.length);
      return Y + (Y && X && /[\p{L}\p{N}]$/u.test(Y) && /^[\p{L}\p{N}]/u.test(X) ? ' ' : '') + X;
    };
    while (true) {
      let n = b;
      while (n < B.length && !(m.has(n) && t.has(n))) n++;
      const x = n < B.length ? m.get(n) : M.length, y = n < B.length ? t.get(n) : T.length;
      out.push(both(B.slice(b, n), M.slice(i, x), T.slice(j, y)));
      if (n >= B.length) break;
      out.push(B[n]); b = n + 1; i = x + 1; j = y + 1;
    }
    return out.join('');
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
        const is = { h: o.h, p: o.p, seq };
        doc.set(o.b, is);
        out.push([o.d, o.b, was, is]);
      }
      this.seq = seq;
      return out;
    }
    order(d) { return [...this.doc(d)].filter(([b, x]) => b && x.h !== null).sort((x, y) => x[1].p < y[1].p ? -1 : x[1].p > y[1].p ? 1 : x[0] < y[0] ? -1 : 1); }
    save() { return JSON.stringify({ seq: this.seq, docs: [...this.docs].map(([d, m]) => [d, [...m].map(([b, x]) => [b, x.h, x.p, x.seq])]) }); }
    static load(s) { const o = JSON.parse(s), t = new Truth(); t.seq = o.seq; for (const [d, m] of o.docs) t.docs.set(d, new Map(m.map(([b, h, p, seq]) => [b, { h, p, seq }]))); return t; }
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
    // Sends what is different here, one parcel at a time.
    async flush() {
      if (!this.up || this.sent) return;
      const ops = [];
      for (const d of this.on.papers()) {
        const here = this.on.mine(d), all = this.truth.doc(d);
        if (!here) continue;
        for (const [b, x] of here) { const w = all.get(b); if (!w || w.h !== x.h || w.p !== x.p) ops.push({ d, b, h: x.h, p: x.p, r: w?.seq || 0 }); }
        for (const [b, w] of all) if (w.h !== null && !here.has(b)) ops.push({ d, b, h: null, p: w.p, r: w.seq });
      }
      if (!ops.length) return;
      // A long paper goes in several parcels.
      let size = 0, n = 0;
      while (n < ops.length && (n === 0 || size + (ops[n].h || '').length < 300_000)) size += (ops[n++].h || '').length;
      const id = this.sent = hex(rand(8));
      this.f.sent = [...this.f.sent.slice(-49), id];
      this.on.kept?.();
      const body = await lock_(this.keys.aes, { n: id, by: this.on.name?.(), ops: ops.slice(0, n) });
      if (this.sent === id && !this.say({ t: 'put', body })) this.sent = null;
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
      for (let i = 0; i < n; i++) { const body = await lock_(this.keys.aes, data.slice(i * 600_000, (i + 1) * 600_000)); if (!this.say({ t: 'pic', id, part: i, parts: n, body })) return false; await new Promise((ok, no) => { const t = setTimeout(() => no('The picture could not be sent.'), 30000); this.pics.set(`${id}/${i}`, () => { clearTimeout(t); this.pics.delete(`${id}/${i}`); ok(); }); }); }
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
  return { desk, print, pass, unpass, code, Line, Truth, merge, mix, between, keys, make, link, read };
})();
if (typeof module !== 'undefined') module.exports = SHARE;
