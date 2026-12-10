// Sample data used when VITE_USE_MOCK=true. Same shapes as the real API.
//
// Chat (answers arrive as step events with short delays, like /api/ask/stream):
//   "What method does the hybrid retrieval paper propose?"  -> answer with citations
//   "What does Figure 2 in the citation accuracy paper show?" -> answer citing a figure
//   "What does the table extraction survey find?"           -> slow answer (about 25 s)
//   "Which datasets are used for evaluation?"               -> not enough evidence
//   any question with the word "error" or "crash"           -> error event
//   a follow-up naming an aspect ("What datasets does it use?") -> answered for the
//     paper named in an earlier question of the same chat (uses `history`)
// With chosen papers (Papers button, or "Ask about these two papers" on Compare):
//   mention an aspect such as datasets, metrics or limitations, and the answer
//   quotes that aspect from each chosen paper.
// Library: upload a PDF whose name contains "reject" or "fail" to see those outcomes.

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const copy = (value) => JSON.parse(JSON.stringify(value));

const PROCESSING_STEPS = ['checking', 'parsing', 'indexing', 'writing_wiki'];
const ASPECTS = ['Objective', 'Method', 'Architecture', 'Datasets', 'Metrics', 'Results', 'Limitations'];

const HYBRID = 'Hybrid Sparse and Dense Retrieval for Long Scientific Documents';
const CITATION = 'Measuring Citation Accuracy in Question Answering Systems';
const TABLES = 'A Survey of Table Extraction from PDF Papers';

const papers = [
  { paper_id: 'p-user-1', title: HYBRID, scope: 'user', status: 'ready', error: null, created_at: '2026-11-28T09:14:00Z' },
  {
    paper_id: 'p-user-2',
    title: 'holiday-photos.pdf',
    scope: 'user',
    status: 'rejected',
    error: 'This file does not look like a research paper.',
    created_at: '2026-12-02T16:40:00Z',
  },
  { paper_id: 'p-global-1', title: CITATION, scope: 'global', status: 'ready', error: null, created_at: '2026-10-15T11:05:00Z' },
  { paper_id: 'p-global-2', title: TABLES, scope: 'global', status: 'ready', error: null, created_at: '2026-11-03T08:30:00Z' },
];

// paper_id -> { step, outcome } for papers uploaded during this session
const progress = {};

// Uses only the app's palette.
const FIGURE_SVG = `<svg xmlns='http://www.w3.org/2000/svg' width='480' height='280' viewBox='0 0 480 280'>
<rect width='480' height='280' fill='#ffffff'/>
<line x1='60' y1='230' x2='450' y2='230' stroke='#a5a5a2'/>
<line x1='60' y1='30' x2='60' y2='230' stroke='#a5a5a2'/>
<polyline fill='none' stroke='#ee6a35' stroke-width='3' points='80,60 160,78 240,112 320,150 400,188 440,204'/>
<text x='255' y='262' fill='#111113' font-family='sans-serif' font-size='14' text-anchor='middle'>Answer length (sentences)</text>
<text x='24' y='130' fill='#111113' font-family='sans-serif' font-size='14' text-anchor='middle' transform='rotate(-90 24 130)'>Citation accuracy (%)</text>
</svg>`;

const sources = {
  'c-101': {
    chunk_id: 'c-101',
    paper_title: HYBRID,
    page: 2,
    section: '1 Introduction',
    type: 'text',
    label: 'Section 1',
    caption: null,
    content:
      'We propose a hybrid retriever that combines BM25 scores with dense passage embeddings. ' +
      'Each paper is split into overlapping passages of 300 tokens, and the two scores are merged ' +
      'with a learned weight per query.',
    image_url: null,
  },
  'c-214': {
    chunk_id: 'c-214',
    paper_title: HYBRID,
    page: 6,
    section: '5 Results',
    type: 'table',
    label: 'Table 3',
    caption: 'Table 3: Recall@10 on the long-document benchmark.',
    content:
      'Method | Recall@10\nBM25 | 55.4\nDense only | 61.2\nHybrid (ours) | 68.9\n\n' +
      'The improvement is smallest for papers shorter than 10 pages.',
    image_url: null,
  },
  'c-fig-2': {
    chunk_id: 'c-fig-2',
    paper_title: CITATION,
    page: 5,
    section: '4 Analysis',
    type: 'figure',
    label: 'Figure 2',
    caption: 'Figure 2: Citation accuracy falls as answers get longer.',
    content:
      'Figure 2 plots citation accuracy against answer length. Accuracy is 86% for one-sentence ' +
      'answers and drops to 58% for answers of six sentences or more.',
    image_url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(FIGURE_SVG),
  },
  'c-305': {
    chunk_id: 'c-305',
    paper_title: CITATION,
    page: 6,
    section: '5 Discussion',
    type: 'text',
    label: 'Section 5',
    caption: null,
    content:
      'Longer answers combine more claims, and each extra claim is another chance to attach the ' +
      'wrong source. We recommend citing each sentence separately.',
    image_url: null,
  },
};

