// A paper, a figure or a file that is dragged out of the list. Inside the window it goes to a project. Outside it is a real file, for the desktop or another app.
const Carry = (() => {
  let now = null, early = null;
  const KINDS = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf: 'application/pdf', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', txt: 'text/plain', csv: 'text/csv' };
  const home = e => { const f = e?.closest?.('.folder'); return f?.takes?.[now?.type] ? f : null; };
  const light = f => { for (const x of document.querySelectorAll('.folder.over')) if (x !== f) x.classList.remove('over'); f?.classList.add('over'); };
  const give = f => { light(null); if (f) f.takes[now.type](now.id); };
  // The file is made while the row is held, so that it is mostly ready when the drag begins.
  const made = (type, id, make) => { if (early?.key !== type + id || Date.now() - early.at > 5000) { early = { key: type + id, at: Date.now(), file: make() }; early.file.catch(() => {}); } return early.file; };
  function label(name) {
    const s = devicePixelRatio || 1, c = document.createElement('canvas'), g = c.getContext('2d'), font = `500 13px ${getComputedStyle(document.body).fontFamily}`;
    g.font = font;
    let t = name;
    while (t.length > 4 && g.measureText(t).width > 240) t = t.slice(0, -2).trimEnd() + '…';
    const w = Math.ceil(g.measureText(t).width) + 26;
    c.width = w * s; c.height = 32 * s;
    g.scale(s, s);
    g.beginPath(); g.roundRect(.5, .5, w - 1, 31, 8);
    g.fillStyle = '#FDFCFA'; g.fill(); g.strokeStyle = '#CFCAC0'; g.stroke();
    g.fillStyle = '#26292B'; g.font = font; g.textBaseline = 'middle'; g.fillText(t, 13, 16.5);
    return { c, s };
  }
  async function lift(type, id, name, make, e) {
    const me = now = { type, id }, { c, s } = label(name);
    c.className = 'carried'; c.style.width = c.width / s + 'px';
    const at = e => { c.style.transform = `translate(${e.clientX + 10}px,${e.clientY + 8}px)`; };
    at(e); document.body.append(c); document.body.classList.add('carrying');
    let held = true;
    const let_go = () => { held = false; c.remove(); light(null); document.body.classList.remove('carrying'); for (const [k, f] of on) removeEventListener(k, f, true); };
    const on = [
      ['pointermove', e => { if (me.out) return; if (!e.buttons) { let_go(); now = null; return; } at(e); light(home(document.elementFromPoint(e.clientX, e.clientY))); }],
      ['pointerup', e => {
        // From here on the system holds the file.
        if (me.out) return;
        const f = home(document.elementFromPoint(e.clientX, e.clientY)), out = e.clientX < 0 || e.clientY < 0 || e.clientX > innerWidth || e.clientY > innerHeight;
        let_go(); give(f); now = null;
        if (out) say(`${name} was not ready yet. Drag it once more.`);
        // The end of a drag is not a press on the row.
        const no = e => { e.preventDefault(); e.stopPropagation(); };
        addEventListener('click', no, { capture: true, once: true });
        setTimeout(() => removeEventListener('click', no, true));
      }],
      ['pointercancel', () => { if (me.out) return; let_go(); now = null; }],
      ['keydown', e => { if (e.key === 'Escape' && !me.out) { e.preventDefault(); e.stopPropagation(); let_go(); now = null; } }],
      ['selectstart', e => e.preventDefault()],
    ];
    for (const [k, f] of on) addEventListener(k, f, true);
    try {
      const f = await made(type, id, make);
      if (!held) return;
      const image = c.toDataURL('image/png').split(',')[1];
      me.out = true;
      const job = invoke('carry', { name: f.name, data: f.data || null, id: f.id || null, image, scale: s });
      job.then(let_go, let_go);
      await job;
    } catch (x) { if (held || me.out) say(String(x.message || x), true); if (held) let_go(); }
    // The drop inside this window can arrive after the end of the drag.
    setTimeout(() => { if (now === me && !held) now = null; }, 800);
  }
  // Back over this window the file is still the paper it came from, and not a new one.
  addEventListener('dragover', e => { if (!now?.out) return; e.preventDefault(); e.stopPropagation(); document.querySelector('.carried')?.remove(); const f = home(e.target); light(f); e.dataTransfer.dropEffect = f ? 'copy' : 'none'; }, true);
  addEventListener('dragleave', e => { if (now?.out && !e.relatedTarget) light(null); }, true);
  addEventListener('drop', e => { if (!now?.out) return; e.preventDefault(); e.stopPropagation(); give(home(e.target)); now = null; }, true);
  return {
    // `make` gives the name and the content of the file, or the id of a file that is kept to be read.
    row(item, type, id, name, make) {
      let t = 0;
      item.draggable = true;
      item.ondragstart = e => {
        clearTimeout(t);
        e.dataTransfer.setData(`text/scholia-${type}`, id); e.dataTransfer.effectAllowed = 'move';
        if (WEB) return;
        e.preventDefault();
        lift(type, id, name, make, e);
      };
      if (!WEB) { item.onpointerdown = e => { clearTimeout(t); if (!e.button && !e.target.closest('.dots')) t = setTimeout(() => made(type, id, make), 180); }; item.onpointerup = () => clearTimeout(t); }
    },
    takes(box, type, take) { (box.takes ||= {})[type] = take; },
    async mail(make, subject) {
      if (!view.accounts.length) return say('Connect a mailbox first.', true);
      try {
        const f = await make(), data = f.data || await invoke('read_data', { id: f.id });
        if (data.length * .75 > 18e6) return say(`${f.name} was not added: files of more than 18 MB together do not fit in one message.`, true);
        write({ subject, files: [{ name: f.name, kind: KINDS[f.name.split('.').pop().toLowerCase()] || 'application/octet-stream', data }] });
      } catch (x) { say(String(x.message || x), true); }
    },
  };
})();
