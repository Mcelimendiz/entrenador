// Come: apuntar comidas (kcal y proteina) sin teclado. Se guardan en el movil y suben como sesion origen 'comida'.
import { $, esc, stepper, anillo, ajustes, isoDia } from './ui.js';
import { guardarSesion, borrarSesion } from './db.js';

const CLAVE = 'comidas';
const MOMENTOS = ['Desayuno', 'Comida', 'Merienda', 'Cena', 'Snack'];

let momento = null;
let kcal = null;
let prot = null;

const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) ?? []; } catch { return []; } };
const escribir = (v) => { try { localStorage.setItem(CLAVE, JSON.stringify(v)); } catch (e) { console.error('No se pudo guardar la comida', e); } };
const deHoy = () => leer().filter((x) => x.fecha === isoDia());

function momentoPorHora() {
  const h = new Date().getHours();
  return h < 11 ? 'Desayuno' : h < 16 ? 'Comida' : h < 19 ? 'Merienda' : 'Cena';
}

function pintarMomentos() {
  $('n-momento').innerHTML = MOMENTOS.map((m) => `<button type="button" data-m="${m}" class="${m === momento ? 'activo' : ''}">${m}</button>`).join('');
}

export function pintarCome() {
  const a = ajustes();
  const hoy = deHoy();
  const tP = hoy.reduce((t, x) => t + x.proteina, 0);
  const tK = hoy.reduce((t, x) => t + x.kcal, 0);
  $('n-anillo-p').innerHTML = anillo(tP, a.proteina, { tam: 140, grosor: 11,
    centro: `<b style="font-size:34px">${tP}</b><small>de ${a.proteina} g</small>` });
  $('n-anillo-k').innerHTML = anillo(tK, a.kcal, { tam: 140, grosor: 11,
    centro: `<b style="font-size:34px">${tK}</b><small>${a.kcal ? `de ${a.kcal}` : 'sin objetivo'}</small>` });
  $('n-lista').innerHTML = hoy.length
    ? hoy.map((x) => `<div class="carta comida"><span><b>${esc(x.momento)}</b><br><small>${esc(x.hora)}</small></span>
        <span>${x.kcal} kcal · ${x.proteina} g</span>
        <button class="borrar" data-borrar="${x.id}" aria-label="Borrar ${esc(x.momento)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('')
    : '<p class="carta vacio">Nada apuntado hoy.</p>';
  if (!momento) { momento = momentoPorHora(); pintarMomentos(); }
}

async function apuntar() {
  const ahora = new Date();
  const comida = {
    id: crypto.randomUUID(), fecha: isoDia(ahora), momento, kcal: kcal.valor, proteina: prot.valor,
    hora: ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
  };
  escribir([...leer().filter((x) => x.fecha >= isoDia(new Date(Date.now() - 14 * 864e5))), comida]);
  pintarCome();
  await guardarSesion({
    id: comida.id, rutina_id: null, nombre: momento, inicio: ahora.toISOString(), fin: ahora.toISOString(),
    origen: 'comida', notas: null,
    ejercicios: [{ id: 'comida', nombre: momento, kcal: comida.kcal, proteina: comida.proteina }],
  });
}

async function borrar(id) {
  escribir(leer().filter((x) => x.id !== id));
  pintarCome();
  try { await borrarSesion(id); } catch (e) { console.error(e); alert(e.message); }
}

export function conectarCome() {
  kcal = stepper($('n-kcal'), { valor: 500, min: 0, max: 2500, paso: 50, formato: (v) => `${v} kcal` });
  prot = stepper($('n-prot'), { valor: 30, min: 0, max: 200, paso: 5, formato: (v) => `${v} g` });
  $('n-momento').addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    momento = b.dataset.m;
    pintarMomentos();
  });
  $('n-apuntar').addEventListener('click', apuntar);
  $('n-lista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-borrar]');
    if (b) borrar(b.dataset.borrar);
  });
}
