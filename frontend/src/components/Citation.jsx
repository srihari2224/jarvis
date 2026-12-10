import { Children } from 'react';
import { useSourcePanel } from '../sourcePanel.jsx';

// One Citation component for every section, in two looks:
//   "square": a small numbered square, used inside text and table cells
//   "card":   a source card with the paper title and page
// `group` keeps keys unique when the same number appears in different answers.
// A square and a card for the same source share a key, so both show as selected.

export function normalizeCitations(citations) {
  return Array.isArray(citations)
    ? citations.filter((c) => c && c.chunk_id != null && c.number != null).sort((a, b) => a.number - b.number)
    : [];
}

function describe(c) {
  const title = c.paper_title || 'Untitled paper';
  const page = c.page ?? '?';
  const label = c.label ? `, ${c.label}` : '';
  return { title, page, text: `Source ${c.number}: ${title}, page ${page}${label}` };
}

export function Citation({ citation, group, variant = 'square' }) {
  const { active, open } = useSourcePanel();
  const key = `${group}:${citation.number}:${citation.chunk_id}`;
  const selected = active?.key === key;
  const { title, page, text } = describe(citation);
  const onClick = (e) => open(key, citation, e.currentTarget);

  if (variant === 'card') {
    return (
      <button type="button" className="source-card" aria-pressed={selected} aria-label={text} onClick={onClick}>
        <span className="cite-num" aria-hidden="true">
          {citation.number}
        </span>
        <span className="source-card-text">
          <span className="source-card-title">{title}</span>
          <span className="source-card-page">
            Page {page}
            {citation.label ? ` · ${citation.label}` : ''}
          </span>
        </span>
      </button>
    );
  }

  return (
    <button type="button" className="cite" aria-pressed={selected} aria-label={text} title={text} onClick={onClick}>
      {citation.number}
    </button>
  );
}

// Source cards under an answer or summary.
export function SourceCards({ citations, group }) {
  const list = normalizeCitations(citations);
  if (list.length === 0) return null;
  return (
    <ul className="source-cards" aria-label="Sources">
      {list.map((c) => (
        <li key={`${c.number}-${c.chunk_id}`}>
          <Citation citation={c} group={group} variant="card" />
        </li>
      ))}
    </ul>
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
