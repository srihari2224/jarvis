import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { isBusy, send, stop, useThread } from '../chatStore.js';
import ChatThread from '../components/ChatThread.jsx';
import Composer from '../components/Composer.jsx';

const EXAMPLE_QUESTIONS = [
  'What method does the hybrid retrieval paper propose?',
  'What does Figure 2 in the citation accuracy paper show?',
  'Which datasets are used for evaluation?',
];

// "/" is a new, empty chat; "/c/:chatId" is a saved one.
export default function ChatPage() {
  const { chatId } = useParams();
  const navigate = useNavigate();
  const thread = useThread(chatId);
  const [paperIds, setPaperIds] = useState([]);
  const inputRef = useRef(null);

  // Each chat keeps the papers its last question used.
  useEffect(() => {
    setPaperIds(thread?.messages.at(-1)?.paperIds || []);
    // Only when the chat changes, not on every update of it.
  }, [chatId]); // eslint-disable-line react-hooks/exhaustive-deps

  // On a laptop, a new chat is ready to type in.
  useEffect(() => {
    if (!chatId && window.matchMedia('(min-width: 768px)').matches) inputRef.current?.focus();
  }, [chatId]);

  if (chatId && !thread) return <Navigate to="/" replace />;

  const busy = isBusy(thread);
  const last = thread?.messages.at(-1);

  function ask(question) {
    const id = send({ threadId: thread?.id, question, paperIds });
    if (id && !thread) navigate(`/c/${id}`);
  }

  return (
    <div className="chat-page">
      <div className="chat-body">
        {thread ? (
          <>
            <h1 className="visually-hidden">{thread.title}</h1>
            <ChatThread key={thread.id} thread={thread} scrollOnOpen />
          </>
        ) : (
          <div className="chat-empty">
            <h1 className="chat-hello">
              Ask your papers. <span>Get answers with proof.</span>
            </h1>
            <ul className="examples" aria-label="Example questions">
              {EXAMPLE_QUESTIONS.map((q) => (
                <li key={q}>
                  <button type="button" className="example" onClick={() => ask(q)}>
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="composer-dock">
        <Composer
          busy={busy}
          onSend={ask}
          onStop={() => last && stop(thread.id, last.id)}
          tools
          paperIds={paperIds}
          onPaperIdsChange={setPaperIds}
          inputRef={inputRef}
        />
      </div>
    </div>
  );
}
