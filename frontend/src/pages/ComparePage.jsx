import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Columns3 } from 'lucide-react';
import { comparePapers, listPapers } from '../api.js';
import { isBusy, send, stop, useThread } from '../chatStore.js';
import { CitedText } from '../components/Citation.jsx';
import ChatThread from '../components/ChatThread.jsx';
import Composer from '../components/Composer.jsx';
import DotArt from '../components/DotArt.jsx';
import { formatDate } from '../components/PaperGrid.jsx';
import { Empty, ErrorMessage, Loading } from '../components/States.jsx';

const SIDES = [
  { key: 'a', label: 'Paper A' },
  { key: 'b', label: 'Paper B' },
];

export default function ComparePage() {
  const [params, setParams] = useSearchParams();
  const [papers, setPapers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [result, setResult] = useState({ key: '', status: 'idle' });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [mine, global] = await Promise.all([listPapers('user'), listPapers('global')]);
      const seen = new Set();
      setPapers(
        [...(mine || []), ...(global || [])].filter((p) => {
          if (p.status !== 'ready' || seen.has(p.paper_id)) return false;
          seen.add(p.paper_id);
          return true;
        }),
      );
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const byId = useMemo(() => new Map(papers.map((p) => [p.paper_id, p])), [papers]);
  const raw = { a: params.get('a') || '', b: params.get('b') || '' };
  const chosen = { a: byId.get(raw.a) || null, b: byId.get(raw.b) || null };
  const linkProblem = !loading && ((raw.a && !chosen.a) || (raw.b && !chosen.b));
  const pairKey = chosen.a && chosen.b && chosen.a !== chosen.b ? `${raw.a}|${raw.b}` : '';
  const current = result.key === pairKey && pairKey ? result : { status: 'idle' };

  function choose(side, id) {
    const next = new URLSearchParams(params);
    if (id) next.set(side, id);
    else next.delete(side);
    setParams(next, { replace: true });
  }

  async function runCompare() {
    if (!pairKey || current.status === 'loading') return;
    const key = pairKey;
    setResult({ key, status: 'loading' });
    try {
      const data = await comparePapers([raw.a, raw.b]);
      setResult((prev) => (prev.key === key ? { key, status: 'done', data } : prev));
    } catch (err) {
      setResult((prev) => (prev.key === key ? { key, status: 'error', error: err.message } : prev));
    }
  }

  return (
    <div className="page">
      <h1 className="page-heading">
        Compare two papers. <span>Side by side, with sources.</span>
      </h1>

      {loading && <Loading>Loading papers...</Loading>}
      {!loading && loadError && <ErrorMessage onRetry={load}>Could not load papers: {loadError}</ErrorMessage>}
      {!loading && !loadError && papers.length < 2 && (
        <Empty>
          <p>
            You need at least two ready papers to compare. <Link to="/library">Go to the library</Link>
          </p>
        </Empty>
      )}

      {!loading && !loadError && papers.length >= 2 && (
        <>
          {linkProblem && (
            <p className="notice">A paper from the link is not ready or no longer exists. Choose another one.</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runCompare();
            }}
          >
            <div className="pair frame">
              {SIDES.map(({ key, label }) => {
                const other = key === 'a' ? raw.b : raw.a;
                const paper = chosen[key];
                return (
                  <div className="pair-side" key={key}>
                    <label htmlFor={`paper-${key}`} className="pair-label">
                      {label}
                    </label>
                    <select id={`paper-${key}`} value={paper ? raw[key] : ''} onChange={(e) => choose(key, e.target.value)}>
                      <option value="">Choose a ready paper</option>
                      {papers.map((p) => (
                        <option key={p.paper_id} value={p.paper_id} disabled={p.paper_id === other}>
                          {p.title || 'Untitled paper'}
                        </option>
                      ))}
                    </select>
                    {paper ? (
                      <div className="pair-paper">
                        <h2 className="pair-title">{paper.title || 'Untitled paper'}</h2>
                        <p className="small muted">
                          {paper.scope === 'global' ? 'Global paper' : 'My paper'} · Added {formatDate(paper.created_at)}
                        </p>
                      </div>
                    ) : (
                      <p className="small muted pair-paper">No paper chosen yet.</p>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="actions">
              <button type="submit" className="btn btn-primary" disabled={!pairKey || current.status === 'loading'}>
                <Columns3 aria-hidden="true" />
                {current.status === 'loading' ? 'Comparing...' : 'Compare'}
              </button>
              {!pairKey && <span className="hint">Choose two different ready papers.</span>}
            </div>
          </form>

          {current.status === 'idle' && (
            <Empty>
              <div className="empty-art">
                <DotArt name="retrieve" />
                <p>The comparison table and the differences between the two papers will appear here.</p>
              </div>
            </Empty>
          )}
          {current.status === 'loading' && <Loading>Comparing the papers...</Loading>}
          {current.status === 'error' && (
            <ErrorMessage onRetry={runCompare}>Could not compare the papers: {current.error}</ErrorMessage>
          )}
          {current.status === 'done' && (
            <>
              <CompareResult data={current.data} />
              <PairQuestions key={pairKey} paperIds={[raw.a, raw.b]} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function CompareResult({ data }) {
  const columns = Array.isArray(data?.papers) ? data.papers.slice(0, 2) : [];
  const rows = Array.isArray(data?.rows) ? data.rows : [];

  if (columns.length < 2 || rows.length === 0) {
    return (
      <Empty>
        <p>The comparison came back empty.</p>
      </Empty>
    );
  }

  return (
    <section className="result" aria-labelledby="compare-result">
      <h2 id="compare-result" className="section-heading">
        Comparison
      </h2>
      <div className="frame">
        <div className="table-scroll" role="region" aria-label="Comparison table" tabIndex={0}>
          <table className="compare-table">
            <thead>
              <tr>
                <th scope="col">Aspect</th>
                {columns.map((p, i) => (
                  <th scope="col" key={p.paper_id}>
                    <span className="col-label">{SIDES[i].label}</span>
                    {p.title || 'Untitled paper'}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.aspect}>
                  <th scope="row">{row.aspect}</th>
                  {columns.map((p) => {
                    const cell = (row.cells || []).find((c) => c.paper_id === p.paper_id);
                    return (
                      <td key={p.paper_id}>
                        <CitedText text={cell?.text || 'Not reported.'} citations={cell?.citations} group="compare" />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="findings frame">
        <FindingList title="Similarities" items={data.similarities} />
        <FindingList title="Differences" items={data.differences} />
        <FindingList title="Trade-offs" items={data.tradeoffs} />
      </div>
    </section>
  );
}

function FindingList({ title, items }) {
  const list = Array.isArray(items) ? items : [];
  return (
    <div className="finding">
      <h3>{title}</h3>
      {list.length === 0 ? (
        <p className="muted">None found.</p>
      ) : (
        <ul>
          {list.map((item, index) => (
            <li key={index}>
              <CitedText text={item.text} citations={item.citations} group="compare" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// "Ask about these two papers": the same chat parts as the main chat, searching
// only the two papers. Kept for this visit only, one chat per pair.
function PairQuestions({ paperIds }) {
  const threadId = `pair:${paperIds.join('|')}`;
  const thread = useThread(threadId);
  const last = thread?.messages.at(-1);
  return (
    <section className="pair-ask" aria-labelledby="pair-ask-title">
      <h2 id="pair-ask-title" className="section-heading">
        Ask about these two papers. <span>Only Paper A and Paper B are searched.</span>
      </h2>
      {thread && <ChatThread key={threadId} thread={thread} headingLevel={3} />}
      <div className="composer-dock">
        <Composer
          busy={isBusy(thread)}
          onSend={(question) => send({ threadId, question, paperIds, persist: false })}
          onStop={() => last && stop(threadId, last.id)}
          placeholder="Ask about Paper A and Paper B"
        />
      </div>
    </section>
  );
}
