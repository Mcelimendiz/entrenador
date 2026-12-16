// Progreso: km de la semana, ritmo por semana, series por musculo, marcas e historial, todo desde las sesiones guardadas.
import { porId } from './ejercicios.js';
import { $, esc, anillo, ajustes, lunes, ritmoTxt, claseNota } from './ui.js';

const SEMANAS = 6;
const MAX_SERIES_BARRA = 30;     // la franja 10-20 queda en el tercio central
const REPS_MAX_EPLEY = 12;

const esCarrera = (x) => x.origen === 'gps';
const esEntreno = (x) => x.origen !== 'gps' && x.origen !== 'comida' && x.origen !== 'guiado';
const fechaCorta = (d) => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const metros = (x) => x.ejercicios?.[0]?.metros ?? 0;

// Semanas de lunes a domingo, de la mas antigua a la actual.
function semanas() {
  const l = lunes();
  return Array.from({ length: SEMANAS }, (_, i) => {
    const desde = new Date(l); desde.setDate(l.getDate() - (SEMANAS - 1 - i) * 7);
    const hasta = new Date(desde); hasta.setDate(desde.getDate() + 7);
    return { desde, hasta };
  });
}
const dentro = (x, s) => { const t = new Date(x.inicio); return t >= s.desde && t < s.hasta; };

export function seriesPorMusculo(lista, horas) {
  const desde = Date.now() - horas * 36e5;
  const cuenta = {};
  for (const s of lista.filter(esEntreno)) {
    if (new Date(s.inicio).getTime() < desde) continue;
    for (const e of s.ejercicios ?? []) {
      for (const m of porId(e.id)?.musculos ?? []) {
        if (m !== 'cardio') cuenta[m] = (cuenta[m] ?? 0) + (e.series?.length ?? 0);
      }
    }
  }
  return Object.entries(cuenta).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
}

function pintarSemana(lista) {
  const objetivo = ajustes().kmSemana;
  const sem = semanas();
  const km = sem.map((s) => lista.filter((x) => esCarrera(x) && dentro(x, s)).reduce((t, x) => t + metros(x), 0) / 1000);
  const actual = km.at(-1);
  $('g-anillo').innerHTML = anillo(actual, objetivo, { tam: 220, grosor: 18,
    centro: `<b style="font-size:64px">${actual.toFixed(1)}</b><small>de ${objetivo} km</small>` });
  $('g-semanas').innerHTML = sem.map((s, i) => {
    const clase = km[i] >= objetivo ? 'lleno' : km[i] > 0 ? 'medio' : '';
    return `<p><i class="${clase}" title="${km[i].toFixed(1)} km"></i>${fechaCorta(s.desde)}</p>`;
  }).join('');
}

