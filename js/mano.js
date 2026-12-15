// Control con la mano: el indice mueve un cursor y mantenerlo quieto sobre un boton lo pulsa.
import { cargarManos } from './pose.js';
import { alFotograma, abrirCamara, hayCamara, esArchivo, espejo } from './camara.js';

const PULSAR_MS = 1000;        // tiempo quieto encima para pulsar
const TEMBLOR_PX = 28;         // movimiento permitido mientras se mantiene
const SUAVIZADO = 0.35;
const ZONA = { x0: 0.15, x1: 0.85, y0: 0.12, y1: 0.72 };   // parte de la imagen que cubre toda la pantalla
const CLAVE = 'control_mano';
const PULSABLE = 'button:not([disabled]), [data-pulsable], label.boton';

let encendido = leer();
let detector = null;
let quitar = null;
let cada = 1;
let cuenta = 0;
let pos = null;
let objetivo = null;
let desde = 0;
let ancla = null;
let alCambiar = () => {};

function leer() {
  try { return localStorage.getItem(CLAVE) === '1'; } catch { return false; }
}

export const manoEncendida = () => encendido;
export const alCambiarMano = (fn) => { alCambiar = fn; };

// Durante una serie la pose va primero: la mano se mira 1 de cada n fotogramas.
export function prioridadMano(n) { cada = n; }

export async function encenderMano(si) {
  encendido = si;
  try { localStorage.setItem(CLAVE, si ? '1' : '0'); } catch { /* sin almacenamiento */ }
  if (!si) { apagar(); alCambiar(false); return; }
  try {
    if (!hayCamara()) await abrirCamara();
    detector = await cargarManos();
    quitar ??= alFotograma(procesar);
    cursor().hidden = true;
    alCambiar(true);
  } catch (e) {
    console.error('No se pudo activar el control con la mano', e);
    encendido = false;
    alCambiar(false, e);
  }
}

function apagar() {
  quitar?.();
  quitar = null;
  cursor().hidden = true;
  soltar();
}

const cursor = () => document.getElementById('cursor');

function procesar(v, ahora) {
  if (esArchivo() || ++cuenta % cada) return;
  const mano = detector.detectForVideo(v, ahora).landmarks?.[0];
  if (!mano) { cursor().hidden = true; soltar(); pos = null; return; }

  const punta = mano[8];
  const nx = espejo() ? 1 - punta.x : punta.x;
  const fx = Math.min(1, Math.max(0, (nx - ZONA.x0) / (ZONA.x1 - ZONA.x0)));
  const fy = Math.min(1, Math.max(0, (punta.y - ZONA.y0) / (ZONA.y1 - ZONA.y0)));
  const x = fx * innerWidth, y = fy * innerHeight;
  pos = pos ? { x: pos.x + SUAVIZADO * (x - pos.x), y: pos.y + SUAVIZADO * (y - pos.y) } : { x, y };

  const c = cursor();
  c.hidden = false;
  c.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  apuntar(document.elementFromPoint(pos.x, pos.y)?.closest(PULSABLE), ahora);
}

function apuntar(el, ahora) {
  if (el !== objetivo || !ancla || Math.hypot(pos.x - ancla.x, pos.y - ancla.y) > TEMBLOR_PX) {
    soltar();
    if (!el) return;
    objetivo = el;
    desde = ahora;
    ancla = { ...pos };
    el.classList.add('apuntado');
  }
  const p = Math.min(1, (ahora - desde) / PULSAR_MS);
  cursor().style.setProperty('--progreso', p);
  if (p >= 1) {
    const el2 = objetivo;
    soltar();
    el2.click();
    el2.classList.add('pulsado');
    setTimeout(() => el2.classList.remove('pulsado'), 300);
  }
}

function soltar() {
  objetivo?.classList.remove('apuntado');
  objetivo = null;
  cursor().style.setProperty('--progreso', 0);
}
