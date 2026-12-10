// Chats live here, outside React, so an answer keeps arriving while the user is
// on another page. Chats are saved in localStorage (up to 20); if storage is
// blocked they are kept for this visit only.
import { useSyncExternalStore } from 'react';
import { askStream } from './api.js';

const STORAGE_KEY = 'researchiq_chats';
const MAX_CHATS = 20;
const HISTORY_SIZE = 3;

// thread: { id, title, persist, messages, updatedAt }
// message: { id, question, paperIds, status: waiting|done|error|stopped,
//            step, steps: [{ step, detail, at }], startedAt, elapsedMs, result, error, run }
let threads = load();
const listeners = new Set();
const controllers = new Map(); // message id -> AbortController

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function load() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved
      .filter((t) => t && typeof t.id === 'string' && Array.isArray(t.messages))
      .map((t) => ({
        ...t,
        persist: true,
        // A request cannot survive a reload.
        messages: t.messages.map((m) =>
          m.status === 'waiting' ? { ...m, status: 'error', error: 'The page was closed before the answer arrived.' } : m,
        ),
      }));
  } catch {
    return [];
  }
}

function save() {
  try {
    const kept = threads.filter((t) => t.persist).slice(0, MAX_CHATS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
  } catch {
    // Storage is blocked or full: the chats stay in memory.
  }
}

function commit(next) {
  // Newest first; only the newest 20 saved chats are kept.
  const sorted = [...next].sort((a, b) => b.updatedAt - a.updatedAt);
  let saved = 0;
  threads = sorted.filter((t) => !t.persist || ++saved <= MAX_CHATS);
  save();
  listeners.forEach((listener) => listener());
}

function updateMessage(threadId, messageId, change) {
  commit(
    threads.map((t) =>
      t.id !== threadId
        ? t
        : { ...t, messages: t.messages.map((m) => (m.id === messageId ? { ...m, ...change(m) } : m)) },
    ),
  );
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getThreads = () => threads;

export function useThreads() {
  return useSyncExternalStore(subscribe, getThreads);
}

export function useThread(id) {
  const all = useThreads();
  return id ? all.find((t) => t.id === id) || null : null;
}

export function isBusy(thread) {
  return Boolean(thread?.messages.some((m) => m.status === 'waiting'));
}

// The last finished questions and answers before a message, for follow-ups.
function historyBefore(thread, messageId) {
  const index = thread.messages.findIndex((m) => m.id === messageId);
  return thread.messages
    .slice(0, index)
    .filter((m) => m.status === 'done' && typeof m.result?.answer === 'string')
    .slice(-HISTORY_SIZE)
    .map((m) => ({ question: m.question, answer: m.result.answer }));
}

async function run(threadId, messageId) {
  const thread = threads.find((t) => t.id === threadId);
  const message = thread?.messages.find((m) => m.id === messageId);
  if (!message) return;

  const token = newId();
  const startedAt = Date.now();
  const controller = new AbortController();
  controllers.set(messageId, controller);
  const history = historyBefore(thread, messageId);
  updateMessage(threadId, messageId, () => ({
    status: 'waiting',
    run: token,
    step: null,
    steps: [],
    startedAt,
    elapsedMs: 0,
    result: null,
    error: null,
  }));

  // Changes from an old run (stopped, or retried since) are ignored.
  const apply = (change) =>
    updateMessage(threadId, messageId, (m) => (m.run === token && m.status === 'waiting' ? change(m) : {}));

  try {
    const result = await askStream(
      { question: message.question, paperIds: message.paperIds, history },
      {
        signal: controller.signal,
        onStep: ({ step, detail }) =>
          apply((m) => ({
            step,
            steps: [...m.steps, { step, detail: typeof detail === 'string' ? detail : null, at: Date.now() - startedAt }],
          })),
      },
    );
    apply(() => ({ status: 'done', result: result || {}, elapsedMs: Date.now() - startedAt }));
  } catch (err) {
    if (err?.name !== 'AbortError') {
      apply(() => ({ status: 'error', error: err?.message || 'Something went wrong.', elapsedMs: Date.now() - startedAt }));
    }
  } finally {
    if (controllers.get(messageId) === controller) controllers.delete(messageId);
  }
}

// Adds a question to a chat (creating the chat when needed) and starts it.
// Returns the chat id.
export function send({ threadId, question, paperIds = [], persist = true }) {
  const text = question.trim();
  let thread = threadId ? threads.find((t) => t.id === threadId) : null;
  if (!text || isBusy(thread)) return thread?.id || null;

  const message = { id: newId(), question: text, paperIds, status: 'waiting', steps: [], startedAt: Date.now() };
  if (thread) {
    thread = { ...thread, messages: [...thread.messages, message], updatedAt: Date.now() };
    commit(threads.map((t) => (t.id === thread.id ? thread : t)));
  } else {
    thread = { id: threadId || newId(), title: text, persist, messages: [message], updatedAt: Date.now() };
    commit([thread, ...threads]);
  }
  run(thread.id, message.id);
  return thread.id;
}

export function stop(threadId, messageId) {
  controllers.get(messageId)?.abort();
  updateMessage(threadId, messageId, (m) =>
    m.status === 'waiting' ? { status: 'stopped', elapsedMs: Date.now() - m.startedAt } : {},
  );
}

export function retry(threadId, messageId) {
  const thread = threads.find((t) => t.id === threadId);
  if (thread && !isBusy(thread)) run(threadId, messageId);
}

export function deleteThread(threadId) {
  const thread = threads.find((t) => t.id === threadId);
  thread?.messages.forEach((m) => controllers.get(m.id)?.abort());
  commit(threads.filter((t) => t.id !== threadId));
}
