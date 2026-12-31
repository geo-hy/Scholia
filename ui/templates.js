// Journal templates. Limits and section orders were read on the journals' own pages in December 2026.
// body: [level, heading, hint] for simple papers. limit: what is counted, the most allowed, and the unit.
// cite: how a citation looks in the text. csl: Zotero styles, the first one that is installed is used.
const TEMPLATES = (() => {
  // Rows of a paper: [tag, style in the journal's file, what to write there, text that is there already]. A text that ends with ":" or "." is a run-in heading.
  // `file` is the journal's own Word template. It belongs to its publisher and does not come with the app: the app gets it from the publisher when it is first used. The paper is written into that file, so its styles, margins and line numbers are the journal's.
  const nature = { family: 'Nature', page: 'a4', font: 'Times New Roman', size: 12, spacing: 2, lines: true, numbered: false, cite: 'sup', csl: ['nature'], tex: 'springer', centered: true };
  const people = [['h1', '', 'Title'], ['p.authors', '', 'Authors, such as Ann Example¹, Bo Li² & Cam Diaz¹˒²'], ['p.affil', '', '¹Department, University, City, Country'], ['p.affil', '', '²Department, University, City, Country']];
  const natureEnd = [
    ['h2.plain', '', '', 'References'], ['refs'],
    ['h2.plain', '', '', 'Tables'], ['p', '', 'Each table with a short title above it.'],
    ['h2.plain', '', '', 'Figure legends'], ['p', '', 'Fig. 1 | A short title. Then what is shown. Each legend stands with its figure in the first submission.'],
    ['h2.plain', '', '', 'Methods'], ['p', '', 'As short as possible, but enough to repeat the work, typically up to 3,000 words. No figures or tables.'],
    ['h2.plain', '', '', 'Data availability'], ['p', '', 'Where the data are, with a DOI or accession number.'],
    ['h2.plain', '', '', 'Code availability'], ['p', '', 'Where the code is, with a DOI if there is one.'],
    ['h2.plain', '', '', 'Acknowledgements'], ['p', '', 'People who helped.'],
    ['h2.plain', '', '', 'Funding'], ['p', '', 'Funders and grant numbers.'],
    ['h2.plain', '', '', 'Author contributions'], ['p', '', 'What each author did.'],
    ['h2.plain', '', '', 'Competing interests'], ['p', '', 'A declaration is required, also when there are none.'],
    ['h2.plain', '', '', 'Additional information'], ['p', '', 'Supplementary information is available for this paper. Correspondence and requests for materials should be addressed to …'],
    ['h2.plain', '', '', 'Extended data'], ['p', '', 'Extended Data Fig. 1 | A short title.'],
  ];
  const research = (abstract, words) => [
    ...people,
    ['p.lead/Abstract', '', `One paragraph of up to ${abstract} words. Background, then “Here we show”.`],
    ['p/Main text', '', `Up to ${words.toLocaleString('en')} words. Begin with the background of the work.`],
    ['h2', '', '', 'Results'], ['p', '', 'Topical subheadings help the reader.'],
    ['h2', '', '', 'Discussion'], ['p', '', 'Text'],
    ...natureEnd,
  ];
  // ---- AGU. The styles are those of AGU_Manuscript_Word.docx.
  const agu = { family: 'AGU', file: 'agu', page: 'letter', font: 'Times New Roman', size: 12, spacing: 1, lines: true, numbered: true, cite: 'author', csl: ['american-geophysical-union'], tex: 'agu',
    map: { h1: 'Title', h2: 'Heading-Main', h3: 'Heading-Secondary', h4: 'Heading-Secondary', text: 'Text', caption: 'FigureorTableCaption', ref: 'Reference' } };
  const aguBody = (abstract, plain) => [
    ['h1', 'Title', 'Enter your title here: specific, informative and brief'],
    ['p.authors', 'Authors', 'A. B. Author¹, B. C. Author², and D. E. Author³'],
    ['p.affil', 'Affiliation', '¹Affiliation for author 1.'], ['p.affil', 'Affiliation', '²Affiliation for author 2.'],
    ['p.affil', 'Affiliation', 'first and last name (email@address.edu)', 'Corresponding author:'],
    ['h2.plain', 'Heading-Main', '', 'Key Points:'],
    ['p', 'KeyPoints', 'Up to three key points, at least one. Each at most 140 characters.'], ['p', 'KeyPoints', 'They summarize the main points and conclusions of the article.'], ['p', 'KeyPoints', 'No special characters or acronyms.'],
    ['h2.plain', 'Heading-Main', '', 'Abstract'], ['p', 'Abstract', `A single paragraph of up to ${abstract} words.`],
    ['h2.plain', 'Heading-Main', '', 'Plain Language Summary'], ['p', 'Abstract', plain],
    ['h2', 'Heading-Main', '', 'Introduction'], ['p', 'Text', 'The main text starts with an introduction.'],
    ['h2', 'Heading-Main', '', 'Materials and Methods'], ['p', 'Text', 'Text'],
    ['h2', 'Heading-Main', '', 'Data'], ['p', 'Text', 'Text'],
    ['h2', 'Heading-Main', '', 'Results'], ['p', 'Text', 'Text'],
    ['h2', 'Heading-Main', '', 'Conclusions'], ['p', 'Text', 'Text'],
    ['h2.plain', 'Heading-Main', '', 'Inclusion in Global Research Statement'], ['p', 'Text', 'As applicable. Delete this part if it does not apply.'],
    ['h2.plain', 'Heading-Main', '', 'Acknowledgments'], ['p', 'Text', 'People and funding.'],
    ['h2.plain', 'Heading-Main', '', 'Open Research'], ['p', 'Text', 'An availability statement for data and software is required. Cite them in the references too.'],
    ['h2.plain', 'Heading-Main', '', 'Conflict of Interest Disclosure'], ['p', 'Text', 'The authors declare there are no conflicts of interest for this manuscript.'],
    ['h2.plain', 'Heading-Main', '', 'References'], ['refs'],
  ];
  // ---- EGU. The styles are those of Copernicus_Word_template.docx.
  const egu = { family: 'EGU', file: 'egu', page: 'a4', font: 'Times New Roman', size: 10, spacing: 1.5, lines: true, numbered: true, cite: 'author', csl: ['copernicus-publications', 'american-geophysical-union'], tex: 'copernicus',
    map: { h1: 'MStitle', h2: 'Heading1', h3: 'Heading2', h4: 'Heading3', text: '', caption: 'Caption', ref: '' } };
  const eguBody = code => [
    ['h1', 'MStitle', 'Title of the manuscript'],
    ['p.authors', 'Authors', 'Angie A. Smith¹, B. Bradley Miller¹, Carl Carter²'],
    ['p.affil', 'Affiliation', '¹Department example, University example, city, postal code, country'], ['p.affil', 'Affiliation', '²Laboratory example, city, postal code, country'],
    ['p.affil', 'Correspondence', 'Angie A. Smith (angie@email.com)', 'Correspondence to:'],
    ['p', '', 'Understandable to the general reader, without references.', 'Abstract.'],
    ['h2', 'Heading1', '', 'Introduction'], ['p', '', 'Text'], ['h2', 'Heading1', '', 'Data and methods'], ['p', '', 'Text'], ['h2', 'Heading1', '', 'Results'], ['p', '', 'Text'], ['h2', 'Heading1', '', 'Discussion'], ['p', '', 'Text'], ['h2', 'Heading1', '', 'Conclusions'], ['p', '', 'Text'],
    ['h2.plain', 'Heading1', '', 'Code and data availability'], ['p', '', code ? 'Required. Give the DOI of the exact version of the model, and where the data are.' : 'How the underlying research data can be accessed, with a DOI.'],
    ['h2.plain', 'Heading1', '', 'Author contributions'], ['p', '', 'AA and BB designed the experiments and CC carried them out.'],
    ['h2.plain', 'Heading1', '', 'Competing interests'], ['p', '', 'The authors declare that they have no conflict of interest.'],
    ['h2.plain', 'Heading1', '', 'Acknowledgements'], ['p', '', 'People and institutions.'],
    ['h2.plain', 'Heading1', '', 'Financial support'], ['p', '', 'Funds and grant numbers.'],
    ['h2.plain', 'Heading1', '', 'References'], ['refs'],
  ];
  // ---- Science. The styles are those of the template of December 2025.
  const sci = { family: 'Science', file: 'science', page: 'letter', font: 'Times New Roman', size: 12, spacing: 1, lines: true, numbered: false, tex: 'article', cite: 'italic',
    map: { h1: 'Head', h2: 'Refhead', h3: 'Refhead', h4: 'Refhead', text: 'Paragraph', caption: 'Legend', ref: 'Referencesandnotes' } };
  const sciBody = (abstract, main) => [
    ['h1', 'Head', 'Title, without jargon and abbreviations'],
    ['p.authors', 'Authors', 'Author A. Name¹*†, Author B. Name¹†, C. Author²', 'Authors:'],
    ['p.affil', 'Paragraph', '', 'Affiliations:'],
    ['p.affil', 'Paragraph', '¹Department of Interesting Field, Example University; City, Postal Code, Country.'], ['p.affil', 'Paragraph', '²Each affiliation is a paragraph of its own.'],
    ['p.affil', 'Paragraph', 'anyone@example.org', '*Corresponding author. Email:'],
    ['p', 'AbstractSummary', abstract, 'Abstract:'],
    ...main,
    ['h2.plain', 'Refhead', '', 'References and Notes'], ['refs'],
    ['p', 'Acknowledgement', 'People who helped.', 'Acknowledgments:'],
    ['p', 'Acknowledgement', 'Funders, grant numbers and the initials of the authors who received them.', 'Funding:'],
    ['p', 'Acknowledgement', 'Conceptualization, Methodology, Investigation, Writing, each with initials.', 'Author contributions:'],
    ['p', 'Acknowledgement', 'Authors declare that they have no competing interests, or name them.', 'Competing interests:'],
    ['p', 'Acknowledgement', 'Where all of it can be found, with DOIs.', 'Data, code, and materials availability:'],
    ['h2.plain', 'SOMHead', '', 'Supplementary Materials'], ['p', 'SOMContent', 'Materials and Methods, Figs. S1 to S#, Tables S1 to S#, References (##–##)'],
  ];
  const mid = b => `<w:pPr><w:jc w:val="center"/></w:pPr>`;
  const NATURE = 'https://www.nature.com/nature/for-authors/formatting-guide', AGU = 'https://www.agu.org/publications/authors/journals/text-graphics-requirements', EGU = 'https://publications.copernicus.org/for_authors/manuscript_preparation.html';
  const basic = { family: 'Basic', page: 'a4', font: 'Times New Roman', size: 12, spacing: 1.15, lines: false, numbered: false, cite: 'author', csl: ['apa', 'american-geophysical-union'], tex: 'article', limits: [], body: [] };
  // parts: [tag, hint, text that is there already]
  return [
    { ...basic, id: 'word', name: 'Word document', about: 'A plain page', parts: [['h1', 'Title'], ['p', 'Text']] },
    { ...basic, id: 'cover', name: 'Cover letter', about: 'To the editor of a journal', parts: [['p', 'Date'], ['p', 'Name of the editor and the journal'], ['p', '', 'Dear Editor,'], ['p', 'We submit our manuscript “Title” for consideration as an Article in Journal.'], ['p', 'What was not known, and what you found, in two or three sentences.'], ['p', 'Why the readers of this journal will care.'], ['p', '', 'This manuscript is not under consideration elsewhere. All authors have approved the submission.'], ['p', '', 'Sincerely,'], ['p', 'Your name, on behalf of all authors']] },
    { ...basic, id: 'reply', name: 'Response to reviewers', about: 'Comment, response, change', parts: [['h1', 'Response to reviewers: title of the manuscript'], ['p', 'Thank the editor and the reviewers, and say in short what changed.'], ...[1, 2].flatMap(n => [['h2', '', `Reviewer ${n}`], ['h3', '', 'Comment 1'], ['p', 'Paste the comment here.'], ['h3', '', 'Response'], ['p', 'Your answer.'], ['h3', '', 'Change in the manuscript'], ['p', 'The new text, with its line numbers.']])] },
    { ...nature, id: 'nature', name: 'Nature', source: NATURE, note: 'Follows Nature’s formatting guide', limits: [['title', 75, 'characters'], ['Summary', 200, 'words'], ['main', 4300, 'words'], ['refs', 50, 'references']],
      rows: [...people, ['p.lead/Summary', '', 'One bold paragraph of up to 200 words, with references, for readers outside the field. It has no heading.'], ['p/Main text', '', 'About 2,500 words for 6 pages, 4,300 words for 8 pages. Subheadings of up to 40 characters.'], ['h2', '', '', 'Subheading'], ['p', '', 'Text'], ...natureEnd] },
    { ...nature, id: 'ncomms', name: 'Nature Communications', source: 'https://www.nature.com/ncomms/submit/article', note: 'Follows the journal’s rules', limits: [['title', 15, 'words'], ['Abstract', 200, 'words'], ['main', 5000, 'words'], ['figures', 10, 'figures and tables']],
      rows: [...people, ['h2.plain', '', '', 'Abstract'], ['p', '', 'Up to 200 words, without references.'], ['h2', '', '', 'Introduction'], ['p', '', 'Text'], ['h2', '', '', 'Results'], ['p', '', 'Divided by topical subheadings.'], ['h2', '', '', 'Discussion'], ['p', '', 'Short, without subheadings.'], ...natureEnd.slice(6, 12), ...natureEnd.slice(0, 2), ...natureEnd.slice(12, 20), ...natureEnd.slice(2, 6)] },
    { ...nature, id: 'ngeo', name: 'Nature Geoscience', source: 'https://www.nature.com/ngeo/content', note: 'Follows the journal’s rules', limits: [['title', 90, 'characters'], ['Abstract', 200, 'words'], ['main', 3000, 'words']], rows: research(200, 3000) },
    { ...nature, id: 'nclimate', name: 'Nature Climate Change', source: 'https://www.nature.com/nclimate/content', note: 'Follows the journal’s rules', limits: [['Abstract', 150, 'words'], ['main', 3000, 'words'], ['Methods', 3000, 'words']], rows: research(150, 3000) },
    { ...nature, id: 'natwater', name: 'Nature Water', source: 'https://www.nature.com/natwater/content', note: 'Follows the journal’s rules', limits: [['Abstract', 150, 'words'], ['main', 4000, 'words']], rows: research(150, 4000) },
    { ...sci, id: 'science', name: 'Science', source: 'https://www.science.org/content/page/instructions-preparing-initial-manuscript', csl: ['science', 'nature'], note: 'The journal’s own Word template',
      limits: [['title', 96, 'characters'], ['Abstract', 125, 'words'], ['main', 3000, 'words'], ['refs', 50, 'references'], ['figures', 5, 'figures and tables']],
      rows: sciBody('One paragraph of 100 to 125 words: background, objective, results, conclusion.', [['p', 'Teaser', 'A short introduction, then the results.', 'Main Text:'], ['h2', 'Refhead', '', 'Subheading'], ['p', 'Paragraph', 'Text']]) },
    { ...sci, id: 'sciadv', name: 'Science Advances', source: 'https://www.science.org/content/page/science-advances-information-authors', csl: ['science-advances', 'science', 'nature'], note: 'On the Word template of Science',
      limits: [['title', 135, 'characters'], ['Abstract', 150, 'words'], ['all', 15000, 'words'], ['refs', 80, 'references'], ['figures', 10, 'figures and tables']],
      rows: sciBody('One paragraph of up to 150 words, without citations.', ['Introduction', 'Results', 'Discussion', 'Materials and Methods'].flatMap(h => [['h2', 'Refhead', '', h], ['p', 'Paragraph', 'Text']])) },
    { ...sci, id: 'science-supp', supp: true, file: 'science-supp', lines: true, name: 'Science: Supplement', source: 'https://www.science.org/content/page/instructions-preparing-initial-manuscript', csl: ['science', 'nature'], note: 'The journal’s own Word template', limits: [],
      map: { h1: '', h2: 'SMHeading', h3: 'SMSubheading', h4: 'SMSubheading', text: 'SMText', caption: 'SMcaption', ref: 'SMcaption' },
      rows: [['p', mid(), '', 'Supplementary Materials for'], ['h1', mid(), 'Title of the paper'], ['p.authors', mid(), 'Full author list'], ['p.affil', mid(), 'name@example.org', 'Corresponding author:'], ['p', '', 'Materials and Methods, Supplementary Text, Figs. S1 to S#, Tables S1 to S#, References', 'The PDF file includes:'], ['p', '', 'Movies S1 to S#, Data S1 to S#', 'Other Supplementary Materials for this manuscript include the following:'], ['break'],
        ['h2.plain', 'SMHeading', '', 'Materials and Methods'], ['h3', 'SMSubheading', '', 'Subhead'], ['p', 'SMText', 'Text'], ['h2.plain', 'SMHeading', '', 'Supplementary Text'], ['h3', 'SMSubheading', '', 'Subhead'], ['p', 'SMText', 'Text'], ['break'], ['p', 'SMcaption', 'Put figures and tables here, each on a page of its own.']] },
    { ...agu, id: 'grl', name: 'Geophysical Research Letters', source: AGU, note: 'The journal’s own Word template', limits: [['points', 140, 'characters'], ['Abstract', 150, 'words'], ['units', 12, 'publication units']], rows: aguBody(150, 'Required. For readers outside the field, up to 200 words.') },
    { ...agu, id: 'agu', name: 'AGU: JGR, WRR and others', source: AGU, note: 'The journal’s own Word template', limits: [['points', 140, 'characters'], ['Abstract', 250, 'words'], ['units', 25, 'publication units']], rows: aguBody(250, 'Required by most AGU journals. For readers outside the field, up to 200 words.') },
    { ...agu, id: 'agu-supp', supp: true, file: 'agu-supp', numbered: false, name: 'AGU: Supporting Information', source: AGU, note: 'The journal’s own Word template', limits: [],
      map: { h1: '', h2: 'SMHeading', h3: 'SMHeading', h4: 'SMHeading', text: 'SMText', caption: 'SMcaption', ref: 'SMcaption' },
      rows: [['p', mid(), 'Journal name'], ['p', mid(), '', 'Supporting Information for'], ['h1', mid(), 'Title of the article, exactly as in the article'], ['p.authors', mid(), 'Author list, exactly as in the article'], ['p.affil', mid(), 'Institutional affiliations'], ['p', '', 'Text S1 to Sx, Figures S1 to Sx, Tables S1 to Sx', 'Contents of this file:'], ['p', '', 'Captions for Datasets S1 to Sx, Captions for Movies S1 to Sx', 'Additional Supporting Information (Files uploaded separately):'],
        ['h2.plain', 'SMHeading', '', 'Introduction'], ['p', 'SMText', 'A brief overview of the supporting information.'], ['h2.plain', 'SMHeading', '', 'Text S1.'], ['p', 'SMText', 'Text'], ['p', 'SMcaption', 'Put figures and tables here, each above its caption.']] },
    { ...egu, id: 'egu', name: 'EGU: HESS, TC, BG, ACP and others', source: EGU, note: 'The Word template of Copernicus', limits: [], rows: eguBody(false) },
    { ...egu, id: 'gmd', name: 'EGU: Geoscientific Model Development', source: EGU, note: 'The Word template of Copernicus', limits: [], rows: eguBody(true) },
    { family: 'Basic', id: 'plain', name: 'Paper with sections', about: 'Abstract to references', page: 'a4', font: 'Times New Roman', size: 12, spacing: 1.5, lines: true, numbered: true, cite: 'author', csl: ['apa', 'american-geophysical-union'], tex: 'article', limits: [],
      body: [[1, 'Abstract', ''], [1, 'Introduction', ''], [1, 'Methods', ''], [1, 'Results', ''], [1, 'Discussion', ''], [1, 'References', '', 'refs']] },
  ];
})();
if (typeof module !== 'undefined') module.exports = TEMPLATES;
