// Papers in a framed grid: title, date, status in words, processing steps,
// and a tick box on ready papers for comparing two.

const STEPS = [
  { status: 'checking', label: 'Checking' },
  { status: 'parsing', label: 'Parsing' },
  { status: 'indexing', label: 'Indexing' },
  { status: 'writing_wiki', label: 'Writing wiki' },
];

export function formatDate(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function statusInfo(status) {
  if (status === 'ready') return { text: 'Ready', tone: 'ready' };
  if (status === 'failed') return { text: 'Failed', tone: 'problem' };
  if (status === 'rejected') return { text: 'Rejected', tone: 'problem' };
  if (STEPS.some((s) => s.status === status)) return { text: 'Processing', tone: 'busy' };
  return { text: status || 'Unknown', tone: 'none' };
}

// One word for a status: "Indexing", "Ready", "Rejected"...
export function statusWord(status) {
  return STEPS.find((s) => s.status === status)?.label || statusInfo(status).text;
}

function ProcessingSteps({ status }) {
  const current = STEPS.findIndex((s) => s.status === status);
  return (
    <ol className="steps" aria-label="Processing steps">
      {STEPS.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'todo';
        return (
          <li key={step.status} className={`step step-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="sq" aria-hidden="true" />
            {step.label}
            <span className="visually-hidden">
              {state === 'done' ? ' (done)' : state === 'current' ? ' (in progress)' : ' (waiting)'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function PaperGrid({ papers, selectedIds, canSelectMore, onToggle }) {
  return (
    <div className="frame">
      <div className="grid-clip">
        <ul className="paper-grid">
          {papers.map((paper) => {
            const { text, tone } = statusInfo(paper.status);
            const title = paper.title || 'Untitled paper';
            const checked = selectedIds.includes(paper.paper_id);
            return (
              <li key={paper.paper_id} className={checked ? 'paper is-selected' : 'paper'}>
                <div className="paper-top">
                  {tone === 'ready' ? (
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && !canSelectMore}
                      onChange={() => onToggle(paper)}
                      aria-label={`Select "${title}" to compare`}
                    />
                  ) : (
                    <span className="checkbox-space" aria-hidden="true" />
                  )}
                  <div className="paper-info">
                    <h3 className="paper-title">{title}</h3>
                    <p className="small muted">Added {formatDate(paper.created_at)}</p>
                  </div>
                </div>
                <p className={`status status-${tone}`}>
                  <span className="sq" aria-hidden="true" />
                  {text}
                </p>
                {tone === 'busy' && <ProcessingSteps status={paper.status} />}
                {tone === 'problem' && <p className="paper-reason">Reason: {paper.error || 'No reason was given.'}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
