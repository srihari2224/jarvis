import { Children, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSourcePanel } from '../sourcePanel.jsx';

// Citations everywhere: a small numbered square in the text, and a line in the
// grouped Sources list. `group` keeps keys unique when the same number appears
// in different answers. Everything with the same key shows as selected.

export function normalizeCitations(citations) {
  return Array.isArray(citations)
    ? citations.filter((c) => c && c.chunk_id != null && c.number != null).sort((a, b) => a.number - b.number)
    : [];
}

// "Page 5, Figure 2"
export function where(c) {
  return [`Page ${c.page ?? '?'}`, c.label].filter(Boolean).join(', ');
}

// Opens the source panel for a citation; `selected` is true while it is open.
export function useOpenSource(citation, group) {
  const { active, open } = useSourcePanel();
  const key = `${group}:${citation.number}:${citation.chunk_id}`;
  return { selected: active?.key === key, onClick: (e) => open(key, citation, e.currentTarget) };
}

export function Citation({ citation, group }) {
  const { selected, onClick } = useOpenSource(citation, group);
  const [card, setCard] = useState(null); // position of the hover card
  const hideTimer = useRef(null);
  const title = citation.paper_title || 'Untitled paper';

  function show(event) {
    clearTimeout(hideTimer.current);
    const rect = event.currentTarget.getBoundingClientRect();
    const below = rect.top < 140;
    setCard({
      left: Math.max(8, Math.min(rect.left + rect.width / 2 - 140, window.innerWidth - 288)),
      top: below ? rect.bottom + 8 : rect.top - 8,
      below,
    });
  }
  // A short delay lets the pointer move onto the card.
  const hide = () => {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setCard(null), 120);
  };

  useEffect(() => {
    if (!card) return undefined;
    const close = () => setCard(null);
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [card]);

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  return (
    <>
      <button
        type="button"
        className="cite"
        aria-pressed={selected}
        aria-label={`Source ${citation.number}: ${title}, ${where(citation)}`}
        onClick={onClick}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        {citation.number}
      </button>
      {card &&
        createPortal(
          // The button's label already says all of this, so screen readers skip the card.
          <div
            className={card.below ? 'cite-card is-below' : 'cite-card'}
            style={{ left: card.left, top: card.top }}
            aria-hidden="true"
            onMouseEnter={() => clearTimeout(hideTimer.current)}
            onMouseLeave={hide}
          >
            <span className="cite-card-title">{title}</span>
            <span className="cite-card-where">{where(citation)}</span>
          </div>,
          document.body,
        )}
    </>
  );
}

// [[paper title, [citations]], ...] in the order papers are first cited.
export function groupByPaper(citations) {
  const papers = new Map();
  for (const c of normalizeCitations(citations)) {
    const title = c.paper_title || 'Untitled paper';
    papers.set(title, [...(papers.get(title) || []), c]);
  }
  return [...papers];
}

// One "Sources" list under an answer: each paper once, its citations below it.
export function SourceList({ citations, group }) {
  const papers = groupByPaper(citations);
  if (papers.length === 0) return null;
  return (
    <section className="sources" aria-label="Sources">
      <h3 className="sources-heading">Sources</h3>
      <ul className="sources-papers">
        {papers.map(([title, items]) => (
          <li key={title}>
            <p className="sources-paper">{title}</p>
            <ul className="sources-cites">
              {items.map((c) => (
                <li key={`${c.number}-${c.chunk_id}`}>
                  <SourceLink citation={c} group={group} />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SourceLink({ citation, group }) {
  const { selected, onClick } = useOpenSource(citation, group);
  return (
    <button type="button" className="source-link" aria-pressed={selected} onClick={onClick}>
      <span className="cite" aria-hidden="true">
        {citation.number}
      </span>
      <span>
        <span className="visually-hidden">Source {citation.number}: </span>
        {where(citation)}
      </span>
    </button>
  );
}

const MARKER = /(\[\d+\])/g;

// Turns "[2]" in a string into the citation square for source 2.
// Numbers without a matching citation stay as plain text.
function splitText(text, lookup, group) {
  return text.split(MARKER).map((part, i) => {
    const match = /^\[(\d+)\]$/.exec(part);
    const citation = match && lookup.get(Number(match[1]));
    return citation ? <Citation key={i} citation={citation} group={group} /> : part;
  });
}

// For react-markdown children: replaces markers in the text parts only.
export function injectCitations(children, lookup, group) {
  return Children.map(children, (child) => (typeof child === 'string' ? splitText(child, lookup, group) : child));
}

// Plain text with citation squares. Citations not mentioned in the text are
// added after it, so every source stays visible.
export function CitedText({ text, citations, group }) {
  const list = normalizeCitations(citations);
  const lookup = new Map(list.map((c) => [c.number, c]));
  const value = typeof text === 'string' ? text : '';
  const used = new Set([...value.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  const extra = list.filter((c) => !used.has(c.number));

  return (
    <>
      {splitText(value, lookup, group)}
      {extra.length > 0 && (
        <span className="cite-extra">
          {extra.map((c) => (
            <Citation key={`${c.number}-${c.chunk_id}`} citation={c} group={group} />
          ))}
        </span>
      )}
    </>
  );
}
