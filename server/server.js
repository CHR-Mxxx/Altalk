/* Altalk local helper.
 *
 * 1. AI proxy: keeps the DeepSeek / Agnes / OpenAI-compatible key out of the page.
 *    POST /api/chat
 * 2. Recording sink: saves browser-recorded WebM files to the Desktop folder.
 *    POST /api/record?name=...
 */
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CONFIG_PATH = process.env.ALTALK_CONFIG_PATH || path.join(__dirname, 'config.json');
const DEFAULT_BASE = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-chat';
const DEFAULT_PORT = 5190;
const RECORD_DIR = path.join(os.homedir(), 'Desktop', 'Altalk 录制');

function readConfig() {
  let file = {};
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^\uFEFF/, '');
    file = JSON.parse(raw);
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[altalk] config.json:', err.message);
  }
  const baseUrl = String(process.env.DEEPSEEK_BASE_URL || file.baseUrl || DEFAULT_BASE).trim().replace(/\/+$/, '');
  // 按上游地址分别保存 Key：Agnes 海外源与国内源账号/key 不通用。
  const keys = {};
  if (file.keys && typeof file.keys === 'object' && !Array.isArray(file.keys)) {
    Object.keys(file.keys).forEach((k) => {
      const key = String(file.keys[k] || '').trim();
      if (key) keys[String(k).trim().replace(/\/+$/, '')] = key;
    });
  }
  if (process.env.AGNES_INTL_API_KEY) keys['https://apihub.agnes-ai.com/v1'] = process.env.AGNES_INTL_API_KEY.trim();
  if (process.env.AGNES_CN_API_KEY) keys['https://api.agnes-ai.cn/v1'] = process.env.AGNES_CN_API_KEY.trim();
  return {
    apiKey: String(process.env.DEEPSEEK_API_KEY || file.apiKey || '').trim(),
    baseUrl,
    model: String(process.env.DEEPSEEK_MODEL || file.model || DEFAULT_MODEL).trim(),
    port: Number(process.env.ALTALK_AI_PORT || file.port || DEFAULT_PORT),
    keys
  };
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400'
};

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...CORS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function cleanMessages(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((m) => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string')
    .slice(-24)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 12000) }));
}

function upstreamUrl(baseUrl) {
  if (/\/chat\/completions$/i.test(baseUrl)) return baseUrl;
  return baseUrl + '/chat/completions';
}

async function handleChat(req, res) {
  const config = readConfig();
  const authHeader = String(req.headers.authorization || '');
  const clientKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  let payload;
  try {
    payload = JSON.parse((await readBody(req)).toString('utf8'));
  } catch (err) {
    send(res, 400, { error: '请求不是合法的 JSON' });
    return;
  }

  const requestedBase = String(payload.baseUrl || '').trim();
  const baseUrl = (requestedBase || config.baseUrl).replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) {
    send(res, 400, { error: '上游地址需要以 http:// 或 https:// 开头' });
    return;
  }
  const sameUpstream = !requestedBase || requestedBase.replace(/\/+$/, '') === config.baseUrl.replace(/\/+$/, '');
  const apiKey = clientKey || config.keys[baseUrl] || (sameUpstream ? config.apiKey : '');
  const isLocalUpstream = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(baseUrl);
  if (!apiKey && !isLocalUpstream) {
    send(res, 503, {
      error: '还没有配置 API Key。请把 key 填进 server/config.json 的 apiKey，或在「AI 接口」里填写 Key，然后重试。',
      code: 'missing_api_key'
    });
    return;
  }

  const messages = cleanMessages(payload.messages);
  if (!messages.length) {
    send(res, 400, { error: 'messages 不能为空' });
    return;
  }

  const model = String(payload.model || config.model || DEFAULT_MODEL).slice(0, 80);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55000);
  try {
    const upstream = await fetch(upstreamUrl(baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: 'Bearer ' + apiKey } : {})
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: Math.min(1.4, Math.max(0, Number(payload.temperature) || 0.9)),
        max_tokens: Math.min(1200, Math.max(64, Number(payload.max_tokens) || 420)),
        stream: false
      }),
      signal: controller.signal
    });

    const text = await upstream.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (err) {
      send(res, 502, { error: 'AI 服务返回了非 JSON 响应', detail: text.slice(0, 240) });
      return;
    }
    if (!upstream.ok) {
      const detail = data && data.error && (data.error.message || data.error);
      send(res, 502, { error: 'AI 服务返回错误：' + (detail || upstream.status), status: upstream.status });
      return;
    }
    const choice = data.choices && data.choices[0] && data.choices[0].message;
    const reply = String(
      (choice && typeof choice.content === 'string' ? choice.content : '') || data.reply || data.content || ''
    ).trim();
    if (!reply) {
      send(res, 502, { error: 'AI 返回了空内容' });
      return;
    }
    send(res, 200, { reply, model: data.model || model, usage: data.usage || null });
  } catch (err) {
    if (err.name === 'AbortError') send(res, 504, { error: 'AI 请求超时，请稍后重试' });
    else send(res, 502, { error: '无法连接 AI 服务：' + err.message });
  } finally {
    clearTimeout(timer);
  }
}

function safeName(value) {
  const base = String(value || 'Altalk').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80);
  return base || 'Altalk';
}

async function handleRecord(req, res) {
  const url = new URL(req.url, 'http://127.0.0.1');
  let raw;
  try {
    raw = await readBody(req, 250 * 1024 * 1024);
  } catch (err) {
    send(res, 413, { error: '录像文件过大，或上传中断。' });
    return;
  }
  if (!raw.length) {
    send(res, 400, { error: '收到空的录像文件。' });
    return;
  }
  try {
    fs.mkdirSync(RECORD_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const requested = safeName(url.searchParams.get('name'));
    const name = `${requested}-${stamp}.webm`;
    const full = path.join(RECORD_DIR, name);
    fs.writeFileSync(full, raw);
    console.log(`[altalk] recording saved: ${full} (${raw.length} bytes)`);
    send(res, 200, { ok: true, path: full, name, size: raw.length, dir: RECORD_DIR });
  } catch (err) {
    send(res, 500, { error: '保存录像失败：' + err.message });
  }
}

function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      res.end();
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/health') {
      const config = readConfig();
      send(res, 200, {
        ok: true,
        configured:
          Boolean(config.apiKey) ||
          Object.keys(config.keys).length > 0 ||
          /^https?:\/\/(127\.0\.0\.1|localhost)/i.test(config.baseUrl),
        model: config.model,
        baseUrl: config.baseUrl,
        keySources: Object.keys(config.keys),
        recordDir: RECORD_DIR
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/chat') {
      await handleChat(req, res);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/record') {
      await handleRecord(req, res);
      return;
    }
    send(res, 404, { error: 'Not found' });
  });
}

function startServer(portOverride) {
  const server = createServer();
  server.requestTimeout = 0;
  const port = Number(portOverride || readConfig().port || DEFAULT_PORT);
  return new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', onError);
      const config = readConfig();
      console.log(`[altalk] listening on http://127.0.0.1:${port}`);
      console.log(`[altalk] model=${config.model} base=${config.baseUrl} key=${config.apiKey ? 'configured' : 'missing'}`);
      console.log(`[altalk] recordings -> ${RECORD_DIR}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[altalk] failed to start:', err && err.message ? err.message : err);
    process.exitCode = 1;
  });
}

module.exports = { startServer, createServer, readConfig };
