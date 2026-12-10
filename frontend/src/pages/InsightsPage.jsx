import { useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { generateInsights } from '../api.js';
import { CitedText, SourceCards } from '../components/Citation.jsx';
import DotArt from '../components/DotArt.jsx';
import Markdown from '../components/Markdown.jsx';
import { Empty, ErrorMessage, Loading } from '../components/States.jsx';

const GROUP = 'insights';

export default function InsightsPage() {
  const [result, setResult] = useState({ status: 'idle' }); // idle | loading | done | error

  async function run() {
    if (result.status === 'loading') return;
    setResult({ status: 'loading' });
    try {
      const data = await generateInsights();
      setResult({ status: 'done', data });
    } catch (err) {
      setResult({ status: 'error', error: err.message });
    }
  }

  return (
    <div className="page">
      <h1 className="page-heading">
        Insights. <span>What your papers say together.</span>
      </h1>

      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={run} disabled={result.status === 'loading'}>
          <Lightbulb aria-hidden="true" />
          {result.status === 'loading' ? 'Generating...' : result.status === 'done' ? 'Generate again' : 'Generate insights'}
        </button>
      </div>

      {result.status === 'idle' && (
        <Empty>
          <div className="empty-art">
            <DotArt name="generate" />
            <p>No insights yet. Generate a summary of all ready papers and a list of possible research gaps.</p>
          </div>
        </Empty>
      )}
      {result.status === 'loading' && <Loading>Reading the papers...</Loading>}
      {result.status === 'error' && <ErrorMessage onRetry={run}>Could not generate insights: {result.error}</ErrorMessage>}
      {result.status === 'done' && <InsightsResult data={result.data} />}
    </div>
  );
}

function InsightsResult({ data }) {
  const summary = typeof data?.summary === 'string' ? data.summary : '';
  const gaps = Array.isArray(data?.gaps) ? data.gaps : [];

  if (!summary && gaps.length === 0) {
    return (
      <Empty>
        <p>There are no ready papers to summarise yet.</p>
      </Empty>
    );
  }

  return (
    <div className="insights">
      <section className="frame insight-block" aria-labelledby="summary-title">
        <h2 id="summary-title" className="section-heading">
          Literature summary
        </h2>
        {summary ? (
          <Markdown citations={data.citations} group={GROUP}>
            {summary}
          </Markdown>
        ) : (
          <p className="muted">No summary was returned.</p>
        )}
        <SourceCards citations={data.citations} group={GROUP} />
      </section>

      <section className="frame insight-block" aria-labelledby="gaps-title">
        <div className="gaps-head">
          <h2 id="gaps-title" className="section-heading">
            Research gaps
          </h2>
          <p className="tag">AI-generated suggestions, not findings from the papers.</p>
        </div>
        {gaps.length === 0 ? (
          <p className="muted">No research gaps were suggested.</p>
        ) : (
          <ol className="gap-list">
            {gaps.map((gap, index) => (
              <li key={index}>
                <h3>{gap.idea}</h3>
                <p>
                  <span className="gap-label">Evidence: </span>
                  <CitedText text={gap.reason || ''} citations={gap.citations} group={GROUP} />
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
