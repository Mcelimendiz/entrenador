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
