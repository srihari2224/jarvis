// Every request to the backend goes through this file.
// Components import these functions and never call fetch themselves.
import * as mock from './mock.js';

const BASE = '/api';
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

async function request(path, { method = 'GET', json, formData } = {}) {
  const headers = { 'X-User-Id': getUserId(), Accept: 'application/json' };
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (formData) {
    body = formData; // the browser sets the multipart Content-Type
  }

  let response;
  try {
    response = await fetch(BASE + path, { method, headers, body });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) throw new Error(errorMessage(data, response.status));
  if (data === null) throw new Error('The server sent a response that could not be read.');
  return data;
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

// POST /api/ask { question, paper_ids? }
// With paperIds, only those papers are searched.
export function askQuestion(question, paperIds) {
  const scoped = Array.isArray(paperIds) && paperIds.length > 0;
  if (USE_MOCK) return mock.askQuestion(question, scoped ? paperIds : undefined);
  const body = scoped ? { question, paper_ids: paperIds } : { question };
  return request('/ask', { method: 'POST', json: body });
}

// GET /api/sources/{chunk_id}
export function getSource(chunkId) {
  if (USE_MOCK) return mock.getSource(chunkId);
  return request(`/sources/${encodeURIComponent(chunkId)}`);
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
