import { campaignKit, directions, improvise, prepareDirector } from './director-data.mjs';
import { createGeminiArt, coverArt, drawMap, gridColumns, gridRows, mapPlan, portraitArt, savedArt } from './art.mjs';
import { publicBoard, serverRequest, tableChannel, tableUrl } from './table-share.mjs';

const element = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

function button(text, action, cls) {
  const node = element('button', text, cls);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

const colors = { PJ: '#5fd4af', Rival: '#f48f8f', PNJ: '#ffe19a' };

export function drawTokens(ctx, tokens, selected = '') {
  const width = ctx.canvas.width / gridColumns;
  const height = ctx.canvas.height / gridRows;
  ctx.font = 'bold 12px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const token of tokens) {
    const x = (token.x + .5) * width;
    const y = (token.y + .5) * height;
    ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fillStyle = token.color || colors.PNJ;
    ctx.fill();
    ctx.strokeStyle = token.id === selected ? '#ffffff' : '#101820';
    ctx.lineWidth = token.id === selected ? 3 : 2;
    ctx.stroke();
    ctx.fillStyle = '#12202a';
    ctx.fillText(token.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').slice(0, 2).toUpperCase(), x, y);
  }
}

function blankScene() {
  return { notes: '', tokens: [], grid: true, suggestions: [], revealMap: false, revealText: false, sharedText: '', round: 1 };
}

function loadSession(id) {
  try {
    const saved = JSON.parse(localStorage.getItem('forja-partida:v1:' + id) || 'null');
    if (saved?.scenes && !Array.isArray(saved.scenes)) return saved;
  } catch { /* use a fresh session */ }
  return { current: 0, scenes: {} };
}

export function mountDirector({ root, campaign, keyInput, onKit, onClose }) {
  root.hidden = false;
  let kit = campaignKit(campaign);
  const session = loadSession(campaign.id);
  const room = crypto.randomUUID();
  const writer = crypto.randomUUID();
  const channel = tableChannel(room);
  const byId = id => root.querySelector('#' + id);
  const active = () => kit.scenes[session.current] || kit.scenes[0];
  const state = () => session.scenes[active().id] ||= blankScene();
  let selected = '';
  let share = false;
  let localShare = false;
  let timer;
  let publishing = Promise.resolve();
  let destroyed = false;
  let request;
  let artBusy = false;
  let portraitOverrides = new Map();
  let coverOverride;

  function message(value) { byId('master-status').textContent = value; }
  function save() {
    try { localStorage.setItem('forja-partida:v1:' + campaign.id, JSON.stringify(session)); }
    catch { message('La sesión no se pudo guardar en este navegador.'); }
  }

  function publish() {
    if (destroyed) return;
    const board = publicBoard(state(), kit, active());
    if (localShare) channel?.postMessage({ board });
    if (!share) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      publishing = publishing.catch(() => {}).then(() => !destroyed && serverRequest('/table/' + room, { writer, board }))
        .catch(error => { if (!destroyed) message(error.message); });
    }, 170);
  }
  if (channel) channel.onmessage = ({ data }) => { if (data?.request) publish(); };

  function updateBoard() {
    const canvas = byId('master-map');
    const ctx = canvas.getContext('2d');
    drawMap(ctx, kit, active(), state().grid);
    drawTokens(ctx, state().tokens, selected);
    publish();
  }

  function move(x, y) {
    const token = state().tokens.find(item => item.id === selected);
    if (!token) return;
    token.x = Math.min(gridColumns - 1, Math.max(0, x));
    token.y = Math.min(gridRows - 1, Math.max(0, y));
    updateBoard();
    save();
  }

  function updateRoster() {
    const roster = byId('master-roster');
    roster.replaceChildren();
    for (const token of state().tokens) {
      const row = element('div', '', 'roster-row');
      const select = button(token.name, () => {
        selected = token.id;
        updateRoster();
        updateBoard();
        byId('master-map').focus();
      }, 'token-name');
      select.setAttribute('aria-pressed', String(token.id === selected));
      select.style.setProperty('--token-color', token.color);
      const hp = element('input');
      hp.type = 'number';
      hp.min = '0';
      hp.max = '999';
      hp.placeholder = 'PV';
      hp.setAttribute('aria-label', 'PV de ' + token.name);
      hp.value = token.hp || '';
      hp.addEventListener('change', () => { token.hp = hp.value.trim() ? Math.max(0, Math.min(999, Number(hp.value))) : ''; save(); });
      row.append(select, hp, button('Quitar', () => {
        state().tokens = state().tokens.filter(item => item.id !== token.id);
        if (selected === token.id) selected = '';
        updateRoster(); updateBoard(); save();
      }));
      roster.append(row);
    }
    byId('token-help').textContent = state().tokens.length
      ? 'Selecciona una ficha y pulsa una casilla o usa las flechas.' : 'Añade una ficha para colocarla en el tablero.';
  }

  function paintStory() {
    const scene = active();
    const target = byId('master-story');
    target.replaceChildren();
    for (const line of scene.story.split('\n')) {
      const text = line.replace(/\*\*/g, '').trim();
      if (!text) continue;
      const reading = /^(?:>\s*|(?:[-*]\s+)?(?:Lectura en voz alta|Texto para leer|Read aloud)\s*:\s*>?\s*)/i;
      if (reading.test(text)) target.append(element('blockquote', text.replace(reading, '')));
      else if (/^#/.test(text)) target.append(element('h4', text.replace(/^#+\s*/, '')));
      else target.append(element('p', text.replace(/^[-*]\s+/, '')));
    }
    if (!target.childElementCount) target.append(element('p', 'Esta campaña aún no contiene una escena desarrollada.', 'muted'));
  }

  function paintCards() {
    const scene = active();
    const cards = byId('master-cards');
    cards.replaceChildren();
    for (const [label, body] of [['Encuentro', scene.encounter], ['Tesoro', scene.treasure], ['Pista o transición', scene.cue]]) {
      const card = element('article', '', 'scene-card');
      card.append(element('h4', label), element('p', body || 'Sin detalle en esta escena.'));
      cards.append(card);
    }
    const suggestions = byId('master-suggestions');
    suggestions.replaceChildren();
    for (const item of state().suggestions) {
      const card = element('article', '', 'scene-card');
      card.append(element('p', directions[item.kind] || 'Improvisación', 'kicker'), element('h4', item.title), element('p', item.detail, 'multiline'));
      if (item.publicText) card.append(button(state().sharedText === item.publicText ? 'Retirar de la vista' : 'Mostrar a jugadores', () => {
        state().sharedText = state().sharedText === item.publicText ? '' : item.publicText;
        save(); publish(); paintCards();
      }));
      card.append(button('Añadir a mis notas', () => {
        state().notes = [state().notes, item.title + '\n' + item.detail].filter(Boolean).join('\n\n');
        byId('master-notes').value = state().notes;
        save();
        message('Recurso incorporado a las notas de la escena.');
      }));
      suggestions.append(card);
    }
  }

  function photo(canvas, override, alt) {
    const img = element('img');
    img.src = override || canvas.toDataURL('image/jpeg', .88);
    img.alt = alt;
    img.loading = 'lazy';
    return img;
  }

  function paintGallery() {
    const gallery = byId('master-gallery');
    const names = new Set(active().npcs);
    const people = kit.portraits.filter(person => names.has(person.name));
    const ordered = [...people, ...kit.portraits.filter(person => !names.has(person.name))];
    gallery.replaceChildren();
    const cover = element('article', '', 'gallery-cover');
    cover.append(photo(coverArt(campaign, kit), coverOverride, 'Portada de ' + campaign.title), element('h4', 'Portada de campaña'));
    cover.append(button('Ilustrar portada con Gemini', () => rerenderArt('cover', { description: kit.cover || campaign.title })));
    gallery.append(cover);
    for (const person of ordered) {
      const card = element('article', '', 'portrait-card');
      card.append(photo(portraitArt(campaign, kit, person), portraitOverrides.get(person.name), 'Retrato de ' + person.name),
        element('h4', person.name), element('p', person.role || person.appearance, 'muted'),
        button('Ilustrar retrato con Gemini', () => rerenderArt('portrait', person)));
      gallery.append(card);
    }
  }

  async function rerenderArt(kind, person) {
    if (artBusy) return;
    const key = byId('master-key').value.trim();
    if (!key) { message('Introduce una clave de Gemini con cuota de imagen para esta opción.'); byId('master-key').focus(); return; }
    artBusy = true;
    message('Gemini está ilustrando el recurso…');
    try {
      const image = await createGeminiArt(campaign, kit, kind, person, key);
      if (destroyed) return;
      if (kind === 'cover') coverOverride = image;
      else portraitOverrides.set(person.name, image);
      paintGallery();
      message('Ilustración guardada en este navegador y lista para el PDF.');
    } catch (error) {
      if (!destroyed) message(error.message);
    } finally { artBusy = false; }
  }

  async function reloadArt() {
    const currentKit = kit;
    const images = await Promise.all(kit.portraits.map(async person => [person.name, await savedArt(campaign, 'portrait', person.name)]));
    const cover = await savedArt(campaign, 'cover');
    if (destroyed || kit !== currentKit) return;
    portraitOverrides = new Map(images.filter(([, image]) => image));
    coverOverride = cover;
    paintGallery();
  }

  function selectScene(index) {
    session.current = Math.min(kit.scenes.length - 1, Math.max(0, index));
    selected = '';
    const scene = active();
    byId('master-scenes').value = String(session.current);
    byId('master-scene-title').textContent = scene.title;
    byId('master-map-title').textContent = scene.map.name;
    byId('master-zones').replaceChildren(...mapPlan(kit, scene).cells.map(room => element('li', room.name)));
    byId('master-notes').value = state().notes;
    byId('master-grid').checked = state().grid;
    byId('master-show-map').checked = state().revealMap;
    byId('master-show-text').checked = state().revealText;
    byId('master-round').textContent = 'Ronda ' + state().round;
    byId('master-prev').disabled = session.current === 0;
    byId('master-next').disabled = session.current >= kit.scenes.length - 1;
    paintStory(); paintCards(); updateRoster(); updateBoard();
    if (!byId('master-gallery-wrap').hidden) paintGallery();
    save();
  }

  function sceneOptions() {
    byId('master-scenes').replaceChildren(...kit.scenes.map((scene, i) => {
      const choice = element('option', (i + 1) + '. ' + scene.title);
      choice.value = i;
      return choice;
    }));
  }

  root.innerHTML = `
    <div class="master-head"><div><p class="kicker">Mesa de dirección</p><h2 id="master-title" tabindex="-1"></h2></div>
      <div class="actions"><button type="button" id="master-share">Compartir mesa</button><button type="button" id="master-close">Volver a la campaña</button></div></div>
    <div id="master-share-tools" class="surface share-tools" hidden>
      <label>Enlace para jugadores<input id="master-link" readonly></label>
      <div class="actions"><a id="master-player" class="button" target="_blank" rel="noopener">Abrir vista de jugadores</a><button type="button" id="master-copy">Copiar enlace</button><button type="button" id="master-stop-share" hidden>Dejar de compartir</button></div>
      <p class="muted">Solo se publica el material que reveles y las fichas visibles. El enlace caduca tras tres horas sin actualizaciones.</p>
    </div>
    <div class="master-nav"><label>Escena<select id="master-scenes"></select></label>
      <button id="master-prev" type="button">Anterior</button><button id="master-next" type="button">Siguiente</button>
    </div>
    <div class="master-columns">
      <section class="surface master-script">
        <h3 id="master-scene-title"></h3><div id="master-story" class="master-story"></div>
        <label>Notas privadas<textarea id="master-notes" maxlength="6000" rows="4" placeholder="Decisiones, cambios y pistas pendientes"></textarea></label>
      </section>
      <section class="surface master-tools" aria-label="Tablero y recursos">
        <div class="master-map-head"><h3 id="master-map-title"></h3><label class="inline"><input id="master-grid" type="checkbox"> Cuadrícula</label></div>
        <canvas id="master-map" width="900" height="600" tabindex="0" aria-label="Tablero. Selecciona una ficha y usa las flechas para moverla."></canvas>
        <details><summary>Leyenda del mapa</summary><ol id="master-zones" class="zones"></ol></details>
        <div class="actions"><label class="inline"><input id="master-show-map" type="checkbox"> Revelar mapa</label><label class="inline"><input id="master-show-text" type="checkbox"> Revelar lectura</label></div>
        <div class="encounter-head"><h4>Fichas de combate</h4><div class="actions"><span id="master-round"></span><button id="master-advance" type="button">Siguiente ronda</button></div></div>
        <form id="master-token-form" class="master-token-form">
          <label>Nombre<input name="name" maxlength="45" required placeholder="Nombre de la ficha"></label>
          <label>Tipo<select name="side"><option>PJ</option><option>Rival</option><option>PNJ</option></select></label>
          <button type="submit">Añadir ficha</button>
        </form>
        <p id="token-help" class="muted"></p><div id="master-roster"></div>
        <div id="master-cards" class="master-cards"></div>
      </section>
    </div>
    <section class="surface director-extra">
      <h3>Improvisar en la escena</h3>
      <label>Qué acaba de ocurrir <span>(opcional)</span><input id="master-instruction" maxlength="500" placeholder="Los personajes han negociado con el guardia"></label>
      <div id="master-actions" class="actions"></div><div id="master-suggestions" class="master-cards"></div>
    </section>
    <section class="surface director-extra">
      <div class="actions"><button type="button" id="master-prepare">Preparar mapas y reparto con Gemini</button><button type="button" id="master-toggle-art" aria-expanded="false">Ver portada y retratos</button></div>
      <div id="master-gallery-wrap" hidden>
        <details><summary>Ilustraciones de Gemini con mi clave</summary>
          <p class="muted">Gemini Imagen usa la cuota de pago de tu proyecto. Las ilustraciones se guardan en este navegador y sustituyen a las locales en el PDF.</p>
          <label>Clave para ilustrar<input id="master-key" type="password" autocomplete="off"></label>
        </details><div id="master-gallery" class="master-gallery"></div>
      </div>
    </section>
    <p id="master-status" class="master-status" role="status"></p>`;

  byId('master-title').textContent = campaign.title;
  byId('master-close').onclick = () => { cleanup(); onClose(); };
  byId('master-scenes').onchange = e => selectScene(Number(e.target.value));
  byId('master-prev').onclick = () => selectScene(session.current - 1);
  byId('master-next').onclick = () => selectScene(session.current + 1);
  byId('master-notes').oninput = e => { state().notes = e.target.value; save(); };
  byId('master-grid').onchange = e => { state().grid = e.target.checked; save(); updateBoard(); };
  byId('master-show-map').onchange = e => { state().revealMap = e.target.checked; save(); publish(); };
  byId('master-show-text').onchange = e => { state().revealText = e.target.checked; save(); publish(); };
  byId('master-advance').onclick = () => { state().round++; byId('master-round').textContent = 'Ronda ' + state().round; save(); };
  byId('master-map').onclick = e => {
    const rect = e.target.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) / rect.width * gridColumns);
    const y = Math.floor((e.clientY - rect.top) / rect.height * gridRows);
    // Clicking an occupied cell selects its token only when none is already selected.
    if (!selected) {
      selected = state().tokens.find(token => token.x === x && token.y === y)?.id || '';
      updateRoster(); updateBoard();
      return;
    }
    move(x, y);
  };
  byId('master-map').onkeydown = e => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const token = state().tokens.find(item => item.id === selected);
    if (step && token) { e.preventDefault(); move(token.x + step[0], token.y + step[1]); }
  };
  byId('master-token-form').onsubmit = e => {
    e.preventDefault();
    if (state().tokens.length >= 30) { message('Esta escena admite hasta 30 fichas.'); return; }
    const { name, side } = Object.fromEntries(new FormData(e.target));
    if (!name.trim()) return;
    const room = mapPlan(kit, active()).cells[0];
    const token = { id: crypto.randomUUID(), name: name.trim(), color: colors[side], x: room.x + 1, y: room.y + 1, hp: '' };
    state().tokens.push(token);
    selected = token.id;
    e.target.reset();
    updateRoster(); updateBoard(); save();
  };
  byId('master-toggle-art').onclick = e => {
    const wrap = byId('master-gallery-wrap');
    wrap.hidden = !wrap.hidden;
    e.target.setAttribute('aria-expanded', String(!wrap.hidden));
    if (!wrap.hidden) { paintGallery(); reloadArt(); }
  };
  byId('master-share').onclick = async () => {
    byId('master-share-tools').hidden = false;
    byId('master-stop-share').hidden = false;
    localShare = true;
    publish();
    const url = tableUrl(room);
    byId('master-link').value = url;
    byId('master-player').href = url;
    try {
      await serverRequest('/table/' + room, { writer, board: publicBoard(state(), kit, active()) });
      if (destroyed) return;
      share = true;
      byId('master-stop-share').hidden = false;
      publish();
      message('Mesa compartida. Los jugadores solo verán lo que reveles.');
    } catch (error) { if (!destroyed) message(error.message + ' La vista local sigue disponible.'); }
  };
  byId('master-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(byId('master-link').value); message('Enlace copiado.'); }
    catch { byId('master-link').select(); message('Selecciona y copia el enlace.'); }
  };
  byId('master-stop-share').onclick = async () => {
    share = false;
    localShare = false;
    clearTimeout(timer);
    if (channel) channel.postMessage({ board: {} });
    try {
      await publishing.catch(() => {});
      await serverRequest('/table/' + room, { writer, close: true });
      if (destroyed) return;
      byId('master-share-tools').hidden = true;
      byId('master-stop-share').hidden = true;
      message('Mesa retirada del enlace de jugadores.');
    } catch (error) { if (!destroyed) message(error.message); }
  };
  byId('master-prepare').onclick = async () => {
    if (request) return;
    request = new AbortController();
    message('Gemini está preparando retratos y zonas para cada escena…');
    try {
      const key = keyInput();
      campaign.kit = key ? await prepareDirector(campaign, key, request.signal)
        : await serverRequest('/prepare', { campaign }, request.signal);
      if (destroyed) return;
      kit = campaignKit(campaign);
      onKit(campaign.kit);
      sceneOptions(); selectScene(session.current);
      message('Material de dirección actualizado. Los mapas y retratos se incluirán en el PDF.');
    } catch (error) { if (!destroyed) message(error.message); }
    finally { request = undefined; }
  };
  for (const [kind, label] of Object.entries(directions)) {
    const action = button(label, async () => {
      if (request) return;
      request = new AbortController();
      action.disabled = true;
      const target = active().id;
      const payload = { kind, scene: target, notes: state().notes, instruction: byId('master-instruction').value };
      message('Preparando ' + label.toLocaleLowerCase() + '…');
      try {
        const key = keyInput();
        const result = key ? await improvise(campaign, payload, key, request.signal)
          : await serverRequest('/improvise', { campaign, request: payload }, request.signal);
        if (destroyed) return;
        const list = session.scenes[target].suggestions;
        list.unshift(result);
        if (list.length > 30) list.pop();
        save(); paintCards();
        message('Recurso disponible en la escena.');
      } catch (error) { if (!destroyed) message(error.message); }
      finally { request = undefined; action.disabled = false; }
    });
    byId('master-actions').append(action);
  }
  sceneOptions(); selectScene(session.current);
  byId('master-title').focus({ preventScroll: true });
  root.scrollIntoView();

  function cleanup() {
    destroyed = true;
    request?.abort();
    channel?.close();
    clearTimeout(timer);
    root.replaceChildren();
    root.hidden = true;
  }
  return cleanup;
}
