'use strict';
// What a phone, a tablet or an installed page needs beside the app's own pages.
(() => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, hand = matchMedia('(pointer: coarse)').matches, root = document.documentElement;
  // A page inside the page, such as a supplement, leaves all this to the one around it.
  if (window !== top) return;
  const $ = id => document.getElementById(id);

  // ---- The height that is left above the keyboard, so that the toolbar stays in sight.
  const view_ = window.visualViewport;
  if (view_ && hand) {
    const fit = () => {
      if (view_.scale > 1.01) return;
      root.style.setProperty('--seen', `${Math.round(view_.height)}px`);
      root.classList.toggle('keys_', innerHeight - view_.height > 120);
      if (scrollY || view_.offsetTop) scrollTo(0, 0);
    };
    view_.addEventListener('resize', fit); view_.addEventListener('scroll', fit); fit();
  }
  // Safari enlarges the page when a small field is pressed. With this it does not, and two fingers still enlarge it. Elsewhere it would stop the fingers.
  if (ios) document.querySelector('meta[name=viewport]').content += ',maximum-scale=1';

  // ---- A phone may end a page that is out of sight, so what is written is kept at once.
  document.addEventListener('visibilitychange', () => { if (document.hidden) dispatchEvent(new Event('blur')); });
  if (installed) navigator.storage?.persist?.().catch(() => {});

  // ---- Opens without a network, and changes to a newer version when no paper is open.
  const idle = () => $('paper')?.hidden && !document.querySelector('dialog[open]');
  if ('serviceWorker' in navigator && window.isSecureContext) {
    const had = !!navigator.serviceWorker.controller; let reg, asked = 0;
    const go = () => { if (had && reg?.waiting && idle()) reg.waiting.postMessage('go'); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && idle()) location.reload(); });
    navigator.serviceWorker.register('/offline.js').then(r => {
      reg = r; go();
      r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') go(); }); });
    }).catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.hidden || !reg) return; go(); if (Date.now() - asked > 600000) { asked = Date.now(); reg.update().catch(() => {}); } });
  }

  // ---- Outline, checks and comments on a narrow page.
  addEventListener('DOMContentLoaded', () => {
    const b = document.createElement('button'), paper = $('paper'), show = on => { paper.classList.toggle('aside_', on); b.setAttribute('aria-expanded', on); };
    b.type = 'button'; b.id = 'p-aside'; b.title = 'Outline, checks and comments'; b.setAttribute('aria-label', b.title);
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M14.5 5v14"/></svg>';
    b.onclick = () => show(!paper.classList.contains('aside_'));
    show(false); $('p-mode').before(b);
    // Back to the text closes it, and so does leaving the paper.
    $('p-scroll').addEventListener('pointerdown', () => show(false)); $('p-back').addEventListener('click', () => show(false));
  });

  // ---- To the Home Screen. Chrome can ask by itself; Safari cannot, so the steps are told.
  let ask = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; });
  if (installed || !hand) return;
  const zh = (localStorage.helloLang || (/^zh/i.test(navigator.language) ? 'zh' : 'en')) === 'zh';
  const W = zh ? {
    button: '安装', title: '把 Scholia 放到主屏幕', text: '它会像应用一样全屏打开，没有网络也能写。',
    ios: ['点 Safari 的“共享”按钮。它可能在“…”菜单里。', '选“添加到主屏幕”，再点“添加”。', '以后从主屏幕的图标打开。'],
    other: ['打开浏览器的菜单。', '选“安装应用”或“添加到主屏幕”。', '以后从主屏幕的图标打开。'],
    own: '请先安装，再开始写。在 iPhone 和 iPad 上，这里的文稿不会自动转到主屏幕的 Scholia：请先用“保存”下载 Word 文件，再到那里打开。',
    link: '要在那里打开这篇共享文稿：点“新建项目”→“打开共享项目”，粘贴这个链接。', copy: '复制链接', copied: '已复制', now: '安装', no: '关闭',
  } : {
    button: 'Install', title: 'Put Scholia on your Home Screen', text: 'It opens full screen like an app, and you can write without a network.',
    ios: ['Press the Share button of Safari. It may be in the “…” menu.', 'Choose Add to Home Screen, then Add.', 'From then on, open Scholia with its icon.'],
    other: ['Open the menu of the browser.', 'Choose Install app or Add to Home screen.', 'From then on, open Scholia with its icon.'],
    own: 'Install it before you start to write. On iPhone and iPad, papers from this page do not move to the Home Screen by themselves: press Save to download the Word file, and open it there.',
    link: 'To open this shared paper there: New project, Open a shared project, and paste this link.', copy: 'Copy the link', copied: 'Copied', now: 'Install', no: 'Close',
  };
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text });
  function tell() {
    const box = el('dialog', '', ''), end = el('div', '', ''), no = el('button', 'soft', W.no), steps = el('ol', '', '');
    box.id = 'to-home'; box.lang = zh ? 'zh-CN' : 'en';
    box.append(el('h1', '', W.title), el('p', '', W.text));
    if (!ask) { steps.append(...(ios ? W.ios : W.other).map(t => el('li', '', t))); box.append(steps); }
    if (ios) box.append(el('p', 'small', W.own));
    if (ios && location.hash.length > 30) {
      const b = el('button', 'plain', W.copy);
      b.type = 'button'; b.onclick = () => navigator.clipboard.writeText(location.href).then(() => { b.textContent = W.copied; }, () => {});
      box.append(el('p', 'small', W.link), b);
    }
    no.type = 'button'; no.onclick = () => box.close(); end.append(no);
    if (ask) { const b = el('button', 'go', W.now); b.type = 'button'; b.onclick = async () => { const a = ask; ask = null; box.close(); await a.prompt(); }; end.append(b); }
    box.append(end);
    box.addEventListener('close', () => box.remove());
    document.body.append(box); box.showModal();
  }
  addEventListener('DOMContentLoaded', () => { const b = el('button', 'plain hello-again', W.button); b.type = 'button'; b.id = 'install'; b.onclick = tell; $('rights').before(b); });
  addEventListener('appinstalled', () => $('install')?.remove());
})();
