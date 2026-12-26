import { campaignSettings, generateGemini, genreLabel, normalize, sections } from './generator.mjs';
import { readSource } from './source.mjs';
import { downloadPdf } from './pdf.mjs';
import { mountDirector } from './director.mjs';
import { serverRequest } from './api.mjs';
import { addIcon } from './icons.mjs';

const storageKey = 'forja-de-aventuras:v2';
const legacyStorageKey = 'cronicas-del-velo:v1';
const form = document.querySelector('#form');
const library = document.querySelector('#library');
const libraryStatus = document.querySelector('#library-status');
const editor = document.querySelector('#editor');
const editorBody = document.querySelector('#editor-body');
const saveStatus = document.querySelector('#save-status');
const status = document.querySelector('#status');
const sourceInput = document.querySelector('#source');
const cancel = document.querySelector('#cancel');
const generate = document.querySelector('#generate');
const director = document.querySelector('#director');
let campaigns = [];
let currentRequest;
let closeDirector;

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

function button(text, action, icon) {
  const node = addIcon(element('button', text), icon);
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
    actions.append(button('Abrir', () => openEditor(campaign), 'book'));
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
  closeDirector?.();
  closeDirector = undefined;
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
  const enterDirector = () => {
    try {
      const current = normalize(draft);
      editor.hidden = true;
      closeDirector = mountDirector({
        root: director, campaign: current, keyInput: () => form.elements.key.value.trim(),
        onKit: kit => { draft.kit = kit; save(); },
        onClose: () => {
          closeDirector = undefined;
          editor.hidden = false;
          document.querySelector('#editor-title').focus();
          editor.scrollIntoView();
        },
      });
    } catch (error) {
      editor.hidden = false;
      saveStatus.textContent = error.message;
    }
  };
  const pdfButton = button('Descargar PDF', async () => {
    pdfButton.disabled = true;
    pdfButton.textContent = 'Maquetando PDF…';
    try {
      await downloadPdf(normalize(draft));
    } catch (error) {
      saveStatus.textContent = error.message || 'No se pudo maquetar el PDF.';
    } finally {
      pdfButton.disabled = false;
      pdfButton.textContent = 'Descargar PDF';
      addIcon(pdfButton, 'download');
    }
  }, 'download');
  controls.append(
    button('Dirigir campaña', enterDirector, 'compass'),
    button('Exportar JSON', () => exportJson(draft), 'download'),
    pdfButton,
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
  }, 240000, true));
  editorBody.replaceChildren(controls, title, ...content);
  editor.hidden = false;
  document.querySelector('#editor-title').focus({ preventScroll: true });
  editor.scrollIntoView();
}

function updateMode() {
  const mode = form.elements.mode.value;
  document.querySelector('#source-required').textContent = mode === 'original' ? '(opcional)' : '(obligatorio)';
  sourceInput.required = mode !== 'original';
  document.querySelector('#source-system').hidden = mode !== 'adapt';
}

form.addEventListener('change', updateMode);
updateMode();
cancel.addEventListener('click', () => currentRequest?.abort());

async function sharedGeneration(settings, source, signal) {
  return normalize(await serverRequest('/generate', { settings, source }, signal));
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (currentRequest) return;
  const settings = campaignSettings(Object.fromEntries(new FormData(form)));
  const key = form.elements.key.value.trim();
  currentRequest = new AbortController();
  generate.disabled = true;
  cancel.hidden = false;
  try {
    message(status, sourceInput.files.length ? 'Leyendo el documento base…' : 'Preparando la generación…');
    const source = await readSource(sourceInput.files[0]);
    currentRequest.signal.throwIfAborted();
    message(status, 'Preparando el argumento y desarrollando cada capítulo. Las campañas largas pueden tardar varios minutos.');
    const campaign = key
      ? await generateGemini(settings, key, source, { signal: currentRequest.signal })
      : await sharedGeneration(settings, source, currentRequest.signal);
    const saved = upsert(campaign, status);
    if (saved) message(status, 'Campaña guardada en la biblioteca.');
    openEditor(campaign, saved);
  } catch (error) {
    const problem = currentRequest.signal.aborted ? 'Generación cancelada.'
      : error.name === 'TimeoutError' ? 'Gemini tardó demasiado. Vuelve a intentarlo.'
      : error instanceof TypeError ? 'No se pudo conectar con Gemini. Comprueba la conexión o prueba con tu propia clave.'
      : error.message;
    message(status, problem);
  } finally {
    currentRequest = undefined;
    generate.disabled = false;
    cancel.hidden = true;
    form.elements.key.value = '';
  }
});

document.querySelector('#import').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 4000000) {
    message(libraryStatus, 'El archivo supera el límite de 4 MB.');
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
  const saved = JSON.parse(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey) ?? '[]');
  if (!Array.isArray(saved)) throw new Error('Biblioteca inválida');
  campaigns = saved.map(normalize);
} catch {
  message(libraryStatus, 'No se pudo leer la biblioteca local.');
}
renderLibrary();

for (const [mode, icon] of Object.entries({ original: 'spark', enrich: 'tools', adapt: 'compass', translate: 'language' })) {
  const label = form.querySelector('input[value="' + mode + '"] + span');
  if (label) addIcon(label, icon);
}
addIcon(generate, 'spark');
addIcon(document.querySelector('.hero .button'), 'book');
const sampleButton = addIcon(document.querySelector('#open-sample'), 'image');
sampleButton.onclick = async () => {
  sampleButton.disabled = true;
  try {
    const existing = campaigns.find(campaign => campaign.id === 'muestra-saldeluna');
    if (existing) { openEditor(existing); return; }
    const response = await fetch(new URL('./ejemplo/saldeluna.json', import.meta.url));
    if (!response.ok) throw new Error('No se pudo abrir la aventura ilustrada.');
    const campaign = normalize(await response.json());
    openEditor(campaign, upsert(campaign, libraryStatus));
  } catch (error) {
    message(libraryStatus, error.message);
    document.querySelector('#biblioteca').scrollIntoView();
  } finally { sampleButton.disabled = false; }
};
