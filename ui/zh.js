// The app in Chinese. The code writes its words in English. When Chinese is chosen, each word that comes on the
// screen is looked up in words-zh.js. Papers, figures, mail and the names people gave are never touched.
(() => {
  let on = false;
  try { on = (window.SCHOLIA_WEB ? localStorage.helloLang || (/^zh/i.test(navigator.language) ? 'zh' : 'en') : localStorage.tongue) === 'zh'; } catch { /* no storage: English */ }
  // Places with words of the person or of others.
  const THEIRS = '.said_,#p-refine .quote,#w-refine .quote,dl.news_ dd,#p-page,[contenteditable=true],textarea,script,style,svg,.katex,[translate=no]';
  const NAMES = '.who>b,.what,.text,.words_,.excerpt,#r-subject,#p-title,.line-to,.todo,.theirs';
  const SMALL = /^(\(no subject\)|Opening the message\.|Empty heading|You|You to .+|To .+|No address yet|Untitled|Temporary|Word document)$/;
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  const words = new Map(), forms = [], scoped = [], was = new WeakMap(), known = new Map();
  let ready = false;
  const quote = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function load() {
    if (ready) return;
    ready = true;
    for (const line of window.WORDS_ZH.split('\n')) {
      const at = line.indexOf(' ⇒ ');
      if (at < 0) continue;
      let en = line.slice(0, at).replaceAll('↵', '\n'), zh = line.slice(at + 3).replaceAll('↵', '\n').replaceAll('钥匙串', /Win/.test(navigator.platform) ? '凭据管理器' : '钥匙串'), m = en.match(/^(.*) @(\S{2,})$/);
      if (m) en = m[1];
      // "~" lets a short form stand for any name, "#" asks for a number.
      const mark = /^[~#](?=\{)/.test(en) ? en[0] : '';
      if (mark) en = en.slice(1);
      if (!en.includes('{}')) { m ? scoped.push([m[2], null, en, zh]) : words.set(en, zh); continue; }
      const part = en.split('{}'), plain = part.join(' ').trim().split(/\s+/).length;
      // "{} people" stands for a number of people, so that a title such as "Lakes and people" stays as it is.
      const first = mark === '#' || !mark && !m && !part[0] && plain < 3 ? '([\\d.,:]+)' : '(.+?)';
      let k = 0;
      const re = new RegExp('^' + part.map(quote).reduce((a, b) => a + (k++ ? '(.+?)' : first) + b) + '$', 's');
      m ? scoped.push([m[2], re, '', zh]) : forms.push([part[0], re, zh]);
    }
    // The form with the most words of its own comes first.
    forms.sort((a, b) => b[1].source.length - a[1].source.length);
  }
  // Puts the names and numbers of a sentence in the Chinese one. Words of the app among them are Chinese as well.
  function fill(zh, m, deep) {
    let i = 0;
    return zh.replace(/\{(\d?)\}/g, (_, n) => { const v = m[(n === '' ? i++ : +n) + 1] ?? '', l = v.split(', '); return words.get(v) ?? (l.length > 1 && l.every(x => words.has(x)) ? l.map(x => words.get(x)).join('、') : /^[\d,]+ [a-z ]+$/.test(v) ? whole(v, deep + 1) : null) ?? v; }).replace(/(?<=[\u4e00-\u9fff]) (?=[\u4e00-\u9fff])/g, '');
  }
  function whole(s, deep) {
    const w = words.get(s);
    if (w !== undefined) return w;
    if (deep > 2) return null;
    for (const [head, re, zh] of forms) {
      if (head && !s.startsWith(head)) continue;
      const m = s.match(re);
      if (!m) continue;
      return fill(zh, m, deep);
    }
    return null;
  }
  function say(s) {
    const lead = s.match(/^\s*/)[0], t = s.trim();
    if (!t || t.length > 900 || !/[A-Za-z]{2}/.test(t)) return s;
    let r = known.get(t);
    if (r === undefined) {
      r = whole(t, 0);
      for (const [cut, glue] of [[/\n+/, '\n\n'], [/(?<=[.?!]) (?=[A-Z“\d{])/, ''], [' · ', ' · '], [', ', '，']]) {
        // A list with a date that is Chinese already.
        if (r != null || cut === ', ' && !/[\u4e00-\u9fff]/.test(t)) continue;
        const p = t.split(cut), q = p.map(x => whole(x, 0));
        if (p.length > 1 && (/^[ ,]/.test(cut) && typeof cut === 'string' ? q.some(x => x != null) : q.every(x => x != null))) r = q.map((x, i) => x ?? p[i]).join(glue);
      }
      if (known.size > 4000) known.clear();
      known.set(t, r);
    }
    return r == null ? s : lead + r + s.slice(lead.length + t.length);
  }
  function put(n, key, s, set) {
    const host = n.nodeType === 3 ? n.parentElement : n;
    if (!host || !s || host.closest(THEIRS) && !(n.nodeType === 1 && host.matches('textarea,[contenteditable]'))) return;
    if (key === 'text' && host.closest(NAMES) && !SMALL.test(s.trim())) return;
    const old = was.get(n)?.[key];
    if (old && old[1] === s) return;
    let r = null;
    for (const [where, re, en, zh] of scoped) { const m = re ? s.trim().match(re) : s.trim() === en && []; if (m && host.closest(where)) r = fill(zh, m, 0); }
    r ??= say(s);
    if (r === s) return;
    was.set(n, { ...was.get(n), [key]: [s, r] });
    set(r);
  }
  const text = n => put(n, 'text', n.data, v => { n.data = v; });
  const attr = (e, a) => { if (e.hasAttribute(a)) put(e, a, e.getAttribute(a), v => e.setAttribute(a, v)); };
  function all(n) {
    if (n.nodeType === 3) return text(n);
    if (n.nodeType !== 1) return;
    for (const a of ATTRS) attr(n, a);
    if (n.matches(THEIRS)) return;
    for (let c = n.firstChild; c; c = c.nextSibling) all(c);
  }
  const eye = new MutationObserver(list => {
    for (const x of list) {
      if (x.type === 'attributes') attr(x.target, x.attributeName);
      else if (x.type === 'characterData') text(x.target);
      else if (x.addedNodes.length && !x.target.closest?.(THEIRS)) x.addedNodes.forEach(all);
    }
  });
  function back(n) {
    const old = was.get(n);
    if (old) {
      for (const k in old) {
        if (k === 'text') { if (n.data === old[k][1]) n.data = old[k][0]; }
        else if (n.getAttribute(k) === old[k][1]) n.setAttribute(k, old[k][0]);
      }
      was.delete(n);
    }
    if (n.nodeType === 1 && n.matches(THEIRS)) return;
    for (let c = n.firstChild; c; c = c.nextSibling) back(c);
  }
  function turn() {
    document.documentElement.lang = on ? 'zh-CN' : 'en';
    if (on) {
      load();
      eye.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
      all(document.documentElement);
    } else {
      eye.disconnect();
      if (ready) back(document.documentElement);
    }
  }
  window.LOC = () => on ? 'zh-CN' : 'en';
  window.Tongue = {
    get now() { return on ? 'zh' : 'en'; },
    set(v) { if ((v === 'zh') === on) return; on = v === 'zh'; try { localStorage.tongue = v; } catch { /* only for now */ } turn(); },
    say: s => on ? say(s) : s,
  };
  // At the start the other scripts still read English words from the page, such as the names of the tools. The words
  // change once those scripts have run, so that the English ones are known when the person goes back to them.
  if (on) { load(); document.documentElement.lang = 'zh-CN'; document.addEventListener('DOMContentLoaded', () => { if (on) turn(); }); }
})();
