// The meeting point for shared folders. It puts changes in one order and passes them on.
// All content is encrypted on the computers of the people who share, so nothing here can read it.
import { DurableObject } from 'cloudflare:workers';

const MAX = 1_500_000, TOTAL = 300_000_000, WORDS = 60_000_000; // characters in one message and in one folder, and what stays free for the text when pictures fill it
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const same = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export default {
  async fetch(q, env) {
    const path = new URL(q.url).pathname, m = path === '/codes' ? [0, 'codes'] : path.match(/^\/room\/([0-9a-f]{32})$/);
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
  async fetch(q) {
    const [a, b] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(b);
    b.serializeAttachment({ in: false, desk: new URL(q.url).pathname === '/codes' });
    return new Response(null, { status: 101, webSocket: a });
  }
  tell(ws, m) { try { ws.send(JSON.stringify(m)); } catch {} }
  others(m, but) { const s = JSON.stringify(m); for (const ws of this.ctx.getWebSockets()) if (ws !== but && ws.deserializeAttachment()?.in) try { ws.send(s); } catch {} }
  async webSocketMessage(ws, raw) {
    let m;
    if (typeof raw !== 'string' || raw.length > MAX) return this.tell(ws, { t: 'no', why: 'large' });
    try { m = JSON.parse(raw); } catch { return; }
    const at = ws.deserializeAttachment();
    if (at?.desk) return this.desk(ws, m);
    if (m.t === 'hello') return this.hello(ws, m);
    if (!at?.in) return ws.close(4001, 'Not in this folder');
    if (m.t === 'put') {
      if (this.full(TOTAL + WORDS)) return this.tell(ws, { t: 'no', why: 'full' });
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
      if (this.full(TOTAL)) return this.tell(ws, { t: 'no', why: 'full' });
      this.sql.exec('INSERT OR REPLACE INTO pics VALUES (?, ?, ?, ?)', String(m.id), +m.part, +m.parts, String(m.body));
      return this.tell(ws, { t: 'kept', id: m.id, part: m.part });
    }
    // Which pictures the papers use now. Only a full folder gives up the others. Who still needs one asks for it, and whoever has it sends it again.
    if (m.t === 'use') {
      if (!Array.isArray(m.ids) || !this.full(TOTAL)) return;
      const use = new Set(m.ids.map(String)), old = this.sql.exec('SELECT DISTINCT id FROM pics').toArray().filter(r => !use.has(r.id));
      for (const { id } of old) this.sql.exec('DELETE FROM pics WHERE id = ?', id);
      if (old.length) this.tell(ws, { t: 'room' });
      return;
    }
    if (m.t === 'want') {
      const all = this.sql.exec('SELECT part, parts FROM pics WHERE id = ? ORDER BY part', String(m.id)).toArray();
      if (!all.length || all.length < all[0].parts) { this.others({ t: 'lack', id: String(m.id) }, ws); return this.tell(ws, { t: 'pic', id: m.id, parts: 0 }); }
      for (const r of this.sql.exec('SELECT part, parts, body FROM pics WHERE id = ? ORDER BY part', String(m.id))) this.tell(ws, { t: 'pic', id: m.id, part: r.part, parts: r.parts, body: r.body });
      return;
    }
    if (m.t === 'end') {
      if (!same(await hash(String(m.owner)), this.get('owner'))) return this.tell(ws, { t: 'no', why: 'owner' });
      const by = this.get('by'), id = this.get('id');
      this.finish();
      if (by) await this.codes().free(id);
    }
  }
  // The file of the database may stay large after something was deleted, so then what is in it is counted.
  full(most) { return this.ctx.storage.sql.databaseSize > most && ['pics', 'log', 'snap'].reduce((n, t) => n + (this.sql.exec(`SELECT SUM(LENGTH(body)) AS n FROM ${t}`).one().n || 0), 0) > most; }
  finish() {
    this.others({ t: 'ended' });
    for (const t of ['log', 'snap', 'pics', 'facts']) this.sql.exec(`DELETE FROM ${t}`);
    this.set('ended', 1);
    for (const x of this.ctx.getWebSockets()) try { x.close(4003, 'Sharing has ended'); } catch {}
  }

  // ---- Codes. One object, "codes", knows who may share here, and how many shares each code has made.
  codes() { return this.env.ROOM.get(this.env.ROOM.idFromName('codes')); }
  shelf() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS codes (id TEXT PRIMARY KEY, name TEXT, hash TEXT, most INTEGER, made INTEGER, off INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS shares (room TEXT PRIMARY KEY, code TEXT)');
  }
  // May this code make one more share? Says '' for yes, or why not.
  claim(h, room) {
    this.shelf();
    const c = this.sql.exec('SELECT * FROM codes WHERE hash = ?', h).toArray()[0];
    if (!c || c.off) return 'code';
    if (this.sql.exec('SELECT 1 FROM shares WHERE room = ?', room).toArray().length) return '';
    if (this.sql.exec('SELECT COUNT(*) AS n FROM shares WHERE code = ?', c.id).one().n >= c.most) return 'most';
    this.sql.exec('INSERT INTO shares VALUES (?, ?)', room, c.id);
    return '';
  }
  free(room) { this.shelf(); this.sql.exec('DELETE FROM shares WHERE room = ?', room); }
  // The owner of the server, who has its first code, gives codes to others and stops them.
  async desk(ws, m) {
    if (!this.env.MAKE || !same(await hash(String(m.code)), await hash(this.env.MAKE))) { this.tell(ws, { t: 'no', why: 'owner' }); return ws.close(4001, 'Not the owner'); }
    this.shelf();
    const id = String(m.id || ''), most = Math.min(1000, Math.max(1, Math.floor(+m.most) || 5));
    if (m.do === 'add') this.sql.exec('INSERT INTO codes VALUES (?, ?, ?, ?, ?, 0)', crypto.randomUUID(), String(m.name).trim().slice(0, 80) || 'No name', String(m.hash), most, Date.now());
    if (m.do === 'most') this.sql.exec('UPDATE codes SET most = ? WHERE id = ?', most, id);
    if (m.do === 'off' || m.do === 'on') this.sql.exec('UPDATE codes SET off = ? WHERE id = ?', m.do === 'off' ? 1 : 0, id);
    if (m.do === 'drop') this.sql.exec('DELETE FROM codes WHERE id = ? AND off = 1 AND NOT EXISTS (SELECT 1 FROM shares WHERE code = codes.id)', id);
    if (m.do === 'end') {
      this.sql.exec('UPDATE codes SET off = 1 WHERE id = ?', id);
      for (const { room } of this.sql.exec('SELECT room FROM shares WHERE code = ?', id).toArray()) { await this.env.ROOM.get(this.env.ROOM.idFromName(room)).finish(); this.free(room); }
    }
    this.tell(ws, { t: 'codes', list: this.sql.exec('SELECT id, name, most, off, (SELECT COUNT(*) FROM shares WHERE code = codes.id) AS n FROM codes ORDER BY made').toArray() });
  }
  async hello(ws, m) {
    if (this.get('ended')) { this.tell(ws, { t: 'ended' }); return ws.close(4003, 'Sharing has ended'); }
    if (!this.get('join')) {
      // Only people with the code of this server can make a folder on it.
      const room = String(m.id), h = m.make ? await hash(String(m.make)) : '', first = !!this.env.MAKE && same(h, await hash(this.env.MAKE));
      if (!h || !this.ctx.id.equals(this.env.ROOM.idFromName(room))) { this.tell(ws, { t: 'no', why: 'none' }); return ws.close(4004, 'No such folder'); }
      const no = first ? '' : await this.codes().claim(h, room);
      if (no) { this.tell(ws, { t: 'no', why: no }); return ws.close(4004, 'Not allowed'); }
      if (!first) this.set('by', h);
      this.set('id', room);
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
    this.tell(ws, { t: 'ready', seq, log: seq - snap, home: this.env.HOME });
    this.others({ t: 'come' }, ws);
  }
  webSocketClose(ws, code) { const at = ws.deserializeAttachment(); if (at?.in) this.others({ t: 'left', who: at.who }, ws); try { ws.close(code < 1015 && code !== 1005 && code !== 1006 ? code : 1000); } catch {} }
  webSocketError(ws) { const at = ws.deserializeAttachment(); if (at?.in) this.others({ t: 'left', who: at.who }, ws); }
}
