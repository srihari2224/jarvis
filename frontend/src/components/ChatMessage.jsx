import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Copy, Info, RotateCw } from 'lucide-react';
import { getSource } from '../api.js';
import { retry } from '../chatStore.js';
import { groupByPaper, normalizeCitations, SourceList, useOpenSource, where } from './Citation.jsx';
import Markdown from './Markdown.jsx';
import { safeImageUrl } from './SourcePanel.jsx';
import { ErrorMessage } from './States.jsx';

// Words for the step events the backend sends. Nothing moves on a timer.
const STEP_LABELS = {
  thinking: 'Thinking',
  searching: 'Searching the papers',
  notes: 'Reading related notes',
  comparing: 'Comparing passages',
  writing: 'Analyzing and writing the answer',
  checking: 'Checking citations',
};
const SLOW_SECONDS = 20;
export const NO_EVIDENCE = 'The papers do not contain enough evidence for this.';

const seconds = (ms) => Math.max(0, Math.floor((ms || 0) / 1000));

// One question (a bubble on the right) and its answer (plain text on the left).
export default function ChatMessage({ threadId, message, canRetry, headingLevel = 2 }) {
  const Heading = `h${headingLevel}`;
  const group = `${threadId}-${message.id}`;
  const onRetry = canRetry ? () => retry(threadId, message.id) : undefined;

  return (
    <li className="turn">
      <Heading className="bubble">
        <span className="visually-hidden">You asked: </span>
        {message.question}
      </Heading>
      <div className="reply">
        {message.status === 'waiting' && <Progress message={message} />}
        {message.status === 'done' && <Answer message={message} group={group} />}
        {message.status === 'error' && (
          <ErrorMessage onRetry={onRetry}>Could not get an answer: {message.error}</ErrorMessage>
        )}
        {message.status === 'stopped' && (
          <div className="stopped">
            <p>Stopped</p>
            {onRetry && (
              <button type="button" className="btn btn-secondary btn-small" onClick={onRetry}>
                <RotateCw aria-hidden="true" />
                Try again
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function currentLabel(message) {
  const known = [...(message.steps || [])].reverse().find((s) => STEP_LABELS[s.step]);
  return known ? STEP_LABELS[known.step] : 'Thinking';
}

function Progress({ message }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const label = currentLabel(message);
  const elapsed = seconds(now - message.startedAt);
  const slow = elapsed >= SLOW_SECONDS;

  return (
    <div className="progress">
      <p aria-hidden="true">
        <span className="pulse" />
        {label}... <span className="progress-time">{elapsed}s</span>
        {slow && <span className="progress-slow"> This is taking longer than usual.</span>}
      </p>
      {/* Only the step is announced, not every second. */}
      <p className="visually-hidden" role="status">
        {label}
        {slow ? '. This is taking longer than usual.' : ''}
      </p>
    </div>
  );
}

// "Answered in 8s", closed; opening it shows the steps.
function RunDetails({ message }) {
  const live = Array.isArray(message.steps) ? message.steps : [];
  const reported = Array.isArray(message.result?.steps) ? message.result.steps.filter((s) => s && s.name) : [];
  const steps = live.length
    ? live.map((s) => ({ name: STEP_LABELS[s.step] || String(s.step), detail: s.detail, at: seconds(s.at) }))
    : reported.map((s) => ({ name: s.name, detail: typeof s.detail === 'string' ? s.detail : null }));

  return (
    <details className="run">
      <summary>
        <ChevronRight aria-hidden="true" />
        Answered in {Math.max(1, Math.round((message.elapsedMs || 0) / 1000))}s
      </summary>
      {steps.length === 0 ? (
        <p className="run-empty">No steps were reported.</p>
      ) : (
        <ol className="run-steps">
          {steps.map((s, i) => (
            <li key={i}>
              <span className="run-name">{s.name}</span>
              {s.detail && <span className="run-detail">{s.detail}</span>}
              {s.at != null && <span className="run-at">{s.at}s</span>}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

function Answer({ message, group }) {
  const result = message.result || {};
  const answer = typeof result.answer === 'string' ? result.answer : '';
  const noEvidence = result.enough_evidence === false;

  return (
    <>
      <RunDetails message={message} />
      {noEvidence && (
        <p className="no-evidence">
          <Info aria-hidden="true" />
          {NO_EVIDENCE}
        </p>
      )}
      {answer ? (
        <Markdown citations={result.citations} group={group}>
          {answer}
        </Markdown>
      ) : (
        !noEvidence && <p className="muted">No answer was returned.</p>
      )}
      <FigureList citations={result.citations} group={group} />
      <SourceList citations={result.citations} group={group} />
      <CopyButton result={result} />
    </>
  );
}

// Images of cited figures, under the answer.
function FigureList({ citations, group }) {
  const figures = normalizeCitations(citations).filter((c) => /^fig/i.test(c.label || ''));
  if (figures.length === 0) return null;
  return (
    <div className="figures">
      {figures.map((c) => (
        <FigureCard key={`${c.number}-${c.chunk_id}`} citation={c} group={group} />
      ))}
    </div>
  );
}

function FigureCard({ citation, group }) {
  const { selected, onClick } = useOpenSource(citation, group);
  const [source, setSource] = useState(null);

  useEffect(() => {
    let live = true;
    getSource(citation.chunk_id).then(
      (data) => live && setSource(data),
      () => {}, // the figure is still listed under Sources
    );
    return () => {
      live = false;
    };
  }, [citation.chunk_id]);

  const url = safeImageUrl(source?.image_url);
  if (!url) return null;
  const caption = source.caption || citation.label;
  return (
    <figure className="figure">
      <button
        type="button"
        className="figure-button"
        aria-pressed={selected}
        aria-label={`Source ${citation.number}: ${caption}`}
        onClick={onClick}
      >
        <img src={url} alt="" />
      </button>
      <figcaption>
        <span className="cite" aria-hidden="true">
          {citation.number}
        </span>
        {caption}
      </figcaption>
    </figure>
  );
}

function copyText(result) {
  const parts = [];
  if (result.enough_evidence === false) parts.push(NO_EVIDENCE);
  if (typeof result.answer === 'string' && result.answer) parts.push(result.answer);
  const papers = groupByPaper(result.citations);
  if (papers.length) {
    const lines = papers.map(([title, items]) => [title, ...items.map((c) => `[${c.number}] ${where(c)}`)].join('\n'));
    parts.push(`Sources\n\n${lines.join('\n\n')}`);
  }
  return parts.join('\n\n');
}

// Older browsers, or pages not served over https, have no clipboard API.
function fallbackCopy(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

function CopyButton({ result }) {
  const [state, setState] = useState(''); // '' | copied | failed
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const text = copyText(result);
    let ok;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = fallbackCopy(text);
    }
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState(''), 2000);
  }

  return (
    <div className="msg-actions">
      <button type="button" className="ghost-btn" onClick={copy}>
        {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {state === 'copied' ? 'Copied' : 'Copy'}
      </button>
      <span className="visually-hidden" role="status">
        {state === 'copied' ? 'Answer and sources copied.' : state === 'failed' ? 'Could not copy.' : ''}
      </span>
      {state === 'failed' && <span className="small muted">Could not copy.</span>}
    </div>
  );
}
