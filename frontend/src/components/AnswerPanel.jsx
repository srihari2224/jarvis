import { useEffect, useRef } from 'react';
import { SourceCards } from './Citation.jsx';
import Logo from './Logo.jsx';
import Markdown from './Markdown.jsx';
import { ErrorMessage, Loading } from './States.jsx';

const STATUS_WORDS = {
  loading: 'Searching',
  error: 'Failed',
};

// One question and its answer, in a window panel like the reference.
export function AnswerPanel({ item, group, onRetry, retryDisabled }) {
  const result = item.status === 'done' ? item.result : null;
  const noEvidence = result?.enough_evidence === false;
  const status = result ? (noEvidence ? 'Not enough evidence' : 'Answered') : STATUS_WORDS[item.status];

  return (
    <article className="win answer" aria-label={`Question: ${item.question}`}>
      <div className="bar">
        <Logo />
        <span>Question</span>
        <span className="bar-status">{status}</span>
      </div>
      <p className="ask-q">{item.question}</p>

      {item.status === 'loading' && (
        <div className="answer-wait">
          <Loading>Searching the papers...</Loading>
        </div>
      )}
      {item.status === 'error' && (
        <div className="answer-wait">
          <ErrorMessage onRetry={retryDisabled ? undefined : onRetry}>Could not get an answer: {item.error}</ErrorMessage>
        </div>
      )}
      {result && <AnswerBody result={result} group={group} noEvidence={noEvidence} />}
    </article>
  );
}

function AnswerBody({ result, group, noEvidence }) {
  const answer = typeof result.answer === 'string' ? result.answer : '';
  // Steps come only from the response; nothing is invented while waiting.
  const steps = Array.isArray(result.steps) ? result.steps.filter((s) => s && s.name) : [];

  return (
    <div className={steps.length ? 'cols' : 'cols cols-single'}>
      {steps.length > 0 && (
        <ol className="trail" aria-label="Steps taken">
          {steps.map((step, i) => (
            <li key={i}>
              <span className="trail-text">
                <b>{step.name}</b>
                {step.detail && <small>{step.detail}</small>}
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="reply">
        {noEvidence && <p className="notice">The papers do not contain enough evidence for this.</p>}
        {answer ? (
          <Markdown citations={result.citations} group={group}>
            {answer}
          </Markdown>
        ) : (
          !noEvidence && <p className="muted">No answer was returned.</p>
        )}
        <SourceCards citations={result.citations} group={group} />
      </div>
    </div>
  );
}

// All questions of a thread, oldest first. Scrolls the newest into view.
export default function AnswerList({ thread, groupPrefix }) {
  const lastRef = useRef(null);
  const count = thread.items.length;

  useEffect(() => {
    if (count) lastRef.current?.scrollIntoView({ block: 'nearest' });
  }, [count]);

  if (count === 0) return null;
  return (
    <ol className="answer-list">
      {thread.items.map((item, index) => (
        <li key={item.id} ref={index === count - 1 ? lastRef : undefined}>
          <AnswerPanel
            item={item}
            group={`${groupPrefix}-${item.id}`}
            onRetry={() => thread.retry(item)}
            retryDisabled={thread.busy}
          />
        </li>
      ))}
    </ol>
  );
}
