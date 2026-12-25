import { genreLabel, sections } from './generator.mjs';

const ink = '#18292D';
const teal = '#275B59';
const bronze = '#A06237';
const paper = '#F8F5ED';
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

async function coverImage() {
  const response = await fetch(new URL('./portada.png', import.meta.url));
  if (!response.ok) return null;
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function clean(value) {
  return value.replace(/[\u2010\u2011\u2012\u2013\u2014]/g, '-').replace(/\*\*/g, '');
}

function sectionBlocks(value) {
  const blocks = [];
  for (const raw of value.split(/\r?\n/)) {
    const line = clean(raw.trim());
    if (!line) continue;
    const narration = /^>\s*(.+)|^(?:[-*]\s+)?(?:Lectura en voz alta|Texto para leer|Read aloud)\s*:\s*>?\s*(.+)/i.exec(line);
    if (/^#{1,4}\s/.test(line)) {
      blocks.push({ text: line.replace(/^#+\s+/, ''), style: line.startsWith('###') ? 'scene' : 'subheading', headlineLevel: 1 });
    } else if (narration) {
      blocks.push({
        table: { widths: ['*'], body: [[{ text: narration[1] || narration[2], style: 'reading', fillColor: '#E8EFEB' }]] },
        layout: {
          hLineWidth: () => 0,
          vLineWidth: i => i === 0 ? 2 : 0,
          vLineColor: () => teal,
          paddingLeft: () => 10,
          paddingRight: () => 10,
          paddingTop: () => 8,
          paddingBottom: () => 8,
        },
        margin: [0, 3, 0, 8],
      });
    } else if (/^[-*]\s/.test(line)) {
      blocks.push({ ul: [line.slice(2)], margin: [0, 0, 0, 4] });
    } else {
      blocks.push({ text: line, margin: [0, 0, 0, 7] });
    }
  }
  return blocks;
}

export function pdfDocument(campaign, art) {
  const title = clean(campaign.title);
  const meta = [campaign.system, genreLabel(campaign.genre), campaign.sessions + (campaign.sessions === 1 ? ' sesión' : ' sesiones'), campaign.players + ' jugadores'].map(clean).join('  ·  ');
  const content = [
    { text: 'FORJA DE AVENTURAS', style: 'imprint' },
    { text: title, style: 'coverTitle' },
    { text: meta, style: 'coverMeta' },
    art ? { image: art, fit: [350, 240], margin: [0, 12, 0, 18] } : null,
    { text: 'GUÍA PARA EL DIRECTOR DE JUEGO', style: 'imprint', margin: [0, 12, 0, 6] },
    campaign.sourceName ? { text: 'Documento base: ' + clean(campaign.sourceName), style: 'coverNote' } : null,
    { toc: { title: { text: 'Índice de dirección', style: 'heading', id: 'indice' }, textStyle: 'tocRow', numberStyle: 'tocNumber', textMargin: [0, 3, 0, 6] }, pageBreak: 'before' },
  ].filter(Boolean);
  for (const [id, label] of Object.entries(sections)) {
    if (!campaign.sections[id]) continue;
    content.push({ text: label, tocItem: true, style: 'heading', pageBreak: 'before' });
    content.push(...sectionBlocks(campaign.sections[id]));
  }
  return {
    pageSize: 'A5',
    pageMargins: [36, 44, 36, 44],
    info: { title, subject: 'Guía de campaña de rol', creator: 'Forja de Aventuras' },
    background: (page, size) => ({ canvas: [{
      type: 'rect', x: 0, y: 0, w: size.width, h: size.height, color: page === 1 ? ink : paper,
    }] }),
    header: page => page > 1 ? { text: title, style: 'running', margin: [36, 19, 36, 0] } : null,
    footer: (page, count) => page > 1 ? {
      columns: [{ text: 'Índice de dirección', linkToDestination: 'indice' }, { text: page + ' / ' + count, alignment: 'right' }],
      style: 'running',
      margin: [36, 12, 36, 0],
    } : null,
    pageBreakBefore: (current, following) => current.headlineLevel === 1 && following.length === 0,
    defaultStyle: { font: 'Roboto', fontSize: 10.5, lineHeight: 1.15, color: ink },
    styles: {
      imprint: { fontSize: 10, bold: true, color: '#EFC389', characterSpacing: 2 },
      coverTitle: { fontSize: 34, bold: true, color: '#FFFFFF', lineHeight: 1.03, margin: [0, 29, 0, 15] },
      coverMeta: { fontSize: 11, color: '#E4E9E4', margin: [0, 0, 0, 10] },
      coverNote: { fontSize: 9, color: '#E4E9E4' },
      heading: { fontSize: 26, bold: true, color: ink, margin: [0, 10, 0, 15] },
      subheading: { fontSize: 15, bold: true, color: teal, margin: [0, 10, 0, 6] },
      scene: { fontSize: 12, bold: true, color: bronze, margin: [0, 7, 0, 4] },
      reading: { fontSize: 10.25, italics: true, color: ink, lineHeight: 1.13 },
      running: { fontSize: 8, color: teal },
      tocRow: { fontSize: 13, color: teal },
      tocNumber: { fontSize: 12, bold: true, color: bronze },
    },
    content,
  };
}

export async function downloadPdf(campaign) {
  const [pdfMake, art] = await Promise.all([getPdfMake(), coverImage().catch(() => null)]);
  const filename = campaign.title.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'aventura';
  return new Promise((resolve, reject) => {
    try {
      pdfMake.createPdf(pdfDocument(campaign, art)).download(filename + '.pdf', resolve);
    } catch (error) {
      reject(error);
    }
  });
}
