import { drawMap } from './art.mjs';
import { drawTokens } from './director.mjs';
import { api, tableChannel } from './table-share.mjs';

const id = new URLSearchParams(location.search).get('sala') || '';
const title = document.querySelector('#player-title');
const status = document.querySelector('#player-status');
const read = document.querySelector('#player-read');
const extra = document.querySelector('#player-extra');
const board = document.querySelector('#player-board');
const tokens = document.querySelector('#player-tokens');
let seen = '';
let localAt = 0;
let remoteAt = 0;

function show(data) {
  const signature = JSON.stringify(data);
  if (signature === seen) return;
  seen = signature;
  title.textContent = data.title || 'Mesa de juego';
  read.textContent = data.narration || '';
  read.hidden = !data.narration;
  extra.textContent = data.extra || '';
  extra.hidden = !data.extra;
  board.hidden = !data.map;
  status.textContent = read.hidden && extra.hidden && board.hidden
    ? 'El director aún no ha revelado material.' : '';
  if (!data.map) return;
  document.querySelector('#player-map-name').textContent = data.map.name;
  const ctx = document.querySelector('#player-map').getContext('2d');
  drawMap(ctx, { theme: data.theme }, { map: data.map }, data.grid);
  drawTokens(ctx, data.tokens);
  tokens.replaceChildren(...data.tokens.map(token => {
    const item = document.createElement('li');
    item.textContent = token.name;
    item.style.setProperty('--token-color', token.color);
    return item;
  }));
}

if (/^[a-f0-9-]{36}$/.test(id)) {
  const channel = tableChannel(id);
  if (channel) {
    channel.onmessage = ({ data }) => {
      if (!data?.board) return;
      localAt = Date.now();
      show(data.board);
    };
    channel.postMessage({ request: true });
  }
  async function poll() {
    if (Date.now() - localAt > 4500) {
      try {
        const answer = await fetch(api + '/table/' + id, { signal: AbortSignal.timeout(6000), cache: 'no-store' });
        if (answer.ok) {
          const value = await answer.json();
          if (Date.now() - localAt > 4500) show(value);
          remoteAt = Date.now();
        } else if (answer.status === 404 && Date.now() - localAt > 4500) {
          if (remoteAt) {
            show({});
            remoteAt = 0;
          }
          status.textContent = 'El director aún no ha compartido la mesa o el enlace ha caducado.';
        }
      } catch {
        if (!seen) status.textContent = 'Esperando conexión con la mesa…';
      }
    }
    setTimeout(poll, document.hidden ? 6000 : 2500);
  }
  poll();
} else {
  status.textContent = 'Abre el enlace que te envíe el director de juego.';
}
