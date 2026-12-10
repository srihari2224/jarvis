import { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import { injectCitations, normalizeCitations } from './Citation.jsx';

// Model output is untrusted: no raw HTML, and images in the text are dropped.
const BLOCKED_ELEMENTS = ['img'];
const TEXT_TAGS = ['p', 'li', 'strong', 'em', 'td', 'th', 'h1', 'h2', 'h3', 'h4'];

// With `citations`, markers like [1] in the text become citation squares.
export default function Markdown({ children, citations, group }) {
  const text = typeof children === 'string' ? children : '';

  const components = useMemo(() => {
    const list = normalizeCitations(citations);
    if (list.length === 0) return undefined;
    const lookup = new Map(list.map((c) => [c.number, c]));
    return Object.fromEntries(
      TEXT_TAGS.map((Tag) => [
        Tag,
        // `node` is taken out so it is not passed on to the DOM element.
        function WithCitations({ node: _node, children: inner, ...props }) {
          return <Tag {...props}>{injectCitations(inner, lookup, group)}</Tag>;
        },
      ]),
    );
  }, [citations, group]);

  return (
    <div className="markdown">
      <ReactMarkdown skipHtml disallowedElements={BLOCKED_ELEMENTS} unwrapDisallowed components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
