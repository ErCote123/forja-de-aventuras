const paths = {
  book: 'M4 19V5a2 2 0 0 1 2-2h14v16H6a2 2 0 1 0 0 4h14M4 7h3m-3 5h3m2-5h7m-7 5h7',
  spark: 'M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z',
  tools: 'M14 6l4 4m-9 5l7-7m-8 9l-3 3-2-2 3-3m7-11l4-2 5 5-2 4z',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0zM16 8l-3 6-5 2 2-5z',
  language: 'M3 5h12m-6-3v3m5 0c-2 6-5 9-10 12m2-9c2 4 5 7 9 9m2-4l-3 8m3-8l4 8m-6-3h4',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
  image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 5M15 8h2',
  download: 'M12 3v12m-5-5l5 5 5-5M4 16v5h16v-5',
  route: 'M3 5h6c5 0 5 14 10 14h2m-5-5l5 5-5 3M5 19h4c3 0 3-4 5-7m2-7h5m-4-3l4 3-4 3',
  coin: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zM12 6v12m4-10h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8',
  alert: 'M12 3l10 17H2zM12 9v5m0 3v1',
  dice: 'M12 2l10 7v7l-10 6-10-6V9zM2 9l10 6 10-6m-10 6v7m-5-11h.1m9 0h.1',
  notes: 'M4 3h16v18H4zM8 8h8m-8 4h8m-8 4h5',
  back: 'M20 12H4m7-7l-7 7 7 7',
};

export function addIcon(node, name) {
  if (!paths[name]) return node;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ui-icon');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  node.prepend(svg);
  return node;
}
