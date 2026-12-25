import { seedFor } from './director-data.mjs';

export const api = 'https://forja-de-aventuras-api.onrender.com';

export async function serverRequest(path, payload, signal) {
  const response = await fetch(api + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(240000)]) : AbortSignal.timeout(150000),
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'El servidor no pudo completar la solicitud.');
  return data;
}

export function tableChannel(id) {
  return typeof BroadcastChannel === 'function' ? new BroadcastChannel('forja-mesa:' + id) : null;
}

export function tableUrl(id) {
  const url = new URL('./mesa.html', location.href);
  url.searchParams.set('sala', id);
  return url.href;
}

export function publicBoard(state, kit, scene) {
  return {
    theme: kit.theme,
    title: state.revealText || state.revealMap ? scene.title : 'Mesa de juego',
    narration: state.revealText ? scene.narration : '',
    extra: state.sharedText || '',
    map: state.revealMap ? { ...scene.map, terrain: String(seedFor(scene.map.terrain)) } : null,
    grid: state.grid,
    tokens: state.revealMap ? state.tokens.map(token => ({
      id: token.id, name: token.name, color: token.color, x: token.x, y: token.y,
    })) : [],
  };
}
