import { useEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Columns3, Library, Lightbulb, SquarePen, Trash2 } from 'lucide-react';
import { USE_MOCK } from '../api.js';
import { deleteThread, useThreads } from '../chatStore.js';
import Logo from './Logo.jsx';

const NAV_ITEMS = [
  { to: '/library', label: 'Library', icon: Library },
  { to: '/compare', label: 'Compare', icon: Columns3 },
  { to: '/insights', label: 'Insights', icon: Lightbulb },
];

// Always shown on a laptop; on a phone it opens from the menu button.
export default function Sidebar({ open, onClose }) {
  const chats = useThreads().filter((t) => t.persist);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const ref = useRef(null);
  const recentRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    ref.current?.querySelector('a, button')?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose(true);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  function remove(chat) {
    if (!window.confirm(`Delete the chat "${chat.title.slice(0, 80)}"?`)) return;
    deleteThread(chat.id);
    if (pathname === `/c/${chat.id}`) navigate('/');
    recentRef.current?.focus();
  }

  const leave = () => onClose(false);

  return (
    <>
      {open && <div className="scrim" aria-hidden="true" onClick={() => onClose(true)} />}
      <div id="sidebar" ref={ref} className={open ? 'sidebar is-open' : 'sidebar'}>
        <Link to="/" className="brand" onClick={leave}>
          <Logo />
          ResearchIQ
        </Link>
        <nav aria-label="Main">
          <ul className="side-list">
            <li>
              <Link to="/" className="side-item" onClick={leave}>
                <SquarePen aria-hidden="true" />
                New chat
              </Link>
            </li>
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink to={to} className="side-item" onClick={leave}>
                  <Icon aria-hidden="true" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <section className="side-recent" aria-labelledby="recent-title">
          <h2 id="recent-title" ref={recentRef} tabIndex={-1} className="side-heading">
            Recent chats
          </h2>
          {chats.length === 0 ? (
            <p className="side-empty">No chats yet.</p>
          ) : (
            <ul className="side-list">
              {chats.map((chat) => (
                <li key={chat.id} className="side-chat">
                  <NavLink to={`/c/${chat.id}`} className="side-item" title={chat.title} onClick={leave}>
                    <span className="side-chat-title">{chat.title}</span>
                  </NavLink>
                  <button
                    type="button"
                    className="side-delete"
                    aria-label={`Delete chat: ${chat.title}`}
                    title="Delete chat"
                    onClick={() => remove(chat)}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {USE_MOCK && <span className="tag side-tag">Sample data</span>}
      </div>
    </>
  );
}
