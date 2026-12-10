import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, NavLink, useParams } from 'react-router-dom';
import { Columns3, Search, X } from 'lucide-react';
import { FINAL_STATUSES, getPaperStatus, listPapers } from '../api.js';
import UploadForm from '../components/UploadForm.jsx';
import PaperGrid from '../components/PaperGrid.jsx';
import { Empty, ErrorMessage, Loading } from '../components/States.jsx';

const POLL_MS = 3000;
const MAX_SELECTED = 2;

// One page for both tabs: /library (my papers) and /library/global.
export default function LibraryPage() {
  const { tab } = useParams();
  const scope = tab === 'global' ? 'global' : 'user';
  const [papers, setPapers] = useState({ user: [], global: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState([]); // [{ paper_id, title }], kept across tabs

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [user, global] = await Promise.all([listPapers('user'), listPapers('global')]);
      setPapers({ user: Array.isArray(user) ? user : [], global: Array.isArray(global) ? global : [] });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Check papers that are still processing every 3 seconds; stop when none are.
  useEffect(() => {
    const pending = [...papers.user, ...papers.global]
      .filter((p) => !FINAL_STATUSES.includes(p.status))
      .map((p) => p.paper_id);
    if (pending.length === 0) return undefined;

    let cancelled = false;
    const timer = setTimeout(async () => {
      const results = await Promise.all(pending.map((id) => getPaperStatus(id).catch(() => null)));
      if (cancelled) return;
      const update = (list) =>
        list.map((paper) => {
          const r = results.find((x) => x && x.paper_id === paper.paper_id);
          return r ? { ...paper, status: r.status, error: r.error ?? null } : paper;
        });
      setPapers((prev) => ({ user: update(prev.user), global: update(prev.global) }));
    }, POLL_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [papers]);

  function handleUploaded(result, file) {
    const paper = {
      paper_id: result.paper_id,
      title: file.name,
      scope,
      status: result.status || 'checking',
      error: null,
      created_at: new Date().toISOString(),
    };
    setPapers((prev) => ({ ...prev, [scope]: [paper, ...prev[scope].filter((p) => p.paper_id !== paper.paper_id)] }));
  }

  function toggle(paper) {
    setSelected((prev) =>
      prev.some((p) => p.paper_id === paper.paper_id)
        ? prev.filter((p) => p.paper_id !== paper.paper_id)
        : prev.length < MAX_SELECTED
          ? [...prev, { paper_id: paper.paper_id, title: paper.title || 'Untitled paper' }]
          : prev,
    );
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = papers[scope];
    return q ? list.filter((p) => (p.title || '').toLowerCase().includes(q)) : list;
  }, [papers, scope, query]);

  if (tab && tab !== 'global') return <Navigate to="/library" replace />;

  const selectedIds = selected.map((p) => p.paper_id);
  const total = papers[scope].length;

  return (
    <div className="page">
      <h1 className="page-heading">
        Your knowledge library. <span>Every paper, ready to search.</span>
      </h1>

      <UploadForm key={scope} scope={scope} onUploaded={handleUploaded} />

      <div className="library-tools">
        <nav aria-label="Paper libraries" className="tabs">
          <NavLink to="/library" end className="tab">
            My papers
          </NavLink>
          <NavLink to="/library/global" className="tab">
            Global papers
          </NavLink>
        </nav>
        <div className="search">
          <label htmlFor="paper-search" className="visually-hidden">
            Search papers by title
          </label>
          <Search aria-hidden="true" />
          <input
            id="paper-search"
            type="search"
            placeholder="Search by title"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {loading && <Loading>Loading papers...</Loading>}
      {!loading && error && <ErrorMessage onRetry={load}>Could not load papers: {error}</ErrorMessage>}
      {!loading && !error && total === 0 && (
        <Empty>
          <p>No papers here yet. Upload a PDF to add one.</p>
        </Empty>
      )}
      {!loading && !error && total > 0 && visible.length === 0 && (
        <Empty>
          <p>No papers match "{query.trim()}".</p>
        </Empty>
      )}
      {!loading && !error && visible.length > 0 && (
        <>
          <p className="hint library-hint">Tick two ready papers to compare them.</p>
          <PaperGrid
            papers={visible}
            selectedIds={selectedIds}
            canSelectMore={selected.length < MAX_SELECTED}
            onToggle={toggle}
          />
        </>
      )}

      {selected.length > 0 && (
        <div className="tray" role="region" aria-label="Papers selected for comparison">
          <p className="tray-text">
            {selected.length === 1 ? (
              <>
                <b>{selected[0].title}</b> selected. Tick one more ready paper.
              </>
            ) : (
              <>
                <b>{selected[0].title}</b> and <b>{selected[1].title}</b>
              </>
            )}
          </p>
          <div className="tray-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setSelected([])}>
              <X aria-hidden="true" />
              Clear
            </button>
            {selected.length === MAX_SELECTED && (
              <Link
                className="btn btn-primary"
                to={`/compare?a=${encodeURIComponent(selected[0].paper_id)}&b=${encodeURIComponent(selected[1].paper_id)}`}
              >
                <Columns3 aria-hidden="true" />
                Compare these two
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
