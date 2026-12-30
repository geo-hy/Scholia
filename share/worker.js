// The meeting point for shared folders. It puts changes in one order and passes them on.
// All content is encrypted on the computers of the people who share, so nothing here can read it.
import { DurableObject } from 'cloudflare:workers';

const MAX = 1_500_000, TOTAL = 300_000_000; // characters in one message and in one folder
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const same = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export default {
  async fetch(q, env) {
    const m = new URL(q.url).pathname.match(/^\/room\/([0-9a-f]{32})$/);
    if (!m) return env.ASSETS ? env.ASSETS.fetch(q) : new Response('Not here', { status: 404 });
    if (q.headers.get('Upgrade') !== 'websocket') return new Response('A WebSocket is needed', { status: 426 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(q);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.tables();
  }
  tables() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS facts (k TEXT PRIMARY KEY, v TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS log (seq INTEGER PRIMARY KEY, body TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS snap (part INTEGER PRIMARY KEY, body TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS pics (id TEXT, part INTEGER, parts INTEGER, body TEXT, PRIMARY KEY (id, part))');
  }
  get(k) { return this.sql.exec('SELECT v FROM facts WHERE k = ?', k).toArray()[0]?.v; }
  set(k, v) { this.sql.exec('INSERT OR REPLACE INTO facts VALUES (?, ?)', k, String(v)); }
  async fetch() {
    const [a, b] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(b);
    b.serializeAttachment({ in: false });
    return new Response(null, { status: 101, webSocket: a });
  }
  tell(ws, m) { try { ws.send(JSON.stringify(m)); } catch {} }
  others(m, but) { const s = JSON.stringify(m); for (const ws of this.ctx.getWebSockets()) if (ws !== but && ws.deserializeAttachment()?.in) try { ws.send(s); } catch {} }
  async webSocketMessage(ws, raw) {
    let m;
    if (typeof raw !== 'string' || raw.length > MAX) return this.tell(ws, { t: 'no', why: 'large' });
    try { m = JSON.parse(raw); } catch { return; }
    const at = ws.deserializeAttachment();
    if (m.t === 'hello') return this.hello(ws, m);
    if (!at?.in) return ws.close(4001, 'Not in this folder');
    if (m.t === 'put') {
      if (this.ctx.storage.sql.databaseSize > TOTAL) return this.tell(ws, { t: 'no', why: 'full' });
      const seq = +(this.get('seq') || 0) + 1;
      this.sql.exec('INSERT INTO log VALUES (?, ?)', seq, String(m.body));
      this.set('seq', seq);
      const out = { t: 'put', seq, body: m.body };
      this.others(out);
      return;
    }
    if (m.t === 'here') return this.others({ t: 'here', who: at.who, body: m.body }, ws);
    if (m.t === 'snap') {
      // Everything up to this change in one piece, so that a new reader need not go through the whole history.
      const upto = +m.upto;
      if (!(upto > +(this.get('snap') || 0)) || upto > +(this.get('seq') || 0) || !Array.isArray(m.parts)) return;
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('DELETE FROM snap');
        m.parts.forEach((p, i) => this.sql.exec('INSERT INTO snap VALUES (?, ?)', i, String(p)));
        this.sql.exec('DELETE FROM log WHERE seq <= ?', upto);
        this.set('snap', upto);
      });
      return;
    }
    if (m.t === 'pic') {
      if (this.ctx.storage.sql.databaseSize > TOTAL) return this.tell(ws, { t: 'no', why: 'full' });
      this.sql.exec('INSERT OR REPLACE INTO pics VALUES (?, ?, ?, ?)', String(m.id), +m.part, +m.parts, String(m.body));
      return this.tell(ws, { t: 'kept', id: m.id, part: m.part });
    }
    if (m.t === 'want') {
      const all = this.sql.exec('SELECT part, parts FROM pics WHERE id = ? ORDER BY part', String(m.id)).toArray();
      if (!all.length || all.length < all[0].parts) return this.tell(ws, { t: 'pic', id: m.id, parts: 0 });
      for (const r of this.sql.exec('SELECT part, parts, body FROM pics WHERE id = ? ORDER BY part', String(m.id))) this.tell(ws, { t: 'pic', id: m.id, part: r.part, parts: r.parts, body: r.body });
      return;
    }
    if (m.t === 'end') {
      if (!same(await hash(String(m.owner)), this.get('owner'))) return this.tell(ws, { t: 'no', why: 'owner' });
      this.others({ t: 'ended' });
      for (const t of ['log', 'snap', 'pics', 'facts']) this.sql.exec(`DELETE FROM ${t}`);
      this.set('ended', 1);
      for (const x of this.ctx.getWebSockets()) try { x.close(4003, 'Sharing has ended'); } catch {}
    }
  }
  async hello(ws, m) {
    if (this.get('ended')) { this.tell(ws, { t: 'ended' }); return ws.close(4003, 'Sharing has ended'); }
    if (!this.get('join')) {
      // Only people with the code of this server can make a folder on it.
      if (!m.make || !this.env.MAKE || !same(await hash(String(m.make)), await hash(this.env.MAKE))) { this.tell(ws, { t: 'no', why: 'none' }); return ws.close(4004, 'No such folder'); }
      this.set('join', await hash(String(m.join)));
      this.set('owner', await hash(String(m.owner)));
      this.set('seq', 0);
    }
    if (!same(await hash(String(m.join)), this.get('join'))) { this.tell(ws, { t: 'no', why: 'key' }); return ws.close(4001, 'Wrong key'); }
    ws.serializeAttachment({ in: true, who: crypto.randomUUID().slice(0, 8) });
    const snap = +(this.get('snap') || 0), after = +m.after || 0, seq = +(this.get('seq') || 0);
    const whole = after < snap || after > seq;
    if (whole && snap) { const parts = this.sql.exec('SELECT body FROM snap ORDER BY part').toArray(); parts.forEach((p, i) => this.tell(ws, { t: 'snap', upto: snap, part: i, parts: parts.length, body: p.body })); }
    for (const r of this.sql.exec('SELECT seq, body FROM log WHERE seq > ? ORDER BY seq', whole ? snap : after)) this.tell(ws, { t: 'put', seq: r.seq, body: r.body });
    this.tell(ws, { t: 'ready', seq, log: seq - snap });
    this.others({ t: 'come' }, ws);
  }
  webSocketClose(ws, code) { const at = ws.deserializeAttachment(); if (at?.in) this.others({ t: 'left', who: at.who }, ws); try { ws.close(code < 1015 && code !== 1005 && code !== 1006 ? code : 1000); } catch {} }
  webSocketError(ws) { const at = ws.deserializeAttachment(); if (at?.in) this.others({ t: 'left', who: at.who }, ws); }
}
