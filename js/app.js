import { EJERCICIOS, porId } from './ejercicios.js';
import { iniciarEntreno, conectarEntreno } from './entreno.js';
import { hayServidor, usuario, entrar, salir, rutinas, esHoy, pendientes, sincronizar } from './db.js';
import { encenderMano, manoEncendida, alCambiarMano } from './mano.js';
import { hayCamara, esArchivo, abrirCamara, girarCamara } from './camara.js';
import { alternarSilencio, estaEnSilencio, prepararVoz } from './voz.js';
import { $, esc, reloj, stepper } from './ui.js';

const PANTALLAS = ['login', 'inicio', 'config', 'vivo', 'serie', 'resumen'];
let actual = null;

function mostrar(nombre) {
  actual = nombre;
  for (const p of PANTALLAS) $(`p-${p}`).hidden = p !== nombre;
  pintarEscena();
  window.scrollTo(0, 0);
}

function pintarEscena() {
  const conCamara = hayCamara();
  $('escena').hidden = !conCamara;
  $('escena').classList.toggle('difusa', actual !== 'vivo');
  document.body.classList.toggle('con-camara', conCamara);
  document.body.classList.toggle('en-vivo', actual === 'vivo');
  $('b-camara').hidden = !(actual === 'vivo' && conCamara && !esArchivo());
  $('pista').hidden = !manoEncendida() || actual === 'vivo';
}

// ---------- Inicio ----------

const fechaLarga = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const nombreDe = (e) => e.nombre ?? porId(e.id)?.nombre ?? e.id;

function volumen(e) {
  const reps = e.rango ? `${e.rango[0]}-${e.rango[1]}` : e.reps;
  const vol = e.segundos ? `${e.series} x ${e.segundos} s` : `${e.series} x ${reps}`;
  return e.peso ? `${vol} · ${e.peso} kg` : vol;
}

function tarjetaRutina(r, i) {
  const hoy = esHoy(r.fecha);
  const filas = r.ejercicios.map((e) => {
    const nota = e.nota ?? e.notas;
    return `<li><span>${esc(nombreDe(e))}${nota ? `<br><small>${esc(nota)}</small>` : ''}</span><span class="vol">${esc(volumen(e))}</span></li>`;
  }).join('');
  return `<article class="cristal rutina${hoy ? ' hoy' : ''}">
    <div class="rutina-cab"><h3>${esc(r.nombre)}</h3><span class="fecha">${hoy ? 'Hoy' : esc(fechaLarga(r.fecha))}</span></div>
    ${r.notas ? `<p class="consejo">${esc(r.notas)}</p>` : ''}
    <ol>${filas}</ol>
    <button class="boton azul grande" data-rutina="${i}">Empezar rutina</button>
  </article>`;
}

let listaRutinas = [];

async function pintarInicio() {
  $('i-fecha').textContent = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  $('b-salir').hidden = !hayServidor();
  const caja = $('i-rutinas');
  if (!hayServidor()) {
    caja.innerHTML = '<p class="cristal vacio">Todavía no hay rutinas conectadas. Usa el entreno libre.</p>';
  } else {
    caja.innerHTML = '<p class="cristal vacio">Cargando rutinas...</p>';
    const { lista, offline } = await rutinas();
    listaRutinas = lista;
    caja.innerHTML = lista.length
      ? lista.map(tarjetaRutina).join('') + (offline ? '<p class="sub">Sin conexión: rutinas guardadas en el móvil.</p>' : '')
      : '<p class="cristal vacio">No tienes rutina para hoy. Pídesela a tu entrenador o haz un entreno libre.</p>';
  }
  const quedan = await sincronizar();
  $('i-sync').textContent = quedan ? `${quedan} entreno(s) pendientes de subir.` : '';
}

function pintarLibre() {
  const grupos = [...new Set(EJERCICIOS.map((e) => e.grupo))];
  $('i-libre').innerHTML = grupos.map((g) => `<div class="grupo"><p class="etiqueta">${esc(g)}</p><div class="tiles">${
    EJERCICIOS.filter((e) => e.grupo === g)
      .map((e) => `<button class="cristal" data-ej="${e.id}">${esc(e.nombre)}<small>${esc(e.vista)}</small></button>`).join('')
  }</div></div>`).join('');
}

