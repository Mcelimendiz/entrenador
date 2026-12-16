import { EJERCICIOS, porId } from './ejercicios.js';
import { iniciarEntreno, conectarEntreno } from './entreno.js';
import { hayServidor, usuario, entrar, salir, rutinas, esHoy, pendientes, sincronizar, historial } from './db.js';
import { encenderMano, manoEncendida, alCambiarMano } from './mano.js';
import { hayCamara, esArchivo, abrirCamara, girarCamara } from './camara.js';
import { alternarSilencio, estaEnSilencio, prepararVoz } from './voz.js';
import { $, esc, reloj, stepper, ajustes, guardarAjuste, lunes, isoDia } from './ui.js';
import { PLANTILLAS, FILTROS, minutos, totalSeries } from './plantillas.js';
import { conectarCorrer, abrirCorrer, salirCorrer } from './correr.js';
import { conectarCome, pintarCome } from './come.js';
import { pintarProgreso, seriesPorMusculo, diasHechos } from './progreso.js';
import { conectarGuia, pintarGuia } from './guia.js';

const PANTALLAS = ['login', 'entrena', 'libre', 'rutinas', 'config', 'come', 'progreso', 'perfil',
  'correr', 'carrera', 'fin-carrera', 'vivo', 'serie', 'resumen', 'previa', 'guia', 'guia-fin', 'test'];
const TABS = ['entrena', 'come', 'progreso', 'perfil'];
const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const NEON = [[8, 0], [21, 18], [64, 6], [80, 26], [92, 10]];   // [left %, top %] de las barras de luz

let actual = null;
let ultimaTab = 'entrena';
let listaRutinas = [];
let lista = [];

function mostrar(nombre) {
  if (actual === 'correr' && nombre !== 'correr') salirCorrer();
  actual = nombre;
  if (TABS.includes(nombre)) ultimaTab = nombre;
  for (const p of PANTALLAS) $(`p-${p}`).hidden = p !== nombre;
  $('menu').hidden = !TABS.includes(nombre);
  for (const b of $('menu').querySelectorAll('[data-tab]')) b.classList.toggle('activo', b.dataset.tab === nombre);
  pintarEscena();
  window.scrollTo(0, 0);
}

function pintarEscena() {
  const conCamara = hayCamara();
  $('escena').hidden = !conCamara;
  $('escena').classList.toggle('difusa', actual !== 'vivo');
  document.body.classList.toggle('con-camara', conCamara);
  document.body.classList.toggle('en-vivo', actual === 'vivo' || actual === 'carrera');
  $('b-camara').hidden = !(actual === 'vivo' && conCamara && !esArchivo());
  $('pista').hidden = !manoEncendida() || actual === 'vivo';
}

const neon = () => `<div class="neon" aria-hidden="true">${NEON.map(([l, t]) => `<i style="left:${l}%;top:${t - 10}%"></i>`).join('')}</div>`;
const ICONO_RELOJ = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>';
const ICONO_PESA = '<svg viewBox="0 0 24 24"><path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12"/></svg>';
const ICONO_SERIES = '<svg viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h14"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>';

// ---------- Entrena ----------

const fechaLarga = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const nombreDe = (e) => e.nombre ?? porId(e.id)?.nombre ?? e.id;

function volumen(e) {
  const reps = e.rango ? `${e.rango[0]}-${e.rango[1]}` : e.reps;
  const vol = e.segundos ? `${e.series} x ${e.segundos} s` : `${e.series} x ${reps}`;
  return e.peso ? `${vol} · ${e.peso} kg` : vol;
}

const etiquetas = (ejs) => `<div class="etiquetas"><span>${ICONO_RELOJ}${minutos(ejs)} min</span><span>${ICONO_PESA}${ejs.length} ejercicios</span><span>${ICONO_SERIES}${totalSeries(ejs)} series</span></div>`;

const rutinaDelDia = () => listaRutinas.find((r) => esHoy(r.fecha)) ?? listaRutinas.find((r) => r.fecha > isoDia());