// What each sample paper says about each comparison aspect: [text, page, section, chunk_id?]
const FACTS = {
  'p-user-1': {
    Objective: ['Improve retrieval of relevant passages in long scientific papers.', 1, 'Abstract'],
    Method: ['Combines BM25 keyword scores with dense passage embeddings, merged with a learned per-query weight.', 2, '1 Introduction', 'c-101'],
    Architecture: ['A two-tower dense encoder and a BM25 index; a small weighting network merges their scores.', 3, '3 Model'],
    Datasets: ['A long-document benchmark of 4,200 papers with 12,000 expert-written questions.', 4, '4 Experimental setup'],
    Metrics: ['Recall@10 and mean reciprocal rank (MRR).', 4, '4 Experimental setup'],
    Results: ['Recall@10 rises from 61.2 (dense only) to 68.9.', 6, '5 Results', 'c-214'],
    Limitations: ['Smaller gains for papers under 10 pages; tested on English papers only.', 7, '6 Limitations'],
  },
  'p-global-1': {
    Objective: ['Measure how often question answering systems attach the correct source to each claim.', 1, 'Abstract'],
    Method: ['Annotators check every cited sentence against the passage it cites.', 3, '3 Annotation'],
    Architecture: ['Evaluates three existing retrieval-augmented QA systems; no new model is proposed.', 3, '3 Annotation'],
    Datasets: ['1,500 questions over 300 open-access papers.', 4, '3.2 Data'],
    Metrics: ['Citation accuracy and claim coverage.', 4, '3.3 Metrics'],
    Results: ['Citation accuracy falls from 86% for one-sentence answers to 58% for six sentences or more.', 5, '4 Analysis', 'c-fig-2'],
    Limitations: ['Annotation is costly, and only three systems were tested.', 7, '6 Limitations'],
  },
  'p-global-2': {
    Objective: ['Review methods that extract tables from PDF research papers.', 1, 'Abstract'],
    Method: ['A systematic review of 64 papers published between 2015 and 2025.', 2, '2 Review method'],
    Architecture: ['Groups systems into rule-based, image-based and hybrid pipelines.', 3, '3 Taxonomy'],
    Datasets: ['Compares reported results on PubTabNet and two smaller table datasets.', 5, '4 Benchmarks'],
    Metrics: ['Cell-level F1 and table structure accuracy (TEDS).', 5, '4 Benchmarks'],
    Results: ['Hybrid pipelines score highest, but no method handles merged cells reliably.', 8, '5 Findings'],
    Limitations: ['Results are taken from the reviewed papers and were not re-run.', 9, '6 Threats to validity'],
  },
};

const TITLES = { 'p-user-1': HYBRID, 'p-global-1': CITATION, 'p-global-2': TABLES };

function factChunkId(paperId, aspect) {
  return FACTS[paperId][aspect][3] || `c-${paperId}-${aspect.toLowerCase()}`;
}

// Register a source for every fact that does not already have one.
for (const [paperId, facts] of Object.entries(FACTS)) {
  for (const [aspect, [text, page, section]] of Object.entries(facts)) {
    const chunkId = factChunkId(paperId, aspect);
    if (sources[chunkId]) continue;
    sources[chunkId] = {
      chunk_id: chunkId,
      paper_title: TITLES[paperId],
      page,
      section,
      type: 'text',
      label: section.replace(/^(\d+(\.\d+)?) .*/, 'Section $1'),
      caption: null,
      content: text,
      image_url: null,
    };
  }
}

// Gives each chunk one citation number within a single response.
function makeCiter() {
  const numbers = new Map();
  return (chunkId) => {
    if (!numbers.has(chunkId)) numbers.set(chunkId, numbers.size + 1);
    const s = sources[chunkId];
    return { number: numbers.get(chunkId), chunk_id: chunkId, paper_title: s.paper_title, page: s.page, label: s.label };
  };
}

