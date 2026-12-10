import { useEffect, useRef, useState } from 'react';
import { isBusy } from '../chatStore.js';
import ChatMessage, { NO_EVIDENCE } from './ChatMessage.jsx';

const NEAR_BOTTOM = 120;

function nearBottom() {
  const page = document.documentElement;
  return window.innerHeight + window.scrollY >= page.scrollHeight - NEAR_BOTTOM;
}

function scrollToBottom() {
  window.scrollTo({ top: document.documentElement.scrollHeight });
}

// Text for screen readers when an answer arrives: no Markdown marks or [1].
function spoken(message) {
  const result = message.result || {};
  const answer = typeof result.answer === 'string' ? result.answer : '';
  const plain = answer.replace(/\[\d+\]/g, '').replace(/[*_#>`]/g, '').replace(/\s+/g, ' ').trim();
  const lead = result.enough_evidence === false ? `${NO_EVIDENCE} ` : '';
  return `Answer: ${lead}${plain.slice(0, 600)}`;
}

// All questions and answers of one chat, oldest first. Give it key={thread.id}.
// New messages scroll into view, but a user who has scrolled up stays put.
export default function ChatThread({ thread, scrollOnOpen = false, headingLevel = 2 }) {
  const messages = thread.messages;
  const busy = isBusy(thread);
  const listRef = useRef(null);
  const follow = useRef(true);
  const count = useRef(messages.length);
  const seen = useRef(messages);
  const statuses = useRef(new Map(messages.map((m) => [m.id, m.status])));
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const onScroll = () => {
      follow.current = nearBottom();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Opening a saved chat shows its end. (Keyed by chat, so this runs once per chat.)
  useEffect(() => {
    if (scrollOnOpen) scrollToBottom();
  }, [scrollOnOpen]);

  useEffect(() => {
    if (seen.current === messages) return; // nothing new since the chat opened
    seen.current = messages;
    // A new question: always show it.
    if (messages.length > count.current) follow.current = true;
    count.current = messages.length;

    const last = messages[messages.length - 1];
    if (follow.current && last) {
      // A long answer is shown from its question, not from its end.
      const turn = listRef.current?.lastElementChild;
      const tall = turn && turn.offsetHeight > window.innerHeight * 0.7;
      if (last.status !== 'waiting' && tall) turn.scrollIntoView({ block: 'start' });
      else scrollToBottom();
      follow.current = nearBottom() || !tall;
    }

    for (const m of messages) {
      const before = statuses.current.get(m.id);
      if (before === 'waiting' && m.status === 'done') setAnnouncement(spoken(m));
      if (before === 'waiting' && m.status === 'stopped') setAnnouncement('Stopped.');
      statuses.current.set(m.id, m.status);
    }
  }, [messages]);

  return (
    <>
      <ol className="turns" ref={listRef}>
        {messages.map((m) => (
          <ChatMessage key={m.id} threadId={thread.id} message={m} canRetry={!busy} headingLevel={headingLevel} />
        ))}
      </ol>
      <p className="visually-hidden" role="status">
        {announcement}
      </p>
    </>
  );
}
