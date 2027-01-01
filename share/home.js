'use strict';
// A link to a shared paper goes on to the paper. The part behind # never leaves the browser.
const on = () => { if (location.hash.length > 30) { document.documentElement.hidden = true; location.replace('write' + location.hash); } };
on();
addEventListener('hashchange', on);
// The page in Chinese: the English text as it stands in the page, and its translation.
const ZH = {
  'Mail': '邮件', 'Write': '写作', 'Draw': '绘图', 'Together': '协作', 'Download': '下载',
  'Mail, papers and figures for researchers': '科研人员的邮件、论文与绘图',
  'Scholia brings the mail worth reading to the top, puts deadlines in your calendar, and gives you one place to write, cite and draw.': '值得读的邮件排在最前，截止日期自动进日历，写论文、引文献、画图都在一处。',
  'Write in the browser': '在浏览器中写作', 'Mac and Windows ·': 'Mac 与 Windows ·', 'What’s new': '更新内容', 'Newest version': '最新版本',
  'The mail that needs you comes first': '需要你处理的邮件排在最前',
  'Mail is sorted by sender and purpose. Newsletters and promotions are set aside and not counted.': '按发件人和用途自动分类。订阅和推广邮件会被搁置，也不计入未读数。',
  'Deadlines find the calendar': '截止日期自动进日历', 'Abstracts, meetings, flights and payment dates are read from your mail, with a link back to the message.': '从邮件中识别摘要投稿、会议、航班和扣费日期，并可一键回到原邮件。',
  'One place for each group': '每个课题组一个空间', 'Shared mail, the newest version of every file, an agenda and a map. Only you see it, and it never sends anything.': '集中查看往来邮件、每个文件的最新版本、日程和关系图。只有你能看到，也不会向任何人发送内容。',
  'Write the paper where its mail is': '邮件和论文，在同一个应用里',
  'Start from a template for Nature, Science, AGU or EGU, or from your own. Open and save Word files, or export LaTeX.': '从 Nature、Science、AGU、EGU 模板或你自己的模板开始。可打开和保存 Word 文件，也可导出 LaTeX。',
  'Zotero beside the page': 'Zotero 就在正文旁边', 'Tick several works and insert them as one citation. Press a citation to add or remove works. Update renews the numbers and the reference list.': '勾选多篇文献，合成一处引用插入。点一下引用即可增减文献。点“更新”可刷新编号和参考文献列表。',
  'AI refine': 'AI 润色', 'Gemini, Claude, OpenAI or a compatible service improves the text you select, with your own key. You accept or reject each change.': '用你自己的 key 连接 Gemini、Claude、OpenAI 或兼容的服务，润色选中的文字。每处修改都由你决定接受或拒绝。',
  'Paper and supplement, side by side': '正文与补充材料并排', 'Figures, tables and equations number themselves, and the text that names them follows, across both.': '图、表和公式自动编号，正文与补充材料中的引用随之更新。',
  'Draw the concept figure too': '概念图也能直接画',
  'Shapes, lines that hold on to them, and formulas, at the widths journals print. Bring in a PowerPoint slide and change it. Export PDF, SVG or PNG, or put it straight in the paper.': '图形、自动吸附的连线和公式，按期刊版面宽度绘制。可导入 PowerPoint 幻灯片继续修改，导出 PDF、SVG 或 PNG，或直接放进论文。',
  'Send a link, write together': '发一个链接，一起写',
  'Several people can edit, suggest and comment in one paper at the same time. Co-authors only need the link and a browser.': '多人可以同时编辑、修订和批注同一篇论文。合作者只需要链接和浏览器。',
  'What you share is encrypted on your computers, so the server cannot read it. Sharing your own papers needs a code from whoever gave you Scholia.': '共享内容在你们各自的电脑上加密，服务器无法读取。共享自己的论文需要一个代码，请向给你 Scholia 的人索取。',
  'Download Scholia': '下载 Scholia', 'Scholia is an early version. Once installed, it tells you when a newer one is out and updates when you agree.': '目前是早期版本。安装后，有新版本时会提示你，经你同意再更新。',
  'Apple or Intel chip': 'Apple 或 Intel 芯片', 'Download for Mac': '下载 Mac 版', 'Open the file and drag Scholia to Applications. It is not signed by Apple yet, so the first time go to System Settings, Privacy & Security, and press Open Anyway.': '打开文件，把 Scholia 拖到“应用程序”。它还没有 Apple 签名，第一次打开时请到“系统设置”的“隐私与安全性”里点“仍要打开”。',
  'Windows 10 or 11': 'Windows 10 或 11', 'Download for Windows': '下载 Windows 版', 'Run the file. If a blue window appears, press More info, then Run anyway.': '运行文件。如果出现蓝色窗口，点“更多信息”，再点“仍要运行”。',
  'Which mailboxes work': '支持哪些邮箱', 'Gmail, iCloud, QQ, 163 and many university mailboxes. Microsoft 365 works by forwarding to Gmail.': 'Gmail、iCloud、QQ、163 和许多高校邮箱。Microsoft 365 可通过转发到 Gmail 使用。', 'How to connect yours': '查看连接方法',
  'Where your mail goes': '你的邮件去了哪里', 'Only between your computer and your mail servers. No tracking. Text goes to an AI service only when you press AI refine, and only what you selected.': '只在你的电脑和邮件服务器之间传输，没有任何跟踪。只有当你点 AI 润色时，选中的文字才会发给 AI 服务。',
  '© 2026 Yuan He. All rights reserved.': '© 2026 Yuan He. 保留所有权利。', 'All versions': '所有版本', 'Names, messages and data in the pictures are invented.': '图中的姓名、邮件和数据均为虚构。',
};
addEventListener('DOMContentLoaded', async () => {
  const $ = id => document.getElementById(id), texts = [], walk = document.createTreeWalker(document.body, 4);
  for (let n; (n = walk.nextNode());) { const t = n.data.trim(); if (ZH[t]) texts.push([n, n.data, t]); }
  let zh = localStorage.helloLang ? localStorage.helloLang === 'zh' : /^zh/i.test(navigator.language);
  const show = () => {
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    for (const [n, en, t] of texts) n.data = zh ? en.replace(t, () => ZH[t]) : en;
    $('tongue').textContent = zh ? 'English' : '中文';
    $('tongue').lang = zh ? 'en' : 'zh-CN';
    if (ver) $('v').textContent = `${zh ? '版本' : 'Version'} ${ver}${day ? (zh ? '，' : ', ') + new Date(`${day}T12:00`).toLocaleDateString(zh ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : ''}`;
  };
  let ver = '', day = '';
  $('tongue').onclick = () => { zh = !zh; localStorage.helloLang = zh ? 'zh' : 'en'; show(); };
  // The button at the top gives the file for this computer. On a phone it leads to both.
  const os = /iPhone|iPad|Android/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform) ? '' : /Win/i.test(navigator.platform) ? 'win' : /Mac/.test(navigator.platform) ? 'mac' : '', get = document.querySelector('[data-get]');
  get.href = '#get';
  show();
  const got = await fetch('app/version.json').then(r => r.ok ? r.json() : null).catch(() => null);
  if (!got) return;
  [ver, day] = [got.version, got.day];
  show();
  for (const a of document.querySelectorAll('.sys .go')) a.download = `Scholia-${ver}${a.href.endsWith('.dmg') ? '.dmg' : '-setup.exe'}`;
  // The way to open it the first time stands beside the button there, so the page goes to it as well.
  if (os) get.addEventListener('click', () => document.querySelector(`[data-os=${os}] .go`).click());
});