const ANSWERS = {
  normal: {
    answer:
      'The paper proposes a **hybrid retriever** that combines BM25 keyword scores with dense ' +
      'passage embeddings [1].\n\n' +
      'On the long-document benchmark it raises Recall@10 from 61.2 (dense only) to 68.9 [2]. ' +
      'The gain is smallest for papers shorter than 10 pages [2].',
    enough_evidence: true,
    chunks: ['c-101', 'c-214'],
  },
  figure: {
    answer:
      'Figure 2 shows that citation accuracy falls as answers get longer: from 86% for ' +
      'one-sentence answers to 58% for six sentences or more [1]. The authors explain that each ' +
      'extra claim is another chance to attach the wrong source [2].',
    enough_evidence: true,
    chunks: ['c-fig-2', 'c-305'],
  },
  noEvidence: {
    answer: 'I could not find anything about this in your papers or the global papers.',
    enough_evidence: false,
    chunks: [],
  },
};

// Statements for the comparison; each is shown only if all its papers are selected.
const A = 'p-user-1';
const B = 'p-global-1';
const C = 'p-global-2';
const STATEMENTS = {
  similarities: [
    { papers: [A, B], text: 'Both study question answering over scientific papers, where finding the right evidence is the core problem.', cites: [[A, 'Objective'], [B, 'Objective']] },
    { papers: [A, C], text: 'Both are evaluated on benchmarks built from real research papers.', cites: [[A, 'Datasets'], [C, 'Datasets']] },
    { papers: [B, C], text: 'Both depend on human-checked labels to judge quality.', cites: [[B, 'Method'], [C, 'Metrics']] },
  ],
  differences: [
    { papers: [A, B], text: 'The hybrid retrieval paper proposes a new retriever, while the citation accuracy study evaluates existing systems without a new model.', cites: [[A, 'Architecture'], [B, 'Architecture']] },
    { papers: [A, C], text: 'The hybrid retrieval paper runs new experiments, while the table extraction survey collects results reported by other papers.', cites: [[A, 'Results'], [C, 'Limitations']] },
    { papers: [B, C], text: 'The citation accuracy study scores generated answers, while the survey scores extracted table structure.', cites: [[B, 'Metrics'], [C, 'Metrics']] },
  ],
  tradeoffs: [
    { papers: [A], text: 'The hybrid retriever gains recall at the cost of maintaining two indexes.', cites: [[A, 'Architecture'], [A, 'Results']] },
    { papers: [B], text: 'Longer answers cover more claims but cite their sources less accurately.', cites: [[B, 'Results']] },
    { papers: [C], text: 'Hybrid table pipelines are the most accurate but also the most complex to build.', cites: [[C, 'Architecture'], [C, 'Results']] },
  ],
};

export async function listPapers(scope) {
  await wait(500);
  return copy(papers.filter((p) => p.scope === scope));
}

export async function uploadPaper(file, scope) {
  await wait(800);
  const paperId = `p-${Date.now()}`;
  let outcome = 'ready';
  if (/reject/i.test(file.name)) outcome = 'rejected';
  else if (/fail/i.test(file.name)) outcome = 'failed';

  papers.unshift({
    paper_id: paperId,
    title: file.name,
    scope,
    status: 'checking',
    error: null,
    created_at: new Date().toISOString(),
  });
  progress[paperId] = { step: 0, outcome };
  return { paper_id: paperId, status: 'checking' };
}

export async function getPaperStatus(paperId) {
  await wait(300);
  const paper = papers.find((p) => p.paper_id === paperId);
  if (!paper) throw new Error('Paper not found.');

  const state = progress[paperId];
  if (state && !['ready', 'failed', 'rejected'].includes(paper.status)) {
    state.step += 1;
    if (state.outcome === 'rejected') {
      paper.status = 'rejected';
      paper.error = 'This file does not look like a research paper.';
    } else if (state.outcome === 'failed' && state.step >= 3) {
      paper.status = 'failed';
      paper.error = 'Could not read the text on page 3. The PDF may be a scanned image.';
    } else if (state.step < PROCESSING_STEPS.length) {
      paper.status = PROCESSING_STEPS[state.step];
    } else {
      paper.status = 'ready';
    }
  }
  return { paper_id: paper.paper_id, status: paper.status, error: paper.error };
}

const ASPECT_WORDS = [
  [/objective|goal|aim/, 'Objective'],
  [/method|approach|propos/, 'Method'],
  [/architect|model|design/, 'Architecture'],
  [/dataset|data/, 'Datasets'],
  [/metric|measur/, 'Metrics'],
  [/result|perform|score|finding/, 'Results'],
  [/limit|weak/, 'Limitations'],
];

