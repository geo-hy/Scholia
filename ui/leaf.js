'use strict';
// Word files, sheets, plain text and pictures as something to read in the pane on the right. Nothing in the file is changed or run.
const Leaf = (() => {
  const KINDS_ = { docx: 'word', dotx: 'word', docm: 'word', xlsx: 'sheet', xlsm: 'sheet', csv: 'rows', tsv: 'rows', txt: 'text', md: 'text', tex: 'text', bib: 'text', ris: 'text', json: 'text', xml: 'text', log: 'text', py: 'text', r: 'text', m: 'text', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image' };
  const TYPES_ = { jpg: 'jpeg', svg: 'svg+xml' };
  const end = n => n.split('.').pop().toLowerCase(), kind = n => n.includes('.') ? KINDS_[end(n)] || '' : '';
  const bytes = d => { const raw = atob(d), b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i); return b; };
  // Older files are often not in UTF-8. In Chinese two bytes make a sign, Japanese has its own letters among them, and letters with accents stand alone between plain ones.
  function older(b) {
    const as = (n, f) => { try { return new TextDecoder(n, { fatal: !!f }).decode(b); } catch { return ''; } };
    let runs = 0, alone = 0;
    for (let i = 0; i < b.length; i++) if (b[i] > 127) { const at = i; while (b[i + 1] > 127) i++; runs++; if (i === at) alone++; }
    // The bytes in twos: the first says which signs they are, the second is below 128 only in Big5 and Japanese.
    // Half-width kana are one byte each, so they stand in rows of any length. Chinese signs come in twos.
    let odd = 0, row = 0, top = 0, lows = 0;
    for (let i = 0; i <= b.length; i++) if (b[i] > 127) { row++; top = Math.max(top, b[i]); lows += b[i] < 160 && b[i] > 128; } else { if (row > 2 && row % 2) odd++; row = 0; }
    if (odd && top <= 0xdf && !lows) { const half = as('shift_jis', true); if (half) return half; }
    let two = 0, under = 0, often = 0, high_ = 0;
    for (let i = 0; i < b.length; i++) if (b[i] > 127) { two++; high_ += b[i] > 160 && b[i + 1] > 160; under += b[i + 1] >= 64 && b[i + 1] < 127; often += b[i] >= 0xa4 && b[i] <= 0xc6 || b[i] === 0xa1; i++; }
    if (two > 1 && high_ === two) {
      const jp = as('euc-jp', true), own = (jp.match(/[\u3041-\u30fe]/g) || []).length, ko = as('euc-kr', true), han = (ko.match(/[\uac00-\ud7a3]/g) || []).length, other = (ko.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
      if (own && own >= two * .1) return jp;
      if (han >= 4 && han >= (han + other) * .97 && two / runs <= 6) return ko;
    }
    if (two > 1 && under > two * .15 && often >= two * .8) { const tw = as('big5', true); if (tw) return tw; }
    const ja = as('shift_jis', true), high = (ja.match(/[^\x00-\x7f]/g) || []).length, kana = (ja.match(lows ? /[\u3041-\u30fe\uff66-\uff9f]/g : /[\u3041-\u30fe]/g) || []).length;
    if (kana && kana >= high * .1) return ja;
    // Chinese files keep to the upper half of the first byte. Japanese signs begin in the lower one.
    let pairs = 0, low = 0;
    for (let i = 0; i < b.length; i++) if (b[i] > 127) { pairs++; if (b[i] < 160) low++; i++; }
    if (ja && low > pairs * .3 && (kana || alone <= runs / 2)) return ja;
    return alone > runs / 2 ? as('windows-1252') : as('gb18030', true) || as('windows-1252');
  }
  const words = d => { const b = bytes(d), u = b[0] === 255 && b[1] === 254 ? 'utf-16le' : b[0] === 254 && b[1] === 255 ? 'utf-16be' : 'utf-8'; try { return new TextDecoder(u, { fatal: true }).decode(b); } catch { return older(b); } };
  const MOST = 2000, WIDE = 60;

  // The page of Write looks the same here: its rules are taken over from the style sheet.
  let dressed = false;
  function rules() {
    if (dressed) return;
    dressed = true;
    const out = [], take = l => { for (const r of l) if (r.selectorText?.includes('#p-page')) out.push(r.cssText.replaceAll('#p-page', '#v-page')); };
    for (const s of document.styleSheets) try { take(s.cssRules); } catch {}
    // Before the other rules of this pane, so that those win.
    document.head.prepend(Object.assign(el('style'), { textContent: out.join('\n') }));
  }

  async function word(data) {
    rules();
    const files = await invoke('unpack', { data }), got = DOCX.read(files, true), page = el('div', 'word'), sheet = WORDLOOK.sheet(files), notes = [];
    page.id = 'v-page';
    page.append(...got.box.childNodes);
    page.style.fontFamily = `"${(sheet.normal.font || 'Times New Roman').replace(/["\\]/g, '')}", "Times New Roman", "Songti SC", SimSun, serif`;
    page.style.fontSize = `${sheet.normal.size || 11}pt`;
    WORDLOOK.dress(page, sheet);
    for (const n of page.querySelectorAll('.raw.seen')) {
      if (/noteReference/.test(n.dataset.xml || '')) { notes.push(n.title); n.replaceWith(Object.assign(el('sup', 'mark_', notes.length), { title: n.title })); } else if (/w:type="page"/.test(n.dataset.xml || '')) n.replaceWith(el('span', 'leaf-break'));
    }
    if (notes.length) { const l = el('ol'); l.append(...notes.map(t => el('li', '', t))); const box = el('div', 'leaf-notes'); box.append(l); page.append(box); }
    // A comment opens beside its words.
    page.addEventListener('click', e => { const c = e.target.closest('.remark'); if (!c) return; if (c.nextSibling?.className === 'said') return c.nextSibling.remove(); c.after(el('span', 'said', c.title)); });
    for (const e of page.querySelectorAll('[contenteditable]')) e.removeAttribute('contenteditable');
    return page;
  }

  // ---- Sheets
  const table = (rows, cut) => {
    const box = el('div', 'grid_'), t = el('table'), b = el('tbody'), wide = Math.min(WIDE, rows.reduce((n, r) => Math.max(n, r.length), 0));
    rows.slice(0, MOST).forEach((r, y) => {
      const tr = el('tr');
      tr.append(el('th', '', y + 1));
      if (!y) tr.className = 'top_';
      for (let x = 0; x < wide; x++) { const v = r[x] ?? '', d = el('td', typeof v === 'number' || /^-?[\d,.]+%?$/.test(v) ? 'n' : '', v); tr.append(d); }
      b.append(tr);
    });
    t.append(b); box.append(t);
    if (cut || rows.length > MOST || rows.some(r => r.length > WIDE)) box.append(el('p', 'small', `Only the first ${MOST.toLocaleString('en')} rows and ${WIDE} columns are shown. Save the file to see all of it.`));
    return box;
  };
  function split_(s, by) {
    const rows = [[]]; let at = '', quoted = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) { if (c === '"') { if (s[i + 1] === '"') { at += '"'; i++; } else quoted = false; } else at += c; } else if (c === '"' && !at) quoted = true; else if (c === by) { rows.at(-1).push(at); at = ''; } else if (c === '\n') { rows.at(-1).push(at.replace(/\r$/, '')); at = ''; if (rows.length > MOST) return rows; rows.push([]); } else at += c;
    }
    rows.at(-1).push(at);
    if (rows.at(-1).length === 1 && !rows.at(-1)[0]) rows.pop();
    return rows;
  }
  const col = r => { let n = 0; for (const c of r.replace(/\d+/g, '')) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  async function book(data) {
    const files = new Map((await invoke('unpack', { data })).map(f => [f.name.replace(/^\//, ''), f.data])), xml = n => files.has(n) ? new DOMParser().parseFromString(DOCX.text(files.get(n)), 'application/xml') : null, all = (d, n) => [...(d?.getElementsByTagNameNS('*', n) || [])];
    const wb = xml('xl/workbook.xml');
    if (!wb) throw 'This is not an Excel file.';
    const link = new Map(all(xml('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')])), said = s => all(s, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
    const shared = all(xml('xl/sharedStrings.xml'), 'si').map(said), css = xml('xl/styles.xml'), forms = new Map(all(css, 'numFmt').map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
    const looks = [...(all(css, 'cellXfs')[0]?.children || [])].map(x => { const id = +x.getAttribute('numFmtId'), full = (forms.get(String(id)) || { 18: 'h:mm', 19: 'h:mm:ss', 20: 'h:mm', 21: 'h:mm:ss', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss' }[id] || (id >= 14 && id <= 17 ? 'yyyy-mm-dd' : id === 22 ? 'yyyy-mm-dd h:mm' : '')).split(';')[0].replace(/"[^"]*"|\\./g, ''), sum = full.match(/\[(h+|m+|s+)\]/i)?.[1][0].toLowerCase(), f = full.replace(/\[[^\]]*\]/g, '');
      if (id === 9 || id === 10 || /%/.test(f)) return 'percent';
      // Hours that go on counting after 24, a time of the day, minutes and seconds, a month, a day.
      return sum ? 'sum-' + sum : !/[ymdhs]/i.test(f) || /general/i.test(f) ? '' : /[yd]/i.test(f) ? 'date' : /h/i.test(f) ? 'time' : /s/i.test(f) ? 'short' : 'month'; });
    const old = /^(1|true)$/.test(all(wb, 'workbookPr')[0]?.getAttribute('date1904') || '');
    const show = (v, look) => {
      const n = +v;
      if (!Number.isFinite(n)) return v;
      if (look === 'percent') return `${+(n * 100).toFixed(2)}%`;
      const two = v => String(v).padStart(2, '0');
      if (/^sum|^short/.test(look)) { const all = Math.round(Math.abs(n) * 86400), sign = n < 0 ? '-' : ''; return sign + (look === 'sum-s' ? all : look === 'sum-m' || look === 'short' ? `${two(look === 'short' ? Math.floor(all / 60) % 60 : Math.floor(all / 60))}:${two(all % 60)}` : `${two(Math.floor(all / 3600))}:${two(Math.floor(all / 60) % 60)}`); }
      if (look) { const at = new Date(Math.round((n - (old ? 24107 : 25569)) * 86400) * 1000); if (!Number.isFinite(at.getTime()) || Math.abs(at.getUTCFullYear()) > 9999) return n; const s = at.toISOString(); return look === 'time' ? s.slice(11, 16) : look === 'month' ? s.slice(0, 7) : n % 1 ? s.slice(0, 16).replace('T', ' ') : s.slice(0, 10); }
      return Number(n.toPrecision(10));
    };
    const out = el('div', 'book_');
    for (const s of all(wb, 'sheet')) {
      if (/idden/.test(s.getAttribute('state') || '')) continue;
      const to = link.get(s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')) || '', d = xml(to.startsWith('/') ? to.slice(1) : 'xl/' + to), rows = [], from = all(d, 'row');
      if (!d || !all(d, 'sheetData').length) continue;
      for (const r of from) {
        const y = (+r.getAttribute('r') || rows.length + 1) - 1;
        if (y >= MOST) break;
        while (rows.length <= y) rows.push([]);
        let x = -1;
        for (const c of r.children) {
          x = c.getAttribute('r') ? col(c.getAttribute('r')) : x + 1;
          if (x >= WIDE) break;
          const v = [...c.children].find(k => k.localName === 'v')?.textContent ?? '', t = c.getAttribute('t');
          rows[y][x] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? said(c) : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : t === 'str' || t === 'e' || v === '' ? v : t === 'd' ? v.slice(0, 16).replace('T', ' ') : show(v, looks[+c.getAttribute('s')] || '');
        }
      }
      const h = el('h2', '', s.getAttribute('name'));
      out.append(h, rows.length ? table(rows, from.length > rows.length) : el('p', 'small', 'This sheet is empty.'));
    }
    if (!out.children.length) throw 'It has no sheets to show.';
    return out;
  }

  async function make(name, data) {
    const k = kind(name);
    if (k === 'word') return word(data);
    if (k === 'sheet') return book(data);
    if (k === 'rows') { const s = words(data).replace(/^\uFEFF/, ''), first = s.slice(0, s.indexOf('\n') + 1 || undefined); return table(split_(s, end(name) === 'tsv' ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',')); }
    if (k === 'text') { const s = words(data); return el('pre', 'plain_', s.length > 2e6 ? s.slice(0, 2e6) + '\n…' : s); }
    const i = el('img', 'shown_');
    i.alt = name;
    i.src = `data:image/${TYPES_[end(name)] || end(name)};base64,${data}`;
    await i.decode();
    return i;
  }
  return { kind, make };
})();
