import { maxSourceBytes, validateSource } from './generator.mjs';

export async function readSource(file) {
  if (!file) return null;
  if (file.size > maxSourceBytes) throw new Error('El archivo supera el límite de 10 MB.');
  const extension = file.name.split('.').at(-1).toLowerCase();
  if (extension === 'pdf') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 32768) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
    }
    return validateSource({ name: file.name, pdf: btoa(chunks.join('')) });
  }
  if (extension === 'docx') {
    const { unzipSync, strFromU8 } = await import('./vendor/fflate.mjs');
    let main;
    try {
      main = unzipSync(new Uint8Array(await file.arrayBuffer()), {
        filter: entry => entry.name === 'word/document.xml' && entry.originalSize <= 4000000,
      })['word/document.xml'];
    } catch {
      throw new Error('El documento Word no se pudo abrir.');
    }
    if (!main) throw new Error('El documento Word no contiene texto legible o es demasiado grande.');
    const xml = new DOMParser().parseFromString(strFromU8(main), 'application/xml');
    const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const paragraphs = Array.from(xml.getElementsByTagNameNS(ns, 'p'), paragraph =>
      Array.from(paragraph.getElementsByTagNameNS(ns, 't'), run => run.textContent).join(''));
    return validateSource({ name: file.name, text: paragraphs.join('\n\n') });
  }
  if (extension === 'txt' || extension === 'md') {
    return validateSource({ name: file.name, text: await file.text() });
  }
  throw new Error('Elige un archivo PDF, DOCX, TXT o Markdown.');
}