function filasEjercicios(r) {
  return r.ejercicios.map((e) => {
    const nota = e.nota ?? e.notas;
    return `<li><span>${esc(nombreDe(e))}${nota ? `<br><small>${esc(nota)}</small>` : ''}</span><span class="vol">${esc(volumen(e))}</span></li>`;
  }).join('');
}

function pintarHero() {
  const r = rutinaDelDia();
  $('e-corto').hidden = !r;
  if (!r) {
    $('e-titulo').innerHTML = 'Tu <em>día</em>';
    $('e-hero').innerHTML = `<article class="carta hero">${neon()}<div class="hero-cuerpo"><h2>Día libre</h2>
      <p class="consejo">No hay rutina para hoy. Pídesela a tu entrenador o prueba uno de abajo.</p>
      <button class="boton primario grande" data-ir="libre">${PLAY}Entreno libre</button></div></article>`;
    return;
  }
  const i = listaRutinas.indexOf(r);
  const grupos = [...new Set(r.ejercicios.map((e) => porId(e.id)?.grupo).filter(Boolean))].join(' · ');
  $('e-titulo').innerHTML = `Hoy toca <em>${esc(r.nombre)}</em>`;
  $('e-hero').innerHTML = `<article class="carta hero">${neon()}
    <div class="fecha-hero"><span>${esHoy(r.fecha) ? 'Hoy' : esc(fechaLarga(r.fecha))}</span><span>De tu entrenador</span></div>
    <div class="hero-cuerpo"><h2>${esc(r.nombre)}</h2>${grupos ? `<p class="sub">${esc(grupos)}</p>` : ''}
      ${etiquetas(r.ejercicios)}
      ${r.notas ? `<p class="consejo">${esc(r.notas)}</p>` : ''}
      <ol>${filasEjercicios(r)}</ol>
      <button class="boton primario grande" data-rutina="${i}">${PLAY}Empezar entrenamiento</button></div></article>`;
  const corta = r.ejercicios.map((e) => ({ ...e, series: Math.min(2, e.series ?? 3) }));
  $('e-corto-txt').textContent = `Versión corta: 2 series por ejercicio, unos ${minutos(corta)} min`;
}

