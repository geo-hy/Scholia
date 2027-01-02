'use strict';
// What is shared is locked in the browser, which only works on a safe page.
if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) location.replace('https:' + location.href.slice(5));
// The address of a shared paper stays as it was sent, so that it can be copied from here into the app.
if (location.pathname === '/write' && location.hash.length > 30) history.replaceState(null, '', '/' + location.hash);
// The browser's stand-in for the app: the same pages, with papers kept in this browser. Only shared folders are here, no mail.
(() => {
  window.SCHOLIA_WEB = true;
  document.documentElement.classList.add('web');
  const ready = new Promise(r => addEventListener('DOMContentLoaded', r, { once: true }));
  const db = new Promise((ok, no) => { const q = indexedDB.open('scholia', 1); q.onupgradeneeded = () => q.result.createObjectStore('docs'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  const run = async (mode, f) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction('docs', mode), q = f(t.objectStore('docs')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(`This browser could not keep the paper: ${t.error?.message || 'no room'}`); }); };
  const get = async (kind, id) => { const d = await run('readonly', s => s.get(`${kind}/${id}`)); if (!d) throw 'The document could not be opened.'; return d; };
  const put = (kind, d) => run('readwrite', s => s.put(d, `${kind}/${d.id}`)), del = (kind, id) => run('readwrite', s => s.delete(`${kind}/${id}`));
  const read = k => JSON.parse(localStorage[k] || '{}'), prefs = x => { const p = { author: '', folders: [], size: 1, ...read('prefs'), ...x }; localStorage.prefs = JSON.stringify(p); return { ...p, folder: 'Downloads', own: false }; };
  // ---- Zip files
  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
  const crc = u => { let c = -1; for (const b of u) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  const pipe = async (u, how) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(how)).arrayBuffer());
  async function zip(files) {
    const out = [], dir = []; let at = 0;
    for (const f of files) {
      const raw = un64(f.data), z = await pipe(raw, new CompressionStream('deflate-raw')), name = new TextEncoder().encode(f.name), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46)), sum = crc(raw);
      h.setUint32(0, 0x04034b50, true); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true);
      for (const [v, o] of [[h, 4], [c, 6]]) { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, 8, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, sum, true); v.setUint32(o + 14, z.length, true); v.setUint32(o + 18, raw.length, true); v.setUint16(o + 22, name.length, true); }
      c.setUint32(42, at, true);
      out.push(h, name, z); dir.push(c, name); at += 30 + name.length + z.length;
    }
    const size = dir.reduce((n, d) => n + d.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    return new Uint8Array(await new Blob([...out, ...dir, e]).arrayBuffer());
  }
  async function unzip(u) {
    const v = new DataView(u.buffer, u.byteOffset, u.length), bad = 'This file is not a Word document or zip archive that can be read.', out = [];
    let e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw bad;
    let at = v.getUint32(e + 16, true), left = 200_000_000;
    for (let i = v.getUint16(e + 10, true); i > 0; i--) {
      if (v.getUint32(at, true) !== 0x02014b50) throw bad;
      const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), n = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true), name = new TextDecoder().decode(u.subarray(at + 46, at + 46 + n)), start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), raw = u.subarray(start, start + size);
      at += 46 + n + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
      if (name.endsWith('/')) continue;
      if (how !== 0 && how !== 8) throw bad;
      const data = how ? await pipe(raw, new DecompressionStream('deflate-raw')) : raw;
      if ((left -= data.length) < 0) throw 'This file is too large to open.';
      out.push({ name, data: b64(data) });
    }
    return out;
  }
  async function hand(files, name) {
    const a = document.createElement('a'), u = URL.createObjectURL(new Blob([await zip(files)]));
    a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
    return `${name} in your downloads`;
  }
  const FEW = ['id', 'title', 'changed', 'template', 'kind', 'group', 'label', 'folder', 'main', 'shared', 'gone'];
  // Which state of each paper this tab knows, and the word to the other tabs that a paper was saved.
  const seen = new Map(), tell = new BroadcastChannel('scholia');
  tell.onmessage = e => { try { Papers.elsewhere(e.data); } catch {} };
  const DO = {
    list: () => { const p = prefs(); return { accounts: [{ user: 'web@browser.local', name: p.author || 'Your name', nick: '', alias: '', live: true, signature: '' }], rows: [], removed: [], events: [], drafts: [], known: [], unread: 0 }; },
    settings: () => prefs(),
    set_author: a => prefs({ author: a.name.trim().slice(0, 100) }),
    set_folders: a => prefs({ folders: a.folders }),
    set_size: a => prefs({ size: a.size }),
    papers_list: async a => (await run('readonly', s => s.getAll(IDBKeyRange.bound(`${a.kind}/`, `${a.kind}/\uffff`)))).map(d => Object.fromEntries(FEW.map(k => [k, d[k] ?? null]))).sort((x, y) => y.changed - x.changed),
    paper_load: async a => { const d = await get(a.kind, a.id); if (a.kind === 'papers') seen.set(`papers/${a.id}`, d.rev || ''); return d; },
    // A paper that another tab saved in the meantime is not written over. What is shared is put together by the server.
    paper_save: async a => {
      if (a.kind !== 'papers') return put(a.kind, a.doc);
      const k = `papers/${a.doc.id}`, rev = crypto.randomUUID();
      let taken = false;
      await run('readwrite', s => { const q = s.get(k); q.onsuccess = () => { if (!a.doc.shared && q.result?.rev && seen.has(k) && seen.get(k) !== q.result.rev) { taken = true; return; } s.put({ ...a.doc, rev }, k); }; return q; });
      if (taken) throw { taken: true, toString: () => 'This paper was changed in another tab.' };
      seen.set(k, rev);
      tell.postMessage(a.doc.id);
    },
    paper_set: async a => put('papers', { ...await get('papers', a.id), [a.key]: a.value.trim() }),
    paper_drop: async a => { const d = await get(a.kind, a.id); if (a.kind === 'papers') await put('removed', { ...d, gone: Math.floor(Date.now() / 1000) }); return del(a.kind, a.id); },
    paper_restore: async a => { const d = await get('removed', a.id); delete d.gone; await put('papers', d); return del('removed', a.id); },
    paper_erase: a => del('removed', a.id),
    unsaved_drop: a => del('unsaved', a.id),
    versions: () => [],
    unpack: a => unzip(un64(a.data)),
    pack: async a => b64(await zip(a.files)),
    export: a => hand(a.files, a.name), save_copy: a => hand(a.files, a.name), save_new: a => hand(a.files, a.name),
    print: () => print(),
    open_link: a => { if (/^https?:/i.test(a.url)) open(a.url, '_blank', 'noopener,noreferrer'); },
    zotero: () => { throw 'Citing from Zotero works in the Scholia app. In the browser, the citations of others stay as they are.'; },
    wake: () => {}, refresh: () => DO.list(), payments: () => null, preload: () => {},
  };
  window.__TAURI__ = { core: { invoke: async (what, a) => { await ready; if (!DO[what]) throw 'This is only in the Scholia app.'; return DO[what](a || {}); } }, event: { listen: async () => () => {} } };
})();
