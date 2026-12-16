// Correr con el GPS del movil: objetivo, cuenta atras, ruta en directo, parciales por km y guardado como sesion.
import { $, reloj, stepper, anillo, ritmoTxt } from './ui.js';
import { hablar, prepararVoz } from './voz.js';
import { guardarSesion } from './db.js';

const PRECISION_MAX_M = 35;     // puntos peores se ignoran
const SALTO_MIN_M = 3;          // temblor del GPS parado
const VELOCIDAD_MAX = 9;        // m/s: mas rapido es un salto del GPS
const CUENTA_S = 3;
const LIMA = '#c8ff2e';

const TIPOS = [
  { id: 'libre', t: 'Libre', s: 'Sin objetivo', icono: '<circle cx="14" cy="4" r="2"/><path d="M7 21l3-6 3 2 1 4M10 15l1-5 4 3 3-1"/>' },
  { id: 'distancia', t: 'Distancia', s: 'Kilómetros', icono: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>' },
  { id: 'tiempo', t: 'Tiempo', s: 'Minutos', icono: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M10 2h4"/>' },
];

let ctx = null;          // { mostrar, alSalir }
let tipo = 'distancia';
let valor = null;        // stepper del objetivo
let vistaPrevia = null;  // watch del GPS en la pantalla de preparar
let c = null;            // carrera en curso

const rad = (g) => (g * Math.PI) / 180;
function distancia(a, b) {
  const R = 6371000;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const objetivoTxt = (o) => (o.tipo === 'distancia' ? `${o.valor.toFixed(1)} km · Objetivo de distancia`
  : o.tipo === 'tiempo' ? `${o.valor} min · Objetivo de tiempo` : 'Carrera libre');

// ---------- Preparar ----------

function pintarTipos() {
  $('k-tipo').innerHTML = TIPOS.map((x) => `<button type="button" data-tipo="${x.id}" class="${x.id === tipo ? 'activo' : ''}">
    <svg viewBox="0 0 24 24">${x.icono}</svg>${x.t}<small>${x.s}</small></button>`).join('');
  $('k-valor-fila').hidden = tipo === 'libre';
  if (tipo === 'distancia') {
    $('k-valor-et').textContent = 'Distancia';
    valor = stepper($('k-valor'), { valor: 5, min: 0.5, max: 42, paso: 0.5, formato: (v) => `${v.toFixed(1)} km` });
  } else if (tipo === 'tiempo') {
    $('k-valor-et').textContent = 'Tiempo';
    valor = stepper($('k-valor'), { valor: 30, min: 5, max: 240, paso: 5, formato: (v) => `${v} min` });
  }
}

function lienzo(el) {
  const r = el.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  el.width = Math.round(r.width * dpr);
  el.height = Math.round(r.height * dpr);
  const g = el.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, W: r.width, H: r.height };
}

function rejilla(g, W, H) {
  g.fillStyle = '#070807';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.045)';
  g.lineWidth = 1;
  for (let x = 0; x < W; x += 28) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 28) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
}

function puntoVivo(g, x, y) {
  g.save();
  g.shadowColor = LIMA; g.shadowBlur = 18;
  g.fillStyle = LIMA;
  g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(200,255,46,.35)'; g.lineWidth = 2;
  g.beginPath(); g.arc(x, y, 16, 0, Math.PI * 2); g.stroke();
}

function pintarMini(pos) {
  const { g, W, H } = lienzo($('k-mini'));
  rejilla(g, W, H);
  if (pos) puntoVivo(g, W / 2, H / 2);
}

export function abrirCorrer() {
  pintarTipos();
  ctx.mostrar('correr');
  pintarMini(null);
  $('k-gps').textContent = 'Buscando GPS...';
  if (!('geolocation' in navigator)) { $('k-gps').textContent = 'Este móvil no da GPS a la web'; return; }
  pararVistaPrevia();
  vistaPrevia = navigator.geolocation.watchPosition(
    (p) => { $('k-gps').textContent = `GPS listo · ±${Math.round(p.coords.accuracy)} m`; pintarMini(p); },
    (e) => { $('k-gps').textContent = e.code === 1 ? 'Sin permiso de ubicación: actívalo en Ajustes > Safari' : 'Sin señal GPS todavía'; },
    { enableHighAccuracy: true, maximumAge: 0 },
  );
}

