import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { getSource } from '../api.js';
import { useSourcePanel } from '../sourcePanel.jsx';
import { ErrorMessage, Loading } from './States.jsx';

// Only load images over http(s), from this site, or inline image data.
export function safeImageUrl(url) {
  if (typeof url !== 'string' || !url) return null;
  try {
    const parsed = new URL(url, window.location.href);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
    if (parsed.protocol === 'data:' && url.startsWith('data:image/')) return url;
  } catch {
    // invalid URL
  }
  return null;
}

export default function SourcePanel() {
  const { active, close } = useSourcePanel();
  const { citation } = active;
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const headingRef = useRef(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    getSource(citation.chunk_id).then(
      (data) => !cancelled && setState({ status: 'done', data }),
      (err) => !cancelled && setState({ status: 'error', error: err.message }),
    );
    return () => {
      cancelled = true;
    };
  }, [citation.chunk_id, attempt]);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') close();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [close]);

  return (
    <aside className="source-panel" aria-labelledby="source-heading">
      <div className="panel-head">
        <h2 id="source-heading" ref={headingRef} tabIndex={-1}>
          Supports citation [{citation.number}]
        </h2>
        <button type="button" className="btn btn-secondary" onClick={close}>
          <X aria-hidden="true" />
          Close
        </button>
      </div>

      {state.status === 'loading' && <Loading>Loading source...</Loading>}
      {state.status === 'error' && (
        <ErrorMessage onRetry={() => setAttempt((n) => n + 1)}>
          Could not load this source: {state.error}
        </ErrorMessage>
      )}
      {state.status === 'done' && <SourceBody source={state.data} />}
    </aside>
  );
}

function SourceBody({ source }) {
  const imageUrl = safeImageUrl(source.image_url);
  const content = typeof source.content === 'string' ? source.content : '';

  return (
    <div>
      <h3 className="source-title">{source.paper_title || 'Untitled paper'}</h3>
      <dl className="source-meta">
        <div>
          <dt>Page</dt>
          <dd>{source.page ?? 'Not given'}</dd>
        </div>
        <div>
          <dt>Section</dt>
          <dd>{source.section || 'Not given'}</dd>
        </div>
        {source.label && (
          <div>
            <dt>Item</dt>
            <dd>{source.label}</dd>
          </div>
        )}
      </dl>

      {imageUrl && (
        <figure className="source-figure">
          <img src={imageUrl} alt={source.caption || source.label || 'Figure from the paper'} />
          {source.caption && <figcaption>{source.caption}</figcaption>}
        </figure>
      )}
      {!imageUrl && source.caption && <p className="muted small">{source.caption}</p>}

      <h4 className="source-subheading">Original text</h4>
      {content ? (
        <blockquote className="source-text">{content}</blockquote>
      ) : (
        <p className="muted">No text was returned for this source.</p>
      )}
    </div>
  );
}
