// Every request to the backend goes through this file.
// Components import these functions and never call fetch themselves.
import * as mock from './mock.js';

const BASE = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api`;
const USER_ID_KEY = 'researchiq_user_id';

export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const FINAL_STATUSES = ['ready', 'failed', 'rejected'];

let cachedUserId = null;

function randomId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  // randomUUID needs a secure context; getRandomValues does not.
  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// A random ID created once and kept in localStorage.
export function getUserId() {
  if (cachedUserId) return cachedUserId;
  let id = null;
  try {
    id = window.localStorage.getItem(USER_ID_KEY);
  } catch {
    // localStorage can be blocked; fall back to an ID for this session only.
  }
  if (!id) {
    id = randomId();
    try {
      window.localStorage.setItem(USER_ID_KEY, id);
    } catch {
      // ignore
    }
  }
  cachedUserId = id;
  return id;
}

function errorMessage(data, status) {
  const detail = data && data.detail;
  if (typeof detail === 'string' && detail) return detail;
  // FastAPI validation errors send detail as a list of { msg }.
  if (Array.isArray(detail)) {
    const messages = detail.map((d) => d && d.msg).filter(Boolean);
    if (messages.length) return messages.join('; ');
  }
  return `Request failed (status ${status}).`;
}

async function request(path, { method = 'GET', json, formData, signal } = {}) {
  const headers = { 'X-User-Id': getUserId(), Accept: 'application/json' };
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (formData) {
    body = formData; // the browser sets the multipart Content-Type
  }

  const response = await send(BASE + path, { method, headers, body, signal });
  const data = await readJson(response);
  if (!response.ok) throw new Error(errorMessage(data, response.status));
  if (data === null) throw new Error('The server sent a response that could not be read.');
  return data;
}

// fetch, with one clear message for network problems. A cancel stays an AbortError.
async function send(url, options) {
  try {
    return await fetch(url, options);
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// GET /api/papers?scope=user|global
export function listPapers(scope) {
  if (USE_MOCK) return mock.listPapers(scope);
  return request(`/papers?scope=${encodeURIComponent(scope)}`);
}

// POST /api/papers (multipart: file, scope)
export function uploadPaper(file, scope) {
  if (USE_MOCK) return mock.uploadPaper(file, scope);
  const formData = new FormData();
  formData.append('file', file);
  formData.append('scope', scope);
  return request('/papers', { method: 'POST', formData });
}

// GET /api/papers/{paper_id}/status
export function getPaperStatus(paperId) {
  if (USE_MOCK) return mock.getPaperStatus(paperId);
  return request(`/papers/${encodeURIComponent(paperId)}/status`);
}

// POST /api/ask/stream { question, paper_ids?, history? }
// The answer arrives as server-sent events: "step" events while the backend
// works, then one "done" (with the same result as POST /api/ask) or "error".
// onStep gets each { step, detail }. Cancel with `signal`.
// If the stream endpoint does not exist (404), POST /api/ask is used instead.
export async function askStream({ question, paperIds, history }, { signal, onStep } = {}) {
  const body = { question };
  if (Array.isArray(paperIds) && paperIds.length > 0) body.paper_ids = paperIds;
  if (Array.isArray(history) && history.length > 0) body.history = history.slice(-3);
  if (USE_MOCK) return mock.askStream(body, { signal, onStep });

  const response = await send(`${BASE}/ask/stream`, {
    method: 'POST',
    headers: { 'X-User-Id': getUserId(), 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal,
  });
  if (response.status === 404) return request('/ask', { method: 'POST', json: body, signal });
  if (!response.ok) throw new Error(errorMessage(await readJson(response), response.status));
  if (!response.body) throw new Error('The server sent a response that could not be read.');
  return readEvents(response.body, onStep);
}

// Reads "data: {json}" events. An event can be split across chunks, so text
// is kept until the blank line that ends the event arrives.
async function readEvents(stream, onStep) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : blocks.pop();
      for (const block of blocks) {
        const event = parseEvent(block);
        if (event?.type === 'step') onStep?.({ step: event.step, detail: event.detail });
        else if (event?.type === 'done') return event.result;
        else if (event?.type === 'error') throw new Error(event.detail || 'The answer could not be finished.');
      }
      if (done) break;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  throw new Error('The answer stopped before it was finished.');
}

function parseEvent(block) {
  const data = block
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).replace(/^ /, ''))
    .join('\n');
  if (!data) return null;
  try {
    const event = JSON.parse(data);
    return event && typeof event === 'object' ? event : null;
  } catch {
    return null;
  }
}

// GET /api/sources/{chunk_id}. Sources do not change, so each is loaded once.
const sourceCache = new Map();
export function getSource(chunkId) {
  const key = String(chunkId);
  if (!sourceCache.has(key)) {
    const promise = USE_MOCK ? mock.getSource(chunkId) : request(`/sources/${encodeURIComponent(key)}`);
    promise.catch(() => sourceCache.delete(key));
    sourceCache.set(key, promise);
  }
  return sourceCache.get(key);
}

// POST /api/compare { paper_ids } (always exactly two)
export function comparePapers(paperIds) {
  if (USE_MOCK) return mock.comparePapers(paperIds);
  return request('/compare', { method: 'POST', json: { paper_ids: paperIds } });
}

// POST /api/synthesis {}
export function generateInsights() {
  if (USE_MOCK) return mock.generateInsights();
  return request('/synthesis', { method: 'POST', json: {} });
}
