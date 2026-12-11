import http from 'node:http';
import { spawn } from 'node:child_process';
import { normalizeTurn } from './contract.mjs';
import { runOpenClaw } from './openclaw.mjs';

const port = Number(process.env.PORT || 8787);
const token = process.env.AGENT_RUNTIME_TOKEN || '';
const binary = process.env.OPENCLAW_BIN || 'openclaw';
const host = process.env.AGENT_RUNTIME_HOST || '127.0.0.1';

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
async function readBody(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (Buffer.byteLength(text) > 100_000) throw Object.assign(new Error('Request too large'), { status: 413 });
  }
  try { return JSON.parse(text); }
  catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}
function execute(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') return json(res, 200, { status: 'ok', runtime: 'openclaw' });
  if (req.method !== 'POST' || req.url !== '/v1/turn') return json(res, 404, { error: 'Not found' });
  const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token || bearer !== token) return json(res, 403, { error: 'Forbidden' });
  try {
    const turn = normalizeTurn(await readBody(req));
    return json(res, 200, await runOpenClaw(turn, execute));
  } catch (error) {
    return json(res, error.status || 502, { error: error.message || 'Runtime failed' });
  }
}).listen(port, host);
