// A paper as LaTeX: main.tex, refs.bib and the figures. The journals' class files are not included; a note says where they are.
const LATEX = (() => {
  const SPECIAL = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '%': '\\%', '&': '\\&', '#': '\\#', '$': '\\$', '_': '\\_', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}', '\u00a0': '~', '–': '--', '—': '---', '“': '``', '”': "''", '‘': '`', '’': "'", '…': '\\ldots{}', '°': '\\textdegree{}', '×': '$\\times$', '±': '$\\pm$', '≤': '$\\leq$', '≥': '$\\geq$', '≈': '$\\approx$', '−': '$-$', '→': '$\\rightarrow$', 'µ': '$\\mu$', '·': '$\\cdot$', '‑': '-', '\u200b': '', '\u2060': '' };
  const GREEK = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ζ: 'zeta', η: 'eta', θ: 'theta', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', φ: 'varphi', χ: 'chi', ψ: 'psi', ω: 'omega', Δ: 'Delta', Σ: 'Sigma', Ω: 'Omega', Φ: 'Phi', Γ: 'Gamma', Λ: 'Lambda' };
  const esc = s => [...s].map(c => SPECIAL[c] ?? (GREEK[c] ? `$\\${GREEK[c]}$` : c)).join('');
  const { pack64 } = DOCX;
  // MathML of equations that came from Word.
  function tex(e) {
    const c = [...e.children], all = l => l.map(tex).join(' '), g = x => `{${tex(x)}}`;
    const s = t => [...t].map(x => GREEK[x] ? `\\${GREEK[x]} ` : ({ '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∞': '\\infty', '×': '\\times', '≤': '\\leq', '≥': '\\geq', '±': '\\pm', '−': '-', '∂': '\\partial', '∇': '\\nabla', '·': '\\cdot', '≈': '\\approx', '→': '\\to', '{': '\\{', '}': '\\}', '%': '\\%' })[x] || x).join('');
    switch (e.localName) {
      case 'mi': return e.textContent.length > 1 ? `\\mathrm{${s(e.textContent)}}` : s(e.textContent);
      case 'mn': case 'mo': return s(e.textContent);
      case 'mtext': return `\\text{${esc(e.textContent)}}`;
      case 'mspace': return '\\,';
      case 'mfrac': return `\\frac${g(c[0])}${g(c[1])}`;
      case 'msup': return `${g(c[0])}^${g(c[1])}`;
      case 'msub': return `${g(c[0])}_${g(c[1])}`;
      case 'msubsup': return `${g(c[0])}_${g(c[1])}^${g(c[2])}`;
      case 'munderover': return `${tex(c[0])}_${g(c[1])}^${g(c[2])}`;
      case 'munder': return /^[¯‾_\u0332]$/.test(c[1].textContent.trim()) ? `\\underline${g(c[0])}` : `\\underset${g(c[1])}${g(c[0])}`;
      case 'mover': { const n = DOCX.SIGN[c[1].textContent.trim()]?.[0], long = c[0].textContent.trim().length > 1; if (n && (n !== 'vec' || e.getAttribute('accent'))) return `\\${long && { bar: 'overline', hat: 'widehat', tilde: 'widetilde', vec: 'overrightarrow' }[n] || n}${g(c[0])}`; return `\\overset${g(c[1])}${g(c[0])}`; }
      case 'msqrt': return `\\sqrt{${all(c)}}`;
      case 'mroot': return `\\sqrt[${tex(c[1])}]${g(c[0])}`;
      case 'mtable': return `\\begin{matrix}${c.map(r => [...r.children].map(d => all([...d.children])).join(' & ')).join(' \\\\ ')}\\end{matrix}`;
      case 'annotation': return '';
      default: return all(c);
    }
  }
  function write(page, o) {
    // o: look, template, refs, title
    const kind = o.template?.kind === 'tex' ? 'own' : o.look.tex || 'article', files = [], used = new Set(), keyOf = {};
    for (const k in o.refs) keyOf[k] = o.refs[k].bib?.match(/@\w+\{([^,\s]+),/)?.[1] || k;
    let inked = false;
    const math = q => DOCX.texOf(q) || tex(q.querySelector('math'));
    function inline(n) {
      let out = '';
      for (const c of n.childNodes) {
        if (c.nodeType === 3) out += esc(c.data.replace(/\s+/g, ' '));
        else if (c.nodeType !== 1 || c.tagName === 'DEL' || (c.matches('.raw') && !c.matches('.seen')) || c.matches('.num')) continue;
        else if (c.matches('.brk')) out += c.matches('.empty') ? '\n\\newpage\\mbox{}\\newpage\n' : '\n\\newpage\n';
        else if (c.matches('.raw')) out += /(?:foot|end)noteReference/.test(c.dataset.xml) ? `\\footnote{${esc(c.title)}}` : '';
        else if (c.matches('.cite')) { const k = c.dataset.keys.split(' '); k.forEach(x => used.add(x)); out = out.replace(/\s+$/, kind === 'agu' || o.look.cite === 'author' ? ' ' : ''); out += kind === 'agu' ? `\\cite{${k.map(x => keyOf[x] || x)}}` : `\\citep{${k.map(x => keyOf[x] || x)}}`; }
        else if (c.matches('.eq')) out += c.matches('.wide') ? (c.dataset.no ? `\n\\begin{equation}${c.dataset.label ? `\\label{${c.dataset.label}}` : ''}\n${math(c)}\n\\end{equation}\n` : `\n\\[\n${math(c)}\n\\]\n`) : `$${math(c)}$`;
        else if (c.dataset.ref) out += `\\ref{${c.dataset.ref}}`;
        else if (c.matches('ul,ol')) out += `\n${block(c)}\n`;
        else if (c.tagName === 'IMG') out += image(c);
        else if (c.tagName === 'BR') out += c.nextSibling ? '\\\\\n' : '';
        else {
          const s = inline(c), w = { B: 'textbf', STRONG: 'textbf', I: 'textit', EM: 'textit', U: 'underline', SUP: 'textsuperscript', SUB: 'textsubscript' }[c.tagName];
          if (s && c.matches('.rev') && c.dataset.ink !== 'black') { inked = true; out += `\\textcolor${/^x/.test(c.dataset.ink) ? `[HTML]{${c.dataset.ink.slice(1).toUpperCase()}}` : c.dataset.ink === 'red' ? '{revision}' : '{revisionblue}'}{${s}}`; continue; }
          out += !s ? '' : c.tagName === 'A' && c.getAttribute('href') ? `\\href{${c.getAttribute('href').replace(/[%#]/g, '\\$&')}}{${s}}` : w ? `\\${w}{${s}}` : s;
        }
      }
      return out;
    }
    function image(i) {
      const pdf = o.pdfs?.[i.dataset.figure];
      if (pdf) { const name = `figure${files.length + 1}.pdf`; files.push({ name, data: pdf }); return `\\includegraphics[width=${(parseFloat(i.style.width) || 999) < 480 ? `${Math.round(parseFloat(i.style.width) * 25.4 / 96)}mm` : '\\linewidth'}]{${name}}`; }
      const m = pictured(i).match(/^data:image\/(png|jpeg);base64,(.+)$/);
      if (!m) return '';
      const name = `figure${files.length + 1}.${m[1] === 'jpeg' ? 'jpg' : 'png'}`;
      files.push({ name, data: m[2] });
      return `\\includegraphics[width=\\linewidth]{${name}}`;
    }
    const table = t => { const rows = [...t.rows], n = Math.max(1, ...rows.map(r => [...r.cells].reduce((s, d) => s + d.colSpan, 0))), line = (r, all) => { let i = 0; return [...r.cells].map(d => { const s = inline(d).trim(), k = d.colSpan, first = !i; i += k; return k > 1 ? `\\multicolumn{${k}}{${all ? `${first ? '|' : ''}l|` : 'l'}}{${s}}` : s; }).join(' & ') + ' \\\\'; }; const own = [...t.querySelectorAll(':scope>colgroup>col')].map(c => parseFloat(c.style.width) || 0), wide = (parseFloat(t.style.width) || 100) / 100, sort = t.dataset.sized && own.length === n && own.every(Boolean) ? own.map(x => `p{${(x / 100 * wide * .92).toFixed(3)}\\linewidth}`) : Array(n).fill('l'), all = t.dataset.lines === 'all'; if (all) return `\\begin{tabular}{|${sort.join('|')}|}\n\\hline\n${rows.map(r => line(r, true) + '\n\\hline').join('\n')}\n\\end{tabular}`; return `\\begin{tabular}{${sort.join('')}}\n\\hline\n${rows.map((r, i) => line(r) + (i ? '' : '\n\\hline')).join('\n')}\n\\hline\n\\end{tabular}`; };
    function block(e) {
      if (e.matches('.refs')) return '';
      const s = () => inline(e).trim();
      if (/^H[234]$/.test(e.tagName)) { const plain = e.matches('.plain') || !o.look.numbered; return `\\${['section', 'subsection', 'subsubsection'][e.tagName[1] - 2]}${plain ? '*' : ''}{${s()}}`; }
      if (e.matches('ul,ol')) { const n = e.tagName === 'UL' ? 'itemize' : 'enumerate'; return `\\begin{${n}}\n${[...e.children].map(l => `\\item ${inline(l).trim()}`).join('\n')}\n\\end{${n}}`; }
      if (e.tagName === 'TABLE') return `\\begin{table}\n\\centering\n${table(e)}\n\\end{table}`;
      if (e.tagName === 'FIGURE') {
        const t = e.querySelector('table'), i = e.querySelector('img'), cap = e.querySelector('figcaption'); let c = cap ? `\\caption{${inline(cap).trim()}}${e.dataset.label ? `\\label{${e.dataset.label}}` : ''}` : '';
        // A figure of another series has its own name and number, and does not count among the others.
        const no = cap?.querySelector('.num[data-series]'), say = no?.dataset.series && no.textContent.match(/^(.*?)\s*(S?\d+)\D*$/), as = t ? 'table' : 'figure';
        if (say) c = `\\renewcommand{\\${as}name}{${esc(say[1])}}\\renewcommand{\\the${as}}{${say[2]}}\n${c}\n\\addtocounter{${as}}{-1}`;
        return t ? `\\begin{table}\n\\centering\n${c}\n${table(t)}\n\\end{table}` : `\\begin{figure}\n\\centering\n${i ? image(i) : ''}\n${c}\n\\end{figure}`;
      }
      return s();
    }
    // The parts under each main heading.
    const title = page.querySelector('h1'), authors = page.querySelector('.authors'), affil = [...page.querySelectorAll('.affil')], parts = [{ head: null, list: [] }];
    for (const e of page.children) {
      if (e === title || e === authors || affil.includes(e)) continue;
      if (e.tagName === 'H2') parts.push({ head: e, name: e.textContent.trim().toLowerCase(), list: [] });
      else parts.at(-1).list.push(e);
    }
    const body = p => p.list.map(block).filter(Boolean).join('\n\n'), take = re => { const i = parts.findIndex(p => p.head && re.test(p.name)); return i < 0 ? null : parts.splice(i, 1)[0]; };
    const T = title ? inline(title).trim() : 'Untitled', A = authors ? inline(authors).trim() : '', F = affil.map(a => inline(a).trim()).filter(Boolean);
    const rest = () => parts.map(p => (p.head ? block(p.head) + '\n\n' : '') + body(p)).filter(Boolean).join('\n\n');
    let out, note = 'main.tex uses only common packages.';
    if (kind === 'agu') {
      note = 'Put agujournal2019.cls beside main.tex. AGU offers it at https://www.agu.org/publications/authors/journals and as a template on Overleaf.';
      const keys = take(/^key points/), abs = take(/^abstract/), plain = take(/^plain language/), words = take(/^keywords/), ack = take(/^acknowledg/), open = take(/^open research/);
      take(/^references/);
      const points = keys ? keys.list.flatMap(e => e.matches('ul,ol') ? [...e.children] : [e]).map(e => inline(e).trim()).filter(Boolean) : [];
      out = `\\documentclass[draft]{agujournal2019}\n\\usepackage{url}\n\\usepackage{lineno}\n\\usepackage{amsmath}\n\\linenumbers\n\\draftfalse\n\\journalname{Enter journal name here}\n\\begin{document}\n\\title{${T}}\n\\authors{${A}}\n${F.map((f, i) => `\\affiliation{${i + 1}}{${f.replace(/^\\textsuperscript\{\d+\}\s*/, '')}}`).join('\n')}\n\\correspondingauthor{}{}\n\\begin{keypoints}\n${points.map(p => '\\item ' + p).join('\n')}\n\\end{keypoints}\n\\begin{abstract}\n${abs ? body(abs) : ''}\n\\end{abstract}\n\n\\section*{Plain Language Summary}\n${plain ? body(plain) : ''}\n${words && body(words) ? `\n% Keywords: ${body(words)}\n` : ''}\n${rest()}\n\n\\section*{Open Research Section}\n${open ? body(open) : ''}\n\n\\acknowledgments\n${ack ? body(ack) : ''}\n\n\\bibliography{refs}\n\\end{document}\n`;
    } else if (kind === 'copernicus') {
      note = 'Put the files of the Copernicus LaTeX package beside main.tex: https://publications.copernicus.org/for_authors/manuscript_preparation.html . Change "hess" in the first line to the short name of your journal.';
      const abs = take(/^abstract/), intro = take(/^introduction/), concl = take(/^conclusions?/), get = (re, cmd) => { const p = take(re); return p ? `\\${cmd}{${body(p)}}\n` : ''; };
      take(/^references/);
      const tail = get(/^code availability/, 'codeavailability') + get(/^data availability/, 'dataavailability') + get(/^author contributions?/, 'authorcontribution') + get(/^competing interests/, 'competinginterests'), ack = take(/^acknowledg/);
      out = `\\documentclass[hess, manuscript]{copernicus}\n\\begin{document}\n\\title{${T}}\n% One \\Author[number]{given name}{surname} for each author:\n\\Author[1]{${A}}{}\n${F.map((f, i) => `\\affil[${i + 1}]{${f.replace(/^\\textsuperscript\{\d+\}\s*/, '')}}`).join('\n')}\n\\runningtitle{}\n\\runningauthor{}\n\\correspondence{}\n\\firstpage{1}\n\\maketitle\n\\begin{abstract}\n${abs ? body(abs) : ''}\n\\end{abstract}\n\n\\introduction\n${intro ? body(intro) : ''}\n\n${rest()}\n\n\\conclusions\n${concl ? body(concl) : ''}\n\n${tail}\\begin{acknowledgements}\n${ack ? body(ack) : ''}\n\\end{acknowledgements}\n\n\\bibliographystyle{copernicus}\n\\bibliography{refs}\n\\end{document}\n`;
    } else {
      const own = kind === 'own' && o.template, springer = kind === 'springer', abs = own && /\\(begin\{abstract\}|abstract\{)/.test(own.pre) ? null : take(/^(abstract|summary)$/), refs = parts.findIndex(p => p.head && /^references/.test(p.name)), bib = '\\bibliography{refs}';
      if (refs >= 0) parts.splice(refs, 1);
      const main = `${abs ? `\\begin{abstract}\n${body(abs)}\n\\end{abstract}\n\n` : ''}${rest()}`;
      if (own) {
        note = 'The files of your own template are included.';
        files.push(...own.files);
        out = `${own.pre.replace(/\\title(\[[^\]]*\])?\{[^{}]*\}/, () => `\\title{${T}}`)}\n${main}\n\n${/\\bibliography\{/.test(own.post) ? own.post.replace(/\\bibliography\{[^}]*\}/, () => bib) : bib + '\n' + own.post}`;
      } else if (springer) {
        note = 'Put sn-jnl.cls and the .bst files of the Springer Nature LaTeX template beside main.tex: https://www.overleaf.com/latex/templates/springer-nature-latex-template/gsvvftmrppwq';
        const text_ = main.replace(/\\begin\{abstract\}\n([\s\S]*?)\n\\end\{abstract\}\n*/, (m, a) => `\\abstract{${a}}\n\n\\maketitle\n\n`);
        out = `\\documentclass[pdflatex,sn-nature${o.look.lines ? ',lineno' : ''}]{sn-jnl}\n\\usepackage{graphicx,amsmath,amssymb,textcomp}\n${o.look.lines ? '\\linenumbers\n' : ''}\\begin{document}\n\\title{${T}}\n% One \\author line for each author:\n\\author[1]{${A}}\n${F.map((f, i) => `\\affil[${i + 1}]{${f.replace(/^\\textsuperscript\{\d+\}\s*/, '')}}`).join('\n')}\n${text_.includes('\\maketitle') ? text_ : '\\maketitle\n\n' + text_}\n\n${bib}\n\\end{document}\n`;
      } else {
        const sup = o.look.cite !== 'author';
        out = `\\documentclass[${Math.min(12, Math.max(10, Math.round(o.look.size)))}pt,${o.look.page === 'letter' ? 'letterpaper' : 'a4paper'}]{article}\n\\usepackage[T1]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\usepackage{newtxtext,newtxmath}\n\\usepackage[margin=2.54cm]{geometry}\n\\usepackage{amsmath,graphicx,setspace,lineno,textcomp,hyperref}\n\\usepackage[${sup ? (o.look.cite === 'sup' ? 'super,' : '') + 'numbers,sort&compress' : 'round,authoryear'}]{natbib}\n\\setstretch{${o.look.spacing}}\n${o.look.lines ? '\\linenumbers\n' : ''}\\title{${T}}\n\\author{${A}${F.length ? `\\\\\n\\small ${F.join('\\\\\n\\small ')}` : ''}}\n\\date{}\n\\begin{document}\n\\maketitle\n\n${main}\n\n\\bibliographystyle{${sup ? 'unsrtnat' : 'plainnat'}}\n${bib}\n\\end{document}\n`;
      }
    }
    // The colors of the revision.
    if (inked) out = out.replace(/\\begin\{document\}/, m => `\\usepackage{xcolor}\n\\definecolor{revision}{HTML}{A3211F}\n\\definecolor{revisionblue}{HTML}{1F3FA6}\n${m}`);
    const refs = [...used].map(k => o.refs[k]?.bib || (o.refs[k]?.csl ? bibtex(k, o.refs[k].csl) : '')).filter(Boolean).join('\n\n');
    files.unshift({ name: 'main.tex', data: pack64(out.replace(/\n{3,}/g, '\n\n')) }, { name: 'refs.bib', data: pack64(refs + '\n') }, { name: 'README.txt', data: pack64(note + '\n') });
    return files;
  }
  const bibtex = (k, c) => `@article{${k},\n  title = {${c.title || ''}},\n  author = {${(c.author || []).map(a => a.literal || `${a.family}, ${a.given || ''}`).join(' and ')}},\n  year = {${c.issued?.['date-parts']?.[0]?.[0] || ''}},\n  journal = {${c['container-title'] || ''}},\n  volume = {${c.volume || ''}},\n  pages = {${c.page || ''}},\n  doi = {${c.DOI || ''}}\n}`;
  // An own template: everything before the first section and after the last one is kept.
  function template(list) {
    const texts = list.filter(f => /\.tex$/i.test(f.name)).map(f => ({ ...f, s: DOCX.text(f.data) })).filter(f => /\\documentclass/.test(f.s) && /\\begin\{document\}/.test(f.s)).sort((a, b) => b.s.split('\\section').length - a.s.split('\\section').length);
    if (!texts.length) throw 'No LaTeX document with \\documentclass was found in this file.';
    const f = texts[0], s = f.s.replace(/\r\n?/g, '\n'), clean = s.replace(/(^|[^\\])%.*/g, (m, a) => a + ' '.repeat(m.length - a.length)), start = clean.indexOf('\\begin{document}') + 16;
    const heads = [...clean.slice(start).matchAll(/\\(section|subsection|subsubsection)\*?\{([^{}]+)\}/g)], first = heads.length ? start + heads[0].index : start;
    const ends = ['\\bibliographystyle', '\\bibliography{', '\\begin{thebibliography}', '\\appendix', '\\end{document}'].map(x => clean.indexOf(x, first)).filter(i => i >= 0), folder = f.name.replace(/[^/]*$/, '');
    return { pre: s.slice(0, first), post: s.slice(Math.min(...ends, s.length)), heads: heads.filter(h => start + h.index < Math.min(...ends)).map(h => [['section', 'subsection', 'subsubsection'].indexOf(h[1]) + 1, h[2].replace(/\\\w+|[{}~]/g, ' ').trim()]), files: list.filter(x => x.name.startsWith(folder) && x.name !== f.name && /\.(cls|sty|bst|clo|cfg|def|eps|pdf|png|jpe?g)$/i.test(x.name)).map(x => ({ name: x.name.slice(folder.length), data: x.data })) };
  }
  return { write, template };
})();
