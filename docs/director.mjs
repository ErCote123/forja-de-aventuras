import { campaignKit, directions, improvise, prepareDirector } from './director-data.mjs';
import { createGeminiArt, importArt, coverArt, mapArt, portraitArt, savedArt } from './art.mjs';
import { serverRequest } from './api.mjs';
import { addIcon } from './icons.mjs';

const element = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

function button(text, icon, action) {
  const node = addIcon(element('button', text), icon);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

const actionIcons = { treasure: 'coin', encounter: 'alert', detour: 'route', twist: 'compass', branches: 'route' };

function loadSession(id) {
  try {
    const saved = JSON.parse(localStorage.getItem('forja-partida:v1:' + id) || 'null');
    if (saved?.scenes && !Array.isArray(saved.scenes)) return saved;
  } catch { /* use a fresh session */ }
  return { current: 0, scenes: {} };
}

function probability(dice, modifier, dc) {
  if (dice === '2d12') {
    let successes = 0;
    for (let a = 1; a <= 12; a++) for (let b = 1; b <= 12; b++) {
      if (a + b + modifier >= dc) successes++;
    }
    return successes / 144;
  }
  return Math.min(20, Math.max(0, 21 + modifier - dc)) / 20;
}

export function mountDirector({ root, campaign, keyInput, onKit, onClose }) {
  root.hidden = false;
  let kit = campaignKit(campaign);
  const session = loadSession(campaign.id);
  const byId = id => root.querySelector('#' + id);
  const active = () => kit.scenes[session.current] || kit.scenes[0];
  const state = () => session.scenes[active().id] ||= { notes: '', suggestions: [] };
  let destroyed = false;
  let request;
  let mapRevision = 0;

  function message(value) { byId('master-status').textContent = value; }
  function save() {
    try { localStorage.setItem('forja-partida:v1:' + campaign.id, JSON.stringify(session)); }
    catch { message('La sesión no se pudo guardar en este navegador.'); }
  }

  function paintStory() {
    const target = byId('master-story');
    target.replaceChildren();
    for (const line of active().story.split('\n')) {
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
    for (const [label, body, icon] of [['Encuentro', scene.encounter, 'alert'], ['Tesoro', scene.treasure, 'coin'], ['Pista o transición', scene.cue, 'route']]) {
      if (!body) continue;
      const card = element('article', '', 'scene-card');
      card.append(addIcon(element('h4', label), icon), element('p', body));
      cards.append(card);
    }
    const suggestions = byId('master-suggestions');
    suggestions.replaceChildren();
    for (const item of state().suggestions) {
      const card = element('article', '', 'scene-card');
      card.append(addIcon(element('p', directions[item.kind] || 'Improvisación', 'kicker'), actionIcons[item.kind]),
        element('h4', item.title), element('p', item.detail, 'multiline'));
      if (item.check) {
        const summary = element('p', 'Dificultad ' + item.check.dc + ' · Modificador ' + item.check.modifier, 'check-summary');
        card.append(summary, button('Pasar a la calculadora', 'dice', () => {
          byId('check-dc').value = item.check.dc;
          byId('check-mod').value = item.check.modifier;
          displayOdds();
          byId('master-calculator').open = true;
          byId('check-dc').focus();
        }));
      }
      card.append(button('Añadir a mis notas', 'notes', () => {
        state().notes = [state().notes, item.title + '\n' + item.detail].filter(Boolean).join('\n\n').slice(-12000);
        byId('master-notes').value = state().notes;
        save(); message('Recurso incorporado a las notas de la escena.');
      }));
      suggestions.append(card);
    }
  }

  const mapImage = scene => savedArt(campaign, 'map', scene.id).then(value => value || mapArt(kit, scene).toDataURL('image/png'));

  async function paintMap() {
    const revision = ++mapRevision;
    const scene = active();
    const image = await mapImage(scene);
    if (destroyed || revision !== mapRevision) return;
    byId('master-map').src = image;
    byId('master-map').alt = scene.map.name;
  }

  function chooseFile(kind, name, input, refresh) {
    input.onchange = async () => {
      if (!input.files[0]) return;
      try {
        await importArt(campaign, kind, name, input.files[0]);
        if (!destroyed) { message('Ilustración guardada e incluida en la próxima exportación.'); refresh(); }
      } catch (error) { if (!destroyed) message(error.message); }
      finally { input.value = ''; }
    };
  }

  function imageUpload(kind, name, refresh) {
    const label = addIcon(element('label', 'Usar una imagen', 'button import'), 'image');
    const input = element('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp';
    input.setAttribute('aria-label', 'Usar una imagen para ' + (name || 'la portada'));
    chooseFile(kind, name, input, refresh);
    label.append(input);
    return label;
  }

  async function paintGallery() {
    const gallery = byId('master-gallery');
    const subjects = [
      { kind: 'cover', name: '', label: 'Portada', subject: { description: kit.cover || campaign.title }, canvas: () => coverArt(campaign, kit) },
      ...kit.portraits.map(person => ({ kind: 'portrait', name: person.name, label: person.name, subject: person, canvas: () => portraitArt(campaign, kit, person) })),
    ];
    const saved = await Promise.all(subjects.map(item => savedArt(campaign, item.kind, item.name)));
    if (destroyed) return;
    gallery.replaceChildren();
    for (const [index, item] of subjects.entries()) {
      const card = element('article');
      const img = element('img');
      img.alt = item.label;
      img.loading = 'lazy';
      img.src = saved[index] || item.canvas().toDataURL('image/jpeg', .88);
      card.append(img, element('h4', item.label), imageUpload(item.kind, item.name, paintGallery),
        button('Generar ilustración', 'spark', () => illustrate(item.kind, item.subject, paintGallery)));
      gallery.append(card);
    }
  }

  let illustrating = false;
  async function illustrate(kind, subject, refresh) {
    if (illustrating) return;
    const key = byId('master-key').value.trim();
    if (!key) {
      byId('master-art').open = true;
      byId('master-key').focus();
      message('Introduce una clave de Gemini con cuota de imagen.');
      return;
    }
    illustrating = true;
    message('Generando la ilustración…');
    try {
      await createGeminiArt(campaign, kit, kind, subject, key);
      if (!destroyed) { message('Ilustración guardada para el PDF.'); refresh(); }
    } catch (error) { if (!destroyed) message(error.message); }
    finally { illustrating = false; }
  }

  async function illustrateCampaign() {
    if (illustrating) return;
    const key = byId('master-key').value.trim();
    if (!key) { byId('master-key').focus(); message('Introduce una clave de Gemini con cuota de imagen.'); return; }
    const jobs = [
      ['cover', '', { description: kit.cover || campaign.title }],
      ...kit.portraits.map(person => ['portrait', person.name, person]),
      ...kit.scenes.map(scene => ['map', scene.id, { id: scene.id, ...scene.map }]),
    ];
    illustrating = true;
    try {
      const missing = (await Promise.all(jobs.map(async job => await savedArt(campaign, job[0], job[1]) ? null : job))).filter(Boolean);
      if (!missing.length) { message('La portada, los retratos y los mapas ya tienen ilustración.'); return; }
      if (!window.confirm('Se solicitarán ' + missing.length + ' imágenes con la cuota de tu proyecto de Gemini. ¿Continuar?')) return;
      for (const [index, [kind, , subject]] of missing.entries()) {
        if (destroyed) break;
        message('Ilustrando campaña · ' + (index + 1) + ' de ' + missing.length + '…');
        await createGeminiArt(campaign, kit, kind, subject, key);
      }
      if (!destroyed) message('Ilustraciones de campaña guardadas para el PDF.');
    } catch (error) {
      if (!destroyed) message(error.message + ' Las imágenes ya terminadas se han guardado.');
    } finally {
      illustrating = false;
      if (!destroyed) { paintGallery(); paintMap(); }
    }
  }

  function selectScene(index) {
    session.current = Math.min(kit.scenes.length - 1, Math.max(0, index));
    const scene = active();
    byId('master-scenes').value = String(session.current);
    byId('master-scene-title').textContent = scene.title;
    byId('master-map-title').textContent = scene.map.name;
    byId('master-notes').value = state().notes;
    byId('master-prev').disabled = session.current === 0;
    byId('master-next').disabled = session.current >= kit.scenes.length - 1;
    byId('master-map-actions').replaceChildren(
      button('Descargar mapa', 'download', async () => {
        const link = element('a');
        link.href = await mapImage(scene);
        link.download = (scene.map.name.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'mapa') + (link.href.startsWith('data:image/jpeg') ? '.jpg' : '.png');
        link.click();
      }),
      imageUpload('map', scene.id, paintMap),
      button('Ilustrar mapa', 'spark', () => illustrate('map', { id: scene.id, ...scene.map }, paintMap)),
    );
    paintStory(); paintCards(); paintMap(); save();
  }

  function sceneOptions() {
    byId('master-scenes').replaceChildren(...kit.scenes.map((scene, i) => {
      const choice = element('option', (i + 1) + '. ' + scene.title);
      choice.value = i;
      return choice;
    }));
  }

  root.innerHTML = `
    <div class="master-head"><div><p class="kicker">Cuaderno de dirección</p><h2 id="master-title" tabindex="-1"></h2></div>
      <button type="button" id="master-close">Volver a la campaña</button></div>
    <div class="master-nav"><label>Escena<select id="master-scenes"></select></label>
      <button id="master-prev" type="button">Anterior</button><button id="master-next" type="button">Siguiente</button>
    </div>
    <div class="master-columns">
      <section class="surface master-script">
        <h3 id="master-scene-title"></h3><div id="master-story" class="master-story"></div>
        <label>Notas de la escena<textarea id="master-notes" maxlength="12000" rows="4" placeholder="Decisiones, cambios y pistas pendientes"></textarea></label>
      </section>
      <section class="surface master-tools" aria-label="Recursos y mapa">
        <h3>Decisiones de los personajes</h3>
        <label>Qué ha cambiado <span>(opcional)</span><input id="master-instruction" maxlength="500" placeholder="Han entregado la llave a la facción rival"></label>
        <div id="master-actions" class="actions"></div><div id="master-suggestions" class="master-cards"></div>
        <div id="master-cards" class="master-cards"></div>
        <details id="master-calculator"><summary>Calculadora de dificultad</summary>
          <div class="fields">
            <label>Dados<select id="check-dice"><option value="d20">1d20</option><option value="2d12">2d12</option></select></label>
            <label>Dificultad<input type="number" id="check-dc" min="1" max="60" value="15"></label>
            <label>Modificador<input type="number" id="check-mod" min="-30" max="40" value="3"></label>
          </div><p id="check-result" class="muted" aria-live="polite"></p>
        </details>
        <details open><summary id="master-map-title"></summary><img id="master-map" class="director-map" alt=""><div id="master-map-actions" class="actions"></div></details>
      </section>
    </div>
    <section class="surface director-extra">
      <div class="actions"><button type="button" id="master-prepare">Preparar mapas y reparto con Gemini</button></div>
      <details id="master-art"><summary>Portada e ilustraciones del reparto</summary>
        <p class="muted">Puedes incorporar tus imágenes o generar otras con una clave que tenga cuota de Gemini Imagen.</p>
        <label>Clave para ilustrar<input id="master-key" type="password" autocomplete="off"></label>
        <button type="button" id="master-illustrate">Ilustrar portada, mapas y reparto</button>
        <div id="master-gallery" class="master-gallery"></div>
      </details>
    </section>
    <p id="master-status" class="master-status" role="status"></p>`;

  byId('master-title').textContent = campaign.title;
  addIcon(byId('master-close'), 'back');
  addIcon(byId('master-prepare'), 'map');
  addIcon(byId('master-illustrate'), 'image');
  byId('master-illustrate').onclick = illustrateCampaign;
  byId('master-close').onclick = () => { cleanup(); onClose(); };
  byId('master-scenes').onchange = e => selectScene(Number(e.target.value));
  byId('master-prev').onclick = () => selectScene(session.current - 1);
  byId('master-next').onclick = () => selectScene(session.current + 1);
  byId('master-notes').oninput = e => { state().notes = e.target.value; save(); };
  byId('master-art').ontoggle = () => { if (byId('master-art').open) paintGallery(); };
  byId('check-dice').value = campaign.system === 'Daggerheart' ? '2d12' : 'd20';
  function displayOdds() {
    const dc = byId('check-dc').valueAsNumber;
    const modifier = byId('check-mod').valueAsNumber;
    byId('check-result').textContent = Number.isFinite(dc) && Number.isFinite(modifier)
      ? Math.round(probability(byId('check-dice').value, modifier, dc) * 100) + ' % de igualar o superar la dificultad con la suma indicada.'
      : 'Indica la dificultad y el modificador.';
  }
  for (const id of ['check-dice', 'check-dc', 'check-mod']) byId(id).oninput = displayOdds;
  displayOdds();
  byId('master-prepare').onclick = async () => {
    if (request) return;
    request = new AbortController();
    message('Preparando mapas y reparto…');
    try {
      const key = keyInput();
      campaign.kit = key ? await prepareDirector(campaign, key, request.signal)
        : await serverRequest('/prepare', { campaign }, request.signal);
      if (destroyed) return;
      kit = campaignKit(campaign);
      onKit(campaign.kit);
      sceneOptions(); selectScene(session.current);
      if (byId('master-art').open) paintGallery();
      message('Material de dirección actualizado.');
    } catch (error) { if (!destroyed) message(error.message); }
    finally { request = undefined; }
  };
  for (const [kind, label] of Object.entries(directions)) {
    const action = button(label, actionIcons[kind], async () => {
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
    root.replaceChildren();
    root.hidden = true;
  }
  return cleanup;
}
