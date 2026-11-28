// Minimal same-origin proxy for Bhashini/ULCA text translation.
// Keep ULCA_USER_ID and ULCA_API_KEY in the server environment, never in browser code.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const CONFIG_URL = process.env.BHASHINI_CONFIG_URL || 'https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline';
const MAX_TEXTS = 100;
const MAX_BODY = 128 * 1024;
const root = __dirname;
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY) { reject(Object.assign(new Error('Request too large'), { status: 413 })); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); } catch { reject(Object.assign(new Error('Invalid JSON body'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}
async function readResponse(response) {
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!response.ok) {
    const reason = data && (data.message || data.error || data.detail);
    throw new Error(`Bhashini returned HTTP ${response.status}${reason ? `: ${String(reason).slice(0, 240)}` : ''}`);
  }
  if (!data) throw new Error('Bhashini returned an unreadable response');
  return data;
}
async function translate({ sourceLanguage, targetLanguage, texts }) {
  const userId = process.env.ULCA_USER_ID;
  const apiKey = process.env.ULCA_API_KEY;
  if (!userId || !apiKey) throw new Error('Bhashini credentials are not configured on the server. Set ULCA_USER_ID and ULCA_API_KEY.');

  const commonHeaders = { 'Content-Type': 'application/json', userID: userId, ulcaApiKey: apiKey };
  const configResponse = await fetch(CONFIG_URL, {
    method: 'POST', headers: commonHeaders,
    body: JSON.stringify({ pipelineTasks: [{ taskType: 'translation', config: { language: { sourceLanguage, targetLanguage } } }] })
  });
  const pipeline = await readResponse(configResponse);
  const endpoint = pipeline.pipelineInferenceAPIEndPoint || pipeline.pipelineInferenceApiEndPoint || {};
  const callbackUrl = endpoint.callbackUrl || endpoint.callbackURL || endpoint.url;
  const pipelineId = (pipeline.pipelineResponseConfig || []).find(item => item && item.config && item.config.pipelineId)?.config.pipelineId || pipeline.pipelineId;
  if (!callbackUrl) throw new Error('Bhashini config response did not include an inference callback URL');

  const inferenceKey = endpoint.inferenceApiKey || endpoint.inferenceAPIKey;
  const headers = { 'Content-Type': 'application/json' };
  if (inferenceKey && inferenceKey.name && inferenceKey.value) headers[inferenceKey.name] = inferenceKey.value;
  else Object.assign(headers, { userID: userId, ulcaApiKey: apiKey });

  const computeBody = {
    pipelineTasks: [{ taskType: 'translation', config: { language: { sourceLanguage, targetLanguage } } }],
    inputData: { input: texts.map(source => ({ source })) }
  };
  if (pipelineId) computeBody.pipelineId = pipelineId;
  const computeResponse = await fetch(callbackUrl, { method: 'POST', headers, body: JSON.stringify(computeBody) });
  const result = await readResponse(computeResponse);
  const output = result.pipelineResponse?.find(item => item.taskType === 'translation')?.output || result.pipelineResponse?.[0]?.output;
  if (!Array.isArray(output) || output.length !== texts.length) throw new Error('Bhashini returned an unexpected translation result');
  return output.map(item => {
    const value = item && (item.target || item.output || item.translation);
    if (typeof value !== 'string') throw new Error('Bhashini returned an empty translation');
    return value;
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'POST' && url.pathname === '/api/translate') {
    try {
      const body = await readJson(req);
      const { sourceLanguage, targetLanguage, texts } = body;
      if (typeof sourceLanguage !== 'string' || typeof targetLanguage !== 'string' || !/^[a-z]{2,3}$/.test(sourceLanguage) || !/^[a-z]{2,3}$/.test(targetLanguage)) return send(res, 400, { error: 'Use valid Bhashini language codes.' });
      if (!Array.isArray(texts) || texts.length < 1 || texts.length > MAX_TEXTS || texts.some(text => typeof text !== 'string' || text.length > 2000)) return send(res, 400, { error: `Send 1–${MAX_TEXTS} text strings, each no longer than 2,000 characters.` });
      const translations = await translate({ sourceLanguage, targetLanguage, texts });
      return send(res, 200, { translations });
    } catch (error) {
      const status = error.status || 502;
      console.error('[translation]', error.message);
      return send(res, status, { error: status === 400 || status === 413 ? error.message : `Translation failed: ${error.message}` });
    }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { return send(res, 400, { error: 'Invalid path' }); }
  if (pathname === '/') pathname = '/index.html';
  const file = path.resolve(root, `.${pathname}`);
  if (!file.startsWith(`${root}${path.sep}`) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Not found' });
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
});
server.listen(PORT, HOST, () => console.log(`Neurova listening on http://${HOST}:${PORT}`));
