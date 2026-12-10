import { useEffect } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Columns3, Library, Lightbulb, MessageSquare } from 'lucide-react';
import { USE_MOCK } from './api.js';
import { SourcePanelProvider, useSourcePanel } from './sourcePanel.jsx';
import AskPage from './pages/AskPage.jsx';
import LibraryPage from './pages/LibraryPage.jsx';
import ComparePage from './pages/ComparePage.jsx';
import InsightsPage from './pages/InsightsPage.jsx';
import Logo from './components/Logo.jsx';
import SourcePanel from './components/SourcePanel.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Ask', icon: MessageSquare, end: true },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/compare', label: 'Compare', icon: Columns3 },
  { to: '/insights', label: 'Insights', icon: Lightbulb },
];

// The same links in the top bar (laptop) and the bottom bar (phone).
function NavLinks({ withIcons }) {
  return (
    <ul>
      {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
        <li key={to}>
          <NavLink to={to} end={end} className="nav-link">
            {withIcons && <Icon aria-hidden="true" />}
            <span>{label}</span>
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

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

  // A source belongs to the page it was opened from.
  useEffect(() => {
    reset();
  }, [pathname, reset]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand">
            <Logo />
            ResearchIQ
          </Link>
          <nav aria-label="Main" className="topnav">
            <NavLinks />
          </nav>
          {USE_MOCK && <span className="tag mock-label">Sample data</span>}
        </div>
      </header>

      <div className={active ? 'workspace has-panel' : 'workspace'}>
        <main className="main">
          <Routes>
            <Route path="/" element={<AskPage />} />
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
                    <Link to="/">Go to Ask</Link>
                  </p>
                </div>
              }
            />
          </Routes>
        </main>
        {active && <SourcePanel key={active.key} />}
      </div>

      <nav aria-label="Main" className="bottomnav">
        <NavLinks withIcons />
      </nav>
    </div>
  );
}