function pararVistaPrevia() {
  if (vistaPrevia != null) navigator.geolocation.clearWatch(vistaPrevia);
  vistaPrevia = null;
}

// ---------- Cuenta atras ----------

function empezar() {
  prepararVoz();
  pararVistaPrevia();
  const objetivo = { tipo, valor: tipo === 'libre' ? null : valor.valor };
  c = { objetivo, puntos: [], metros: 0, parciales: [], ms: 0, desde: null, pausada: false, cumplido: false,
    inicio: null, watch: null, reloj: null, wake: null, ultimo: null, precision: null };
  ctx.mostrar('carrera');
  $('k-cuenta').hidden = false;
  $('k-cuenta-obj').textContent = objetivoTxt(objetivo);
  pintarLive();
  // el GPS empieza ya, para tener posicion al acabar la cuenta
  c.watch = navigator.geolocation?.watchPosition(alPunto, (e) => console.error('GPS', e.code, e.message), { enableHighAccuracy: true, maximumAge: 0 });
  let n = CUENTA_S;
  const tic = () => {
    if (!c) return;
    if (n === 0) { $('k-cuenta').hidden = true; arrancar(); return; }
    $('k-cuenta-anillo').innerHTML = anillo(CUENTA_S - n + 1, CUENTA_S, { tam: 240, grosor: 16, centro: `<b style="font-size:120px;color:var(--lima)">${n}</b>` });
    hablar(String(n), { urgente: true, clave: `cuenta-${n}`, cada: 0 });
    n -= 1;
    setTimeout(tic, 1000);
  };
  tic();
}

async function arrancar() {
  hablar('¡Vamos!', { urgente: true, clave: 'vamos', cada: 0 });
  c.inicio = new Date().toISOString();
  c.desde = performance.now();
  c.reloj = setInterval(pintarLive, 1000);
  await pedirPantalla();
}

async function pedirPantalla() {
  try { c.wake = await navigator.wakeLock?.request('screen'); } catch { /* no soportado */ }
}

// ---------- En vivo ----------

const segundos = () => (c.ms + (c.desde != null && !c.pausada ? performance.now() - c.desde : 0)) / 1000;

function alPunto(p) {
  if (!c) return;
  c.precision = p.coords.accuracy;
  if (p.coords.accuracy > PRECISION_MAX_M) return;
  const punto = { lat: p.coords.latitude, lon: p.coords.longitude, t: p.timestamp };
  if (c.desde == null || c.pausada) { c.ultimo = punto; pintarLive(); return; }
  if (c.ultimo) {
    const d = distancia(c.ultimo, punto);
    const dt = Math.max(0.5, (punto.t - c.ultimo.t) / 1000);
    if (d < SALTO_MIN_M) return;
    if (d / dt > VELOCIDAD_MAX) { c.ultimo = punto; return; }
    c.metros += d;
  }
  c.ultimo = punto;
  c.puntos.push(punto);
  avisos();
  pintarLive();
}

function avisos() {
  const km = Math.floor(c.metros / 1000);
  while (c.parciales.length < km) {
    const hechos = c.parciales.reduce((a, b) => a + b, 0);
    const parcial = Math.round(segundos() - hechos);
    c.parciales.push(parcial);
    const [m, s] = reloj(parcial).split(':');
    hablar(`Kilómetro ${c.parciales.length}. Ritmo ${Number(m)} minutos ${Number(s)}.`, { urgente: true, clave: `km-${c.parciales.length}`, cada: 0 });
  }
  const o = c.objetivo;
  const hecho = (o.tipo === 'distancia' && c.metros >= o.valor * 1000) || (o.tipo === 'tiempo' && segundos() >= o.valor * 60);
  if (hecho && !c.cumplido) {
    c.cumplido = true;
    hablar('Objetivo cumplido. Sigue o termina cuando quieras.', { urgente: true, clave: 'objetivo', cada: 0 });
  }
}

