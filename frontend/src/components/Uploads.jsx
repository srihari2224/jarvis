import { useEffect, useRef, useState } from 'react';
import { FileText, X } from 'lucide-react';
import { FINAL_STATUSES, getPaperStatus, uploadPaper } from '../api.js';
import { statusWord } from './PaperGrid.jsx';
import { checkFile } from './UploadForm.jsx';

const POLL_MS = 3000;
const READY_SHOWN_MS = 4000;

// PDFs uploaded from the question box. Each shows its real status until it is
// ready; failed and rejected files stay until removed.
export function useUploads() {
  const [uploads, setUploads] = useState([]); // { key, name, paperId, status, error }
  const [error, setError] = useState('');
  const nextKey = useRef(1);

  const update = (key, change) => setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...change } : u)));
  const remove = (key) => setUploads((list) => list.filter((u) => u.key !== key));
  // A ready paper's chip goes away after a few seconds.
  const whenReady = (key, status) => status === 'ready' && setTimeout(() => remove(key), READY_SHOWN_MS);

  async function add(file) {
    const problem = await checkFile(file);
    setError(problem);
    if (problem) return;
    const key = nextKey.current++;
    setUploads((list) => [...list, { key, name: file.name, status: 'uploading' }]);
    try {
      const result = await uploadPaper(file, 'user');
      update(key, { paperId: result.paper_id, status: result.status || 'checking' });
      whenReady(key, result.status);
    } catch (err) {
      update(key, { status: 'failed', error: err.message });
    }
  }

  // Ask for the status of unfinished papers every 3 seconds.
  useEffect(() => {
    const pending = uploads.filter((u) => u.paperId && !FINAL_STATUSES.includes(u.status));
    if (pending.length === 0) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const results = await Promise.all(pending.map((u) => getPaperStatus(u.paperId).catch(() => null)));
      if (cancelled) return;
      setUploads((list) =>
        list.map((u) => {
          const found = results.find((r) => r && r.paper_id === u.paperId);
          return found ? { ...u, status: found.status, error: found.error || null } : u;
        }),
      );
      pending.forEach((u, i) => whenReady(u.key, results[i]?.status));
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [uploads]);

  return { uploads, error, add, remove };
}

export function UploadChips({ uploads: { uploads, remove } }) {
  return (
    // Status changes are read out as they happen.
    <ul className="chips" aria-live="polite" aria-label="Uploaded papers">
      {uploads.map((u) => {
        const problem = u.status === 'failed' || u.status === 'rejected';
        const word = u.status === 'uploading' ? 'Uploading' : statusWord(u.status);
        return (
          <li key={u.key} className={problem ? 'chip is-problem' : 'chip'}>
            <FileText aria-hidden="true" />
            <span className="chip-name">{u.name}</span>
            <span className="chip-status">
              {word}
              {problem && u.error ? `: ${u.error}` : ''}
            </span>
            {problem && (
              <button type="button" className="chip-remove" aria-label={`Remove ${u.name}`} onClick={() => remove(u.key)}>
                <X aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