// ---------- Configurar entreno libre ----------

let config = null;

function abrirConfig(id) {
  const ej = porId(id);
  const iso = ej.tipo === 'iso';
  $('c-grupo').textContent = ej.grupo;
  $('c-nombre').textContent = ej.nombre;
  $('c-vista').textContent = `Móvil quieto, cámara ${ej.vista.toLowerCase()}, que se te vea de cabeza a pies.`;
  $('c-lreps').textContent = iso ? 'Segundos' : 'Reps';
  config = {
    ej,
    series: stepper($('c-series'), { valor: 3, min: 1, max: 10 }),
    reps: stepper($('c-reps'), iso ? { valor: 30, min: 5, max: 300, paso: 5, formato: (v) => `${v} s` } : { valor: 10, min: 1, max: 50 }),
    peso: stepper($('c-peso'), { valor: null, min: 0, max: 400, paso: 2.5, formato: (v) => `${v} kg` }),
    descanso: stepper($('c-descanso'), { valor: 90, min: 0, max: 300, paso: 15, formato: reloj }),
  };
  mostrar('config');
}

function planConfig() {
  const { ej } = config;
  const iso = ej.tipo === 'iso';
  return [{
    id: ej.id, nombre: ej.nombre,
    series: config.series.valor,
    reps: iso ? null : config.reps.valor,
    segundos: iso ? config.reps.valor : null,
    peso: config.peso.valor || null,
    descanso: config.descanso.valor,
  }];
}

function volverInicio() {
  mostrar('inicio');
  pintarInicio();
}

// ---------- Controles ----------

function pintarControles() {
  $('b-mano').setAttribute('aria-pressed', String(manoEncendida()));
  $('b-voz').setAttribute('aria-pressed', String(!estaEnSilencio()));
  pintarEscena();
}

function conectar() {
  conectarEntreno();
  alCambiarMano((si, error) => {
    pintarControles();
    if (error) alert('No se pudo activar la cámara para el control con la mano.');
  });

  $('b-mano').addEventListener('click', () => { prepararVoz(); encenderMano(!manoEncendida()); });
  $('b-voz').addEventListener('click', () => { alternarSilencio(); pintarControles(); });
  $('b-camara').addEventListener('click', () => girarCamara().then(pintarEscena).catch((e) => console.error('No se pudo girar la cámara', e)));

  $('f-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('l-error').textContent = '';
    try {
      await entrar($('l-email').value.trim(), $('l-pass').value);
      volverInicio();
    } catch (err) {
      $('l-error').textContent = err.message;
    }
  });
  $('b-salir').addEventListener('click', async () => { await salir(); mostrar('login'); });

  $('i-rutinas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rutina]');
    if (!b) return;
    const r = listaRutinas[Number(b.dataset.rutina)];
    const plan = r.ejercicios.map((x) => ({
      ...x, nombre: nombreDe(x), series: x.series ?? 3,
      reps: x.reps ?? x.rango?.[1] ?? null, nota: x.nota ?? x.notas ?? null,
    }));
    iniciarEntreno({ plan, rutina: r, mostrar, alSalir: volverInicio });
  });

  $('i-libre').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ej]');
    if (b) abrirConfig(b.dataset.ej);
  });
  $('c-volver').addEventListener('click', () => mostrar('inicio'));
  $('c-empezar').addEventListener('click', () => iniciarEntreno({ plan: planConfig(), mostrar, alSalir: volverInicio }));
  $('c-video').addEventListener('change', (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    iniciarEntreno({ plan: planConfig().map((p) => ({ ...p, series: 1 })), archivo, mostrar, alSalir: volverInicio });
  });

  window.addEventListener('online', () => sincronizar().then((q) => { $('i-sync').textContent = q ? `${q} entreno(s) pendientes de subir.` : ''; }));
  window.addEventListener('resize', pintarEscena);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !hayCamara() || esArchivo()) return;
    abrirCamara().catch((e) => console.error('No se pudo reabrir la cámara', e));
  });
}

async function arrancar() {
  conectar();
  pintarLibre();
  pintarControles();
  if (manoEncendida()) encenderMano(true);
  if (hayServidor() && !(await usuario())) { mostrar('login'); return; }
  volverInicio();
  if (pendientes()) sincronizar();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.error('Service worker no registrado', e));
}

arrancar();
