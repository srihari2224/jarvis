import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Menu, SquarePen } from 'lucide-react';
import { SourcePanelProvider, useSourcePanel } from './sourcePanel.jsx';
import ChatPage from './pages/ChatPage.jsx';
import LibraryPage from './pages/LibraryPage.jsx';
import ComparePage from './pages/ComparePage.jsx';
import InsightsPage from './pages/InsightsPage.jsx';
import Logo from './components/Logo.jsx';
import Sidebar from './components/Sidebar.jsx';
import SourcePanel from './components/SourcePanel.jsx';

export default function App() {
  return (
    <SourcePanelProvider>
      <Shell />
    </SourcePanelProvider>
  );
}

function Shell() {
  const { active, reset } = useSourcePanel();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // A source belongs to the page it was opened from.
  useEffect(() => {
    reset();
    setMenuOpen(false);
  }, [pathname, reset]);

  const closeMenu = useCallback((returnFocus) => {
    setMenuOpen(false);
    if (returnFocus) menuRef.current?.focus();
  }, []);

  return (
    <div className="app">
      <header className="phonebar">
        <button
          ref={menuRef}
          type="button"
          className="round-btn round-btn-quiet"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="sidebar"
          onClick={() => setMenuOpen(true)}
        >
          <Menu aria-hidden="true" />
        </button>
        <Link to="/" className="brand">
          <Logo />
          ResearchIQ
        </Link>
        <Link to="/" className="round-btn round-btn-quiet" aria-label="New chat" title="New chat">
          <SquarePen aria-hidden="true" />
        </Link>
      </header>

      <Sidebar open={menuOpen} onClose={closeMenu} />

      <div className={active ? 'workspace has-panel' : 'workspace'}>
        <main className="main">
          <Routes>
            <Route path="/" element={<ChatPage />} />
            <Route path="/c/:chatId" element={<ChatPage />} />
            <Route path="/library/:tab?" element={<LibraryPage />} />
            <Route path="/papers" element={<Navigate to="/library" replace />} />
            <Route path="/papers/global" element={<Navigate to="/library/global" replace />} />
            <Route path="/owner" element={<Navigate to="/library/global" replace />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/insights" element={<InsightsPage />} />
            <Route
              path="*"
              element={
                <div className="page">
                  <h1 className="page-heading">
                    Page not found. <span>It may have moved.</span>
                  </h1>
                  <p>
                    <Link to="/">Start a new chat</Link>
                  </p>
                </div>
              }
            />
          </Routes>
        </main>
        {active && <SourcePanel key={active.key} />}
      </div>
    </div>
  );
}
