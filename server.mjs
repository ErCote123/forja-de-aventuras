import { createServer } from 'node:http';
import { generateGemini, maxSourceBytes, normalize } from './docs/generator.mjs';
import { improvise, prepareDirector } from './docs/director-data.mjs';

const origin = process.env.WEB_ORIGIN || 'https://ercote123.github.io';
const key = process.env.GEMINI_API_KEY;
const dailyLimit = Number(process.env.GEMINI_DAILY_LIMIT) || 25;
const maxBody = Math.ceil(maxSourceBytes / 3) * 4 + 128000;
const perClient = new Map();
let active = 0;
let daily = { stamp: '', count: 0 };

function reply(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function reserve(req) {
  const now = new Date();
  const stamp = now.toISOString().slice(0, 10);
  if (daily.stamp !== stamp) daily = { stamp, count: 0 };
  for (const [ip, entry] of perClient) {
    if (entry.until <= now.getTime()) perClient.delete(ip);
  }
  const ip = req.headers['x-forwarded-for']?.split(',').at(-1)?.trim() || req.socket.remoteAddress;
  const entry = perClient.get(ip) || { until: now.getTime() + 3600000, count: 0 };
  if (entry.count >= 10 || daily.count >= dailyLimit || active >= 2) return false;
  entry.count++;
  perClient.set(ip, entry);
  daily.count++;
  active++;
  return true;
}

async function readJson(req, limit = maxBody) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) {
      req.resume();
      throw new Error('El archivo supera el límite de 10 MB.');
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

createServer(async (req, res) => {
  if (req.headers.origin === origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  res.setHeader('Vary', 'Origin');
  if (req.method === 'GET' && req.url === '/health') return reply(res, 200, { configured: Boolean(key) });
  if (!['/generate', '/prepare', '/improvise'].includes(req.url)) return reply(res, 404, { error: 'Ruta no encontrada.' });
  if (req.headers.origin !== origin) return reply(res, 403, { error: 'Origen no permitido.' });
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  if (req.method !== 'POST') return reply(res, 405, { error: 'Método no permitido.' });
  if (!key) return reply(res, 503, { error: 'Gemini compartido aún no está configurado. Puedes usar tu propia clave.' });
  if (Number(req.headers['content-length']) > maxBody) return reply(res, 413, { error: 'El archivo supera el límite de 10 MB.' });
  let data;
  try {
    data = await readJson(req);
    if (req.url === '/generate' && (!data?.settings || typeof data.settings !== 'object')) throw new Error('Falta la configuración de campaña.');
    if (req.url !== '/generate') data.campaign = normalize(data?.campaign);
  } catch (error) {
    return reply(res, 400, { error: error instanceof SyntaxError ? 'Solicitud inválida.' : error.message });
  }
  if (!reserve(req)) return reply(res, 429, { error: 'Se ha alcanzado el límite compartido de generación. Inténtalo más tarde o usa tu propia clave.' });
  const abort = new AbortController();
  res.once('close', () => { if (!res.writableEnded) abort.abort(); });
  try {
    const result = req.url === '/prepare' ? await prepareDirector(data.campaign, key, abort.signal)
      : req.url === '/improvise' ? await improvise(data.campaign, data.request, key, abort.signal)
      : await generateGemini(data.settings, key, data.source, { signal: abort.signal });
    reply(res, 200, result);
  } catch (error) {
    if (!res.destroyed) reply(res, 502, { error: error.name === 'TimeoutError' ? 'Gemini tardó demasiado.' : error instanceof TypeError ? 'No se pudo contactar con Gemini.' : error.message });
  } finally {
    active--;
  }
}).listen(Number(process.env.PORT) || 3000, '0.0.0.0');
