import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { listPapers } from '../api.js';
import { ErrorMessage, Loading } from './States.jsx';

async function readyPapers() {
  const [mine, global] = await Promise.all([listPapers('user'), listPapers('global')]);
  const seen = new Set();
  return [...(mine || []), ...(global || [])].filter((p) => {
    if (p.status !== 'ready' || seen.has(p.paper_id)) return false;
    seen.add(p.paper_id);
    return true;
  });
}

// "Papers: All": limits the next questions to chosen ready papers.
// An empty list means all papers.
export default function PaperPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ status: 'loading', papers: [] });
  const buttonRef = useRef(null);
  const popRef = useRef(null);
  const id = useId();

  async function load() {
    setState({ status: 'loading', papers: [] });
    try {
      const papers = await readyPapers();
      setState({ status: 'done', papers });
      // A chosen paper that is gone, or no longer ready, is dropped.
      const ids = new Set(papers.map((p) => p.paper_id));
      if (value.some((v) => !ids.has(v))) onChange(value.filter((v) => ids.has(v)));
    } catch (err) {
      setState({ status: 'error', error: err.message, papers: [] });
    }
  }

  function toggleOpen() {
    if (!open) load();
    setOpen(!open);
  }

  function close(returnFocus) {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return undefined;
    popRef.current?.focus();
    const onPointer = (e) => {
      if (!popRef.current?.contains(e.target) && !buttonRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  function toggle(paperId) {
    onChange(value.includes(paperId) ? value.filter((v) => v !== paperId) : [...value, paperId]);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="tool-btn"
        aria-expanded={open}
        aria-controls={open ? `${id}-pop` : undefined}
        onClick={toggleOpen}
      >
        Papers: {value.length === 0 ? 'All' : value.length}
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div
          id={`${id}-pop`}
          ref={popRef}
          className="picker"
          role="group"
          aria-labelledby={`${id}-title`}
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              close(true);
            }
          }}
          onBlur={(e) => {
            const next = e.relatedTarget;
            if (next && !popRef.current?.contains(next) && next !== buttonRef.current) setOpen(false);
          }}
        >
          <p id={`${id}-title`} className="picker-title">
            Search these papers
          </p>
          {state.status === 'loading' && <Loading>Loading papers...</Loading>}
          {state.status === 'error' && <ErrorMessage onRetry={load}>Could not load papers: {state.error}</ErrorMessage>}
          {state.status === 'done' && state.papers.length === 0 && (
            <p className="muted small">No ready papers yet. Upload a PDF with the + button.</p>
          )}
          {state.status === 'done' && state.papers.length > 0 && (
            <ul className="picker-list">
              <li>
                <label>
                  <input type="checkbox" checked={value.length === 0} onChange={() => onChange([])} />
                  All ready papers
                </label>
              </li>
              {state.papers.map((p) => (
                <li key={p.paper_id}>
                  <label>
                    <input type="checkbox" checked={value.includes(p.paper_id)} onChange={() => toggle(p.paper_id)} />
                    {p.title || 'Untitled paper'}
                  </label>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="btn btn-secondary btn-small" onClick={() => close(true)}>
            Done
          </button>
        </div>
      )}
    </>
  );
}