const PAPER_WORDS = [
  [/hybrid|retriev|bm25/, A],
  [/citation|accura/, B],
  [/table|survey/, C],
];

function readyCount() {
  return papers.filter((p) => p.status === 'ready').length;
}

function aspectOf(q) {
  const found = ASPECT_WORDS.find(([re]) => re.test(q));
  return found ? found[1] : null;
}

function titleOf(paperId) {
  return TITLES[paperId] || papers.find((p) => p.paper_id === paperId)?.title || 'Untitled paper';
}

// A question about chosen papers: the matching aspect from each one.
function answerForPapers(q, paperIds) {
  const cite = makeCiter();
  const aspect = aspectOf(q) || 'Method';
  const citations = [];
  const lines = paperIds.map((id) => {
    if (!FACTS[id]) return `- **${titleOf(id)}**: nothing about this in the sample data.`;
    const c = cite(factChunkId(id, aspect));
    citations.push(c);
    return `- **${titleOf(id)}**: ${FACTS[id][aspect][0]} [${c.number}]`;
  });
  if (citations.length === 0) {
    return { answer: 'The chosen papers have no text about this in the sample data.', enough_evidence: false, citations: [] };
  }
  return { answer: `${aspect} of the chosen papers:\n\n${lines.join('\n')}`, enough_evidence: true, citations };
}

// A follow-up such as "What datasets does it use?": the paper comes from the history.
function answerFollowUp(aspect, paperId) {
  const c = makeCiter()(factChunkId(paperId, aspect));
  return { answer: `For *${TITLES[paperId]}*: ${FACTS[paperId][aspect][0]} [1]`, enough_evidence: true, citations: [c] };
}

function fromAnswer(pick) {
  const cite = makeCiter();
  return { answer: pick.answer, enough_evidence: pick.enough_evidence, citations: pick.chunks.map(cite) };
}

const STEP_NAMES = {
  thinking: 'Thinking',
  searching: 'Searched the papers',
  notes: 'Read related notes',
  comparing: 'Compared passages',
  writing: 'Wrote the answer',
  checking: 'Checked citations',
};

// Chooses the answer, or an error, and the steps [step, detail, ms] for one question.
function plan({ question, paper_ids: paperIds, history }) {
  const q = question.toLowerCase();
  const found = `${readyCount()} ready papers, 20 passages found`;

  if (Array.isArray(paperIds) && paperIds.length > 0) {
    const result = answerForPapers(q, paperIds);
    const n = result.citations.length;
    const rest = n
      ? [['writing', `Using only those ${n} passages`, 1200], ['checking', `${n} citations checked`, 600]]
      : [];
    return {
      result,
      steps: [
        ['thinking', null, 500],
        ['searching', `Only the ${paperIds.length} chosen papers`, 1200],
        ['comparing', n ? `Kept the best ${n}` : 'No passage was close enough', 900],
        ...rest,
      ],
    };
  }
  if (/\berror\b|crash/.test(q)) {
    return {
      error: 'The search service did not respond. Try again in a moment.',
      steps: [['thinking', null, 500], ['searching', null, 1500]],
    };
  }
  if (/table extraction|survey/.test(q)) {
    return {
      result: answerFollowUp('Results', C),
      steps: [
        ['thinking', null, 800],
        ['searching', found, 3000],
        ['notes', 'Read the wiki notes for 1 paper', 4000],
        ['comparing', 'Kept the best 1', 5000],
        ['writing', 'Using only that passage', 9000],
        ['checking', '1 citation checked', 3000],
      ],
    };
  }
  if (/figure|fig\.|chart|graph|plot/.test(q)) {
    return {
      result: fromAnswer(ANSWERS.figure),
      steps: [
        ['thinking', null, 500],
        ['searching', found, 1100],
        ['notes', 'Read the wiki notes for 1 paper', 900],
        ['comparing', 'Kept the best 2, including Figure 2', 1000],
        ['writing', 'Using only those 2 passages', 1500],
        ['checking', '2 citations checked', 700],
      ],
    };
  }
  const aspect = aspectOf(q);
  const earlier = Array.isArray(history) ? [...history].reverse() : [];
  const paperId = earlier
    .map((h) => PAPER_WORDS.find(([re]) => re.test(String(h.question).toLowerCase()))?.[1])
    .find(Boolean);
  if (aspect && paperId) {
    return {
      result: answerFollowUp(aspect, paperId),
      steps: [
        ['thinking', 'Read the last questions of this chat', 600],
        ['searching', `Only ${TITLES[paperId]}`, 1100],
        ['comparing', 'Kept the best 1', 800],
        ['writing', 'Using only that passage', 1100],
        ['checking', '1 citation checked', 500],
      ],
    };
  }
  if (/method|propos|retriev|result|recall|citation|accura/.test(q)) {
    return {
      result: fromAnswer(ANSWERS.normal),
      steps: [
        ['thinking', null, 500],
        ['searching', found, 1200],
        ['comparing', 'Kept the best 2', 1000],
        ['writing', 'Using only those 2 passages', 1400],
        ['checking', '2 citations checked', 600],
      ],
    };
  }
  return {
    result: fromAnswer(ANSWERS.noEvidence),
    steps: [
      ['thinking', null, 500],
      ['searching', `${readyCount()} ready papers, 4 passages found`, 1200],
      ['comparing', 'No passage was close enough to answer', 900],
    ],
  };
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException('The question was stopped.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, { once: true });
  });
}

