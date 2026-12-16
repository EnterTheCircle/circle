#!/usr/bin/env node
/**
 * Local-only Circle Ops dashboard.
 * Binds to 127.0.0.1 — not reachable from other machines.
 *
 *   npm run ops
 *   → http://127.0.0.1:4747
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { loadEnv } from '../server/src/loadEnv.js';

loadEnv();
for (const name of ['.env.local', '.env']) {
  const p = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', name);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const key = t.slice(0, eq).trim();
    let val = t.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number(process.env.OPS_PORT || 4747);
const API =
  process.env.CIRCLE_API_URL?.trim() ||
  process.env.EXPO_PUBLIC_API_URL?.trim() ||
  'https://circle-api-uk0t.onrender.com';
const LOCAL_PASS = process.env.OPS_LOCAL_PASS?.trim() || '';
const ENV_TOKEN = process.env.OPS_FOUNDER_TOKEN?.trim() || '';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

/** @type {Map<string, { token: string; user: object; expires: number }>} */
const sessions = new Map();

function isFounderUser(user) {
  const u = String(user?.username || '').toLowerCase();
  if (u === 'founder' || u === 'suryakanna' || u === 'suryakhanna') return true;
  const name = String(user?.name || '').toLowerCase();
  return /surya/.test(name) && /khanna/.test(name);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setSessionCookie(res, sid) {
  res.setHeader(
    'Set-Cookie',
    `circle_ops=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  );
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'circle_ops=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
}

function getSession(req) {
  const sid = parseCookies(req).circle_ops;
  if (!sid) return null;
  const s = sessions.get(sid);
  if (!s || s.expires < Date.now()) {
    sessions.delete(sid);
    return null;
  }
  return s;
}

async function apiFetch(apiPath, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${API.replace(/\/$/, '')}${apiPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {
      ok: false,
      error:
        res.status === 404
          ? `API route missing (${apiPath}). Deploy circle-api, then refresh.`
          : `Bad API response (${res.status}).`,
      undeployed: res.status === 404,
    };
  }
  return { status: res.status, data };
}

/** True if this token can hit founder stats (source of truth). */
async function assertFounderAccess(token, user) {
  if (isFounderUser(user)) return { ok: true };
  const probe = await apiFetch('/founder/stats', { token });
  if (probe.status === 200 && probe.data?.ok !== false && probe.data?.totals) {
    return { ok: true };
  }
  if (probe.status === 403) {
    return { ok: false, error: 'Founder only. This account cannot open Ops.' };
  }
  // Stats route exists but auth failed, or undeployed — still allow known founder names.
  if (isFounderUser(user)) return { ok: true };
  return {
    ok: false,
    error:
      probe.data?.error ||
      'Could not verify founder access. Use your Circle founder login, or set OPS_FOUNDER_TOKEN.',
  };
}

function createSession(res, token, user) {
  const sid = crypto.randomBytes(24).toString('hex');
  sessions.set(sid, {
    token,
    user: user || { name: 'Founder', username: 'founder' },
    expires: Date.now() + SESSION_TTL_MS,
  });
  setSessionCookie(res, sid);
  return sid;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendHtml(res, status, file) {
  const html = fs.readFileSync(file, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Frame-Options': 'DENY',
  });
  res.end(html);
}

function openBrowser(url) {
  if (process.env.OPS_NO_OPEN === '1') return;
  try {
    if (process.platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' });
    else if (process.platform === 'win32') spawn('cmd', ['/c', 'start', url], { detached: true, stdio: 'ignore' });
    else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
  } catch {
    /* ignore */
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const { pathname } = url;

  try {
    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      return sendHtml(res, 200, path.join(__dirname, 'public', 'index.html'));
    }

    if (req.method === 'GET' && pathname === '/api/meta') {
      return sendJson(res, 200, {
        ok: true,
        api: API,
        host: HOST,
        passRequired: Boolean(LOCAL_PASS),
        tokenEnv: Boolean(ENV_TOKEN),
        signedIn: Boolean(getSession(req)),
      });
    }

    if (req.method === 'POST' && pathname === '/api/login') {
      const body = await readBody(req);
      if (LOCAL_PASS && body.localPass !== LOCAL_PASS) {
        return sendJson(res, 403, { ok: false, error: 'Wrong local passcode.' });
      }

      // Path A: paste a Circle session token (or use OPS_FOUNDER_TOKEN).
      const pasted = String(body.token || '').trim() || ENV_TOKEN;
      if (body.useEnvToken || (pasted && !body.password && !body.username)) {
        const token = pasted;
        if (!token) {
          return sendJson(res, 400, {
            ok: false,
            error: 'No token. Paste a founder session token, or set OPS_FOUNDER_TOKEN.',
          });
        }
        const me = await apiFetch('/me', { token });
        const user = me.data?.user || { name: 'Founder', username: 'founder' };
        const access = await assertFounderAccess(token, user);
        if (!access.ok) return sendJson(res, 403, { ok: false, error: access.error });
        createSession(res, token, user);
        return sendJson(res, 200, {
          ok: true,
          user: { name: user.name, username: user.username },
        });
      }

      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      if (!username || !password) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Enter founder username/phone + password, or paste a session token.',
        });
      }
      const { status, data } = await apiFetch('/auth/signin', {
        method: 'POST',
        body: { username, password },
      });
      if (!data.ok || !data.token) {
        return sendJson(res, status || 401, {
          ok: false,
          error: data.error || 'Sign in failed.',
        });
      }
      const access = await assertFounderAccess(data.token, data.user);
      if (!access.ok) {
        return sendJson(res, 403, { ok: false, error: access.error });
      }
      createSession(res, data.token, data.user);
      return sendJson(res, 200, {
        ok: true,
        user: { name: data.user.name, username: data.user.username },
      });
    }

    if (req.method === 'POST' && pathname === '/api/logout') {
      const sid = parseCookies(req).circle_ops;
      if (sid) sessions.delete(sid);
      clearSessionCookie(res);
      return sendJson(res, 200, { ok: true });
    }

    const session = getSession(req);
    if (!session) {
      if (pathname.startsWith('/api/')) {
        return sendJson(res, 401, { ok: false, error: 'Sign in required.' });
      }
      res.writeHead(404);
      return res.end('Not found');
    }

    if (req.method === 'GET' && pathname === '/api/me') {
      return sendJson(res, 200, {
        ok: true,
        user: { name: session.user.name, username: session.user.username },
      });
    }

    if (req.method === 'GET' && pathname === '/api/stats') {
      const { status, data } = await apiFetch('/founder/stats', { token: session.token });
      if (status === 404 || data.undeployed) {
        return sendJson(res, 200, {
          ok: true,
          undeployed: true,
          totals: { visits: 0, uniqueVisitors: 0, signups: 0, connects: 0, connectAsks: 0 },
          today: { visits: 0, signups: 0, connects: 0 },
          last14Days: [],
          topPaths: [],
          recentSignups: [],
          recentConnects: [],
          activity: [],
          warning: 'Founder stats route not on live API yet — Manual Deploy circle-api.',
        });
      }
      return sendJson(res, status, data);
    }

    if (req.method === 'GET' && pathname === '/api/accounts') {
      const { status, data } = await apiFetch('/founder/accounts', { token: session.token });
      if (status === 404 || data.undeployed) {
        return sendJson(res, 200, {
          ok: true,
          accounts: [],
          undeployed: true,
          warning: 'Accounts list is not on the live API yet. Deploy circle-api, then refresh.',
        });
      }
      return sendJson(res, status, data);
    }

    if (req.method === 'GET' && pathname === '/api/activity') {
      const limit = url.searchParams.get('limit') || '80';
      const { status, data } = await apiFetch(
        `/founder/activity?limit=${encodeURIComponent(limit)}`,
        { token: session.token }
      );
      if (status === 404 || data.undeployed) {
        return sendJson(res, 200, {
          ok: true,
          activity: [],
          undeployed: true,
          warning: 'Activity API not deployed yet. Manual Deploy circle-api, then refresh.',
        });
      }
      return sendJson(res, status, data);
    }

    if (req.method === 'GET' && pathname === '/api/gate-reports') {
      const statusQ = url.searchParams.get('status') || 'open';
      const { status, data } = await apiFetch(
        `/founder/gate-reports?status=${encodeURIComponent(statusQ)}`,
        { token: session.token }
      );
      if (status === 404 || data.undeployed) {
        return sendJson(res, 200, {
          ok: true,
          reports: [],
          undeployed: true,
          warning:
            'Gate-report API is not deployed yet. Manual Deploy circle-api, then refresh. Local Ops itself is fine.',
        });
      }
      return sendJson(res, status, data);
    }

    if (req.method === 'POST' && pathname.startsWith('/api/gate-reports/') && pathname.endsWith('/review')) {
      const id = pathname.split('/')[3];
      const { status, data } = await apiFetch(`/founder/gate-reports/${encodeURIComponent(id)}/review`, {
        method: 'POST',
        token: session.token,
        body: {},
      });
      return sendJson(res, status, data);
    }

    if (req.method === 'POST' && pathname.startsWith('/api/gate-reports/') && pathname.endsWith('/decide')) {
      const id = pathname.split('/')[3];
      const body = await readBody(req);
      const { status, data } = await apiFetch(`/founder/gate-reports/${encodeURIComponent(id)}/decide`, {
        method: 'POST',
        token: session.token,
        body,
      });
      return sendJson(res, status, data);
    }

    if (req.method === 'GET' && pathname === '/api/bug-reports') {
      const statusQ = url.searchParams.get('status') || 'open';
      const { status, data } = await apiFetch(
        `/founder/bug-reports?status=${encodeURIComponent(statusQ)}`,
        { token: session.token }
      );
      if (status === 404 || data.undeployed) {
        return sendJson(res, 200, {
          ok: true,
          reports: [],
          undeployed: true,
          warning:
            'Bug-report API is not deployed yet. Manual Deploy circle-api, then refresh.',
        });
      }
      return sendJson(res, status, data);
    }

    if (req.method === 'POST' && pathname.startsWith('/api/bug-reports/') && pathname.endsWith('/review')) {
      const id = pathname.split('/')[3];
      const { status, data } = await apiFetch(`/founder/bug-reports/${encodeURIComponent(id)}/review`, {
        method: 'POST',
        token: session.token,
        body: {},
      });
      return sendJson(res, status, data);
    }

    if (req.method === 'POST' && pathname.startsWith('/api/bug-reports/') && pathname.endsWith('/fix')) {
      const id = pathname.split('/')[3];
      const body = await readBody(req);
      const { status, data } = await apiFetch(`/founder/bug-reports/${encodeURIComponent(id)}/fix`, {
        method: 'POST',
        token: session.token,
        body,
      });
      return sendJson(res, status, data);
    }

    if (req.method === 'POST' && pathname.startsWith('/api/bug-reports/') && pathname.endsWith('/decide')) {
      const id = pathname.split('/')[3];
      const body = await readBody(req);
      const { status, data } = await apiFetch(`/founder/bug-reports/${encodeURIComponent(id)}/decide`, {
        method: 'POST',
        token: session.token,
        body,
      });
      return sendJson(res, status, data);
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    console.error(err);
    sendJson(res, 500, { ok: false, error: err.message || 'Server error' });
  }
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already in use.`);
    console.error(`Open http://${HOST}:${PORT} — Ops may already be running.`);
    console.error(`Or: OPS_PORT=4748 npm run ops\n`);
    openBrowser(`http://${HOST}:${PORT}`);
    process.exit(0);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log(`\nCircle Ops (local only)`);
  console.log(`  → ${url}`);
  console.log(`  API ${API}`);
  console.log(`  Bound to ${HOST} — not reachable from other devices.`);
  if (LOCAL_PASS) console.log(`  Local passcode required (OPS_LOCAL_PASS).`);
  if (ENV_TOKEN) console.log(`  OPS_FOUNDER_TOKEN is set — you can sign in with one click.`);
  console.log(`  Sign in with your founder Circle account.\n`);
  openBrowser(url);
});
