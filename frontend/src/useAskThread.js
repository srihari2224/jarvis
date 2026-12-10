// Questions and answers for one thread (the Ask page, or two papers on Compare).
import { useState } from 'react';
import { askQuestion } from './api.js';

let nextItemId = 1;

export function useAskThread(paperIds) {
  const [items, setItems] = useState([]); // { id, question, status, result, error }
  const [busy, setBusy] = useState(false);

  async function run(id, text) {
    setBusy(true);
    try {
      const result = await askQuestion(text, paperIds);
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, status: 'done', result } : it)));
    } catch (err) {
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, status: 'error', error: err.message } : it)));
    } finally {
      setBusy(false);
    }
  }

  // Returns true when the question was accepted.
  function ask(text) {
    const question = text.trim();
    if (busy || !question) return false;
    const id = nextItemId++;
    setItems((prev) => [...prev, { id, question, status: 'loading' }]);
    run(id, question);
    return true;
  }

  function retry(item) {
    if (busy) return;
    setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, status: 'loading', error: null } : it)));
    run(item.id, item.question);
  }

  return { items, busy, ask, retry };
}
