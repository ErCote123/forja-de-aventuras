import { createServer } from 'node:http';
import { generateGemini, maxSourceBytes, normalize } from './docs/generator.mjs';
import { clip, improvise, normalizeKit, prepareDirector, visualThemes } from './docs/director-data.mjs';

const origin = process.env.WEB_ORIGIN || 'https://ercote123.github.io';
const key = process.env.GEMINI_API_KEY;
const dailyLimit = Number(process.env.GEMINI_DAILY_LIMIT) || 25;
const maxBody = Math.ceil(maxSourceBytes / 3) * 4 + 128000;
const perClient = new Map();
const tables = new Map();
const tableTTL = 3 * 60 * 60 * 1000;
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

async function tableRoute(req, res, id) {
  const now = Date.now();
  for (const [room, value] of tables) {
    if (value.until < now) tables.delete(room);
  }
  const previous = tables.get(id);
  if (req.method === 'GET') return previous
    ? reply(res, 200, previous.board)
    : reply(res, 404, { error: 'La mesa aún no está compartida o ya ha caducado.' });
  if (req.method !== 'POST') return reply(res, 405, { error: 'Método no permitido.' });
  if (Number(req.headers['content-length']) > 16000) return reply(res, 413, { error: 'Vista de jugadores demasiado grande.' });
  try {
    const { writer, board, close } = await readJson(req, 16000);
    if (!/^[0-9a-f-]{36}$/.test(writer) || (!board && close !== true)) return reply(res, 400, { error: 'Mesa inválida.' });
    const latest = tables.get(id);
    if (latest && latest.writer !== writer) return reply(res, 403, { error: 'Solo el director puede publicar en esa mesa.' });
    if (close === true) {
      tables.delete(id);
      return reply(res, 200, { ok: true });
    }
    if (!latest && tables.size >= 300) return reply(res, 503, { error: 'No hay espacio para otra mesa.' });
    const theme = Object.hasOwn(visualThemes, board.theme) ? board.theme : 'gothic';
    const map = board.map ? normalizeKit({ theme, scenes: [{ title: 'Mapa', map: board.map }] }).scenes[0].map : null;
    const tokens = map && Array.isArray(board.tokens) ? board.tokens.slice(0, 30).flatMap(token => {
      if (!Number.isInteger(token?.x) || !Number.isInteger(token?.y) || token.x < 0 || token.x >= 30 || token.y < 0 || token.y >= 20) return [];
      return [{ id: clip(token.id, 40), name: clip(token.name, 45), color: /^#[0-9a-f]{6}$/i.test(token.color) ? token.color : '#edbd79', x: token.x, y: token.y }];
    }) : [];
    tables.set(id, { writer, until: now + tableTTL, board: {
      theme, title: clip(board.title, 120), narration: clip(board.narration, 1000), extra: clip(board.extra, 500),
      map, tokens, grid: Boolean(board.grid),
    } });
    reply(res, 200, { ok: true });
  } catch {
    reply(res, 400, { error: 'No se pudo leer la vista de jugadores.' });
  }
}

createServer(async (req, res) => {
  if (req.headers.origin === origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  res.setHeader('Vary', 'Origin');
  if (req.method === 'GET' && req.url === '/health') return reply(res, 200, { configured: Boolean(key) });
  const room = /^\/table\/([0-9a-f-]{36})$/.exec(req.url);
  if (room && req.method === 'GET') return tableRoute(req, res, room[1]);
  if (!room && !['/generate', '/prepare', '/improvise'].includes(req.url)) return reply(res, 404, { error: 'Ruta no encontrada.' });
  if (req.headers.origin !== origin) return reply(res, 403, { error: 'Origen no permitido.' });
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  if (req.method !== 'POST') return reply(res, 405, { error: 'Método no permitido.' });
  if (room) return tableRoute(req, res, room[1]);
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
