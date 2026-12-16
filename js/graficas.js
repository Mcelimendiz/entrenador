// Graficas del resumen de serie, en SVG (se dibujan al ancho real del contenedor).
const AZUL = 'rgba(200, 255, 46, .45)';
const CIAN = '#c8ff2e';

// series: [{nombre, color, puntos:[{t, v}]}]
export function lineas(el, series, { min = 0, max = 180, sufijo = '°' } = {}) {
  const W = el.clientWidth || 320, H = 150, pi = 30, pd = 8, ps = 8, pb = 20;
  const todos = series.flatMap((s) => s.puntos);
  if (!todos.length) { el.innerHTML = '<p class="sub">Sin datos de ángulo.</p>'; return; }
  const t0 = todos[0].t, t1 = Math.max(...todos.map((p) => p.t));
  const x = (t) => pi + ((t - t0) / Math.max(0.001, t1 - t0)) * (W - pi - pd);
  const y = (v) => ps + (1 - (v - min) / (max - min)) * (H - ps - pb);
  const rejilla = [0, 45, 90, 135, 180].filter((v) => v >= min && v <= max)
    .map((v) => `<line x1="${pi}" x2="${W - pd}" y1="${y(v)}" y2="${y(v)}" class="rejilla"/><text x="${pi - 6}" y="${y(v)}" class="eje" text-anchor="end" dominant-baseline="middle">${v}${sufijo}</text>`).join('');
  const trazos = series.map((s) => {
    // un hueco de mas de medio segundo (no se te veia) corta la linea
    const d = s.puntos.map((p, i) => `${i && p.t - s.puntos[i - 1].t < 0.5 ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }).join('');
  const dur = Math.round(t1 - t0);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Ángulo durante la serie">${rejilla}${trazos}
    <text x="${pi}" y="${H - 4}" class="eje">0 s</text><text x="${W - pd}" y="${H - 4}" class="eje" text-anchor="end">${dur} s</text></svg>`;
}

// valores: [{etiqueta, v}]; resalta el maximo
export function barras(el, valores, { sufijo = '' } = {}) {
  const W = el.clientWidth || 320, H = 96, pb = 18;
  if (!valores.length) { el.innerHTML = ''; return; }
  const max = Math.max(...valores.map((d) => d.v), 1);
  const paso = W / valores.length;
  const ancho = Math.min(26, paso * 0.56);
  const top = valores.reduce((m, d, i) => (d.v > valores[m].v ? i : m), 0);
  const cuerpo = valores.map((d, i) => {
    const h = Math.max(3, (d.v / max) * (H - pb - 14));
    const cx = paso * i + paso / 2;
    return `<rect x="${cx - ancho / 2}" y="${H - pb - h}" width="${ancho}" height="${h}" rx="${Math.min(6, ancho / 2)}" fill="${i === top ? CIAN : AZUL}"><title>${d.etiqueta}: ${Math.round(d.v)}${sufijo}</title></rect>
      <text x="${cx}" y="${H - 4}" class="eje" text-anchor="middle">${d.etiqueta}</text>`;
  }).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Velocidad por repetición">${cuerpo}</svg>`;
}