function progreso() {
  const o = c.objetivo;
  if (o.tipo === 'distancia') return c.metros / (o.valor * 1000);
  if (o.tipo === 'tiempo') return segundos() / (o.valor * 60);
  return 0;
}

function pintarLive() {
  if (!c) return;
  const seg = segundos();
  const km = c.metros / 1000;
  $('k-dist').textContent = km.toFixed(2);
  $('k-tiempo').textContent = reloj(seg);
  $('k-ritmo').textContent = km > 0.05 ? ritmoTxt(seg / km) : '-:--';
  $('k-progreso').style.width = `${Math.min(100, progreso() * 100)}%`;
  $('k-estado').textContent = c.pausada ? 'En pausa' : 'En vivo · GPS';
  $('k-precision').textContent = c.precision != null ? `GPS ±${Math.round(c.precision)} m` : 'Buscando GPS...';
  if (c.objetivo.tipo !== 'libre' && c.desde != null) avisos();
  dibujarRuta();
}

// Proyecta lat/lon a pantalla encajando la ruta en la caja libre (encima del panel).
function proyectar(puntos, W, H, margen = { arriba: 90, abajo: 260, lado: 30 }) {
  const lat0 = puntos[0].lat;
  const kx = Math.cos(rad(lat0));
  const xs = puntos.map((p) => p.lon * kx), ys = puntos.map((p) => -p.lat);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const ancho = W - margen.lado * 2, alto = H - margen.arriba - margen.abajo;
  const esc = Math.min(ancho / Math.max(1e-6, maxX - minX), alto / Math.max(1e-6, maxY - minY), 4e6);
  const ox = margen.lado + (ancho - (maxX - minX) * esc) / 2, oy = margen.arriba + (alto - (maxY - minY) * esc) / 2;
  return puntos.map((_, i) => ({ x: ox + (xs[i] - minX) * esc, y: oy + (ys[i] - minY) * esc }));
}

function trazo(g, pts) {
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = LIMA; g.shadowBlur = 16;
  g.strokeStyle = LIMA; g.lineWidth = 5;
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.stroke();
  g.restore();
}

function dibujarRuta() {
  const { g, W, H } = lienzo($('k-mapa'));
  rejilla(g, W, H);
  if (!c.puntos.length) { puntoVivo(g, W / 2, (H - 170) / 2); return; }
  const pts = proyectar(c.puntos, W, H);
  trazo(g, pts);
  g.strokeStyle = LIMA; g.lineWidth = 2;
  g.beginPath(); g.arc(pts[0].x, pts[0].y, 6, 0, Math.PI * 2); g.stroke();
  const fin = pts.at(-1);
  puntoVivo(g, fin.x, fin.y);
}

function pausar() {
  if (!c || c.desde == null) return;
  if (c.pausada) { c.desde = performance.now(); c.pausada = false; c.ultimo = null; }
  else { c.ms += performance.now() - c.desde; c.pausada = true; }
  $('k-pausa').textContent = c.pausada ? 'Seguir' : 'Pausa';
  hablar(c.pausada ? 'Pausa' : 'Seguimos', { urgente: true, clave: 'pausa', cada: 0 });
  pintarLive();
}

// ---------- Fin ----------