// The same events as POST /api/ask/stream, passed to onStep one by one.
export async function askStream(body, { signal, onStep } = {}) {
  const { result, error, steps } = plan(body);
  await sleep(400, signal);
  for (const [step, detail, ms] of steps) {
    onStep?.({ step, detail });
    await sleep(ms, signal);
  }
  if (error) throw new Error(error);
  return { ...result, steps: steps.map(([step, detail]) => ({ name: STEP_NAMES[step], detail })) };
}

export async function getSource(chunkId) {
  await wait(400);
  const source = sources[chunkId];
  if (!source) throw new Error('Source not found.');
  return copy(source);
}

export async function comparePapers(paperIds) {
  await wait(1500);
  if (!Array.isArray(paperIds) || paperIds.length !== 2 || paperIds[0] === paperIds[1]) {
    throw new Error('Choose exactly two different papers to compare.');
  }
  const chosen = paperIds.map((id) => papers.find((p) => p.paper_id === id));
  if (chosen.some((p) => !p || p.status !== 'ready')) throw new Error('Only ready papers can be compared.');

  const cite = makeCiter();
  const rows = ASPECTS.map((aspect) => ({
    aspect,
    cells: paperIds.map((id) =>
      FACTS[id]
        ? { paper_id: id, text: FACTS[id][aspect][0], citations: [cite(factChunkId(id, aspect))] }
        : { paper_id: id, text: 'Not found in this paper.', citations: [] },
    ),
  }));
  const pickStatements = (list) =>
    list
      .filter((s) => s.papers.every((id) => paperIds.includes(id)))
      .map((s) => ({ text: s.text, citations: s.cites.map(([id, aspect]) => cite(factChunkId(id, aspect))) }));

  return {
    papers: chosen.map((p) => ({ paper_id: p.paper_id, title: p.title })),
    rows,
    similarities: pickStatements(STATEMENTS.similarities),
    differences: pickStatements(STATEMENTS.differences),
    tradeoffs: pickStatements(STATEMENTS.tradeoffs),
  };
}

export async function generateInsights() {
  await wait(1800);
  const cite = makeCiter();
  // Call order fixes the numbers used in the text below.
  const r1 = cite(factChunkId(A, 'Results')); // [1]
  const r2 = cite(factChunkId(B, 'Results')); // [2]
  const r3 = cite(factChunkId(C, 'Results')); // [3]
  const r4 = cite(factChunkId(B, 'Architecture')); // [4]
  const r5 = cite(factChunkId(A, 'Datasets')); // [5]
  const r6 = cite(factChunkId(A, 'Limitations')); // [6]

  return {
    summary:
      'The papers share one concern: finding and citing the right evidence in scientific documents. ' +
      'Combining keyword and dense retrieval improves Recall@10 on long papers [1], but citation ' +
      'accuracy drops as generated answers grow longer [2]. Tables remain hard to extract, ' +
      'especially when they contain merged cells [3].',
    citations: [r1, r2, r3],
    gaps: [
      {
        idea: 'Test whether hybrid retrieval also improves citation accuracy in long answers.',
        reason: 'Retrieval is measured only by recall [1], and citation accuracy is measured only on existing systems [4].',
        citations: [r1, r4],
      },
      {
        idea: 'Build a question benchmark whose answers sit inside tables.',
        reason: 'The retrieval benchmark uses text passages [5], and the survey finds merged cells are still unsolved [3].',
        citations: [r5, r3],
      },
      {
        idea: 'Evaluate the retrieval method on papers in other languages.',
        reason: 'The hybrid retrieval study tested English papers only [6].',
        citations: [r6],
      },
    ],
  };
}
