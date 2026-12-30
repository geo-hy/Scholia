// Journal templates. Limits and section orders were read on the journals' own pages in December 2026.
// body: [level, heading, hint]; level 0 is a paragraph without a heading. limit: what is counted, the most allowed, and the unit.
// cite: how a citation looks in the text. csl: Zotero styles, the first one that is installed is used.
const TEMPLATES = (() => {
  const nature = { family: 'Nature', page: 'a4', font: 'Times New Roman', size: 12, spacing: 2, lines: true, numbered: false, cite: 'sup', csl: ['nature'], tex: 'article' };
  const natureEnd = [
    [1, 'References', '', 'refs'],
    [1, 'Methods', 'Enough detail to repeat the work, under short headings.'],
    [2, 'Data availability', 'Where the data are, with a DOI or accession number.'],
    [2, 'Code availability', 'Where the code is, with a DOI if there is one.'],
    [1, 'Acknowledgements', 'People and funding.'],
    [1, 'Author contributions', 'What each author did.'],
    [1, 'Competing interests', 'The authors declare no competing interests.'],
  ];
  const research = (abstract, words) => [
    [1, 'Abstract', `Up to ${abstract} words, without references. Background, then “Here we show”.`],
    [1, 'Main', `Up to ${words.toLocaleString('en')} words. Begin with the background of the work.`],
    [2, 'Results', 'Topical subheadings help the reader.'],
    [2, 'Discussion', ''],
    ...natureEnd,
  ];
  const agu = { family: 'AGU', page: 'letter', font: 'Times New Roman', size: 12, spacing: 2, lines: true, numbered: true, cite: 'author', csl: ['american-geophysical-union'], tex: 'agu' };
  const aguBody = (abstract, plain) => [
    [1, 'Key Points', 'One to three points, at most 140 characters each, no abbreviations.', 'points'],
    [1, 'Abstract', `Up to ${abstract} words.`],
    [1, 'Plain Language Summary', plain],
    [1, 'Keywords', ''],
    [1, 'Introduction', ''], [1, 'Data and Methods', ''], [1, 'Results', ''], [1, 'Discussion', ''], [1, 'Conclusions', ''],
    [1, 'Acknowledgments', 'People and funding.'],
    [1, 'Open Research Section', 'A data availability statement is required. Name the repository and cite the data in the references.'],
    [1, 'References', '', 'refs'],
  ];
  const egu = { family: 'EGU', page: 'a4', font: 'Times New Roman', size: 10, spacing: 1.5, lines: true, numbered: true, cite: 'author', csl: ['copernicus-publications', 'american-geophysical-union'], tex: 'copernicus' };
  const eguBody = code => [
    [1, 'Abstract', 'Short, clear and without references.'],
    [1, 'Introduction', ''], [1, 'Data and methods', ''], [1, 'Results', ''], [1, 'Discussion', ''], [1, 'Conclusions', ''],
    [1, 'Code availability', code ? 'Required. Give the DOI of the exact version of the model.' : 'Where the code is, with a DOI if there is one.'],
    [1, 'Data availability', 'Where the data are, with a DOI.'],
    [1, 'Author contribution', 'AA and BB designed the experiments and CC carried them out.'],
    [1, 'Competing interests', 'The authors declare that they have no conflict of interest.'],
    [1, 'Acknowledgements', 'People, funding and research infrastructure.'],
    [1, 'References', '', 'refs'],
  ];
  const NATURE = 'https://www.nature.com/nature/for-authors/formatting-guide', AGU = 'https://www.agu.org/publications/authors/journals/text-graphics-requirements', EGU = 'https://publications.copernicus.org/for_authors/manuscript_preparation.html';
  const basic = { family: 'Basic', page: 'a4', font: 'Times New Roman', size: 12, spacing: 1.15, lines: false, numbered: false, cite: 'author', csl: ['apa', 'american-geophysical-union'], tex: 'article', limits: [], body: [] };
  // parts: [tag, hint, text that is there already]
  return [
    { ...basic, id: 'word', name: 'Word document', about: 'A plain page', parts: [['h1', 'Title'], ['p', 'Text']] },
    { ...basic, id: 'cover', name: 'Cover letter', about: 'To the editor of a journal', parts: [['p', 'Date'], ['p', 'Name of the editor and the journal'], ['p', '', 'Dear Editor,'], ['p', 'We submit our manuscript “Title” for consideration as an Article in Journal.'], ['p', 'What was not known, and what you found, in two or three sentences.'], ['p', 'Why the readers of this journal will care.'], ['p', '', 'This manuscript is not under consideration elsewhere. All authors have approved the submission.'], ['p', '', 'Sincerely,'], ['p', 'Your name, on behalf of all authors']] },
    { ...basic, id: 'reply', name: 'Response to reviewers', about: 'Comment, response, change', parts: [['h1', 'Response to reviewers: title of the manuscript'], ['p', 'Thank the editor and the reviewers, and say in short what changed.'], ...[1, 2].flatMap(n => [['h2', '', `Reviewer ${n}`], ['h3', '', 'Comment 1'], ['p', 'Paste the comment here.'], ['h3', '', 'Response'], ['p', 'Your answer.'], ['h3', '', 'Change in the manuscript'], ['p', 'The new text, with its line numbers.']])] },
    { ...nature, id: 'nature', name: 'Nature', source: NATURE, limits: [['title', 75, 'characters'], ['Summary', 200, 'words'], ['main', 4300, 'words'], ['refs', 50, 'references']],
      body: [[1, 'Summary', 'One paragraph of up to 200 words, with references, for readers outside the field.'], [1, 'Main', 'About 2,500 words for 6 pages, 4,300 words for 8 pages. Subheadings of up to 40 characters.'], ...natureEnd] },
    { ...nature, id: 'ncomms', name: 'Nature Communications', source: 'https://www.nature.com/ncomms/submit/article', limits: [['title', 15, 'words'], ['Abstract', 200, 'words'], ['main', 5000, 'words'], ['figures', 10, 'figures and tables']],
      body: [[1, 'Abstract', 'Up to 200 words, without references.'], [1, 'Introduction', ''], [1, 'Results', 'Divided by topical subheadings.'], [1, 'Discussion', 'Short, without subheadings.'], ...natureEnd.slice(1), natureEnd[0]] },
    { ...nature, id: 'ngeo', name: 'Nature Geoscience', source: 'https://www.nature.com/ngeo/content', limits: [['title', 90, 'characters'], ['Abstract', 200, 'words'], ['main', 3000, 'words']], body: research(200, 3000) },
    { ...nature, id: 'nclimate', name: 'Nature Climate Change', source: 'https://www.nature.com/nclimate/content', limits: [['Abstract', 150, 'words'], ['main', 3000, 'words']], body: research(150, 3000) },
    { ...nature, id: 'natwater', name: 'Nature Water', source: 'https://www.nature.com/natwater/content', limits: [['Abstract', 150, 'words'], ['main', 4000, 'words']], body: research(150, 4000) },
    { family: 'Science', id: 'science', name: 'Science', source: 'https://www.science.org/content/page/instructions-preparing-initial-manuscript', page: 'letter', font: 'Times New Roman', size: 12, spacing: 1, lines: true, numbered: false, cite: 'italic', csl: ['science', 'nature'], tex: 'article',
      limits: [['title', 96, 'characters'], ['Abstract', 125, 'words'], ['main', 3000, 'words'], ['refs', 50, 'references'], ['figures', 5, 'figures and tables']],
      body: [[1, 'Abstract', 'One paragraph of up to 125 words: background, objective, results, conclusion.'], [1, 'Main Text', 'Begin with a short introduction. Subheadings are descriptive clauses.'], [1, 'References and Notes', '', 'refs'], [1, 'Acknowledgments', 'People who helped.'], [2, 'Funding', ''], [2, 'Author contributions', ''], [2, 'Competing interests', 'Authors declare that they have no competing interests.'], [2, 'Data and materials availability', ''], [1, 'Supplementary Materials', 'Materials and Methods, and what else is in the separate file.']] },
    { family: 'Science', id: 'sciadv', name: 'Science Advances', source: 'https://www.science.org/content/page/science-advances-information-authors', page: 'letter', font: 'Times New Roman', size: 12, spacing: 1, lines: true, numbered: false, cite: 'italic', csl: ['science-advances', 'science', 'nature'], tex: 'article',
      limits: [['title', 135, 'characters'], ['Abstract', 150, 'words'], ['all', 15000, 'words'], ['refs', 80, 'references'], ['figures', 10, 'figures and tables']],
      body: [[1, 'Abstract', 'One paragraph of up to 150 words, without citations.'], [1, 'Introduction', ''], [1, 'Results', ''], [1, 'Discussion', ''], [1, 'Materials and Methods', ''], [1, 'References', '', 'refs'], [1, 'Acknowledgments', 'People who helped.'], [2, 'Funding', ''], [2, 'Author contributions', ''], [2, 'Competing interests', ''], [2, 'Data and materials availability', '']] },
    { ...agu, id: 'grl', name: 'Geophysical Research Letters', source: AGU, limits: [['points', 140, 'characters'], ['Abstract', 150, 'words'], ['units', 12, 'publication units']], body: aguBody(150, 'Required. For readers outside the field, up to 200 words.') },
    { ...agu, id: 'agu', name: 'AGU: JGR, WRR and others', source: AGU, limits: [['points', 140, 'characters'], ['Abstract', 250, 'words'], ['units', 25, 'publication units']], body: aguBody(250, 'Required by most AGU journals. For readers outside the field, up to 200 words.') },
    { ...egu, id: 'egu', name: 'EGU: HESS, TC, BG, ACP and others', source: EGU, limits: [], body: eguBody(false) },
    { ...egu, id: 'gmd', name: 'EGU: Geoscientific Model Development', source: EGU, limits: [], body: eguBody(true) },
    { family: 'Basic', id: 'plain', name: 'Paper with sections', about: 'Abstract to references', page: 'a4', font: 'Times New Roman', size: 12, spacing: 1.5, lines: false, numbered: true, cite: 'author', csl: ['apa', 'american-geophysical-union'], tex: 'article', limits: [],
      body: [[1, 'Abstract', ''], [1, 'Introduction', ''], [1, 'Methods', ''], [1, 'Results', ''], [1, 'Discussion', ''], [1, 'References', '', 'refs']] },
  ];
})();
if (typeof module !== 'undefined') module.exports = TEMPLATES;