function pintarRitmo(lista) {
  const datos = semanas().map((s, i) => {
    const cs = lista.filter((x) => esCarrera(x) && dentro(x, s));
    const m = cs.reduce((t, x) => t + metros(x), 0);
    const seg = cs.reduce((t, x) => t + (x.ejercicios?.[0]?.segundos ?? 0), 0);
    return { etiqueta: `S${i + 1}`, v: m > 200 ? seg / (m / 1000) : null };
  }).filter((d) => d.v);
  const el = $('g-ritmo');
  if (datos.length < 2) {
    $('g-ritmo-tit').textContent = datos.length ? `${ritmoTxt(datos[0].v)} /km esta temporada` : 'Aún no hay carreras';
    el.innerHTML = '<p class="sub">Con dos semanas de carreras verás aquí si vas más rápido.</p>';
    return;
  }
  const mejora = datos.at(-1).v < datos[0].v;
  $('g-ritmo-tit').innerHTML = mejora ? 'Cada semana <em>más rápido</em>' : 'Ritmo medio por semana';
  const W = el.clientWidth || 320, H = 170, pi = 34, pd = 18, ps = 22, pb = 22;
  const vs = datos.map((d) => d.v);
  const min = Math.min(...vs) - 10, max = Math.max(...vs) + 10;
  const x = (i) => pi + (i / (datos.length - 1)) * (W - pi - pd);
  const y = (v) => ps + ((v - min) / (max - min)) * (H - ps - pb);   // mas rapido = mas arriba
  const d = datos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const area = `${d}L${x(datos.length - 1)},${H - pb}L${x(0)},${H - pb}Z`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Ritmo medio por semana">
    <defs><linearGradient id="g-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8ff2e" stop-opacity=".25"/><stop offset="1" stop-color="#c8ff2e" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#g-area)"/>
    <path d="${d}" fill="none" stroke="#c8ff2e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 0 6px rgba(200,255,46,.6))"/>
    ${datos.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="${i === datos.length - 1 ? 6 : 4}" fill="${i === datos.length - 1 ? '#c8ff2e' : '#050505'}" stroke="#c8ff2e" stroke-width="2"/>
      <text x="${x(i)}" y="${y(p.v) - 10}" class="valor" text-anchor="middle">${ritmoTxt(p.v)}</text>
      <text x="${x(i)}" y="${H - 4}" class="eje" text-anchor="middle">${p.etiqueta}</text>`).join('')}
  </svg>`;
}

function pintarMusculos(lista) {
  const filas = seriesPorMusculo(lista, 7 * 24);
  $('g-musculos').innerHTML = filas.length
    ? filas.map(([m, n]) => `<div class="musculo"><span>${esc(m)}</span><span class="pista-barra"><i style="width:${Math.min(100, (n / MAX_SERIES_BARRA) * 100)}%"></i></span><span>${n}</span></div>`).join('')
    : '<p class="sub">Sin series esta semana.</p>';
}

function pintarMarcas(lista) {
  const mejor = {};
  for (const s of lista.filter(esEntreno)) {
    for (const e of s.ejercicios ?? []) {
      for (const x of e.series ?? []) {
        if (!(x.peso > 0) || !(x.reps > 0) || x.reps > REPS_MAX_EPLEY) continue;
        const rm = x.peso * (1 + x.reps / 30);
        if (!mejor[e.id] || rm > mejor[e.id].rm) mejor[e.id] = { rm, nombre: e.nombre ?? porId(e.id)?.nombre ?? e.id, reps: x.reps, peso: x.peso };
      }
    }
  }
  const top = Object.values(mejor).sort((a, b) => b.rm - a.rm);
  $('g-marcas').innerHTML = top.length
    ? top.map((m) => `<div class="carta marca-tile"><small>${esc(m.nombre)}</small><b>${Math.round(m.rm)} <small>kg</small></b><small>${m.reps} x ${m.peso} kg</small></div>`).join('')
    : '<p class="carta vacio">Apunta el peso en tus series y aparecerán aquí.</p>';
}

function notaMedia(s) {
  const notas = (s.ejercicios ?? []).flatMap((e) => (e.series ?? []).map((x) => x.nota)).filter((n) => n != null);
  return notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length) : null;
}

function pintarHistorial(lista) {
  const ultimas = lista.filter((x) => x.origen !== 'comida').slice(0, 12);
  $('g-historial').innerHTML = ultimas.length ? ultimas.map((s) => {
    const fecha = new Date(s.inicio).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
    if (esCarrera(s)) {
      const e = s.ejercicios[0];
      return `<div class="carta sesion"><span class="icono"><svg viewBox="0 0 24 24"><circle cx="14" cy="4" r="2"/><path d="M7 21l3-6 3 2 1 4M10 15l1-5 4 3 3-1"/></svg></span>
        <span><b>Carrera</b><small>${esc(fecha)}</small></span><span class="cifra-p">${(e.metros / 1000).toFixed(2)} km<small> · ${ritmoTxt(e.ritmo_s_km)}/km</small></span></div>`;
    }
    const series = (s.ejercicios ?? []).reduce((t, e) => t + (e.series?.length ?? 0), 0);
    const nota = notaMedia(s);
    return `<div class="carta sesion"><span class="icono"><svg viewBox="0 0 24 24"><path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12"/></svg></span>
      <span><b>${esc(s.nombre)}</b><small>${esc(fecha)} · ${series} series</small></span><span class="cifra-p ${claseNota(nota)}">${nota ?? '-'}</span></div>`;
  }).join('') : '<p class="carta vacio">Todavía no hay entrenos guardados.</p>';
}

export function pintarProgreso(lista) {
  pintarSemana(lista);
  pintarRitmo(lista);
  pintarMusculos(lista);
  pintarMarcas(lista);
  pintarHistorial(lista);
}

// Dias de esta semana con algo hecho (entreno o carrera), como ISO AAAA-MM-DD locales.
export function diasHechos(lista) {
  const desde = lunes().getTime();
  return new Set(lista.filter((x) => x.origen !== 'comida' && x.origen !== 'guiado' && new Date(x.inicio).getTime() >= desde)
    .map((x) => { const d = new Date(x.inicio); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }));
}
