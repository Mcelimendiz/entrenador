// Piezas de interfaz pensadas para pulsar con la mano: botones grandes, sin teclado.
export const $ = (id) => document.getElementById(id);
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const reloj = (seg) => {
  const s = Math.max(0, Math.round(seg));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Selector - valor +. Devuelve { valor } que siempre tiene el ultimo valor elegido.
export function stepper(el, { valor, min = 0, max = 999, paso = 1, formato = (v) => v, alCambiar = () => {} }) {
  const estado = { valor };
  el.classList.add('stepper');
  el.innerHTML = `<button type="button" data-d="-1" aria-label="Menos"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button><output></output><button type="button" data-d="1" aria-label="Más"><svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg></button>`;
  const out = el.querySelector('output');
  const pintar = () => { out.textContent = estado.valor == null ? '-' : formato(estado.valor); };
  el.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const base = estado.valor ?? min;
    estado.valor = Math.min(max, Math.max(min, +(base + Number(b.dataset.d) * paso).toFixed(2)));
    pintar();
    alCambiar(estado.valor);
  };
  pintar();
  return estado;
}

export function chips(el, opciones, { valor = null, alCambiar = () => {} } = {}) {
  el.classList.add('chips');
  el.innerHTML = opciones.map((o) => `<button type="button" data-v="${o.v}">${o.t}</button>`).join('');
  const pintar = (v) => el.querySelectorAll('button').forEach((b) => b.classList.toggle('activo', b.dataset.v === String(v)));
  el.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    pintar(b.dataset.v);
    alCambiar(Number(b.dataset.v));
  };
  pintar(valor);
}

export const claseNota = (n) => (n == null ? '' : n >= 85 ? 'buena' : n >= 65 ? 'media' : 'mala');

// Anillo de progreso en SVG. centro: html dentro del anillo.
export function anillo(valor, max, { tam = 200, grosor = 14, centro = '' } = {}) {
  const r = (tam - grosor) / 2 - 4;
  const largo = 2 * Math.PI * r;
  const p = max > 0 ? Math.min(1, Math.max(0, valor / max)) : 0;
  return `<div class="anillo" style="width:${tam}px;height:${tam}px"><svg viewBox="0 0 ${tam} ${tam}" width="${tam}" height="${tam}" aria-hidden="true">
    <circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" fill="none" stroke-width="${grosor}" class="fondo-anillo"/>
    <circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" fill="none" stroke-width="${grosor}" stroke-linecap="round" class="valor-anillo"${p === 0 ? ' stroke-opacity="0"' : ''}
      stroke-dasharray="${largo}" stroke-dashoffset="${largo * (1 - p)}" transform="rotate(-90 ${tam / 2} ${tam / 2})"/>
  </svg><div class="anillo-centro">${centro}</div></div>`;
}

// Objetivos que Marcos ajusta en Perfil (se quedan en el movil).
const CLAVE_AJUSTES = 'ajustes';
const AJUSTES_BASE = { proteina: 160, kcal: 0, kmSemana: 10 };
export function ajustes() {
  try { return { ...AJUSTES_BASE, ...JSON.parse(localStorage.getItem(CLAVE_AJUSTES)) }; } catch { return { ...AJUSTES_BASE }; }
}
export function guardarAjuste(clave, valor) {
  try { localStorage.setItem(CLAVE_AJUSTES, JSON.stringify({ ...ajustes(), [clave]: valor })); } catch (e) { console.error('No se pudo guardar el ajuste', e); }
}

export const isoDia = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Lunes de la semana de d, a las 00:00.
export function lunes(d = new Date()) {
  const l = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  l.setDate(l.getDate() - ((l.getDay() + 6) % 7));
  return l;
}

export const ritmoTxt = (sKm) => (sKm && Number.isFinite(sKm) ? reloj(sKm) : '-:--');
