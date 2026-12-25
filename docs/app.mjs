import { generateGemini, generateLocal, genreLabel, normalize, sections } from './generator.mjs';

const storageKey = 'cronicas-del-velo:v1';
const form = document.querySelector('#form');
const library = document.querySelector('#library');
const libraryStatus = document.querySelector('#library-status');
const editor = document.querySelector('#editor');
const editorBody = document.querySelector('#editor-body');
const saveStatus = document.querySelector('#save-status');
const status = document.querySelector('#status');
let campaigns = [];

function message(node, text) {
  node.textContent = text;
  node.hidden = !text;
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, action) {
  const node = element('button', text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function persist(next, feedback) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
    campaigns = next;
    renderLibrary();
    return true;
  } catch {
    message(feedback, 'No se pudo guardar en este navegador. Exporta una copia JSON antes de cerrar.');
    return false;
  }
}

function upsert(campaign, feedback) {
  return persist([campaign, ...campaigns.filter(entry => entry.id !== campaign.id)], feedback);
}

function description(campaign) {
  const duration = campaign.sessions === 1 ? '1 sesión' : `${campaign.sessions} sesiones`;
  return [campaign.system, genreLabel(campaign.genre), duration].join(' · ');
}

function renderLibrary() {
  if (!campaigns.length) {
    library.replaceChildren(element('p', 'Aquí aparecerán las campañas que generes o importes.', 'empty'));
    return;
  }
  library.replaceChildren(...campaigns.map(campaign => {
    const card = element('article', '', 'campaign-card');
    const actions = element('div', '', 'actions');
    actions.append(button('Abrir', () => openEditor(campaign)));
    card.append(element('h3', campaign.title), element('p', description(campaign), 'muted'), actions);
    return card;
  }));
}

function exportJson(campaign) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(campaign, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${campaign.title.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'campana'}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printCampaign(campaign) {
  const print = document.querySelector('#print');
  print.replaceChildren(element('h1', campaign.title), element('p', description(campaign)));
  for (const [key, name] of Object.entries(sections)) {
    if (campaign.sections[key]) {
      print.append(element('h2', name), element('p', campaign.sections[key]));
    }
  }
  window.print();
}

function field(name, value, onChange, limit, multiline = false) {
  const label = element('label', name);
  const input = document.createElement(multiline ? 'textarea' : 'input');
  if (multiline) input.rows = 7;
  input.maxLength = limit;
  input.value = value;
  input.addEventListener('input', () => onChange(input.value));
  label.append(input);
  return label;
}

function openEditor(campaign, saved = true) {
  const draft = structuredClone(campaign);
  saveStatus.textContent = saved ? 'Guardado en este navegador' : 'Pendiente de guardar';
  const save = () => {
    if (!draft.title.trim()) {
      saveStatus.textContent = 'Escribe un título para guardar.';
      return;
    }
    if (upsert(normalize(draft), saveStatus)) saveStatus.textContent = 'Guardado en este navegador';
  };
  const controls = element('div', '', 'actions');
  controls.append(
    button('Exportar JSON', () => exportJson(draft)),
    button('Imprimir o guardar PDF', () => printCampaign(draft)),
    button('Eliminar campaña', () => {
      if (window.confirm(`¿Eliminar «${draft.title}» de este navegador?`)
        && persist(campaigns.filter(entry => entry.id !== draft.id), saveStatus)) {
        editor.hidden = true;
        document.querySelector('#biblioteca').scrollIntoView();
      }
    }),
  );
  const title = field('Título', draft.title, value => {
    draft.title = value;
    save();
  }, 120);
  const content = Object.entries(sections).map(([key, name]) =>
    field(name, draft.sections[key], value => {
      draft.sections[key] = value;
      save();
    }, 24000, true));
  editorBody.replaceChildren(controls, title, ...content);
  editor.hidden = false;
  document.querySelector('#editor-title').focus({ preventScroll: true });
  editor.scrollIntoView();
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const { title, system, genre, sessions, players, premise } = Object.fromEntries(new FormData(form));
  const settings = { title, system, genre, sessions, players, premise };
  const useGemini = event.submitter?.value === 'gemini';
  const key = form.elements.key.value.trim();
  if (useGemini && !key) {
    message(status, 'Introduce una clave de Google AI Studio para usar Gemini.');
    form.elements.key.focus();
    return;
  }
  const buttons = [...form.querySelectorAll('button[type=submit]')];
  buttons.forEach(node => { node.disabled = true; });
  message(status, useGemini ? 'Gemini está redactando la campaña…' : 'Generando campaña…');
  try {
    const campaign = useGemini ? await generateGemini(settings, key) : generateLocal(settings);
    const saved = upsert(campaign, status);
    if (saved) message(status, 'Campaña guardada en la biblioteca.');
    openEditor(campaign, saved);
  } catch (error) {
    message(status, error.name === 'TimeoutError' ? 'Gemini tardó demasiado. Vuelve a intentarlo.' : error.message);
  } finally {
    buttons.forEach(node => { node.disabled = false; });
    if (useGemini) form.elements.key.value = '';
  }
});

document.querySelector('#import').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 2000000) {
    message(libraryStatus, 'El archivo supera el límite de 2 MB.');
    return;
  }
  try {
    const campaign = normalize({ ...JSON.parse(await file.text()), id: crypto.randomUUID() });
    const saved = upsert(campaign, libraryStatus);
    if (saved) message(libraryStatus, 'Campaña importada.');
    openEditor(campaign, saved);
  } catch (error) {
    message(libraryStatus, error instanceof SyntaxError ? 'El archivo no contiene JSON válido.' : error.message);
  }
});

try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (!Array.isArray(saved)) throw new Error('Biblioteca inválida');
  campaigns = saved.map(normalize);
} catch {
  message(libraryStatus, 'No se pudo leer la biblioteca local.');
}
renderLibrary();
