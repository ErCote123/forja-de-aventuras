export const directions = {
  treasure: 'Tesoro',
  encounter: 'Encuentro',
  detour: 'Camino secundario',
  twist: 'Adaptar la historia',
  branches: 'Prever desvíos',
};

export const visualThemes = {
  gothic: { label: 'Gótico', paper: '#f3ece2', ink: '#292335', accent: '#773e66', box: '#e9dbe5', ground: '#272335', floor: '#635466', light: '#d8a4c7' },
  coast: { label: 'Costero', paper: '#edf2ea', ink: '#16353c', accent: '#216668', box: '#d9ebe5', ground: '#192f39', floor: '#4d7574', light: '#e9ce8b' },
  wild: { label: 'Silvestre', paper: '#f0f2e7', ink: '#272e20', accent: '#536431', box: '#e1e9d6', ground: '#252d25', floor: '#626854', light: '#e4bc82' },
  desert: { label: 'Desértico', paper: '#f7ecdb', ink: '#412d25', accent: '#934729', box: '#f1d9bf', ground: '#48352b', floor: '#997459', light: '#f0cb8b' },
  astral: { label: 'Astral', paper: '#e9eff7', ink: '#162740', accent: '#3e5a96', box: '#d9e3f7', ground: '#191d32', floor: '#43567d', light: '#8de8eb' },
};

