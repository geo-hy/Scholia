// Writing papers: the list, the page, templates, citations from Zotero, tracked changes, and the ways out to Word, LaTeX and mail.
const Papers = (() => {
  let list = [], own_ = [], doc = null, dirty = false, saving_ = null, caret = null, side = 'checks', past = [], ahead = [], stamp = 0, hits = [], asked_ = '', changedNow = false;
  const page_ = $('p-page');
  const now = () => Math.floor(Date.now() / 1000), read64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(`${f.name} could not be read.`); r.readAsDataURL(f); });
  const FONTS = ['Times New Roman', 'STIX Two Text', 'Arial', 'Helvetica Neue', 'Georgia', 'Palatino', 'Cambria', 'Calibri', 'Garamond', 'Latin Modern Roman', 'Songti SC', 'SimSun'];
  // A font that is missing gives the width of the fallback.
  const installed = (() => { const c = document.createElement('canvas').getContext('2d'), w = (f, b) => { c.font = `40px "${f}", ${b}`; return c.measureText('mmMwWQli 0123 语言').width; }; return FONTS.filter(f => ['monospace', 'serif', 'sans-serif'].some(b => w(f, b) !== w('no such font', b))); })();
  const template = d => TEMPLATES.find(t => t.id === d.template) || null;
  const me = () => { const a = view.accounts[0] || {}; return prefs.author || a.nick || (a.name !== a.user && a.name) || 'Me'; };
  // After the person changed their name, their own changes on the open page carry the new one.
  function renamed(was) {
    if (!doc || was === me()) return;
    page_.querySelectorAll(`[data-by="${CSS.escape(was)}"]`).forEach(e => { e.dataset.by = me(); });
    dirty = true;
    save();
    panel();
  }

  // ---- What each paragraph holds, worked out again only for those that changed. Without this a long paper would be read whole at every pause.
  const kept = new WeakMap(), watch = new MutationObserver(l => stale(l));
  function stale(l) {
    for (const m of l) {
      if (m.attributeName === 'data-far') continue;
      if (m.target === page_ && looking_) for (const n of m.addedNodes) if (n.nodeType === 1) near_.observe(n);
      let e = m.target; while (e && e.parentNode !== page_) e = e.parentNode; if (e) kept.delete(e);
    }
  }
  watch.observe(page_, { subtree: true, childList: true, characterData: true, attributes: true });
  const facts = e => kept.get(e) || kept.set(e, {}).get(e);
  const fresh_ = () => stale(watch.takeRecords());
  const loose = () => page_.childNodes.length !== page_.children.length;
  const pieces = () => { fresh_(); return loose() ? null : Array.from(page_.children, e => facts(e).html ??= (e.dataset.far ? e.outerHTML.replace(/ data-far="\d+"/, '') : e.outerHTML)); };
  const whole = () => { const l = pieces(); return l ? l.join('') : page_.innerHTML.replace(/ data-far="\d+"/g, ''); };
  const wordsIn = e => facts(e).words ??= count(text_(e));

  // ---- Only what is near the window is laid out and drawn, so a long paper costs no more than a short one. It also matters for other programs
  // that ask which words are in view, such as writing helpers: WebKit measures all laid out text for each such question.
  // A paragraph that is far away keeps its last height, so the page does not jump. The mark for that never reaches the saved paper.
  let looking_ = false, unit_ = 1;
  const heights = new Set(), tall_ = document.head.appendChild(document.createElement('style')).sheet;
  const near_ = new IntersectionObserver(l => {
    for (const { target: e, isIntersecting, boundingClientRect: b } of l) {
      if (!looking_ || e.parentNode !== page_) continue;
      if (isIntersecting) { if (e.dataset.far) delete e.dataset.far; continue; }
      const h = e.offsetHeight;
      if (e.dataset.far || !b.height || !h) continue;
      if (!heights.has(h)) { heights.add(h); tall_.insertRule(`#p-page>[data-far="${h}"]{contain-intrinsic-height:${((h - pad_(e)) * unit_).toFixed(2)}px}`); }
      e.dataset.far = h;
    }
  }, { root: $('p-scroll'), rootMargin: '150px 0px' });
  const pad_ = e => { const c = getComputedStyle(e); return parseFloat(c.paddingTop) + parseFloat(c.paddingBottom) + parseFloat(c.borderTopWidth) + parseFloat(c.borderBottomWidth); };
  function lazy_(on) {
    near_.disconnect();
    looking_ = on;
    if (on) {
      // Engines differ in how zoom counts for kept heights, so it is measured.
      const t = page_.appendChild(el('div'));
      t.style.cssText = 'contain:strict;contain-intrinsic-height:1000px;padding:0;margin:0;border:0';
      const u = 1000 / (t.offsetHeight || 1000);
      t.remove();
      if (Math.abs(u - unit_) > .001) { unit_ = u; heights.clear(); while (tall_.cssRules.length) tall_.deleteRule(0); }
    }
    if (on) for (const e of page_.children) near_.observe(e);
    else for (const e of page_.querySelectorAll('[data-far]')) delete e.dataset.far;
  }

  // ---- Pictures are files of their own. The page only has short links to them.
  const pics = new Map();
  function link_(data, id) {
    const [, type, b] = data.match(/^data:([^;,]+);base64,(.*)$/s) || [], raw = b && Uint8Array.from(atob(b), c => c.charCodeAt(0));
    if (!raw) return '';
    const url = URL.createObjectURL(new Blob([raw], { type }));
    PICTURES.set(url, { id, data });
    pics.set(id, url);
    return url;
  }
  async function keepPicture(data) {
    const id = crypto.randomUUID();
    await invoke('paper_save', { kind: 'files', doc: { id, title: 'picture', changed: now(), data } });
    return link_(data, id);
  }
  async function pictures(html) {
    // Papers from earlier versions have the pictures in the text.
    const all = [...new Set(html.match(/src="data:image\/[^"]+"/g) || [])];
    for (const a of all) html = html.split(a).join(`src="${await keepPicture(a.slice(5, -1))}"`);
    for (const id of new Set([...html.matchAll(/src="pic:([\w-]+)"/g)].map(m => m[1]))) {
      if (!pics.has(id)) try { link_((await invoke('paper_load', { kind: 'files', id })).data, id); } catch (e) { say('A picture of this paper could not be read.', true); }
      if (pics.has(id)) html = html.split(`src="pic:${id}"`).join(`src="${pics.get(id)}"`);
    }
    return html;
  }
  const stored_ = html => html.replace(/src="(blob:[^"]+)"/g, (a, u) => PICTURES.has(u) ? `src="pic:${PICTURES.get(u).id}"` : a).replace(/\u200b/g, '');

  let waiting_ = [], loose_ = false;
  async function lists() {
    try { [list, own_, waiting_] = await Promise.all([invoke('papers_list', { kind: 'papers' }), invoke('papers_list', { kind: 'templates' }), invoke('papers_list', { kind: 'unsaved' })]); } catch (e) { say(String(e), true); }
  }
  lists().then(() => draw());

  // ---- The list
  // Papers with the same name carry the day of their last change, and the time as well when the day is the same.
  const day_ = p => { const d = new Date(p.changed * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function apart(p) {
    const same_ = list.filter(q => q.id !== p.id && named_(q) === named_(p));
    if (!same_.length) return '';
    return `-${day_(p)}${same_.some(q => day_(q) === day_(p)) ? ` ${new Date(p.changed * 1000).toTimeString().slice(0, 5)}` : ''}`;
  }
  const called_ = p => { const b = el('b', '', named_(p)), a = apart(p); if (a) b.append(el('span', 'day_of', a)); return b; };
  const area = () => localStorage.area || 'Temporary';
  const named_ = p => p.label || p.title || 'Untitled', sort_ = p => TEMPLATES.find(t => t.id === p.template)?.name || own_.find(t => t.id === p.template)?.title || (p.kind === 'word' ? 'Word document' : 'Paper');
  const folders_ = () => [...new Set([...(prefs.folders || []), ...list.map(p => p.folder).filter(Boolean)])];
  async function put_in(p, folder) {
    if ((p.folder || '') === folder) return;
    try { await invoke('paper_set', { id: p.id, key: 'folder', value: folder }); } catch (e) { return say(String(e), true); }
    await lists();
    draw();
    say(folder ? `${named_(p)} is in ${folder}.` : `${named_(p)} is in ${area()}.`);
  }
  async function add_folder(then) {
    const name = await ask_name('New folder', 'Name', '', 'Make');
    if (!name) return;
    if (!folders_().includes(name)) await set_prefs('set_folders', { folders: [...folders_(), name] });
    if (then) then(name);
  }
  $('p-folder').onclick = () => add_folder();
  async function rename_(p) {
    const name = await ask_name('Rename', 'Name in the list and of saved files', named_(p), 'Rename');
    if (!name || name === named_(p)) return;
    try { await invoke('paper_set', { id: p.id, key: 'label', value: name }); } catch (e) { return say(String(e), true); }
    await lists();
    draw();
  }
  async function drop_paper(p) {
    if (!await ask(`Remove ${named_(p)}?`, 'It goes to Trash, under Write, and stays there for a month. You can put it back until then.', 'Remove')) return;
    try { await invoke('paper_drop', { kind: 'papers', id: p.id }); } catch (e) { say(String(e), true); }
    await lists();
    draw();
  }
  const DEEDS = {
    name: rename_,
    folder: (p, from) => setTimeout(() => menu(from, 'Move to', [...folders_().map(f => ['=' + f, f]), ...(p.folder ? [['=', area()]] : []), null, ['new', 'New folder…']], '=' + (p.folder || ''), k => k === 'new' ? add_folder(f => put_in(p, f)) : put_in(p, k.slice(1)))),
    past: p => versions_(p),
    drop: drop_paper,
  };
  async function versions_(p) {
    let all = [];
    try { all = await invoke('versions', { id: p.id }); } catch (e) { say(String(e), true); }
    $('v-title').textContent = `Earlier versions of ${named_(p)}`;
    $('v-list').replaceChildren(...(all.length ? all.map(at => {
      const r = el('div', 'v-row'), a = el('button', 'soft', 'Go back to this'), b = el('button', 'plain', 'Delete');
      r.append(el('span', '', new Date(at * 1000).toLocaleString('en', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })), el('span', 'small grow', since(at)), b, a);
      a.type = b.type = 'button';
      a.onclick = async () => {
        $('vers').close();
        try { await invoke('version_back', { id: p.id, at }); } catch (e) { return say(String(e), true); }
        await lists();
        await openId(p.id);
        say('This is the earlier version. The one before it is kept too.');
      };
      b.onclick = async () => { try { await invoke('version_forget', { id: p.id, at }); r.remove(); } catch (e) { say(String(e), true); } };
      return r;
    }) : [el('p', 'empty', 'There is no earlier version yet.')]));
    if (!$('vers').open) $('vers').showModal();
  }
  $('v-no').onclick = () => $('vers').close();
  function shelf_(box) {
    const row = p => {
      const item = el('div', 'item doc-row'), b = el('button', 'paper-row'), x = el('button', 'soft dots');
      const mark = el('span', 'sheet word', p.kind === 'word' ? 'Word' : 'Paper');
      b.append(mark, called_(p), el('span', 'kind_', p.kind === 'word' && !p.template ? '' : sort_(p)), el('span', 'time_', since(p.changed)));
      b.title = named_(p) + apart(p);
      b.onclick = () => openId(p.id);
      x.append(icon('more'));
      x.setAttribute('aria-label', `More for ${named_(p)}`);
      x.setAttribute('aria-haspopup', 'menu');
      x.onclick = () => menu(x, '', [['name', 'Rename…'], ['folder', 'Move to a folder'], ['past', 'Earlier versions…'], null, ['drop', 'Remove']], '', k => DEEDS[k](p, x));
      item.oncontextmenu = e => { e.preventDefault(); x.click(); };
      item.draggable = true;
      item.ondragstart = e => { e.dataTransfer.setData('text/scholia-paper', p.id); e.dataTransfer.effectAllowed = 'move'; };
      item.append(b, x);
      return item;
    };
    const unsaved = p => {
      const item = el('div', 'item doc-row'), b = el('button', 'paper-row'), x = el('button', 'soft', 'Discard');
      b.append(el('span', 'sheet word', 'Word'), el('b', '', named_(p)), el('span', 'kind_ not_', 'Not saved'), el('span', 'time_', since(p.changed)));
      b.onclick = () => openWaiting(p.id);
      x.setAttribute('aria-label', `Discard the changes to ${named_(p)}`);
      x.onclick = async () => { if (!await ask(`Discard the changes to ${named_(p)}?`, 'The file in your mail stays as it is.', 'Discard')) return; await invoke('unsaved_drop', { id: p.id }).catch(e => say(String(e), true)); await lists(); draw(); };
      item.append(b, x);
      return item;
    };
    const part = (name, papers, real) => {
      const s = el('section', real ? 'folder' : 'folder area_'), closed = localStorage[`closed-${name}`] === 'yes';
      {
        const h = el('div', 'folder-head'), t = el('button', 'plain'), x = el('button', 'soft dots');
        t.append(icon(real ? 'folder' : 'papers'), el('b', '', real ? name : area()), el('span', 'small', String(papers.length + (real ? 0 : waiting_.length))), ...(real ? [] : [el('span', 'small', 'Until you put them in a folder')]));
        t.setAttribute('aria-expanded', String(!closed));
        t.onclick = () => { localStorage[`closed-${name}`] = closed ? '' : 'yes'; draw(); };
        h.append(t);
        if (real) {
          x.append(icon('more'));
          x.setAttribute('aria-label', `More for the folder ${name}`);
          x.onclick = () => menu(x, '', [['name', 'Rename…'], ['drop', 'Remove the folder', 'The papers in it stay']], '', async k => {
            const to = k === 'name' ? await ask_name('Rename the folder', 'Name', name, 'Rename') : '';
            if (k === 'name' && (!to || to === name)) return;
            for (const p of papers) await invoke('paper_set', { id: p.id, key: 'folder', value: to }).catch(e => say(String(e), true));
            await lists();
            await set_prefs('set_folders', { folders: [...new Set((prefs.folders || []).map(f => f === name ? to : f).filter(Boolean))] });
          });
          h.append(x);
        } else {
          x.append(icon('more'));
          x.setAttribute('aria-label', `Rename ${area()}`);
          x.onclick = () => menu(x, '', [['name', 'Rename…']], '', async () => { const to = await ask_name('Rename this area', 'Name', area(), 'Rename'); if (to) { localStorage.area = to; draw(); } });
          h.append(x);
        }
        s.append(h);
      }
      const ours = e => e.dataTransfer.types.includes('text/scholia-paper');
      s.ondragover = e => { if (ours(e)) { e.preventDefault(); s.classList.add('over'); } };
      s.ondragleave = e => { if (!s.contains(e.relatedTarget)) s.classList.remove('over'); };
      s.ondrop = e => { if (!ours(e)) return; e.preventDefault(); s.classList.remove('over'); const p = list.find(p => p.id === e.dataTransfer.getData('text/scholia-paper')); if (p) put_in(p, real ? name : ''); };
      if (!closed) s.append(...(real ? [] : waiting_.map(unsaved)), ...papers.map(row));
      if (!papers.length && !closed && (real || !waiting_.length)) s.append(el('p', 'small none', real ? 'Empty. Drag a paper here.' : 'Empty. Documents you open and save come here first.'));
      box.append(s);
    };
    if (!list.length && !waiting_.length && !folders_().length) return box.append(el('p', 'empty', 'No papers yet. Start one from a journal template, or open a Word document.'));
    part('Not in a folder', list.filter(p => !p.folder), false);
    for (const f of folders_()) part(f, list.filter(p => p.folder === f), true);
  }
  // Removed papers.
  let gone_ = null;
  async function look_() { try { gone_ = await invoke('papers_list', { kind: 'removed' }); } catch (e) { say(String(e), true); } draw(); }
  function bin(box) {
    for (const p of gone_ || []) {
      const item = el('div', 'item'), b = el('div', 'paper-row'), t = el('div'), y = el('button', 'soft', 'Put back'), x = el('button', 'plain', 'Delete for good'), a = el('div', 'near');
      t.append(el('b', '', named_(p)), el('span', 'small', `Removed ${since(p.gone)}. Deleted by itself ${new Date((p.gone + 30 * 86400) * 1000).toLocaleDateString('en', { month: 'long', day: 'numeric' })}.`));
      b.append(el('span', 'sheet word', p.kind === 'word' ? 'Word' : 'Paper'), t);
      y.setAttribute('aria-label', `Put back ${p.title || 'Untitled'}`);
      x.setAttribute('aria-label', `Delete ${p.title || 'Untitled'} for good`);
      y.onclick = async () => { try { await invoke('paper_restore', { id: p.id }); say(`${p.title || 'Untitled'} is back in Write.`); } catch (e) { say(String(e), true); } await lists(); look_(); };
      x.onclick = async () => {
        if (!await ask(`Delete ${p.title || 'this paper'} for good?`, 'It cannot be brought back afterwards. Copies you saved or exported stay where they are.', 'Delete')) return;
        try { await invoke('paper_erase', { id: p.id }); } catch (e) { say(String(e), true); }
        look_();
      };
      a.append(y, x);
      item.append(b, a);
      box.append(item);
    }
    if (!gone_?.length) box.append(el('p', 'empty', gone_ ? 'The trash is empty. Papers you remove from Write stay here for a month.' : 'Reading the trash.'));
  }
  // Recent papers in the sidebar.
  function nav() {
    $('p-recent').replaceChildren(...list.slice(0, 3).map(p => {
      const b = el('button');
      b.append(el('em', '', named_(p)));
      b.title = named_(p) + apart(p);
      if (doc?.id === p.id) b.setAttribute('aria-current', 'page');
      b.onclick = () => openId(p.id);
      return b;
    }), ...(['papers', 'bin'].includes(page) ? [(() => { const b = el('button', 'bin'); b.append(icon('removed'), el('em', '', 'Trash')); if (page === 'bin') b.setAttribute('aria-current', 'page'); b.onclick = () => go('bin'); return b; })()] : []));
  }

  // ---- Templates
  let place = null;
  function choose_() {
    const box = $('t-list');
    box.replaceChildren();
    const card_ = (t, sub, go, src) => {
      const c = el('div', 'tcard'), b = el('button', '', t);
      b.type = 'button';
      b.append(el('span', 'small', sub));
      b.onclick = go;
      c.append(b);
      if (src) c.append(src);
      return c;
    };
    const group_ = (name, cards) => { const g = el('div', 'tgroup'); g.append(...cards); box.append(el('h2', '', name), g); };
    const mine_ = own_.map(t => {
      const x = el('button', 'plain', 'Remove');
      x.type = 'button';
      x.setAttribute('aria-label', `Remove ${t.title}`);
      x.onclick = async () => { await invoke('paper_drop', { kind: 'templates', id: t.id }).catch(e => say(String(e), true)); await lists(); choose_(); };
      return card_(t.title, t.kind === 'tex' ? 'Your LaTeX template' : 'Your Word template', () => fromOwn(t.id), x);
    });
    const up = card_('Upload a template', '.docx, .dotx, .tex or .zip', () => { place = 'template'; $('p-pick').accept = '.docx,.dotx,.tex,.zip'; $('p-pick').click(); });
    up.classList.add('up');
    const families = [...new Set(TEMPLATES.map(t => t.family))].map(f => () => group_(f, TEMPLATES.filter(t => t.family === f).map(t => {
      const a = t.source ? el('button', 'plain', 'Journal rules') : null;
      if (a) { a.type = 'button'; a.onclick = () => invoke('open_link', { url: t.source }); }
      return card_(t.name, t.about || t.limits.filter(l => l[0] !== 'refs').slice(0, 3).map(l => `${{ title: 'Title', main: 'Text', all: 'Text', points: 'Key point', figures: 'Up to', units: 'Up to' }[l[0]] || l[0]} ${l[1].toLocaleString('en')} ${l[2]}`).join(', ') || (t.id === 'plain' ? 'Free form' : 'Numbered sections, author and year'), () => fromJournal(t), a);
    })));
    // The plain page comes first, so that Return starts it.
    families[0]();
    group_('Your templates', [...mine_, up]);
    families.slice(1).forEach(f => f());
    if (!$('tpl').open) $('tpl').showModal();
    box.querySelector('.tcard button').focus();
  }
  const look = t => ({ font: installed.includes(t.font) ? t.font : installed[0] || 'Times New Roman', size: t.size, spacing: t.spacing, page: t.page, lines: t.lines, numbered: t.numbered, cite: t.cite, csl: t.csl, tex: t.tex, family: t.family });
  const start = html => `<h1 data-hint="Title"><br></h1><p class="authors" data-hint="Authors, such as Ann Example¹, Bo Li²"><br></p><p class="affil" data-hint="1 Department, University, City, Country"><br></p>${html}`;
  const safe = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const BACK = /^(abstract|summary|key points|plain language summary|keywords|references|references and notes|acknowledge?ments|open research section|supplementary materials|.*availability|author contributions?|competing interests|funding)$/i;
  function fromJournal(t) {
    if (t.parts) return begin({ template: t.id, look: look(t), title: '', html: t.parts.map(([tag, hint, text]) => `<${tag}${hint ? ` data-hint="${safe(hint)}"` : ''}>${text ? safe(text) : '<br>'}</${tag}>`).join('') });
    const html = t.body.map(([l, h, hint, role]) => `<h${l + 1}${BACK.test(h) ? ' class="plain"' : ''}>${safe(h)}</h${l + 1}>${role === 'refs' ? '<div class="refs" contenteditable="false"></div>' : role === 'points' ? `<ul><li data-hint="${safe(hint)}"><br></li></ul>` : `<p data-hint="${safe(hint || 'Text')}"><br></p>`}`).join('');
    begin({ template: t.id, look: look(t), html: start(html), title: '' });
  }
  async function fromOwn(id) {
    try {
      const t = await invoke('paper_load', { kind: 'templates', id });
      if (t.kind === 'word') return await begin(await imported({ name: t.title + '.docx', data: t.data }, { template: id, title: '' }));
      begin({ template: id, look: { ...look(TEMPLATES.at(-1)), tex: 'own' }, title: '', html: start(t.heads.map(([l, h]) => `<h${l + 1}${BACK.test(h) ? ' class="plain"' : ''}>${safe(h)}</h${l + 1}><p data-hint="Text"><br></p>`).join('') + '<h2 class="plain">References</h2><div class="refs" contenteditable="false"></div>') });
    } catch (e) { say(String(e), true); }
  }
  async function begin(d) {
    $('tpl').close();
    const full = { id: crypto.randomUUID(), kind: 'paper', refs: {}, changed: now(), track: false, ...d };
    await show(full);
    dirty = true;
    save();
  }
  async function takeTemplate(f) {
    const data = await read64(f), id = crypto.randomUUID(), title = f.name.replace(/\.[^.]*$/, '');
    let t;
    if (/\.(docx|dotx)$/i.test(f.name)) { DOCX.read(await invoke('unpack', { data })); t = { kind: 'word', data }; }
    else {
      const files = /\.tex$/i.test(f.name) ? [{ name: f.name, data }] : await invoke('unpack', { data });
      const word = files.find(x => /\.(docx|dotx)$/i.test(x.name) && !x.name.startsWith('__MACOSX')), tex = files.some(x => /\.tex$/i.test(x.name));
      t = !tex && word ? { kind: 'word', data: word.data } : { kind: 'tex', ...LATEX.template(files.filter(x => !x.name.startsWith('__MACOSX'))) };
    }
    await invoke('paper_save', { kind: 'templates', doc: { id, title, changed: now(), ...t } });
    await lists();
    choose_();
    say(`${title} was added to your templates.`);
  }

  // ---- Word documents
  async function imported(f, more = {}) {
    const files = await invoke('unpack', { data: f.data }), got = DOCX.read(files), id = crypto.randomUUID();
    await invoke('paper_save', { kind: 'files', doc: { id, title: f.name, changed: now(), data: f.data } });
    const style = $('p-page').style, body = files.find(x => x.name === 'word/styles.xml'), css = body ? DOCX.text(body.data) : '', size = +(css.match(/<w:docDefaults>[\s\S]*?<w:sz w:val="(\d+)"/) || [])[1] / 2 || 11, font = (css.match(/w:styleId="Normal"[\s\S]*?<\/w:style>/) || [''])[0].match(/w:ascii="([^"]+)"/)?.[1] || (css.match(/<w:docDefaults>[\s\S]*?w:ascii="([^"]+)"/) || [])[1];
    const numeric = got.box.querySelector('.cite') && /^\W*\d/.test(got.box.querySelector('.cite').textContent);
    return { kind: 'word', name: f.name, title: got.box.querySelector('h1')?.textContent.trim() || f.name.replace(/\.[^.]*$/, ''), html: got.box.innerHTML, refs: got.refs, base: id, look: { ...look(TEMPLATES.at(-1)), font: installed.includes(font) ? font : installed[0], size, cite: numeric ? 'sup' : 'author', csl: numeric ? ['nature'] : ['apa'], numbered: false }, info: got.info, sheet: WORDLOOK.sheet(files), ...more };
  }
  // The same file opened twice is the same paper, with what was changed in it.
  // A file from mail is only looked at until the person presses Save. `back` says that it was opened from the message itself.
  let from_ = null;
  async function openFile(f, link, mail, back) {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(f.data)))].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join(''), id = 'w-' + hash;
    const way = () => { from_ = back ? mail : null; way_(); };
    if (list.some(p => p.id === id)) { if (await openId(id) === false) return; if (doc && link) doc.link = link; return way(); }
    if (waiting_.some(p => p.id === id)) { if (await openWaiting(id) === false) return; return way(); }
    const d = await imported(f);
    // Changes in somebody else's file are tracked from the start.
    if (await show({ id, changed: now(), ...d, link, track: true }, !!mail) === false) return;
    way();
    if (!mail) { dirty = true; await save(); }
    const i = d.info, kept = [i.comments && `${i.comments} comment${i.comments > 1 ? 's' : ''}`, i.footnotes && `${i.footnotes} note${i.footnotes > 1 ? 's' : ''}`, i.objects && `${i.objects} drawing${i.objects > 1 ? 's' : ''} or object${i.objects > 1 ? 's' : ''}`].filter(Boolean);
    say(`${f.name} is open${mail ? ', and is kept only when you press Save' : ', and your changes are marked'}.${kept.length ? ` Kept in the file: ${kept.join(', ')}.` : ''}`);
  }
  // The message this file came in stays one press away.
  function way_() {
    const m = from_, b = $('p-mail');
    b.hidden = !m;
    if (!m) return;
    b.textContent = m.folder === 'sent' ? 'Back to your message' : `Back to ${m.name.length > 22 ? 'the' : m.name + '\u2019s'} message`;
    b.title = m.subject;
    b.onclick = async () => { if (await leave() === false) return; const row = !m.folder && view.rows.find(r => r.acct === m.acct && r.uid === m.uid); group = null; page = m.folder || 'inbox'; read(row || m); };
  }
  async function openId(id) {
    try { return await show(await invoke('paper_load', { kind: 'papers', id })); } catch (e) { say(String(e), true); }
  }
  // Changes to a file from mail that were neither saved nor thrown away, for example because the app was closed.
  async function openWaiting(id) {
    try { if (await show(await invoke('paper_load', { kind: 'unsaved', id }), true) === false) return false; changedNow = true; } catch (e) { say(String(e), true); }
  }

  // ---- The page
  async function show(d, loose = false) {
    if (doc && doc.id !== d.id && await leave() === false) return false;
    if (note) keep();
    note = null; open = null; adding = false;
    // A Word document opened with an earlier version gets its sizes and spacing now.
    if (d.kind === 'word' && d.base && !d.sheet) try { d.sheet = WORDLOOK.sheet(await invoke('unpack', { data: (await invoke('paper_load', { kind: 'files', id: d.base })).data })); } catch {}
    if (d.base && !d.feet && /(foot|end)noteReference/.test(d.html)) try { d.feet = DOCX.feet(await invoke('unpack', { data: (await invoke('paper_load', { kind: 'files', id: d.base })).data })); } catch {}
    const html = clean(await pictures(d.html));
    doc = d;
    loose_ = loose;
    from_ = null;
    way_();
    final_ = false;
    asking = null;
    page = 'papers';
    page_.innerHTML = html;
    if (d.sheet) WORDLOOK.dress(page_, d.sheet);
    join_(page_);
    hues = [];
    past = []; ahead = []; caret = null; changedNow = false; dirty = false;
    $('p-saved').textContent = loose ? 'Not saved' : '';
    lazy_(false);
    dress();
    tidy();
    draw();
    $('p-scroll').scrollTop = 0;
    lazy_(true);
    page_.querySelector('h1')?.textContent.trim() || page_.focus();
    panel();
    if (Object.values(doc.refs).some(r => !r.cite)) fetchRefs().then(() => { format(); panel(); });
    else format();
  }
  // The HTML is the app's own, but a paper file could have been changed by something else.
  function clean(html) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('script,style,iframe,object,embed,link,meta,base,form,input,button').forEach(e => e.remove());
    for (const e of d.querySelectorAll('*')) for (const a of [...e.attributes]) if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && !/^(https?:|mailto:|data:image\/|blob:)/i.test(a.value))) e.removeAttribute(a.name);
    return d.body.innerHTML;
  }
  function dress() {
    const l = doc.look;
    Object.assign(page_.style, { fontFamily: `"${l.font}", "Times New Roman", "Songti SC", serif`, fontSize: `${(l.size * 4 / 3).toFixed(1)}px`, lineHeight: 1.2 * l.spacing });
    page_.classList.toggle('numbered', !!l.numbered && doc.kind !== 'word');
    page_.dataset.cite = l.cite;
    page_.classList.toggle('word', !!doc.sheet);
    const [w, a, b] = doc.sheet?.page || (l.page === 'letter' ? [816, 96, 96] : [794, 76, 76]);
    Object.assign(page_.style, { width: `${w}px`, paddingLeft: `${a}px`, paddingRight: `${b}px` });
    mode();
    zoom();
    $('p-font').textContent = l.font;
    $('p-size').textContent = `${l.size} pt`;
  }
  // ---- One choice says what happens to what is typed: written plainly, marked with a name, or nothing, as the page is only read.
  const MODES = [['edit', 'Editing', 'Changes are made directly'], ['track', 'Suggesting', 'Additions and deletions are marked'], ['final', 'Final view', 'Marks are hidden, for reading']];
  function mode(to) {
    if (to) {
      final_ = to === 'final';
      if (!final_ && !!doc.track !== (to === 'track')) { doc.track = to === 'track'; dirty = true; save(); }
      if (to === 'track') side = 'changes';
      panel();
    }
    const now_ = final_ ? 'final' : doc.track ? 'track' : 'edit';
    page_.classList.toggle('final', final_);
    marks();
    tint();
    $('p-say').hidden = true;
    page_.contentEditable = String(!final_);
    way_();
    feet_();
    $('p-bar').hidden = final_;
    $('p-mode').dataset.mode = now_;
    $('p-mode').textContent = MODES.find(m => m[0] === now_)[1];
    $('p-note').hidden = now_ === 'edit';
    $('p-note').dataset.mode = now_;
    $('p-said').textContent = now_ === 'track' ? `Suggesting is on. What you add or delete is marked as ${me()}.` : 'Final view. The marks are hidden, not removed, and the page cannot be changed here.';
    $('p-stop').textContent = now_ === 'track' ? 'Turn off' : 'Back to writing';
    return now_;
  }
  // ---- Comments. Two marks in the text hold the ends, as in Word, and the words between them are tinted.
  let asking = null;
  const noteId = c => c.dataset.xml.match(/w:id="(\d+)"/)?.[1];
  const remarks_ = () => [...page_.querySelectorAll('.remark')];
  function spans_() {
    const from = new Map([...page_.querySelectorAll('.raw[data-xml*="commentRangeStart"]')].map(e => [noteId(e), e]));
    return new Map(remarks_().filter(c => from.has(noteId(c)) && c.dataset.done !== '1').map(c => { const g = document.createRange(); const w = document.createTreeWalker(page_, 4); w.currentNode = from.get(noteId(c)); const t = w.nextNode(); t && !(t.compareDocumentPosition(c) & 2) ? g.setStart(t, 0) : g.setStartAfter(from.get(noteId(c))); g.setEndBefore(c); return [c, g]; }));
  }
  // Each person who comments has a color, in the order in which they appear in the paper. The writer's own comes first.
  const whose = c => c.dataset.by || c.title.match(/^([^:]*):/)?.[1] || '';
  let hues = [];
  function hue(name) {
    if (name === me()) return 0;
    if (!hues.includes(name)) hues = [...new Set([...page_.querySelectorAll('.remark,ins,del')].map(whose).filter(n => n && n !== me()))];
    const i = hues.indexOf(name);
    return i < 0 ? 7 : 1 + i % 7;
  }
  function tint(one) {
    if (!window.Highlight || !CSS.highlights) return;
    const all = final_ ? new Map() : spans_();
    const by = Array.from({ length: 8 }, () => []);
    for (const [c, g] of all) by[hue(whose(c))].push(g);
    if (asking) by[hue(me())].push(asking.range);
    by.forEach((g, i) => CSS.highlights.set(`notes-${i}`, new Highlight(...g)));
    for (const c of remarks_()) c.dataset.hue = hue(whose(c));
    CSS.highlights.set('note-on', new Highlight(...(all.has(one) ? [all.get(one)] : [])));
  }
  // The chosen words, without the empty ends that a triple click adds.
  function chosen() {
    const s = getSelection();
    if (!s.rangeCount || !page_.contains(s.anchorNode) || !page_.contains(s.focusNode)) return null;
    const g = s.getRangeAt(0).cloneRange();
    if (g.collapsed) { const b = blockAt(); if (!b || b === page_) return null; g.selectNodeContents(b); }
    const w = document.createTreeWalker(g.commonAncestorContainer.nodeType === 3 ? g.commonAncestorContainer.parentNode : g.commonAncestorContainer, 4), t = [];
    for (let n; (n = w.nextNode());) if (g.intersectsNode(n) && n.data.slice(n === g.startContainer ? g.startOffset : 0, n === g.endContainer ? g.endOffset : n.length).replace(/\u200b/g, '').trim() && !n.parentElement.closest('.refs')) t.push(n);
    if (!t.length) return null;
    const a = t[0], z = t.at(-1), fixed = n => { const e = n.parentElement.closest('[contenteditable=false]'); return e && page_.contains(e) && e !== page_ ? e : null; }, o = document.createRange();
    fixed(a) ? o.setStartBefore(fixed(a)) : o.setStart(a, a === g.startContainer ? g.startOffset : 0);
    fixed(z) ? o.setEndAfter(fixed(z)) : o.setEnd(z, z === g.endContainer ? g.endOffset : z.length);
    return o;
  }
  function comment() {
    if (final_) return;
    const range = chosen();
    if (!range) return say('Select the words you want to comment on first.');
    asking = { range, text: '' };
    $('p-say').hidden = true;
    side = 'changes';
    panel();
    $('n-text').focus();
  }
  function put_() {
    if (!asking.text.trim()) return $('n-text').focus();
    mark(true);
    note_(asking.range, asking.text.trim());
    asking = null;
    getSelection().removeAllRanges();
    touched();
    panel();
  }
  function note_(g, text, parent) {
    const id = String(Math.max(700000, ...[...page_.querySelectorAll('.raw[data-xml*="w:comment"]')].map(e => +noteId(e) || 0)) + 1), a = el('span', 'raw'), z = el('span', 'raw seen remark');
    a.contentEditable = z.contentEditable = 'false';
    a.dataset.xml = `<w:commentRangeStart w:id="${id}"/>`;
    Object.assign(z.dataset, { xml: `<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`, note: id, by: me(), at: `${new Date().toISOString().slice(0, 19)}Z` });
    reword(z, text);
    if (parent) { z.dataset.parent = parent; z.classList.add('answer'); }
    const end = g.cloneRange();
    end.collapse(false);
    end.insertNode(z);
    g.collapse(true);
    g.insertNode(a);
  }
  function reword(c, text) { c.dataset.text = text; c.title = `${c.dataset.by}: ${text}`; }
  function drop_(c) {
    mark(true);
    // The answers go with the comment they belong to.
    for (const x of [c, ...remarks_().filter(x => x.dataset.parent === noteId(c))]) {
      const id = noteId(x);
      page_.querySelectorAll('.raw[data-xml*="w:commentRange"]').forEach(e => { if (noteId(e) === id) e.remove(); });
      x.remove();
    }
    touched();
    panel();
  }
  // The box in which a comment is written or changed.
  function sheet_(value, ok, input, done, no) {
    const k = el('div', 'ask'), t = el('textarea'), a = el('div', 'acts'), y = el('button', 'go', ok), n = el('button', 'soft', 'Cancel');
    t.id = 'n-text'; t.rows = 3; t.value = value; t.placeholder = 'Write a comment';
    t.setAttribute('aria-label', 'Comment');
    t.oninput = () => input(t.value);
    t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); done(); } if (e.key === 'Escape') { e.preventDefault(); no(); } };
    y.onclick = done; n.onclick = no;
    a.append(y, n);
    k.append(t, a);
    return k;
  }
  function said_(c) {
    const [, who, what] = c.title.match(/^([^:]*): ?([\s\S]*)$/) || [0, 'Comment', c.title], k = el('div', 'change'), b = el('button', 'quote', what.trim() || 'Comment'), a = el('div', 'links');
    k.dataset.of = noteId(c);
    b.onclick = () => { tint(c); c.scrollIntoView({ behavior: smooth(), block: 'center' }); };
    const act = (t, f) => { const x = el('button', 'plain', t); x.onclick = f; a.append(x); };
    if (c.dataset.note) act('Edit', () => { let v = c.dataset.text; b.replaceWith(sheet_(v, 'Save', x => v = x, () => { if (!v.trim()) return; mark(true); reword(c, v.trim()); touched(); panel(); }, () => panel())); a.remove(); $('n-text').focus(); });
    if (!c.dataset.parent) {
      act('Reply', () => {
        let v = '';
        a.replaceWith(sheet_('', 'Reply', x => v = x, () => {
          if (!v.trim()) return;
          mark(true);
          const g = spans_().get(c) || document.createRange();
          if (!g.startContainer.isConnected || g.startContainer === document) { g.setStartBefore(c); g.setEndBefore(c); }
          g.setEndAfter(c);
          note_(g, v.trim(), noteId(c));
          touched();
          panel();
        }, () => panel()));
        $('n-text').focus();
      });
      act(c.dataset.done === '1' ? 'Reopen' : 'Resolve', () => { mark(true); c.dataset.done = c.dataset.done === '1' ? '0' : '1'; touched(); panel(); });
    }
    act('Delete', () => drop_(c));
    a.lastChild.classList.add('away');
    if (c.dataset.done === '1') k.classList.add('done');
    if (c.dataset.parent) k.classList.add('answer');
    k.dataset.hue = hue(whose(c));
    k.append(el('span', 'small author', `${who}${c.dataset.at ? `, ${when(Date.parse(c.dataset.at) / 1000)}` : ''}`), b, a);
    return k;
  }
  // ---- Footnotes stand at the end of the page, under a short line. The marks in the text and the notes lead to each other.
  const SIGNS = {
    decimal: n => n,
    chicago: n => '*†‡§'[(n - 1) % 4].repeat(Math.ceil(n / 4)),
    lowerRoman: n => [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce(([l, o], [v, s]) => [l % v, o + s.repeat(Math.floor(l / v))], [n, ''])[1],
    upperRoman: n => SIGNS.lowerRoman(n).toUpperCase(),
    lowerLetter: n => String.fromCharCode(97 + (n - 1) % 26).repeat(Math.ceil(n / 26)),
    upperLetter: n => SIGNS.lowerLetter(n).toUpperCase(),
  };
  const footmarks = () => [...page_.querySelectorAll('.raw.seen[data-xml*="noteReference"]')];
  function feet_() {
    const box = $('p-feet'), all = footmarks(), count = { foot: 0, end: 0 };
    if (box.contains(document.activeElement)) return;
    box.hidden = !all.length;
    page_.style.paddingBottom = '';
    if (!all.length) return;
    const free = !final_ && !doc.track;
    box.replaceChildren(...all.map(c => {
      const [, k, id] = c.dataset.xml.match(/<w:(foot|end)noteReference\b[^>]*?w:id="(-?\d+)"/) || [0, 'foot', ''], n = ++count[k], own_ = /customMarkFollows="(1|true)"/.test(c.dataset.xml), sign = own_ ? '' : String((SIGNS[doc.feet?.[k]] || SIGNS.decimal)(n));
      if (c.textContent !== (sign || '†')) c.textContent = sign || '†';
      c.classList.add('foot');
      const p = el('div', 'foot-note'), b = el('button', '', sign || '†'), t = el('span', doc.feet?.italic.includes(k + id) ? 'slant' : '', c.title);
      b.type = 'button';
      b.title = 'Go to this place in the text';
      b.onclick = () => { c.scrollIntoView({ behavior: smooth(), block: 'center' }); flash_(c); };
      if (free) {
        t.contentEditable = 'plaintext-only';
        t.setAttribute('role', 'textbox');
        t.setAttribute('aria-label', `Note ${n}`);
        let first = true;
        t.oninput = () => { if (first) mark(true); first = false; const w = t.textContent.replace(/\s+/g, ' ').trim(); c.title = c.dataset.text = w; dirty = changedNow = true; $('p-saved').textContent = ''; clearTimeout(saving_); saving_ = setTimeout(save, 1200); };
        t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); t.blur(); } };
      } else if (!final_) t.title = 'Choose Editing at the top to change a note.';
      c.onclick = () => { p.scrollIntoView({ behavior: smooth(), block: 'center' }); flash_(p); };
      p.append(b, t);
      return p;
    }));
    const y = page_.style;
    Object.assign(box.style, { width: y.width, paddingLeft: y.paddingLeft, paddingRight: y.paddingRight, fontFamily: y.fontFamily, zoom: y.zoom });
    page_.style.paddingBottom = `${box.offsetHeight + 40}px`;
    box.style.marginTop = `-${box.offsetHeight}px`;
  }
  function flash_(e) { e.classList.add('lit'); setTimeout(() => e.classList.remove('lit'), 1400); }
  // A small button next to chosen words, so that a comment is one press away.
  function offer_() {
    const s = getSelection(), b = $('p-say');
    if (final_ || !doc || asking || !s.rangeCount || s.isCollapsed || !page_.contains(s.anchorNode) || !s.toString().trim()) { b.hidden = true; return; }
    const at = s.getRangeAt(0).getBoundingClientRect(), box = $('p-body').getBoundingClientRect();
    b.hidden = false;
    b.style.left = `${Math.max(8, Math.min(at.right - box.left - 20, $('p-scroll').clientWidth - b.offsetWidth - 8))}px`;
    b.style.top = `${Math.max(6, at.top - box.top - b.offsetHeight - 6)}px`;
  }
  // ---- Zoom. Without a choice the page fits the window.
  let scale = +localStorage.zoom || 0, final_ = false;
  const STEPS = [.5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const fit = () => Math.max(.4, Math.min(1.5, ($('p-scroll').clientWidth - 48) / (parseFloat(page_.style.width) || 794)));
  const scaled = () => scale || Math.min(1, fit());
  function zoom(to) {
    const box = $('p-scroll'), at = box.scrollTop / (box.scrollHeight || 1);
    if (to !== undefined) { scale = to; localStorage.zoom = to || ''; }
    const z = scaled();
    if (page_.style.zoom !== String(z)) { const was = looking_; if (was) lazy_(false); page_.style.zoom = $('p-feet').style.zoom = z; if (was) lazy_(true); box.scrollTop = at * box.scrollHeight; }
    $('p-zoom').textContent = `${Math.round(z * 100)}%`;
  }
  const bigger = d => { const z = scaled(); zoom(d > 0 ? STEPS.find(s => s > z + .01) || 3 : STEPS.findLast(s => s < z - .01) || .5); };
  new ResizeObserver(() => { if (doc && !scale) zoom(); }).observe($('p-scroll'));
  $('p-scroll').addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoom(Math.round(Math.max(.4, Math.min(3, scaled() * Math.exp(-e.deltaY / 200))) * 100) / 100); }, { passive: false });
  const text_ = e => { const c = e.cloneNode(true); c.querySelectorAll('del,.raw,.num,annotation').forEach(x => x.remove()); return c.textContent.replace(/\u200b/g, ''); };
  function tidy() {
    if (!page_.children.length) page_.innerHTML = '<p><br></p>';
    for (const e of page_.querySelectorAll('[data-hint]')) e.classList.toggle('blank', !e.textContent.trim() && !e.querySelector('img,.eq,.cite'));
    const n = { figure: 0, table: 0 }, form = { Nature: ['Fig. ', ' | '], Science: ['Fig. ', '. '] }[doc.look.family] || ['Figure ', '. '];
    for (const c of page_.querySelectorAll('figcaption .num')) { const k = c.dataset.kind, s = (k === 'table' ? 'Table ' : form[0]) + ++n[k] + form[1]; if (c.textContent !== s) c.textContent = s; }
    const t = page_.querySelector('h1');
    doc.title = t ? text_(t).trim() : doc.title;
    $('p-title').textContent = named_(doc);
  }
  // The app keeps its own history, because tracked changes edit the page behind the browser's back.
  const path = (n, o) => { const p = []; for (; n && n !== page_; n = n.parentNode) p.unshift([...n.parentNode.childNodes].indexOf(n)); return n ? [p, o] : null; };
  const find = p => { let n = page_; for (const i of p[0]) n = n.childNodes[i] || n; return [n, Math.min(p[1], n.nodeType === 3 ? n.length : n.childNodes.length)]; };
  const shot = () => { const s = getSelection(); return { list: pieces() || [whole()], at: s.rangeCount && page_.contains(s.anchorNode) ? path(s.anchorNode, s.anchorOffset) : null }; };
  // Only the paragraphs that differ are put back.
  function restore(list) {
    const now_ = pieces();
    if (!now_) { page_.innerHTML = list.join(''); return; }
    let a = 0, b = 0;
    while (a < list.length && a < now_.length && list[a] === now_[a]) a++;
    while (b < list.length - a && b < now_.length - a && list.at(-1 - b) === now_.at(-1 - b)) b++;
    const t = document.createElement('template'), old = [...page_.children].slice(a, now_.length - b), next = page_.children[now_.length - b] || null;
    t.innerHTML = list.slice(a, list.length - b).join('');
    old.forEach(e => e.remove());
    page_.insertBefore(t.content, next);
  }
  function mark(force) {
    if (!force && Date.now() - stamp < 900) { stamp = Date.now(); return; }
    stamp = Date.now();
    past.push(shot());
    if (past.length > 200) past.shift();
    ahead = [];
  }
  function step(from, to) {
    if (!from.length) return;
    to.push(shot());
    const s = from.pop();
    restore(s.list);
    if (s.at) { const [n, o] = find(s.at); getSelection().collapse(n, o); }
    stamp = 0;
    touched();
    if (side === 'changes') panel();
  }
  let later_ = 0;
  function touched() {
    dirty = changedNow = true;
    $('p-saved').textContent = loose_ ? 'Not saved' : '';
    tidy();
    clearTimeout(saving_);
    saving_ = setTimeout(save, 1200);
    clearTimeout(later_);
    later_ = setTimeout(settle_down, 500);
  }
  let composing = false;
  function settle_down() {
    if (!doc) return;
    // Letters that are still being put together with an input method are left alone.
    if (composing) { later_ = setTimeout(settle_down, 500); return; }
    if (doc.track) { const b = getSelection().anchorNode; if (b && page_.contains(b) && b !== page_) join_(blockAt()); }
    format();
    feet_();
    // A comment that is being written stays as it is.
    if (!$('n-text')) panel();
  }
  async function save() {
    clearTimeout(saving_);
    if (!doc || !dirty) return;
    const d = doc;
    d.html = stored_(whole());
    d.changed = now();
    dirty = false;
    // Only a safety copy, in case the app closes. It is not in the list of papers.
    if (loose_) { $('p-saved').textContent = 'Not saved'; if (changedNow) try { await invoke('paper_save', { kind: 'unsaved', doc: d }); } catch (e) { dirty = true; say(String(e), true); } return; }
    try { await invoke('paper_save', { kind: 'papers', doc: d }); if (doc === d && !dirty) $('p-saved').textContent = 'Saved'; const top = { id: d.id, title: d.title, changed: d.changed, template: d.template, kind: d.kind, label: d.label, folder: d.folder }, same_ = list[0]?.id === d.id && list[0].title === d.title; list = [top, ...list.filter(p => p.id !== d.id)]; if (!same_) nav(); } catch (e) { dirty = true; say(String(e), true); }
  }
  // Leaving a paper that belongs to a group puts the changed file there as its newest version.
  async function leave() {
    if (!doc) return;
    if (loose_) {
      if (changedNow) {
        const yes = await ask(`Save ${doc.name || named_(doc)}?`, 'It came with a message and has changes that are not saved yet.', 'Save', 'Don’t save');
        if (!yes) return false;
        if (yes === true) { await store_(); if (loose_) return false; }
      }
      if (loose_) { clearTimeout(saving_); await invoke('unsaved_drop', { id: doc.id }).catch(e => say(String(e), true)); doc = null; loose_ = changedNow = dirty = false; await lists(); return; }
    }
    await save();
    if (changedNow && doc.link) await version(true);
    doc = null;
    changedNow = false;
  }
  async function version(quiet) {
    const g = groups.find(g => g.id === doc.link?.group);
    if (!g) return;
    try {
      const name = fileName('docx'), data = await word(), top = library(g).find(f => f.key === doc.link.file)?.list[0];
      // Several sittings on one version replace each other until the file was sent or somebody else wrote.
      if (top?.edited && top.paper === doc.id) g.files = g.files.filter(f => f.id !== top.id);
      await add_version(g, name, data, true);
      g.files.at(-1).paper = doc.id;
      doc.link.file = stem(name);
      await store(g);
      changedNow = false;
      if (!quiet) say(`${name} is the newest version in ${g.title}.`);
      else say(`Your changes are the newest version in ${g.title}.`);
    } catch (e) { say(String(e), true); }
  }

  // ---- Tracked changes
  const mineTag = t => `${t}[data-by="${CSS.escape(me())}"]`;
  const fresh = t => { const e = document.createElement(t); e.dataset.by = me(); e.dataset.at = new Date().toISOString().slice(0, 19) + 'Z'; return e; };
  function strike_(range) {
    // Text of the person's own insertion simply goes. Everything else is marked.
    const nodes = [], walk = document.createTreeWalker(range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walk.currentNode; n; n = walk.nextNode()) {
      if (!range.intersectsNode(n) || n.parentElement?.closest('.cite,.eq,.raw,.refs')) continue;
      if (n.nodeType === 3 || n.matches('.cite,.eq,img,.raw.seen')) nodes.push(n);
    }
    const { startContainer: a, startOffset: i, endContainer: b, endOffset: j } = range;
    for (let n of nodes) {
      if (n.nodeType === 3) {
        const from = n === a ? i : 0, to = n === b ? j : n.length;
        if (from >= to) continue;
        if (to < n.length) n.splitText(to);
        if (from) n = n.splitText(from);
      }
      if (n.parentElement.closest('del')) continue;
      if (n.parentElement.closest(mineTag('ins'))) { n.remove(); continue; }
      const prev = n.previousSibling;
      if (prev?.nodeType === 1 && prev.matches(mineTag('del'))) prev.append(n);
      else { const d = fresh('del'); n.before(d); d.append(n); }
    }
    page_.querySelectorAll('ins:empty,del:empty').forEach(e => e.remove());
  }
  const hollow = n => n?.nodeType === 3 && !n.data.replace(/\u200b/g, '');
  const next_ = (n, k) => { do n = n[k]; while (hollow(n)); return n; };
  const isOwn = n => n?.nodeType === 1 && n.matches(mineTag('ins'));
  // Puts the caret into an insertion of the person's own: the one it is in or beside, or a new one.
  function intoOwn() {
    const s = getSelection(), n = s.anchorNode, o = s.anchorOffset, e = n?.nodeType === 3 ? n.parentElement : n;
    if (!e || !page_.contains(e)) return;
    const end = x => { let t = x; while (t.lastChild) t = t.lastChild; if (t.nodeType !== 3) { t = document.createTextNode('\u200b'); x.append(t); } s.collapse(t, t.length); }, start = x => { let t = x; while (t.firstChild) t = t.firstChild; if (t.nodeType !== 3) { t = document.createTextNode('\u200b'); x.prepend(t); } s.collapse(t, 0); };
    if (e.closest(mineTag('ins'))) {
      if (n.nodeType !== 3) { const t = document.createTextNode('\u200b'); n.insertBefore(t, n.childNodes[o] || null); s.collapse(t, 1); }
      return;
    }
    const gone = e.closest('del');
    let before, after;
    if (gone) after = next_(gone, 'nextSibling');
    else if (n.nodeType === 3) { if (!n.data.slice(0, o).replace(/\u200b/g, '')) before = next_(n, 'previousSibling'); if (!n.data.slice(o).replace(/\u200b/g, '')) after = next_(n, 'nextSibling'); }
    else { after = n.childNodes[o]; if (hollow(after)) after = next_(after, 'nextSibling'); before = n.childNodes[o - 1]; if (hollow(before)) before = next_(before, 'previousSibling'); }
    if (isOwn(before)) return end(before);
    if (isOwn(after)) return start(after);
    const ins = fresh('ins');
    ins.append('\u200b');
    if (gone) gone.after(ins);
    else {
      const other = e.closest('ins'), r = s.getRangeAt(0);
      if (other) { const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEndAfter(other.lastChild); const rest = other.cloneNode(false); rest.append(tail.extractContents()); other.after(ins); if (rest.textContent) ins.after(rest); } else r.insertNode(ins);
    }
    s.collapse(ins.firstChild, 1);
  }
  // Typed text goes into the insertion directly, so that one sentence is one change whatever the browser does with spaces.
  function typed_(text) {
    intoOwn();
    const s = getSelection(), n = s.anchorNode, o = s.anchorOffset;
    if (n?.nodeType !== 3) return false;
    n.insertData(o, text);
    const z = n.data.slice(0, o).split('\u200b').length - 1;
    if (n.data.includes('\u200b')) n.data = n.data.replace(/\u200b/g, '');
    s.collapse(n, o - z + text.length);
    if (typeof s.anchorNode?.parentElement?.scrollIntoViewIfNeeded === 'function') { const r = s.getRangeAt(0).getBoundingClientRect(), b = $('p-scroll').getBoundingClientRect(); if (r.height && (r.bottom > b.bottom || r.top < b.top)) s.anchorNode.parentElement.scrollIntoViewIfNeeded(false); }
    return true;
  }
  // Neighbouring insertions, or deletions, of one person become one.
  function join_(box) {
    const s = getSelection(), a = s.anchorNode, o = s.anchorOffset, held = a?.nodeType === 3 && s.isCollapsed && box.contains(a);
    let did = false;
    for (const e of box.querySelectorAll('ins,del')) {
      if (!e.isConnected || e.dataset.xml) continue;
      for (let n; (n = next_(e, 'nextSibling')) && n.nodeType === 1 && n.tagName === e.tagName && n.dataset.by === e.dataset.by && !n.dataset.xml;) { while (e.nextSibling !== n) e.nextSibling.remove(); e.append(...n.childNodes); n.remove(); did = true; }
    }
    if (did && held && a.isConnected) s.collapse(a, Math.min(o, a.length));
  }
  function erase(e) {
    const s = getSelection(), r = e.getTargetRanges?.()[0], back = !/Forward/.test(e.inputType), range = document.createRange();
    if (!s.isCollapsed) { const x = s.getRangeAt(0); range.setStart(x.startContainer, x.startOffset); range.setEnd(x.endContainer, x.endOffset); }
    else if (r) { range.setStart(r.startContainer, r.startOffset); range.setEnd(r.endContainer, r.endOffset); }
    else { s.modify('extend', back ? 'backward' : 'forward', 'character'); const x = s.getRangeAt(0); range.setStart(x.startContainer, x.startOffset); range.setEnd(x.endContainer, x.endOffset); }
    const block = n => (n.nodeType === 3 ? n.parentElement : n).closest('p,li,h1,h2,h3,h4,td,figcaption');
    // Joining two paragraphs is not tracked, as the page shows no paragraph marks.
    if (s.isCollapsed && block(range.startContainer) !== block(range.endContainer)) return false;
    const [n, o] = back ? [range.startContainer, range.startOffset] : [range.endContainer, range.endOffset], pin = document.createTextNode('\u200b'), at = document.createRange();
    const all = range.cloneRange();
    at.setStart(n, o);
    strike_(all);
    // The caret stays on the side it moves to.
    const dels = [...page_.querySelectorAll(mineTag('del'))].filter(d => range.intersectsNode(d));
    if (dels.length) back ? dels[0].before(pin) : dels.at(-1).after(pin);
    if (pin.isConnected) { s.collapse(pin, back ? 0 : 1); } else if (n.isConnected) s.collapse(n, Math.min(o, n.nodeType === 3 ? n.length : n.childNodes.length));
    return true;
  }
  const cut_ = () => { const s = getSelection(); if (s.isCollapsed) return; const r = s.getRangeAt(0).cloneRange(); strike_(r); s.collapse(r.endContainer, r.endOffset); };
  page_.addEventListener('beforeinput', e => {
    if (e.inputType === 'historyUndo') { e.preventDefault(); return step(past, ahead); }
    if (e.inputType === 'historyRedo') { e.preventDefault(); return step(ahead, past); }
    mark(!/^insertText|^insertComp|^deleteContentBackward/.test(e.inputType));
    if (!doc.track || e.isComposing || composing) return;
    if (/^delete/.test(e.inputType) && !/Composition/.test(e.inputType)) { if (erase(e)) { e.preventDefault(); touched(); } return; }
    if (/^insert(Text|ReplacementText)$/.test(e.inputType)) {
      const text = e.data ?? e.dataTransfer?.getData('text/plain'), s = getSelection(), t = e.inputType === 'insertReplacementText' && e.getTargetRanges?.()[0];
      if (t) s.setBaseAndExtent(t.startContainer, t.startOffset, t.endContainer, t.endOffset);
      cut_();
      if (text && typed_(text)) { e.preventDefault(); touched(); }
    }
  });
  page_.addEventListener('compositionstart', () => { composing = true; if (doc.track) { cut_(); intoOwn(); } });
  page_.addEventListener('compositionend', () => { composing = false; });
  // What is written in a place has the look of the template there: no leftovers of other text, and text after a heading is text.
  function neat(kind) {
    if (!/^(insertParagraph|delete|insertFromDrop)/.test(kind || '') || composing) return;
    const s = getSelection(), n = s.anchorNode, o = s.anchorOffset;
    if (!n || !page_.contains(n)) return;
    const b = blockAt();
    let moved = false;
    for (const e of b.querySelectorAll('font,span[style]')) if (e.tagName === 'FONT' || !e.className && !Object.keys(e.dataset).length) { e.replaceWith(...e.childNodes); moved = true; }
    if (kind === 'insertParagraph' && !b.textContent.replace(/\u200b/g, '').trim() && !b.querySelector('img,.eq,.cite')) {
      if (/^(H\d|DIV)$/.test(b.tagName) && !b.matches('.refs')) { const p = el('p'); p.innerHTML = '<br>'; b.replaceWith(p); s.collapse(p, 0); return; }
      delete b.dataset.hint;
      b.classList.remove('blank');
    }
    if (moved && n.isConnected) s.collapse(n, Math.min(o, n.nodeType === 3 ? n.length : n.childNodes.length));
  }
  document.execCommand('defaultParagraphSeparator', false, 'p');
  page_.addEventListener('input', e => { neat(e.inputType); touched(); });
  page_.addEventListener('keydown', e => {
    if (!(e.metaKey || e.ctrlKey)) { if (e.key === 'Tab') { const c = getSelection().anchorNode?.parentElement?.closest('td'); if (c) { e.preventDefault(); const all = [...c.closest('table').querySelectorAll('td')], n = all[all.indexOf(c) + (e.shiftKey ? -1 : 1)]; if (n) getSelection().collapse(n, 0); } } return; }
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? step(ahead, past) : step(past, ahead); }
    if (k === 'b' || k === 'i') { e.preventDefault(); act(k === 'b' ? 'bold' : 'italic'); }
  });
  // Pasted text keeps its paragraphs, subscripts and superscripts. Everything else follows the template at that place.
  page_.addEventListener('paste', e => {
    e.preventDefault();
    const pic = [...e.clipboardData.files].find(f => f.type.startsWith('image/'));
    if (pic) return figure(pic);
    const html = e.clipboardData.getData('text/html'), plain = e.clipboardData.getData('text/plain');
    let out = safe(plain).split(/\n{2,}/).map(p => p.replace(/\n/g, ' '));
    if (html) {
      const d = new DOMParser().parseFromString(html, 'text/html'), blocks = [...d.body.querySelectorAll('p,li,h1,h2,h3,h4,td')].filter(b => !b.querySelector('p,li'));
      const line_ = n => [...n.childNodes].map(c => c.nodeType === 3 ? safe(c.data.replace(/\s+/g, ' ')) : c.nodeType !== 1 || /^(STYLE|SCRIPT)$/.test(c.tagName) ? '' : (t => t ? `<${t}>${line_(c)}</${t}>` : line_(c))({ SUP: 'sup', SUB: 'sub' }[c.tagName])).join('');
      if (blocks.length) out = blocks.map(line_); else out = [line_(d.body)];
    }
    out = out.filter(s => s.trim());
    if (!out.length) return;
    mark(true);
    const s = getSelection();
    if (doc.track) { if (!s.isCollapsed) { const r = s.getRangeAt(0).cloneRange(); strike_(r); s.collapse(r.endContainer, r.endOffset); } const w = h => { const i = fresh('ins'); i.innerHTML = h; return i.outerHTML; }; out = out.map(w); }
    if (out.length === 1) place_(out[0]);
    else {
      place_(out[0]);
      let at = blockAt();
      const like = at.matches('p') && !at.dataset.hint ? at : null;
      for (const h of out.slice(1)) { const p = like ? like.cloneNode(false) : el('p'); p.innerHTML = h; at.after(p); at = p; }
      getSelection().collapse(at, at.childNodes.length);
    }
    touched();
  });
  function place_(html) {
    const s = getSelection(), r = s.getRangeAt(0), f = r.createContextualFragment(html), last = f.lastChild;
    r.deleteContents();
    r.insertNode(f);
    if (last) { r.setStartAfter(last); r.collapse(true); s.removeAllRanges(); s.addRange(r); }
  }
  const blockAt = () => { const n = getSelection().anchorNode || page_.lastChild; let e = n.nodeType === 3 ? n.parentElement : n; if (e === page_) e = page_.children[getSelection().anchorOffset] || page_.lastElementChild; while (e.parentElement && e.parentElement !== page_) e = e.parentElement; return e; };
  let looking = 0;
  document.addEventListener('selectionchange', () => { const s = doc && getSelection(); if (!s || !s.rangeCount || !page_.contains(s.anchorNode)) return; caret = s.getRangeAt(0).cloneRange(); if (!looking) looking = requestAnimationFrame(() => { looking = 0; where(); }); });
  function where() {
    const s = getSelection();
    if (!doc || !s.rangeCount || !page_.contains(s.anchorNode)) return;
    const b = s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode, h = b.closest('h1,h2,h3,h4,li,figcaption,p');
    $('p-style').textContent = { H1: 'Title', H2: 'Heading 1', H3: 'Heading 2', H4: 'Heading 3', LI: 'List', FIGCAPTION: 'Caption' }[h?.tagName] || 'Text';
    for (const [id, c] of [['p-b', 'bold'], ['p-i', 'italic'], ['p-sup', 'superscript'], ['p-sub', 'subscript']]) $(id).setAttribute('aria-pressed', document.queryCommandState(c));
  }
  function back_() { page_.focus(); if (caret && page_.contains(caret.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(caret); } else getSelection().collapse(page_.lastElementChild, 0); }
  function act(cmd, v) { back_(); mark(true); document.execCommand('styleWithCSS', false, false); document.execCommand(cmd, false, v); touched(); }
  function restyle(tag) {
    back_();
    mark(true);
    const b = blockAt();
    if (!b.matches('p,h1,h2,h3,h4')) return say('Lists, tables and figures keep their own style.');
    const n = document.createElement(tag);
    n.append(...b.childNodes);
    if (tag === 'h2' && BACK.test(n.textContent.trim())) n.className = 'plain';
    b.replaceWith(n);
    getSelection().collapse(n, n.childNodes.length);
    touched();
  }

  // ---- Figures, tables and equations
  function insertBlock(html) {
    back_();
    mark(true);
    const b = blockAt(), t = document.createElement('template');
    t.innerHTML = html;
    const n = t.content.firstElementChild;
    b.after(n);
    if (!n.nextElementSibling) n.after(Object.assign(el('p'), { innerHTML: '<br>' }));
    if (!b.textContent.trim() && b.matches('p') && !b.dataset.hint && !b.querySelector('img,.eq')) b.remove();
    touched();
    n.scrollIntoView({ block: 'nearest' });
    return n;
  }
  const caption = (kind, hint) => `<figcaption><b><span class="num" contenteditable="false" data-kind="${kind}"></span></b>${hint}</figcaption>`;
  async function figure(f) {
    try {
      let src = `data:${f.type};base64,${await read64(f)}`;
      const i = new Image();
      await new Promise((ok, no) => { i.onload = ok; i.onerror = () => no(`${f.name || 'The picture'} cannot be shown. Use PNG, JPEG or SVG.`); i.src = src; });
      // Word and LaTeX take PNG and JPEG. Anything else is redrawn at three times its size.
      if (!/png|jpeg/.test(f.type)) { const c = document.createElement('canvas'), k = Math.min(3, 4000 / i.naturalWidth); c.width = i.naturalWidth * k; c.height = i.naturalHeight * k; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); src = c.toDataURL('image/png'); }
      src = await keepPicture(src);
      const n = insertBlock(`<figure><img alt="">${caption('figure', 'Describe the figure.')}</figure>`);
      n.querySelector('img').src = src;
    } catch (e) { say(String(e), true); }
  }
  function table() {
    const r = n => `<tr>${`<td>${n}</td>`.repeat(3)}</tr>`;
    insertBlock(`<figure>${caption('table', 'Describe the table.')}<table><tbody>${r('Heading')}${r('<br>')}${r('<br>')}</tbody></table></figure>`);
  }
  function tableMenu() {
    const c = caret && (caret.startContainer.nodeType === 3 ? caret.startContainer.parentElement : caret.startContainer).closest?.('td');
    if (!c || !page_.contains(c)) return table();
    menu($('p-table'), 'This table', [['r+', 'Add a row below'], ['c+', 'Add a column'], null, ['r-', 'Delete this row'], ['c-', 'Delete this column'], null, ['new', 'Insert another table']], '', k => {
      if (k === 'new') return table();
      mark(true);
      const tr = c.parentElement, i = c.cellIndex, rows = [...tr.closest('table').rows], cell = () => Object.assign(el('td'), { innerHTML: '<br>' });
      if (k === 'r+') { const n = el('tr'); for (let j = 0; j < tr.cells.length; j++) n.append(cell()); tr.after(n); }
      if (k === 'c+') rows.forEach(r => (r.cells[i] || r.lastElementChild).after(cell()));
      if (k === 'r-') rows.length > 1 && tr.remove();
      if (k === 'c-') rows.forEach(r => r.cells.length > 1 && r.cells[i]?.remove());
      touched();
    });
  }
  let editing = null;
  function equation(e = null) {
    editing = e;
    $('q-tex').value = e?.dataset.tex || '';
    $('q-wide').checked = e ? e.matches('.wide') : true;
    $('q-note').hidden = !e || !!e.dataset.tex;
    preview();
    $('eqn').showModal();
    $('q-tex').focus();
  }
  function preview() {
    const s = $('q-tex').value.trim();
    try { $('q-show').innerHTML = s ? katex.renderToString(s, { output: 'mathml', displayMode: true }) : ''; $('q-ok').disabled = !s; $('q-bad').textContent = ''; } catch (x) { $('q-ok').disabled = true; $('q-bad').textContent = String(x.message).replace(/^KaTeX parse error: /, ''); }
  }
  $('q-tex').oninput = preview;
  $('q-no').onclick = () => $('eqn').close();
  $('eqn').querySelector('form').onsubmit = e => {
    e.preventDefault();
    const tex = $('q-tex').value.trim(), wide = $('q-wide').checked, s = el('span', 'eq' + (wide ? ' wide' : ''));
    s.contentEditable = 'false';
    s.dataset.tex = tex;
    s.innerHTML = katex.renderToString(tex, { output: 'mathml', displayMode: wide });
    $('eqn').close();
    mark(true);
    if (editing) editing.replaceWith(s);
    else if (wide) { const p = insertBlock('<p></p>'); p.append(s); }
    else { back_(); place_('\u200b'); getSelection().getRangeAt(0).insertNode(s); s.after('\u200b'); getSelection().collapse(s.nextSibling, 1); }
    touched();
  };

  // ---- Citations
  const base = r => r.csl || {};
  const names = c => (c.author || c.editor || []).map(a => a.literal || a.family || '').filter(Boolean);
  const year = c => c.issued?.['date-parts']?.[0]?.[0] || String(c.issued?.raw || c.issued?.literal || '').match(/\d{4}/)?.[0] || 'n.d.';
  const plainCite = c => { const n = names(c); return `${n.length > 2 ? `${n[0]} et al.` : n.join(' & ') || c.title || 'Unknown'}, ${year(c)}`; };
  const plainRef = c => `${(c.author || []).map(a => a.literal || `${a.family}, ${(a.given || '').split(/[\s-]+/).filter(Boolean).map(x => x[0] + '.').join(' ')}`).join(', ')} (${year(c)}). ${c.title || ''}. ${c['container-title'] ? `<i>${safe(c['container-title'])}</i>` : ''}${c.volume ? `, ${c.volume}` : ''}${c.page ? `, ${c.page}` : ''}.${c.DOI ? ` https://doi.org/${c.DOI}` : ''}`;
  const mayUse = async keys => {
    // The first style that is installed in Zotero.
    for (const s of doc.look.csl) {
      try { return [s, JSON.parse(await invoke('zotero', { query: `items?itemKey=${keys.join(',')}&include=bib,citation,csljson,bibtex&style=${s}&limit=100` }))]; } catch (e) { if (!/style/i.test(String(e))) throw e; }
    }
    throw 'None of the styles for this journal is installed in Zotero.';
  };
  async function fetchRefs(all) {
    const keys = Object.keys(doc.refs).filter(k => all || !doc.refs[k].cite), d = doc;
    const real = keys.filter(k => /^[A-Z0-9]{8}$/.test(k));
    try {
      for (let i = 0; i < real.length; i += 40) {
        const [style, got] = await mayUse(real.slice(i, i + 40));
        d.style = style;
        for (const x of got) if (x.citation) d.refs[x.key] = { ...d.refs[x.key], csl: d.refs[x.key].csl || x.csljson?.items?.[0] || x.csljson, cite: x.citation, html: x.bib, bib: x.bibtex?.trim(), uri: d.refs[x.key].uri || `http://zotero.org/users/${x.library?.id || 0}/items/${x.key}` };
      }
    } catch (e) { if (real.length) say(String(e), true); }
    // Works from a co-author's library are written with the app's own simple format.
    for (const k of keys) if (!d.refs[k].cite) d.refs[k] = { ...d.refs[k], cite: plainCite(base(d.refs[k])), html: '', own: true };
    dirty = true;
  }
  const strip = h => { const d = new DOMParser().parseFromString(h || '', 'text/html'); return d.body; };
  // With hundreds of citations the same few texts come back again and again.
  const seen_ = new Map(), once = (k, f) => { if (!seen_.has(k)) { if (seen_.size > 5000) seen_.clear(); seen_.set(k, f()); } return seen_.get(k); };
  const short_ = k => { const h = doc.refs[k].cite || plainCite(base(doc.refs[k])); return once('c' + h, () => strip(h).textContent.trim().replace(/^\((.*)\)$/, '$1')); };
  function entry(r) {
    if (!r.html) return plainRef(base(r));
    return once('e' + r.html, () => entry_(r));
  }
  function entry_(r) {
    const b = strip(r.html), e = b.querySelector('.csl-right-inline') || b.querySelector('.csl-entry') || b;
    const line_ = n => [...n.childNodes].map(c => c.nodeType === 3 ? safe(c.data) : c.nodeType !== 1 ? '' : (t => t ? `<${t}>${line_(c)}</${t}>` : line_(c))({ B: 'b', I: 'i', EM: 'i', SUP: 'sup', SUB: 'sub' }[c.tagName] || (/italic/.test(c.style?.fontStyle) ? 'i' : ''))).join('');
    return line_(e).replace(/^\s*\d+\.\s*/, '').trim();
  }
  const runs = n => { const s = [...new Set(n)].sort((a, b) => a - b), out = []; for (let i = 0; i < s.length; i++) { let j = i; while (s[j + 1] === s[j] + 1) j++; out.push(j - i > 1 ? `${s[i]}–${s[j]}` : s.slice(i, j + 1).join(',')); i = j; } return out; };
  const written = new WeakMap();
  function format() {
    if (!doc) return;
    const chips = [...page_.querySelectorAll('.cite')], order = [], place_of = new Map(), cite = doc.look.cite;
    for (const c of chips) if (!c.closest('del')) for (const k of c.dataset.keys.split(' ')) if (doc.refs[k] && !place_of.has(k)) { place_of.set(k, order.length + 1); order.push(k); }
    for (const c of chips) {
      const keys = c.dataset.keys.split(' ').filter(k => doc.refs[k]), n = keys.map(k => place_of.get(k)).filter(Boolean);
      let extra = [];
      if (cite === 'author' && c.dataset.json) extra = once('j' + c.dataset.json, () => { try { return JSON.parse(c.dataset.json).citationItems || []; } catch { return []; } });
      const inner = cite === 'author' ? safe(`(${keys.map((k, i) => { const p = extra[i] || {}; return (p.prefix || '') + short_(k) + (p.locator ? `, p. ${p.locator}` : '') + (p.suffix || ''); }).join('; ')})`) : cite === 'sup' ? runs(n).join(',') : `(<i>${runs(n).join(', ').replace(/,(?=\d)/g, ', ')}</i>)`;
      c.classList.toggle('sup', cite === 'sup');
      if (written.get(c) !== inner) { if (c.innerHTML !== inner) c.innerHTML = inner; written.set(c, inner); }
    }
    const list_ = cite === 'author' ? order.map(k => [k, entry(doc.refs[k])]).sort((a, b) => a[1].replace(/<[^>]*>/g, '').localeCompare(b[1].replace(/<[^>]*>/g, ''))) : order.map(k => [k, entry(doc.refs[k])]);
    const html = list_.map(([k, h], i) => `<p class="ref">${cite === 'author' ? '' : `${i + 1}. `}${h}</p>`).join('');
    for (const r of page_.querySelectorAll('.refs')) if (written.get(r) !== html) { if (r.innerHTML !== html) r.innerHTML = html; written.set(r, html); }
    page_.querySelectorAll('.refs').forEach(r => r.classList.toggle('blank', !html));
  }
  function field(c) {
    let j = {};
    try { j = JSON.parse(c.dataset.json || '{}'); } catch {}
    const keys = c.dataset.keys.split(' '), old = j.citationItems || [];
    const same_ = old.length === keys.length && old.every((x, i) => ((x.uris || x.uri || [''])[0].split('/').pop() || '') === keys[i]);
    const items = same_ ? old : keys.map((k, i) => { const r = doc.refs[k]; return { id: i + 1, uris: [r?.uri].filter(Boolean), itemData: r?.csl || {} }; });
    return 'ADDIN ZOTERO_ITEM CSL_CITATION ' + JSON.stringify({ citationID: j.citationID || Math.random().toString(36).slice(2, 10), properties: { ...j.properties, formattedCitation: c.textContent, plainCitation: c.textContent, noteIndex: 0 }, citationItems: items, schema: 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json' });
  }
  async function cite_(x) {
    const k = x.key;
    if (!doc.refs[k]) { doc.refs[k] = {}; await fetchRefs(); }
    back_();
    mark(true);
    const s = getSelection(), r = s.getRangeAt(0), n = r.startContainer;
    // Right behind another citation it joins that one.
    let near_ = n.nodeType === 3 ? (n.data.slice(0, r.startOffset).replace(/\u200b/g, '') ? null : n.previousSibling) : n.childNodes[r.startOffset - 1];
    while (near_?.nodeType === 3 && !near_.data.replace(/\u200b/g, '')) near_ = near_.previousSibling;
    if (near_?.nodeType === 1 && near_.matches('.cite')) {
      const keys = near_.dataset.keys.split(' ');
      if (!keys.includes(k)) near_.dataset.keys = [...keys, k].join(' ');
      delete near_.dataset.json;
    } else {
      const c = el('span', 'cite');
      c.contentEditable = 'false';
      c.dataset.keys = k;
      if (doc.track) intoOwn();
      getSelection().getRangeAt(0).insertNode(c);
      if (c.nextSibling?.nodeType !== 3) c.after('\u200b');
      getSelection().collapse(c.nextSibling, c.nextSibling.data.startsWith('\u200b') ? 1 : 0);
    }
    format();
    touched();
  }
  let seek_ = 0;
  function seek(q) {
    asked_ = q;
    clearTimeout(seek_);
    seek_ = setTimeout(async () => {
      try {
        const got = JSON.parse(await invoke('zotero', { query: `items/top?q=${encodeURIComponent(q)}&qmode=titleCreatorYear&limit=25&include=data&itemType=-attachment%20||%20note&sort=dateModified`.replace(/&itemType=[^&]*/, '') }));
        if (asked_ === q) hits = got.filter(x => !['attachment', 'note', 'annotation'].includes(x.data.itemType));
        $('z-off').hidden = true;
      } catch (e) { hits = []; $('z-off').hidden = false; $('z-off').textContent = String(e); }
      found();
    }, 250);
  }
  function found() {
    const box = $('z-hits');
    if (!box) return;
    box.replaceChildren(...hits.map(x => {
      const b = el('button', 'hit'), d = x.data, who = (d.creators || []).map(c => c.lastName || c.name).filter(Boolean);
      b.append(el('b', '', d.title || d.shortTitle || 'Untitled'), el('span', 'small', `${who.length > 2 ? `${who[0]} et al.` : who.join(' and ')}${d.date ? `, ${(d.date.match(/\d{4}/) || [d.date])[0]}` : ''}${d.publicationTitle ? `, ${d.publicationTitle}` : ''}`));
      b.onmousedown = e => e.preventDefault();
      b.onclick = () => (final_ ? Promise.reject('Leave the final view to add a citation.') : cite_(x)).catch(e => say(String(e), true));
      return b;
    }));
    if (!hits.length && $('z-off').hidden) box.append(el('p', 'small', asked_ ? 'Nothing found in Zotero.' : ''));
  }

  // ---- The side panel
  const count = s => (s.match(/\p{Script=Han}|[\p{L}\p{N}](?:(?!\p{Script=Han})[\p{L}\p{N}'’.\-–])*/gu) || []).length;
  function sections() {
    fresh_();
    const out = [{ name: '', list: [] }];
    for (const e of page_.children) { if (e.tagName === 'H1' || e.matches('.authors,.affil')) continue; e.tagName === 'H2' ? out.push({ name: text_(e).trim(), head: e, list: [] }) : out.at(-1).list.push(e); }
    for (const s of out) s.words = s.list.filter(e => !e.matches('.refs,figure,table,h3,h4')).reduce((n, e) => n + wordsIn(e), 0);
    return out;
  }
  const NOTMAIN = /^(abstract|summary|key points|plain language summary|keywords|methods|materials and methods|references|references and notes|acknowledge?ments|open research section|supplementary materials|.*availability|author contributions?|competing interests|funding)$/i;
  function checks() {
    const t = template(doc), all = sections(), sum = f => all.filter(f).reduce((n, s) => n + s.words, 0), shown_ = page_.querySelectorAll('figure').length, title = page_.querySelector('h1'), T = title ? text_(title).trim() : '';
    const refs = new Set([...page_.querySelectorAll('.cite')].filter(c => !c.closest('del')).flatMap(c => c.dataset.keys.split(' '))).size, out = [];
    const value = {
      title: u => u === 'words' ? count(T) : T.length, main: () => sum(s => !NOTMAIN.test(s.name)), all: () => sum(s => !/^references/i.test(s.name)), refs: () => refs, figures: () => shown_,
      units: () => Math.ceil(sum(s => !/^(key points|keywords|references)/i.test(s.name)) / 500 * 10) / 10 + shown_,
      points: () => Math.max(0, ...(all.find(s => /^key points/i.test(s.name))?.list.flatMap(e => e.matches('ul,ol') ? [...e.children] : [e]).map(e => text_(e).trim().length) || [0])),
    };
    const label_ = { title: 'Title', main: 'Main text', all: 'All text', refs: 'References', figures: 'Figures and tables', units: 'Publication units', points: 'Longest key point' };
    for (const [k, max, unit] of t?.limits || []) {
      const n = value[k] ? value[k](unit) : all.find(s => s.name.toLowerCase() === k.toLowerCase())?.words;
      if (n != null) out.push([label_[k] || k, n, max, unit]);
    }
    return { out, words: sum(s => !/^references/i.test(s.name)), refs, shown_, empty: [...page_.querySelectorAll('.blank[data-hint]')].map(e => { let h = e; while (h && !/^H\d$/.test(h.tagName)) h = h.previousElementSibling || (h.parentElement === page_ ? null : h.parentElement); return e.tagName === 'H1' ? 'Title' : e.matches('.authors') ? 'Authors' : e.matches('.affil') ? 'Affiliations' : text_(h || e).trim(); }), t };
  }
  function panel() {
    if (!doc) return;
    const box = $('p-panel'), typing = document.activeElement?.id === 'z-q';
    document.querySelectorAll('#p-tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.side === side));
    const n = page_.querySelectorAll('ins,del').length;
    $('p-nchanges').textContent = n + remarks_().filter(c => !c.dataset.parent && c.dataset.done !== '1').length || '';
    if (page_.querySelector('.remark') || asking) tint(); else CSS.highlights?.clear();
    named();
    if (typing && side === 'refs') return;
    box.replaceChildren();
    if (side === 'checks') {
      const c = checks();
      for (const [name, v, max, unit] of c.out) {
        const r = el('div', 'check' + (v > max ? ' over' : '')), bar = el('i'), fill = el('i');
        fill.style.width = `${Math.min(100, v / max * 100)}%`;
        bar.append(fill);
        r.append(el('span', '', name), el('span', 'val', `${v.toLocaleString('en')} of ${max.toLocaleString('en')} ${unit}`), bar);
        box.append(r);
      }
      box.append(el('p', 'small', `${c.words.toLocaleString('en')} words, ${c.shown_} figures and tables, ${c.refs} references.`));
      if (c.empty.length) { box.append(el('h2', '', 'Still empty')); for (const e of new Set(c.empty)) box.append(el('p', 'todo', e)); }
      if (c.t?.source) { const b = el('button', 'plain', `Rules of ${c.t.name}`); b.onclick = () => invoke('open_link', { url: c.t.source }); box.append(b, el('p', 'small', 'Read on the journal’s pages in December 2026. Check them again before you submit.')); }
    }
    if (side === 'outline') {
      for (const h of page_.querySelectorAll('h1,h2,h3,h4')) { const b = el('button', 'line-to ' + h.tagName.toLowerCase(), text_(h).trim() || 'Title'); b.onclick = () => h.scrollIntoView({ behavior: smooth(), block: 'start' }); box.append(b); }
    }
    if (side === 'refs') {
      const q = el('input'), off = el('p', 'small'), h = el('div');
      q.id = 'z-q'; off.id = 'z-off'; h.id = 'z-hits';
      q.placeholder = 'Search Zotero';
      q.setAttribute('aria-label', 'Search Zotero');
      q.value = asked_;
      q.oninput = () => seek(q.value.trim());
      off.hidden = true;
      box.append(q, off, el('p', 'small', 'Put the cursor in the text, then press a work to cite it. Press more to add them to the same citation.'), h);
      const want = doc.look.csl[0];
      if (doc.style && doc.style !== want) box.append(el('p', 'small', `Zotero does not have the style “${want}”, so “${doc.style}” is used. Add it in Zotero: Settings, Cite, Get additional styles.`));
      if (!page_.querySelector('.refs')) { const b = el('button', 'soft', 'Insert the reference list'); b.onclick = () => { insertBlock('<div class="refs" contenteditable="false"></div>'); format(); panel(); }; box.append(b); }
      if (!hits.length) seek(asked_); else found();
    }
    if (side === 'changes') {
      const all = [...page_.querySelectorAll('ins,del')].filter(e => !e.parentElement.closest('ins,del'));
      const notes_ = remarks_(), first = [el('h2', '', 'Comments')];
      if (asking) first.push(el('p', 'small of', `“${asking.range.toString().replace(/\u200b/g, '').trim().slice(0, 80)}”`), sheet_(asking.text, 'Comment', v => asking.text = v, put_, () => { asking = null; panel(); }));
      else { const b = el('button', 'soft', 'Add a comment'); b.onmousedown = e => e.preventDefault(); b.onclick = comment; first.push(b); }
      if (!notes_.length && !asking) first.push(el('p', 'small', 'Select words in the page, then press Comment.'));
      box.append(...first, ...notes_.filter(c => !c.dataset.parent || !notes_.some(x => noteId(x) === c.dataset.parent)).sort((a, b) => (a.dataset.done === '1') - (b.dataset.done === '1')).slice(0, 200).flatMap(c => [c, ...notes_.filter(x => x.dataset.parent === noteId(c))]).map(said_));
      if (all.length) box.append(el('h2', '', 'Changes'));
      if (all.length) { const r = el('div', 'acts'); for (const [t, yes] of [['Accept all', true], ['Reject all', false]]) { const b = el('button', 'soft', t); b.onclick = () => { mark(true); [...page_.querySelectorAll('ins,del')].forEach(e => settle_(e, yes)); touched(); panel(); }; r.append(b); } box.append(r); }
      for (const e of all.slice(0, 200)) {
        const k = el('div', 'change ' + e.tagName.toLowerCase()), go = el('button', 'quote', e.textContent.replace(/\u200b/g, '').trim().slice(0, 90) || 'Space'), a = el('div', 'links');
        go.onclick = () => { e.scrollIntoView({ behavior: smooth(), block: 'center' }); e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1200); };
        for (const [t, yes] of [['Accept', true], ['Reject', false]]) { const b = el('button', yes ? 'plain' : 'plain away', t); b.onclick = () => { mark(true); settle_(e, yes); touched(); panel(); }; a.append(b); }
        k.dataset.hue = hue(e.dataset.by || '');
        k.append(el('span', 'small author', `${e.tagName === 'INS' ? 'Added' : 'Deleted'} by ${e.dataset.by || 'someone'}${e.dataset.at ? `, ${when(Date.parse(e.dataset.at) / 1000)}` : ''}`), go, a);
        box.append(k);
      }
    }
  }
  // The name stays below the list, however long that is.
  function named() {
    const low = localStorage.noname === 'yes', b = $('w-fold');
    $('p-who').hidden = side !== 'changes';
    $('p-who').classList.toggle('low', low);
    b.title = low ? 'Show your name on changes' : 'Hide';
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-expanded', String(!low));
    if (document.activeElement !== $('w-name')) $('w-name').value = me();
  }
  $('w-fold').append(icon('tuck'));
  $('w-fold').onclick = () => { localStorage.noname = localStorage.noname === 'yes' ? '' : 'yes'; named(); };
  $('w-name').onchange = () => set_prefs('set_author', { name: $('w-name').value });
  function settle_(e, yes) {
    if (!e.isConnected) return;
    if ((e.tagName === 'INS') === yes) e.replaceWith(...e.childNodes); else e.remove();
  }

  // ---- Out
  const fileName = ext => { const n = (doc.label || doc.name || doc.title || 'Paper').replace(/\.(docx|dotx|doc)$/i, '').replace(/[\/\\:*?"<>|\n]/g, ' ').trim().slice(0, 80) || 'Paper', w = me().split(/\s+/).map(x => x[0]).join('').toUpperCase().slice(0, 3); return `${n}${doc.link && w.length > 1 && !n.endsWith('_' + w) ? '_' + w : ''}.${ext}`; };
  async function word(how = 'pack') {
    await save();
    let files = null;
    if (doc.base) files = await invoke('unpack', { data: (await invoke('paper_load', { kind: 'files', id: doc.base })).data });
    await Promise.all([...page_.querySelectorAll('img')].map(i => i.complete ? 0 : i.decode().catch(() => 0)));
    return invoke(how, { files: DOCX.write(how === 'save_new' ? settled() : page_, { ...doc.look, base: files, refs: doc.refs, field }), name: how === 'save_new' ? fileName('docx').replace(/\.docx$/, ' final.docx') : fileName('docx'), id: doc.id });
  }
  // A copy of the page as it reads in Final view: additions stay, deletions and comments go. The paper itself is not touched.
  function settled() {
    const c = page_.cloneNode(true), pics_ = page_.querySelectorAll('img');
    // The sizes of pictures are only known on the page.
    c.querySelectorAll('img').forEach((i, n) => { for (const k of ['naturalWidth', 'naturalHeight']) Object.defineProperty(i, k, { value: pics_[n][k] }); });
    c.querySelectorAll('del,.remark,.raw[data-xml*="commentRange"]').forEach(e => e.remove());
    c.querySelectorAll('ins').forEach(e => e.replaceWith(...e.childNodes));
    for (const e of [...c.querySelectorAll('[data-ppr],[data-rpr],[data-tpr],[data-cpr]')]) {
      if (/<w:del\b/.test(e.dataset.ppr || '')) {
        // The end of this paragraph was deleted, so the next one continues it.
        const next = e.nextElementSibling;
        if (!e.textContent.trim() && !e.querySelector('img')) { e.remove(); continue; }
        if (next?.tagName === e.tagName) { e.append(...next.childNodes); next.remove(); }
      }
      for (const k of ['ppr', 'rpr', 'tpr', 'cpr']) if (e.dataset[k]) e.dataset[k] = e.dataset[k].replace(/<w:(\w+Change)\b[^>]*?(?:\/>|>[\s\S]*?<\/w:\1>)/g, '').replace(/<w:(ins|del)\b[^>]*?(?:\/>|>\s*<\/w:\1>)/g, '');
    }
    return c;
  }
  async function latex(how = 'export') {
    await save();
    const t = own_.some(t => t.id === doc.template) ? await invoke('paper_load', { kind: 'templates', id: doc.template }) : null;
    return invoke(how, { files: LATEX.write(page_, { look: doc.look, template: t, refs: doc.refs }), name: fileName('zip') });
  }
  const wait_paint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const told_ = f => { if (f) say(`Saved as ${f}`); };
  // The paper is always kept in the app. Save also puts a Word copy in the person's folder.
  let storing = null;
  function store_() {
    return storing ||= (async () => {
      $('p-save').disabled = true;
      const was = loose_, d = doc;
      loose_ = false;
      dirty = true;
      await save();
      // Without room on the disk, for example, it stays unsaved.
      if (dirty && was) { loose_ = true; $('p-save').disabled = false; storing = null; return; }
      if (was) await invoke('unsaved_drop', { id: d.id }).catch(() => {});
      try { told_(await word('save_copy')); } catch (e) { say(`The paper is saved in Scholia, but not in your folder. ${e}`, true); }
      $('p-save').disabled = false;
      storing = null;
    })();
  }
  const MORE = {
    as: async () => told_(await word('export')),
    final: async () => told_(await word('save_new')),
  };
  $('p-save-more').onclick = () => menu($('p-save-more'), '', [['as', 'Save as…', 'Another name or folder'], ['final', 'Save the final version', 'A new file without marks or comments']], '', k => MORE[k]().catch(e => say(String(e), true)));
  // ---- Dots for spaces. They are drawn by a font that only has the space, as wide as the space of the font in use, so no line moves.
  const DOTS = Uint8Array.from(atob('AAEAAAAKAIAAAwAgT1MvMkUCQzcAAAEoAAAAYGNtYXABMf/9AAABlAAAADxnbHlmtiwncwAAAdgAAABmaGVhZC7EtWEAAACsAAAANmhoZWEEHAB5AAAA5AAAACRobXR4AvEAjgAAAYgAAAAMbG9jYQATADMAAAHQAAAACG1heHAABgAUAAABCAAAACBuYW1lByACOgAAAkAAAABycG9zdHR2Y3UAAAK0AAAALQABAAAAAQAASdWNel8PPPUAAwPoAAAAAOdaOOcAAAAA51o45wA/ANEAuwHiAAAAAwACAAAAAAAAAAEAAAMg/zgAAAD8AD8AQQC7AAEAAAAAAAAAAAAAAAAAAAADAAEAAAADABIAAgAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAwD7AZAABQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAAPz8/PwAAACAAoAMg/zgAAAMgAMgAAAAAAAAAAAAAAAAAAAAgAAAA+wAAAPoATwD8AD8AAAACAAAAAwAAABQAAwABAAAAFAAEACgAAAAGAAQAAQACACAAoP//AAAAIACg////4f9iAAEAAAAAAAAAAAAAABMAMwABAE8A0QCrAS0ACAAANxQGIiY0NjIWqxsmGxsmG/8TGxsmGxsAAAIAPwFmALsB4gAIABEAABMUBiImNDYyFgc0JiIGFBYyNrskNCQkNCQaFR4VFR4VAaQaJCQ0JCQaDxUVHhUVAAAAAAAABAA2AAEAAAAAAAEADQAAAAEAAAAAAAIABwANAAMAAQQJAAEAGgAUAAMAAQQJAAIADgAuU2Nob2xpYSBNYXJrc1JlZ3VsYXIAUwBjAGgAbwBsAGkAYQAgAE0AYQByAGsAcwBSAGUAZwB1AGwAYQByAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAwECBG5ic3AAAAA='), c => c.charCodeAt(0)), dotted = new Map();
  let marks_ = localStorage.marks !== 'no';
  function dots(font) {
    if (!dotted.has(font)) {
      const c = document.createElement('canvas').getContext('2d'), raw = DOTS.slice(), v = new DataView(raw.buffer);
      c.font = `200px "${font}", "Times New Roman", serif`;
      const w = Math.round(c.measureText(' ').width * 5);
      for (let i = 0; i < v.getUint16(4); i++) if (v.getUint32(12 + i * 16) === 0x686D7478) { const at = v.getUint32(20 + i * 16); v.setUint16(at + 4, w); v.setUint16(at + 8, w); }
      dotted.set(font, new FontFace(`Spaces of ${font}`, raw.buffer, { unicodeRange: 'U+20, U+A0' }));
    }
    return dotted.get(font);
  }
  function marks(print) {
    const on = marks_ && !final_ && !print && !!doc;
    page_.classList.toggle('marks', on);
    $('p-marks').setAttribute('aria-pressed', String(on));
    for (const f of dotted.values()) on ? document.fonts.add(f) : document.fonts.delete(f);
    if (!on) return;
    // Every font that is used on the page gets the spaces of its own width in front.
    for (const e of [page_, ...page_.querySelectorAll('[style*="font-family"]')]) {
      const s = e.style.fontFamily, name = s.match(/^\s*"?([^",]+)/)?.[1];
      if (!name || name.startsWith('Spaces of ')) continue;
      document.fonts.add(dots(name));
      e.style.fontFamily = `"Spaces of ${name}", ${s}`;
    }
  }
  $('p-marks').onmousedown = e => e.preventDefault();
  $('p-marks').onclick = () => { marks_ = !marks_; localStorage.marks = marks_ ? '' : 'no'; marks(); };
  addEventListener('beforeprint', () => { lazy_(false); marks(true); });
  addEventListener('afterprint', () => { marks(); if (doc) lazy_(true); });
  const DO = {
    mail: async () => { const data = await word(), g = groups.find(g => g.id === doc.link?.group), name = fileName('docx'), subject = doc.title; if (await leave() === false) return; write({ to: g ? g.members.map(p => p.addr).join(', ') : '', subject, files: [{ name, kind: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', data }] }); },
    latex: async () => told_(await latex('export')),
    print: async () => { await save(); lazy_(false); marks(true); await wait_paint(); await invoke('print'); },
    group: async () => {
      if (doc.link) return version();
      if (!groups.length) return say('Make a group first, under Network.');
      menu($('p-share'), 'Put it in', groups.map(g => [g.id, g.title]), '', id => { doc.link = { group: id, file: stem(fileName('docx')) }; dirty = true; version(); });
    },
  };
  $('p-share').onclick = () => menu($('p-share'), '', [['mail', 'Send by email'], ['group', doc.link ? `New version in ${groups.find(g => g.id === doc.link.group)?.title || 'the group'}` : 'Put in a group'], null, ['latex', 'Export to LaTeX…'], ['print', 'Print or save as PDF']], '', k => DO[k]().catch(e => say(String(e), true)));
  $('p-save').onclick = store_;
  $('p-mode').onclick = () => menu($('p-mode'), '', MODES, mode(), mode);
  $('p-stop').onclick = () => mode(final_ && doc.track ? 'track' : 'edit');
  $('p-less').onclick = () => bigger(-1);
  $('p-more').onclick = () => bigger(1);
  $('p-zoom').onclick = () => menu($('p-zoom'), '', [['0', 'Fit the window'], ...[.75, 1, 1.25, 1.5, 2].map(z => [String(z), `${z * 100}%`])], String(scale), z => zoom(+z));
  addEventListener('keydown', e => {
    if (!doc || page !== 'papers' || !(e.metaKey || e.ctrlKey) || e.altKey || document.querySelector('dialog[open]')) return;
    const go_ = { s: e.shiftKey ? () => MORE.as().catch(e => say(String(e), true)) : store_, '=': () => bigger(1), '+': () => bigger(1), '-': () => bigger(-1), 0: () => zoom(1) }[e.key.toLowerCase()];
    if (go_) { e.preventDefault(); go_(); }
  });
  $('p-back').onclick = () => go('papers');
  $('p-new').onclick = choose_;
  $('t-no').onclick = () => $('tpl').close();
  $('p-open').onclick = () => { place = 'word'; $('p-pick').accept = '.docx'; $('p-pick').click(); };
  $('p-pick').onchange = async () => {
    const [f] = $('p-pick').files;
    $('p-pick').value = '';
    if (!f) return;
    try {
      if (place === 'template') await takeTemplate(f);
      else if (place === 'figure') await figure(f);
      else await openFile({ name: f.name, data: await read64(f) });
    } catch (e) { say(String(e), true); }
  };
  // Buttons above the page must not take the cursor out of the text.
  $('p-bar').onmousedown = e => e.preventDefault();
  for (const [id, cmd] of [['p-b', 'bold'], ['p-i', 'italic'], ['p-sup', 'superscript'], ['p-sub', 'subscript'], ['p-ul', 'insertUnorderedList'], ['p-ol', 'insertOrderedList']]) $(id).onclick = () => act(cmd);
  $('p-style').onclick = () => menu($('p-style'), '', [['p', 'Text'], ['h2', 'Heading 1'], ['h3', 'Heading 2'], ['h4', 'Heading 3'], ['h1', 'Title']], '', restyle);
  $('p-font').onclick = () => menu($('p-font'), 'Font of the paper', installed.map(f => [f, f]), doc.look.font, f => { doc.look.font = f; dress(); touched(); });
  $('p-size').onclick = () => menu($('p-size'), 'Size and spacing', [...[10, 11, 12, 14].map(n => ['s' + n, `${n} pt`]), null, ...[[1, 'Single'], [1.5, 'One and a half'], [2, 'Double']].map(([n, t]) => ['l' + n, `${t} line spacing`])], 's' + doc.look.size, k => { doc.look[k[0] === 's' ? 'size' : 'spacing'] = +k.slice(1); dress(); touched(); });
  $('p-fig').onclick = () => { place = 'figure'; $('p-pick').accept = 'image/*'; $('p-pick').click(); };
  $('p-table').onclick = tableMenu;
  $('p-eq').onclick = () => equation();
  $('p-cite').onclick = () => { side = 'refs'; panel(); $('z-q').focus(); };
  $('p-note-add').onclick = $('p-say').onclick = comment;
  $('p-say').onmousedown = e => e.preventDefault();
  page_.addEventListener('click', e => { const c = e.target.closest('.remark'); if (!c) return; side = 'changes'; panel(); tint(c); const k = $('p-panel').querySelector(`[data-of="${noteId(c)}"]`); k?.scrollIntoView({ behavior: smooth(), block: 'center' }); k?.classList.add('flash'); setTimeout(() => k?.classList.remove('flash'), 1200); });
  document.addEventListener('mouseup', () => setTimeout(offer_));
  page_.addEventListener('keyup', e => { if (e.shiftKey || !$('p-say').hidden) offer_(); });
  $('p-scroll').addEventListener('scroll', () => { $('p-say').hidden = true; }, { passive: true });
  document.addEventListener('keydown', e => { if (doc && !$('paper').hidden && (e.metaKey || e.ctrlKey) && e.altKey && e.code === 'KeyM') { e.preventDefault(); comment(); } });
  $('p-undo').onclick = () => step(past, ahead);
  $('p-redo').onclick = () => step(ahead, past);
  document.querySelectorAll('#p-tabs button').forEach(b => b.onclick = () => { side = b.dataset.side; panel(); });
  page_.onclick = e => { const q = e.target.closest('.eq'); if (q) equation(q); const a = e.target.closest('a[href]'); if (a && (e.metaKey || e.ctrlKey)) invoke('open_link', { url: a.href }); if (a) e.preventDefault(); };
  addEventListener('blur', () => save());
  return { clean, me, renamed, bin, look: look_, zoom, list: shelf_, nav, openFile, openId, leave, begin, fromJournal, word, latex, get doc() { return doc; }, get recent() { return list; }, format, fetchRefs, cite: cite_, page: page_, panel, set side(s) { side = s; panel(); } };
})();
window.openPaper = Papers.openFile;
