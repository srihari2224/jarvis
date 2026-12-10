// Shared state for the source panel, so any section's citations can open it.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const SourcePanelContext = createContext(null);

export function SourcePanelProvider({ children }) {
  const [active, setActive] = useState(null); // { key, citation }
  const openerRef = useRef(null);

  const open = useCallback((key, citation, opener) => {
    openerRef.current = opener || null;
    setActive({ key, citation });
  }, []);

  // Close and return focus to the citation that opened the panel.
  const close = useCallback(() => {
    setActive(null);
    const opener = openerRef.current;
    if (opener && document.body.contains(opener)) opener.focus();
  }, []);

  // Close without moving focus (used when the page changes).
  const reset = useCallback(() => {
    openerRef.current = null;
    setActive(null);
  }, []);

  const value = useMemo(() => ({ active, open, close, reset }), [active, open, close, reset]);
  return <SourcePanelContext.Provider value={value}>{children}</SourcePanelContext.Provider>;
}

export function useSourcePanel() {
  return useContext(SourcePanelContext);
}
