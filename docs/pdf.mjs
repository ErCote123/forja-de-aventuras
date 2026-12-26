import { genreLabel, sections } from './generator.mjs';
import { campaignKit } from './director-data.mjs';
import { coverArt, mapArt, paletteFor, portraitArt, savedArt } from './art.mjs';

let pdfLibrary;

function loadScript(path) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(path, import.meta.url);
    script.onload = resolve;
    script.onerror = () => reject(new Error('No se pudo cargar el maquetador PDF.'));
    document.head.append(script);
  });
}

function getPdfMake() {
  if (!pdfLibrary) {
    pdfLibrary = loadScript('./vendor/pdfmake.min.js')
      .then(() => loadScript('./vendor/vfs_fonts.js'))
      .then(() => window.pdfMake)
      .catch(error => {
        pdfLibrary = undefined;
        throw error;
      });
  }
  return pdfLibrary;
}

function clean(value) {
  return value.replace(/[\u2010\u2011\u2012\u2013\u2014]/g, '-').replace(/\*\*/g, '');
}

function inline(value) {
  return value.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(part => part.startsWith('**')
    ? { text: clean(part), bold: true } : clean(part));
}

function sectionBlocks(value, palette) {
  const blocks = [];
  for (const raw of value.split(/\r?\n/)) {
    const line = clean(raw.trim());
    if (!line) continue;
    const narration = /^>\s*(.+)|^(?:[-*]\s+)?(?:Lectura en voz alta|Texto para leer|Read aloud)\s*:\s*>?\s*(.+)/i.exec(line);
    if (/^\*\*[^*]+\*\*$/.test(raw.trim())) {
      blocks.push({ text: line, style: 'scene', headlineLevel: 1 });
    } else if (/^#{1,4}\s/.test(line)) {
      blocks.push({ text: line.replace(/^#+\s+/, ''), style: line.startsWith('###') ? 'scene' : 'subheading', headlineLevel: 1 });
    } else if (narration) {
      blocks.push({
        table: { widths: ['*'], body: [[{ text: narration[1] || narration[2], style: 'reading', fillColor: palette.box }]] },
        layout: {
          hLineWidth: () => 0,
          vLineWidth: i => i === 0 ? 2 : 0,
          vLineColor: () => palette.accent,
          paddingLeft: () => 10,
          paddingRight: () => 10,
          paddingTop: () => 8,
          paddingBottom: () => 8,
        },
        margin: [0, 3, 0, 8],
      });
    } else if (/^[-*]\s/.test(line)) {
      blocks.push({ ul: [{ text: inline(raw.trim().slice(2)) }], margin: [0, 0, 0, 4] });
    } else {
      blocks.push({ text: inline(raw.trim()), margin: [0, 0, 0, 8] });
    }
  }
  return blocks;
}

export function pdfDocument(campaign, artwork = {}) {
  const kit = campaignKit(campaign);
  const palette = paletteFor(kit);
  const { ink, accent, paper, light } = palette;
  const used = new Set();
  const imageWithCaption = (image, name, fit) => ({
    stack: [{ image, fit }, { text: clean(name), style: 'caption', margin: [0, 4, 0, 0] }],
    unbreakable: true, margin: [0, 0, 0, 9],
  });
  const title = clean(campaign.title);
  const meta = [campaign.system, genreLabel(campaign.genre), campaign.sessions + (campaign.sessions === 1 ? ' sesión' : ' sesiones'), campaign.players + ' jugadores'].map(clean).join('  ·  ');
  const content = [
    { text: 'FORJA DE AVENTURAS', style: 'imprint' },
    { text: title, style: 'coverTitle' },
    { text: meta, style: 'coverMeta' },
    artwork.cover ? { image: artwork.cover, cover: { width: 347, height: 282 }, margin: [0, 12, 0, 18] } : null,
    { text: 'GUÍA PARA EL DIRECTOR DE JUEGO', style: 'imprint', margin: [0, 12, 0, 6] },
    campaign.sourceName ? { text: 'Documento base: ' + clean(campaign.sourceName), style: 'coverNote' } : null,
    { toc: { title: { text: 'Índice de dirección', style: 'heading', id: 'indice' }, textStyle: 'tocRow', numberStyle: 'tocNumber', textMargin: [0, 3, 0, 6] }, pageBreak: 'before' },
  ].filter(Boolean);
  for (const [id, label] of Object.entries(sections)) {
    if (!campaign.sections[id]) continue;
    content.push({ text: label, tocItem: true, style: 'heading', pageBreak: 'before' });
    if (id === 'scenes' && artwork.maps) {
      for (const [index, scene] of kit.scenes.entries()) {
        content.push({
          text: scene.session ? clean(scene.session) + '  /  Escena ' + (index + 1) : 'Escena ' + (index + 1),
          style: 'caption', margin: [0, 7, 0, 2], ...(index ? { pageBreak: 'before' } : {}),
        });
        content.push({ text: clean(scene.title), style: 'subheading', tocItem: true, tocStyle: 'tocScene', headlineLevel: 1 });
        if (artwork.maps[scene.id]) content.push(imageWithCaption(artwork.maps[scene.id], scene.map.name + ' · Plano de juego', [347, 201]));
        const people = scene.npcs.filter(name => artwork.portraits?.[name] && !used.has(name)).slice(0, 3);
        if (people.length) {
          people.forEach(name => used.add(name));
          content.push({ columns: people.map(name => ({
            width: 90, ...imageWithCaption(artwork.portraits[name], name, [78, 82]),
          })), columnGap: 10 });
        }
        content.push(...sectionBlocks(scene.story, palette));
      }
    } else {
      if (id === 'cast') {
        const remaining = kit.portraits.filter(person => artwork.portraits?.[person.name] && !used.has(person.name));
        for (let i = 0; i < remaining.length; i += 3) {
          content.push({ columns: remaining.slice(i, i + 3).map(person => ({
            width: 106, ...imageWithCaption(artwork.portraits[person.name], person.name, [93, 111]),
          })), columnGap: 10 });
        }
      }
      content.push(...sectionBlocks(campaign.sections[id], palette));
    }
  }
  return {
    pageSize: { width: 450, height: 675 },
    pageMargins: [36, 44, 36, 44],
    info: { title, subject: 'Guía de campaña de rol', creator: 'Forja de Aventuras' },
    background: (page, size) => ({ canvas: [
      { type: 'rect', x: 0, y: 0, w: size.width, h: size.height, color: page === 1 ? ink : paper },
      { type: 'rect', x: 18, y: 16, w: size.width - 36, h: size.height - 32, lineWidth: .45, lineColor: page === 1 ? light : accent },
      { type: 'line', x1: 36, y1: 36, x2: size.width - 36, y2: 36, lineWidth: .45, lineColor: page === 1 ? ink : accent },
      { type: 'line', x1: 36, y1: size.height - 36, x2: size.width - 36, y2: size.height - 36, lineWidth: .45, lineColor: page === 1 ? ink : accent },
    ] }),
    header: page => page > 1 ? { text: title, style: 'running', margin: [36, 19, 36, 0] } : null,
    footer: (page, count) => page > 1 ? {
      columns: [{ text: 'Índice de dirección', linkToDestination: 'indice' }, { text: page + ' / ' + count, alignment: 'right' }],
      style: 'running',
      margin: [36, 12, 36, 0],
    } : null,
    pageBreakBefore: (current, following) => current.headlineLevel === 1 && following.length === 0,
    defaultStyle: { font: 'Roboto', fontSize: 11, lineHeight: 1.21, color: ink },
    styles: {
      imprint: { fontSize: 10, bold: true, color: light, characterSpacing: 2 },
      coverTitle: { fontSize: 34, bold: true, color: '#FFFFFF', lineHeight: 1.03, margin: [0, 29, 0, 15] },
      coverMeta: { fontSize: 11, color: '#E4E9E4', margin: [0, 0, 0, 10] },
      coverNote: { fontSize: 9, color: '#E4E9E4' },
      heading: { fontSize: 26, bold: true, color: ink, margin: [0, 10, 0, 15] },
      subheading: { fontSize: 15, bold: true, color: accent, margin: [0, 6, 0, 6] },
      scene: { fontSize: 12, bold: true, color: accent, margin: [0, 7, 0, 4] },
      reading: { fontSize: 10.25, italics: true, color: ink, lineHeight: 1.13 },
      caption: { fontSize: 8.5, bold: true, color: accent },
      running: { fontSize: 8, color: accent },
      tocRow: { fontSize: 13, color: accent },
      tocScene: { fontSize: 10, color: ink, italics: true, margin: [11, 0, 0, 0] },
      tocNumber: { fontSize: 12, bold: true, color: accent },
    },
    content,
  };
}

export async function downloadPdf(campaign) {
  const kit = campaignKit(campaign);
  const [pdfMake, cover, portraits, maps] = await Promise.all([
    getPdfMake(), savedArt(campaign, 'cover'),
    Promise.all(kit.portraits.map(person => savedArt(campaign, 'portrait', person.name))),
    Promise.all(kit.scenes.map(scene => savedArt(campaign, 'map', scene.id))),
  ]);
  const artwork = {
    cover: cover || coverArt(campaign, kit).toDataURL('image/jpeg', .88),
    maps: Object.fromEntries(kit.scenes.map((scene, index) => [scene.id, maps[index] || mapArt(kit, scene).toDataURL('image/jpeg', .86)])),
    portraits: Object.fromEntries(kit.portraits.map((person, i) => [
      person.name, portraits[i] || portraitArt(campaign, kit, person).toDataURL('image/jpeg', .86),
    ])),
  };
  const filename = campaign.title.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'aventura';
  return new Promise((resolve, reject) => {
    try {
      pdfMake.createPdf(pdfDocument(campaign, artwork)).download(filename + '.pdf', resolve);
    } catch (error) {
      reject(error);
    }
  });
}