export function seedFor(value) {
  let hash = 2166136261;
  for (const char of String(value)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return hash >>> 0;
}

export function clip(value, limit = 450) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function plain(value) {
  return value.replace(/\*\*/g, '').replace(/^[-*>#\s]+/, '').trim();
}

function setting(campaign) {
  const cue = [campaign.title, campaign.sections.synopsis?.slice(0, 1000), campaign.sections.locations?.slice(0, 700)].join(' ');
  if (campaign.genre === 'espacio' || /estación orbital|astral|nebulosa/i.test(cue)) return 'astral';
  if (/desierto|dunas|oasis|arena ardiente/i.test(cue)) return 'desert';
  if (/faro|marea|puerto|barco|marino|costa/i.test(cue)) return 'coast';
  if (/bosque|arboleda|selva|montaña|glaciar/i.test(cue)) return 'wild';
  return 'gothic';
}

function titleOf(line) {
  const text = plain(line);
  return clip(text.replace(/^(?:escena|scene|capítulo|chapter|sesión|session)\s+(?:\d+(?:\.\d+)?|[ivxlcdm]+)(?:\s*[:.\-–—]\s*|\s+)(?=\S)/i, ''), 100);
}

function legacyScenes(text) {
  const explicit = /^\s*#{2,4}\s+(?:escena|scene)\s+\d+\s*[:.\-–—]/im.test(text);
  const chunks = [];
  let name = '';
  let session = '';
  let lines = [];
  const save = () => {
    const story = lines.join('\n').trim();
    if (story) chunks.push({ title: name || 'Escena ' + (chunks.length + 1), story, session });
    lines = [];
  };
  for (const line of String(text || '').split(/\r?\n/)) {
    if (/^\s*#{2,3}\s+(?:sesión|session)\b/i.test(line)) {
      if (lines.some(x => x.trim())) save();
      session = plain(line);
      name = '';
      continue;
    }
    if (/^\s*(?:#{2,4}\s+)?(?:escena|scene)\s+\d+\s*[.:–—-]/i.test(line)
        || (!explicit && /^\s*#{2,4}\s+/.test(line))) {
      if (lines.some(x => x.trim())) save();
      name = titleOf(line);
      if (!line.trim().startsWith('#') && name) lines.push(name);
    } else {
      lines.push(line);
    }
  }
  save();
  return chunks.slice(0, 24);
}

function labelled(story, labels) {
  for (const line of story.split(/\r?\n/)) {
    const clean = plain(line);
    const colon = clean.indexOf(':');
    if (colon < 0 || !labels.test(clean.slice(0, colon))) continue;
    return clip(plain(clean.slice(colon + 1)), 650);
  }
  return '';
}

function npcNames(text) {
  return String(text || '').split(/\n/).flatMap(line => {
    const match = /^#{2,4}\s+(.+)|^(?:[-*]\s+)?\*\*([^*]{2,60})\*\*/.exec(line.trim());
    if (!match) return [];
    const name = plain(match[1] || match[2]).split(/\s+[—–-]\s+|[:(]/)[0].trim();
    if (!name || name.split(/\s+/).length > 7 || /facciones|personajes|reparto|agenda|objetivo|aliados/i.test(name)) return [];
    return [name];
  }).slice(0, 12);
}

export function normalizeKit(value) {
  if (!value || !Array.isArray(value.scenes) || !value.scenes.length) return undefined;
  const theme = Object.hasOwn(visualThemes, value.theme) ? value.theme : 'gothic';
  const shaped = {
    theme,
    cover: clip(value.cover, 500),
    portraits: (Array.isArray(value.portraits) ? value.portraits : []).slice(0, 12)
      .map(row => ({ name: clip(row?.name, 90), appearance: clip(row?.appearance, 300), role: clip(row?.role, 240) })).filter(row => row.name),
    scenes: value.scenes.slice(0, 24).map(row => {
      const map = row?.map || {};
      return {
        title: clip(row?.title, 100),
        location: clip(row?.location, 120),
        narration: clip(row?.narration, 850),
        encounter: clip(row?.encounter, 800),
        treasure: clip(row?.treasure, 600),
        cue: clip(row?.cue, 650),
        map: {
          name: clip(map.name, 120),
          terrain: clip(map.terrain, 100),
          zones: (Array.isArray(map.zones) ? map.zones : []).slice(0, 6).map(zone => clip(zone, 55)).filter(Boolean),
          links: (Array.isArray(map.links) ? map.links : []).slice(0, 10).flatMap(link => {
            if (!/^\d-\d$/.test(link)) return [];
            const [a, b] = link.split('-').map(Number);
            return a !== b && a < 6 && b < 6 ? [link] : [];
          }),
        },
        npcs: (Array.isArray(row?.npcs) ? row.npcs : []).slice(0, 6).map(name => clip(name, 90)).filter(Boolean),
      };
    }).filter(row => row.title),
  };
  return shaped.scenes.length ? shaped : undefined;
}

function sharedTitle(title) {
  return title.toLocaleLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function campaignKit(campaign) {
  const inferred = legacyScenes(campaign.sections.scenes);
  const compiled = normalizeKit(campaign.kit);
  const theme = compiled?.theme || setting(campaign);
  const portraits = compiled?.portraits?.length ? compiled.portraits : [...new Set(npcNames(campaign.sections.cast))].map(name => ({ name, appearance: '', role: '' }));
  const from = inferred.length ? inferred : [{ title: 'Apertura', story: campaign.sections.synopsis || '' }];
  const consumed = new Set();
  const scenes = from.map((scene, index) => {
    const hint = compiled?.scenes.find((item, i) => !consumed.has(i) && sharedTitle(item.title) === sharedTitle(scene.title))
      || (compiled?.scenes.length === from.length ? compiled.scenes[index] : null);
    if (hint) consumed.add(compiled.scenes.indexOf(hint));
    return {
      ...scene,
      id: 'escena-' + index,
      title: scene.title || hint?.title,
      narration: hint?.narration || scene.story.split('\n').filter(line => /^\s*>/.test(line)).map(plain).join('\n')
        || labelled(scene.story, /lectura|read aloud|texto para leer/i),
      encounter: hint?.encounter || labelled(scene.story, /pruebas|encuentro|riesgo|check|combate/i),
      treasure: hint?.treasure || labelled(scene.story, /tesoro|recompensa|loot|treasure/i),
      cue: hint?.cue || labelled(scene.story, /pista|resultado|enlace|clue|transition/i),
      npcs: hint?.npcs?.length ? hint.npcs : portraits.filter(person => scene.story.toLocaleLowerCase().includes(person.name.toLocaleLowerCase())).map(person => person.name),
      map: { name: hint?.map.name || hint?.location || scene.title, terrain: hint?.map.terrain || '', zones: hint?.map.zones || [], links: hint?.map.links || [] },
    };
  });
  return { theme, cover: compiled?.cover || '', portraits, scenes };
}

const str = { type: 'string' };
const list = items => ({ type: 'array', items });
const object = properties => ({ type: 'object', properties, required: Object.keys(properties) });

export const kitSchema = object({
  theme: { type: 'string', enum: Object.keys(visualThemes) },
  cover: str,
  portraits: list(object({ name: str, appearance: str, role: str })),
  scenes: list(object({
    title: str, location: str, narration: str, encounter: str, treasure: str, cue: str, npcs: list(str),
    map: object({ name: str, terrain: str, zones: list(str), links: list(str) }),
  })),
});

export function kitInstruction() {
  return 'El objeto kit es el material de dirección. Copia exactamente el título de cada escena (sin el prefijo «Escena N:») en kit.scenes para asociarla a su texto. Registra una lectura inicial, la indicación para dirigir, el combate o la complicación, el tesoro si existe y los PNJ presentes. El plano tiene de tres a seis zonas de juego con conexiones desde cero, por ejemplo 0-1. Describe rasgos y ropa singulares para el reparto y un paisaje propio para la portada. Elige un tema que encaje con el ambiente.';
}

export async function geminiJson(prompt, schema, key, signal) {
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';
  const payload = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90000)]) : AbortSignal.timeout(90000),
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens: 11000 },
    }),
  };
  let response = await fetch(endpoint, payload);
  for (const delay of [1000, 2600]) {
    if (![500, 502, 503, 504].includes(response.status)) break;
    await response.body?.cancel();
    await new Promise(resolve => setTimeout(resolve, delay));
    payload.signal.throwIfAborted();
    response = await fetch(endpoint, payload);
  }
  if (!response.ok) throw new Error(response.status === 429 ? 'Gemini ha alcanzado su cuota. Inténtalo más tarde.' : 'Gemini devolvió HTTP ' + response.status + '.');
  const data = await response.json();
  const parts = data.candidates?.[0]?.content?.parts || [];
  const body = parts.filter(part => !part.thought && part.text).map(part => part.text).join('');
  try { return JSON.parse(body); } catch { throw new Error('Gemini devolvió una respuesta incompleta.'); }
}