function pintarSemana() {
  const l = lunes();
  const hechos = diasHechos(lista);
  const hoy = new Date().getDay();
  $('e-semana').innerHTML = DIAS.map((letra, i) => {
    const d = new Date(l); d.setDate(l.getDate() + i);
    const hecho = hechos.has(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
    const esHoyDia = (hoy + 6) % 7 === i;
    const contenido = hecho && !esHoyDia ? '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>' : d.getDate();
    return `<p class="${hecho ? 'hecho' : ''} ${esHoyDia ? 'hoy' : ''}">${letra}<b>${contenido}</b></p>`;
  }).join('');
}

let filtro = 'todos';

function pintarPlantillas() {
  $('e-filtros').innerHTML = FILTROS.map((f) => `<button type="button" data-filtro="${f.id}" class="${f.id === filtro ? 'activo' : ''}">${f.t}</button>`).join('');
  const visibles = PLANTILLAS.filter((p) => filtro === 'todos' || p.tags.includes(filtro));
  $('e-plantillas').innerHTML = visibles.map((p) => `<button class="carta plantilla" data-plantilla="${p.id}">${neon()}
    <span class="nivel">${esc(p.nivel)}</span>
    <span class="plantilla-pie"><b>${esc(p.nombre)}</b><span class="play">${PLAY}</span>
    <small>${minutos(p.ejercicios)} min · ${p.ejercicios.length} ejercicios</small></span></button>`).join('');
}

function pintarRecupera() {
  const cargados = seriesPorMusculo(lista, 72).slice(0, 3);
  $('e-recupera-txt').textContent = cargados.length
    ? `Cargado en 72 h: ${cargados.map(([m, n]) => `${m} (${n})`).join(', ')}`
    : 'Nada cargado en las últimas 72 h';
}

function tarjetaRutina(r, i) {
  const hoy = esHoy(r.fecha);
  return `<article class="carta rutina${hoy ? ' hoy' : ''}">
    <div class="rutina-cab"><h3>${esc(r.nombre)}</h3><span class="fecha">${hoy ? 'Hoy' : esc(fechaLarga(r.fecha))}</span></div>
    ${r.notas ? `<p class="consejo">${esc(r.notas)}</p>` : ''}
    <ol>${filasEjercicios(r)}</ol>
    <button class="boton primario grande" data-rutina="${i}">${PLAY}Empezar rutina</button>
  </article>`;
}

function pintarRutinas(offline) {
  $('r-rutinas').innerHTML = listaRutinas.length
    ? listaRutinas.map(tarjetaRutina).join('') + (offline ? '<p class="sub">Sin conexión: rutinas guardadas en el móvil.</p>' : '')
    : '<p class="carta vacio">No hay rutinas desde ayer en adelante. Pídesela a tu entrenador.</p>';
  $('e-n-rutinas').textContent = listaRutinas.length ? `${listaRutinas.length} por hacer` : 'Ninguna pendiente';
}

async function cargar() {
  $('e-fecha').textContent = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  pintarSemana(); pintarHero(); pintarRecupera();
  const [r, h] = await Promise.all([hayServidor() ? rutinas() : { lista: [], offline: false }, historial()]);
  listaRutinas = r.lista;
  lista = h;
  pintarRutinas(r.offline);
  pintarSemana(); pintarHero(); pintarRecupera();
  pintarGuia(lista).catch((e) => console.error('Error con la biblioteca', e));
  if (actual === 'progreso') pintarProgreso(lista);
  pintarSync(await sincronizar());
}

function pintarSync(quedan) {
  const txt = quedan ? `${quedan} registro(s) pendientes de subir.` : '';
  $('e-sync').textContent = txt;
  $('f-sync').textContent = txt || 'Todo subido a tu entrenador.';
}

// ---------- Biblioteca y configurar entreno libre ----------

function pintarLibre() {
  const grupos = [...new Set(EJERCICIOS.map((e) => e.grupo))];
  $('b-lista').innerHTML = grupos.map((g) => `<div class="grupo"><p class="antetitulo">${esc(g)}</p><div class="tiles">${
    EJERCICIOS.filter((e) => e.grupo === g)
      .map((e) => `<button class="carta" data-ej="${e.id}">${esc(e.nombre)}<small>${esc(e.vista)}</small></button>`).join('')
  }</div></div>`).join('');
}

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

function volver() {
  mostrar(ultimaTab);
  cargar();
}

// ---------- Empezar entrenos ----------

function planDe(ejercicios) {
  return ejercicios.map((x) => ({
    ...x, nombre: nombreDe(x), series: x.series ?? 3,
    reps: x.reps ?? x.rango?.[1] ?? null, nota: x.nota ?? x.notas ?? null,
  }));
}

function empezarRutina(r, corta = false) {
  const ejercicios = corta ? r.ejercicios.map((e) => ({ ...e, series: Math.min(2, e.series ?? 3) })) : r.ejercicios;
  iniciarEntreno({ plan: planDe(ejercicios), rutina: r, mostrar, alSalir: volver });
}

function irA(destino) {
  if (destino === 'libre' || destino === 'analizar') {
    $('b-sub').textContent = destino === 'analizar'
      ? 'Elige el ejercicio y pulsa "Analizar un vídeo".'
      : 'Te cuento las repeticiones y te corrijo en directo.';
    mostrar('libre');
  } else if (destino === 'rutinas') mostrar('rutinas');
  else if (destino === 'correr') abrirCorrer();
  else if (destino === 'progreso') abrirTab('progreso');
}

function abrirTab(tab) {
  mostrar(tab);
  if (tab === 'come') pintarCome();
  if (tab === 'progreso') pintarProgreso(lista);
  if (tab === 'entrena') cargar();
}

// ---------- Perfil ----------

async function pintarPerfil() {
  const a = ajustes();
  stepper($('f-prot'), { valor: a.proteina, min: 60, max: 300, paso: 5, formato: (v) => `${v} g`, alCambiar: (v) => guardarAjuste('proteina', v) });
  stepper($('f-kcal'), { valor: a.kcal, min: 0, max: 5000, paso: 50, formato: (v) => (v ? `${v} kcal` : 'Sin objetivo'), alCambiar: (v) => guardarAjuste('kcal', v) });
  stepper($('f-km'), { valor: a.kmSemana, min: 1, max: 150, paso: 1, formato: (v) => `${v} km`, alCambiar: (v) => guardarAjuste('kmSemana', v) });
  $('b-salir').hidden = !hayServidor();
  $('f-email').textContent = (await usuario())?.email ?? '';
}

// ---------- Controles ----------

function pintarControles() {
  $('b-mano').setAttribute('aria-pressed', String(manoEncendida()));
  $('b-voz').setAttribute('aria-pressed', String(!estaEnSilencio()));
  pintarEscena();
}

function conectar() {
  conectarEntreno();
  conectarCorrer({ mostrar, alSalir: volver });
  conectarCome();
  conectarGuia({ mostrar, alSalir: volver });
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
      abrirTab('entrena');
    } catch (err) {
      $('l-error').textContent = err.message;
    }
  });
  $('b-salir').addEventListener('click', async () => { await salir(); mostrar('login'); });

  $('menu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) { if (b.dataset.tab === 'perfil') pintarPerfil(); abrirTab(b.dataset.tab); }
  });
  $('b-central').addEventListener('click', () => {
    const r = listaRutinas.find((x) => esHoy(x.fecha));
    if (r) empezarRutina(r); else irA('libre');
  });

  document.body.addEventListener('click', (e) => {
    const rutina = e.target.closest('[data-rutina]');
    if (rutina) { empezarRutina(listaRutinas[Number(rutina.dataset.rutina)]); return; }
    const plantilla = e.target.closest('[data-plantilla]');
    if (plantilla) {
      const p = PLANTILLAS.find((x) => x.id === plantilla.dataset.plantilla);
      iniciarEntreno({ plan: planDe(p.ejercicios), rutina: { id: null, nombre: p.nombre }, mostrar, alSalir: volver });
      return;
    }
    const ir = e.target.closest('[data-ir]');
    if (ir) { irA(ir.dataset.ir); return; }
    if (e.target.closest('[data-volver]')) mostrar(ultimaTab);
  });
  $('e-corto').addEventListener('click', () => { const r = rutinaDelDia(); if (r) empezarRutina(r, true); });
  $('e-filtros').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filtro]');
    if (b) { filtro = b.dataset.filtro; pintarPlantillas(); }
  });

  $('b-lista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ej]');
    if (b) abrirConfig(b.dataset.ej);
  });
  $('c-volver').addEventListener('click', () => mostrar('libre'));
  $('c-empezar').addEventListener('click', () => iniciarEntreno({ plan: planConfig(), mostrar, alSalir: volver }));
  $('c-video').addEventListener('change', (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    iniciarEntreno({ plan: planConfig().map((p) => ({ ...p, series: 1 })), archivo, mostrar, alSalir: volver });
  });

  window.addEventListener('online', () => sincronizar().then(pintarSync));
  window.addEventListener('resize', pintarEscena);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !hayCamara() || esArchivo()) return;
    abrirCamara().catch((e) => console.error('No se pudo reabrir la cámara', e));
  });
}

async function arrancar() {
  conectar();
  pintarLibre();
  pintarPlantillas();
  pintarControles();
  if (manoEncendida()) encenderMano(true);
  if (hayServidor() && !(await usuario())) { mostrar('login'); return; }
  abrirTab('entrena');
  if (pendientes()) sincronizar();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.error('Service worker no registrado', e));
}

arrancar();
