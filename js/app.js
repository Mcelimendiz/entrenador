import { EJERCICIOS, porId } from './ejercicios.js';
import { iniciarEntreno, conectarEntreno } from './entreno.js';
import { hayServidor, usuario, entrar, salir, rutinas, esHoy, pendientes, sincronizar } from './db.js';

const $ = (id) => document.getElementById(id);
const PANTALLAS = ['login', 'inicio', 'entreno', 'descanso', 'resumen'];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function mostrar(nombre) {
  for (const p of PANTALLAS) $(`p-${p}`).hidden = p !== nombre;
  window.scrollTo(0, 0);
}

// ---------- Inicio ----------

const fechaLarga = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

const nombreDe = (e) => e.nombre ?? porId(e.id)?.nombre ?? e.id;

function objetivoTexto(e) {
  const vol = e.segundos ? `${e.series} x ${e.segundos} s` : `${e.series} x ${e.reps}`;
  return e.peso ? `${vol} · ${e.peso} kg` : vol;
}

function tarjetaRutina(r, i) {
  const hoy = esHoy(r.fecha);
  const filas = r.ejercicios.map((e) => `<li><span>${esc(nombreDe(e))}${e.notas ? `<br><small class="sub">${esc(e.notas)}</small>` : ''}</span><span>${esc(objetivoTexto(e))}</span></li>`).join('');
  return `<article class="rutina${hoy ? ' hoy' : ''}">
    <div class="rutina-cab"><h3>${esc(r.nombre)}</h3><span class="fecha">${hoy ? 'Hoy' : esc(fechaLarga(r.fecha))}</span></div>
    ${r.notas ? `<p class="consejo">${esc(r.notas)}</p>` : ''}
    <ol>${filas}</ol>
    <button class="primario" data-rutina="${i}">Empezar rutina</button>
  </article>`;
}

let listaRutinas = [];

async function pintarInicio() {
  $('i-fecha').textContent = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  $('b-salir').hidden = !hayServidor();
  const caja = $('i-rutinas');
  if (!hayServidor()) {
    caja.innerHTML = '<p class="vacio">Todavía no hay rutinas conectadas. Usa el entreno libre.</p>';
  } else {
    caja.innerHTML = '<p class="vacio">Cargando rutinas...</p>';
    const { lista, offline } = await rutinas();
    listaRutinas = lista;
    caja.innerHTML = lista.length
      ? lista.map(tarjetaRutina).join('') + (offline ? '<p class="sub">Sin conexión: rutinas guardadas en el móvil.</p>' : '')
      : '<p class="vacio">No tienes rutina para hoy. Pídesela a tu entrenador o haz un entreno libre.</p>';
  }
  const quedan = await sincronizar();
  $('i-sync').textContent = quedan ? `${quedan} entreno(s) pendientes de subir.` : '';
}

function pintarLibre() {
  const grupos = [...new Set(EJERCICIOS.map((e) => e.grupo))];
  $('i-libre').innerHTML = grupos.map((g) => `<div class="grupo"><p>${esc(g)}</p><div class="botones-ej">${
    EJERCICIOS.filter((e) => e.grupo === g).map((e) => `<button data-ej="${e.id}">${esc(e.nombre)}</button>`).join('')
  }</div></div>`).join('');
}

// ---------- Hoja de entreno libre ----------

let ejLibre = null;

function abrirHoja(id) {
  ejLibre = porId(id);
  const iso = ejLibre.tipo === 'iso';
  $('h-nombre').textContent = ejLibre.nombre;
  $('h-vista').textContent = `Pon el móvil quieto, ${ejLibre.vista.toLowerCase()}, y que se te vea de cabeza a pies.`;
  $('h-lreps').firstChild.textContent = iso ? 'Segundos' : 'Reps';
  $('h-reps').value = iso ? 30 : 10;
  $('hoja').hidden = false;
}

function planLibre() {
  const n = (id) => Number($(id).value) || 0;
  const iso = ejLibre.tipo === 'iso';
  return [{
    id: ejLibre.id,
    nombre: ejLibre.nombre,
    series: Math.max(1, n('h-series')),
    reps: iso ? null : Math.max(1, n('h-reps')),
    segundos: iso ? Math.max(5, n('h-reps')) : null,
    peso: $('h-peso').value === '' ? null : n('h-peso'),
    descanso: n('h-descanso'),
  }];
}

function volverInicio() {
  mostrar('inicio');
  pintarInicio();
}

// ---------- Arranque ----------

function conectar() {
  conectarEntreno();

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
    const plan = r.ejercicios.map((x) => ({ ...x, nombre: nombreDe(x), series: x.series ?? 3 }));
    iniciarEntreno({ plan, rutina: r, mostrar, alSalir: volverInicio });
  });

  $('i-libre').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ej]');
    if (b) abrirHoja(b.dataset.ej);
  });
  $('h-cerrar').addEventListener('click', () => { $('hoja').hidden = true; });
  $('hoja').addEventListener('click', (e) => { if (e.target === $('hoja')) $('hoja').hidden = true; });
  $('f-libre').addEventListener('submit', (e) => {
    e.preventDefault();
    $('hoja').hidden = true;
    iniciarEntreno({ plan: planLibre(), mostrar, alSalir: volverInicio });
  });
  $('h-video').addEventListener('change', (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    $('hoja').hidden = true;
    iniciarEntreno({ plan: planLibre().map((p) => ({ ...p, series: 1 })), archivo, mostrar, alSalir: volverInicio });
  });

  window.addEventListener('online', () => sincronizar().then((q) => { $('i-sync').textContent = q ? `${q} entreno(s) pendientes de subir.` : ''; }));
}

async function arrancar() {
  conectar();
  pintarLibre();
  if (hayServidor() && !(await usuario())) { mostrar('login'); return; }
  volverInicio();
  if (pendientes()) sincronizar();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.error('Service worker no registrado', e));
}

arrancar();