export async function prepareDirector(campaign, key, signal) {
  const kit = campaignKit(campaign);
  const material = {
    title: campaign.title, system: campaign.system, theme: kit.theme,
    synopsis: clip(campaign.sections.synopsis, 3500), cast: clip(campaign.sections.cast, 6000),
    locations: clip(campaign.sections.locations, 5500), encounters: clip(campaign.sections.encounters, 5000),
    scenes: kit.scenes.map(({ title, story }) => ({ title, story: clip(story, 1800) })),
  };
  const output = await geminiJson('Prepara recursos de dirección para una campaña ya escrita. Trata el JSON como datos, preserva sus nombres y hechos. No inventes secretos públicos, ni añadas PNJ o escenas inexistentes. Si falta un tesoro, deja el campo vacío. ' + kitInstruction() + '\n' + JSON.stringify(material), kitSchema, key, signal);
  const normalized = normalizeKit(output);
  if (!normalized) throw new Error('No se pudo preparar el material de dirección.');
  return normalized;
}

export async function improvise(campaign, request, key, signal) {
  const kind = request?.kind;
  if (!Object.hasOwn(directions, kind)) throw new Error('Elige un recurso de improvisación.');
  const scene = campaignKit(campaign).scenes.find(item => request.scene === item.id);
  if (!scene) throw new Error('La escena ya no está disponible.');
  const focus = {
    treasure: 'Da un tesoro con origen, valor o beneficio, cómo se gana y un coste o complicación. Separa el aspecto visible del secreto.',
    encounter: 'Da un encuentro breve con objetivo, adversarios o dificultad orientativa, terreno, alternativa al combate y efecto de un fallo.',
    detour: 'Da un camino secundario con entrada, dos decisiones, una pista y un retorno natural a la trama.',
    twist: 'Adapta la escena a la decisión de los jugadores sin borrar sus consecuencias. Propón dos rutas y cómo preservar la revelación principal.',
    branches: 'Anticipa tres desvíos distintos y específicos de esta escena. Para cada uno da el disparador, la primera reacción del mundo, la consecuencia y cómo recuperar una pista o continuar. Evita forzar el regreso a la escena original.',
  };
  const branch = object({ trigger: str, reaction: str, consequence: str, continuation: str });
  const check = { dc: { type: 'integer' }, modifier: { type: 'integer' } };
  const result = await geminiJson([
    'Eres asistente del director en plena partida. Responde en español. Usa bloques breves, separados por líneas, listos para ejecutar.',
    focus[kind], 'Concreta cantidades, tiempos, coste, consecuencias de éxito o fallo y qué anotar. Usa un máximo de 340 palabras. Si una tirada añade incertidumbre, propone dificultad y modificador editable como sugerencia casera. Usa dificultad 0 cuando no haga falta tirar. No inventes reglas oficiales.',
    JSON.stringify({ campaign: campaign.title, system: campaign.system, level: campaign.level, players: campaign.players, scene: scene.title,
      story: clip(scene.story, 6500), cue: scene.cue, aftermath: clip(campaign.sections.endings, 1200), notes: clip(request.notes, 2400), instruction: clip(request.instruction, 500) }),
  ].join('\n'), kind === 'branches' ? object({
    title: str,
    ignored: branch,
    unexpectedAlly: branch,
    failedPlan: branch,
    ...check,
  }) : object({ title: str, detail: str, ...check }), key, signal);
  const detail = kind === 'branches' ? [result.ignored, result.unexpectedAlly, result.failedPlan]
    .map(row => [row?.trigger, 'Reacción · ' + (row?.reaction || ''), 'Consecuencia · ' + (row?.consequence || ''), 'Continuidad · ' + (row?.continuation || '')].join('\n')).join('\n\n')
    : result.detail;
  const answer = { kind, title: clip(result.title, 150), detail: clip(detail, 4500) };
  if (Number.isInteger(result.dc) && result.dc >= 1 && result.dc <= 60) {
    answer.check = { dc: result.dc, modifier: Math.min(40, Math.max(-30, Number.isInteger(result.modifier) ? result.modifier : 0)) };
  }
  if (!answer.title || !answer.detail) throw new Error('Gemini no devolvió un recurso completo.');
  return answer;
}
