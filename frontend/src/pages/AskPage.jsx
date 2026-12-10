import { useAskThread } from '../useAskThread.js';
import AskBox from '../components/AskBox.jsx';
import AnswerList from '../components/AnswerPanel.jsx';

const EXAMPLE_QUESTIONS = [
  'What method does the hybrid retrieval paper propose?',
  'What does Figure 2 in the citation accuracy paper show?',
  'Which datasets are used for evaluation?',
];

export default function AskPage() {
  const thread = useAskThread();

  if (thread.items.length === 0) {
    return (
      <div className="page ask-page">
        <section className="hero" aria-labelledby="ask-title">
          <div className="hero-grid" aria-hidden="true" />
          <div className="hero-arc" aria-hidden="true" />
          <div className="hero-content">
            <h1 id="ask-title" className="display">
              Ask your papers.
              <br />
              <span>Get answers with proof.</span>
            </h1>
            <AskBox onAsk={thread.ask} busy={thread.busy} />
            <div className="examples">
              <p className="small muted">Try one of these</p>
              <ul>
                {EXAMPLE_QUESTIONS.map((q) => (
                  <li key={q}>
                    <button type="button" className="example" onClick={() => thread.ask(q)}>
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page ask-page">
      <h1 className="page-heading">
        Ask your papers. <span>Get answers with proof.</span>
      </h1>
      <AnswerList thread={thread} groupPrefix="ask" />
      <div className="ask-dock">
        <AskBox onAsk={thread.ask} busy={thread.busy} autoFocus />
      </div>
    </div>
  );
}