function terminar() {
  if (!c) return;
  if (c.desde == null) { cancelar(); return; }
  if (!c.pausada) { c.ms += performance.now() - c.desde; c.pausada = true; }
  pararGps();
  const seg = c.ms / 1000;
  const km = c.metros / 1000;
  const o = c.objetivo;
  const max = o.tipo === 'distancia' ? o.valor : km || 1;
  $('k-fin-anillo').innerHTML = anillo(km, max, { tam: 220, grosor: 16,
    centro: `<b style="font-size:64px">${km.toFixed(1)}</b><small>${o.tipo === 'distancia' ? `de ${o.valor.toFixed(1)} km` : 'km'}</small>` });
  $('k-fin-tiempo').textContent = reloj(seg);
  $('k-fin-ritmo').innerHTML = `${ritmoTxt(km > 0.05 ? seg / km : null)} <small>/km</small>`;
  $('k-fin-ruta').innerHTML = rutaSvg(c.puntos);
  const lento = Math.max(...c.parciales, 1);
  $('k-fin-parciales').innerHTML = c.parciales.length
    ? c.parciales.map((p, i) => `<div class="parcial"><span>Km ${i + 1}</span><span class="pista-barra"><i style="width:${(p / lento) * 100}%"></i></span><b>${reloj(p)}</b></div>`).join('')
    : '<p class="sub">Menos de 1 km: sin parciales.</p>';
  $('k-notas').value = '';
  $('k-fin-estado').textContent = '';
  $('k-guardar').hidden = c.metros < 50;
  $('k-salir').textContent = c.metros < 50 ? 'Volver' : 'Volver sin guardar';
  if (c.metros < 50) $('k-fin-estado').textContent = 'Menos de 50 m registrados: no hay nada que guardar.';
  ctx.mostrar('fin-carrera');
}

function rutaSvg(puntos) {
  if (puntos.length < 2) return '<p class="sub">Sin ruta.</p>';
  const W = 320, H = 200;
  const pts = proyectar(puntos, W, H, { arriba: 14, abajo: 14, lado: 14 });
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ruta de la carrera"><path d="${d}" fill="none" stroke="${LIMA}" stroke-width="3.5"
    stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 0 6px rgba(200,255,46,.6))"/>
    <circle cx="${pts[0].x}" cy="${pts[0].y}" r="5" fill="none" stroke="${LIMA}" stroke-width="2"/><circle cx="${pts.at(-1).x}" cy="${pts.at(-1).y}" r="5" fill="${LIMA}"/></svg>`;
}

async function guardar() {
  $('k-guardar').disabled = true;
  const seg = Math.round(c.ms / 1000);
  const sesion = {
    id: crypto.randomUUID(),
    rutina_id: null,
    nombre: 'Carrera',
    inicio: c.inicio,
    fin: new Date().toISOString(),
    origen: 'gps',
    notas: $('k-notas').value.trim() || null,
    ejercicios: [{
      id: 'carrera', nombre: 'Carrera',
      metros: Math.round(c.metros), segundos: seg,
      ritmo_s_km: c.metros > 50 ? Math.round(seg / (c.metros / 1000)) : null,
      parciales_s: c.parciales,
      objetivo: c.objetivo,
    }],
  };
  try {
    const quedan = await guardarSesion(sesion);
    $('k-fin-estado').textContent = quedan ? 'Guardada en el móvil. Se subirá cuando haya conexión.' : 'Guardada. Tu entrenador ya la tiene.';
    $('k-guardar').hidden = true;
    $('k-salir').textContent = 'Volver al inicio';
  } catch (e) {
    console.error('No se pudo guardar la carrera', e);
    $('k-fin-estado').textContent = 'No se pudo guardar. Inténtalo otra vez.';
  }
  $('k-guardar').disabled = false;
}

function pararGps() {
  if (c?.watch != null) navigator.geolocation.clearWatch(c.watch);
  clearInterval(c?.reloj);
  c?.wake?.release().catch(() => {});
}

function cancelar() {
  pararGps();
  c = null;
  ctx.alSalir();
}

export function salirCorrer() {
  pararVistaPrevia();
}

export function conectarCorrer(opciones) {
  ctx = opciones;
  $('k-tipo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tipo]');
    if (!b) return;
    tipo = b.dataset.tipo;
    pintarTipos();
  });
  $('k-empezar').addEventListener('click', empezar);
  $('k-pausa').addEventListener('click', pausar);
  $('k-parar').addEventListener('click', terminar);
  $('k-guardar').addEventListener('click', guardar);
  $('k-salir').addEventListener('click', () => { c = null; ctx.alSalir(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && c?.desde != null && !c.pausada) pedirPantalla();
  });
  window.addEventListener('resize', () => c && !$('p-carrera').hidden && dibujarRuta());
}
