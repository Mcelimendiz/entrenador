// Entreno en directo: camara, pose, contador, correcciones por voz, descansos y resumen.
import { cargarPose, dibujar, indicesDe } from './pose.js';
import { crearMotor, resumirSerie } from './motor.js';
import { porId } from './ejercicios.js';
import { hablar, enLetra, alternarSilencio, estaEnSilencio, prepararVoz } from './voz.js';
import { guardarSesion } from './db.js';

const $ = (id) => document.getElementById(id);
const AVISO_MS = 2600;
const SIN_VER_S = 2.5;
const PAUSA_TRAS_ULTIMA_MS = 900;
const VOZ_CORTA = { tempo: 'Baja más lento' };

let s = null;

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function iniciarEntreno({ plan, rutina = null, archivo = null, mostrar, alSalir }) {
  prepararVoz();
  s = {
    plan, rutina, archivo, mostrar, alSalir,
    iEj: 0, iSerie: 0, facing: 'user', activo: false,
    inicio: new Date().toISOString(),
    resultados: plan.map((p) => ({
      id: p.id, nombre: p.nombre,
      objetivo: { series: p.series, reps: p.reps ?? null, segundos: p.segundos ?? null, peso: p.peso ?? null },
      series: [],
    })),
  };
  mostrar('entreno');
  pintarVoz();
  arrancar();
}

async function arrancar() {
  cargando('Preparando la cámara...');
  try {
    await abrirFuente();
    cargando('Cargando el detector de movimiento...');
    s.pose = await cargarPose();
  } catch (e) {
    console.error('No se pudo arrancar el entreno', e);
    const permiso = e?.name === 'NotAllowedError';
    cargando(permiso ? 'Necesito permiso para usar la cámara. Actívalo en Ajustes y vuelve a entrar.' : 'No se pudo cargar. Revisa la conexión y vuelve a intentarlo.', true);
    return;
  }
  $('e-cargando').hidden = true;
  pedirPantallaEncendida();
  empezarSerie();
}

function cargando(texto, error = false) {
  $('e-cargando').hidden = false;
  $('e-cargando-txt').textContent = texto;
  $('e-volver').hidden = !error;
}

async function abrirFuente() {
  const v = $('video');
  pararFuente();
  const espejo = !s.archivo && s.facing === 'user';
  v.classList.toggle('espejo', espejo);
  $('lienzo').classList.toggle('espejo', espejo);
  if (s.archivo) {
    v.srcObject = null;
    v.src = URL.createObjectURL(s.archivo);
  } else {
    s.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: s.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
    });
    v.srcObject = s.stream;
  }
  await v.play();
}

function pararFuente() {
  const v = $('video');
  s?.stream?.getTracks().forEach((t) => t.stop());
  if (s) s.stream = null;
  if (v.src) { URL.revokeObjectURL(v.src); v.removeAttribute('src'); }
  v.srcObject = null;
}

async function pedirPantallaEncendida() {
  try { s.wake = await navigator.wakeLock?.request('screen'); } catch { /* no soportado */ }
}

// ---------- Series ----------

function empezarSerie() {
  const paso = s.plan[s.iEj];
  const ej = porId(paso.id);
  s.paso = paso;
  s.ej = ej;
  s.manualReps = paso.reps ?? 0;
  s.sinVerDesde = null;
  s.motor = ej ? crearMotor(ej, { onRep, onFallo }) : null;
  const iso = ej?.tipo === 'iso';

  $('e-nombre').textContent = paso.nombre;
  $('e-serie').textContent = `Serie ${s.iSerie + 1} de ${paso.series}${paso.peso ? ` · ${paso.peso} kg` : ''}${ej ? ` · cámara ${ej.vista.toLowerCase()}` : ''}`;
  $('e-reps').textContent = ej ? '0' : String(s.manualReps);
  $('e-objetivo').textContent = iso ? `/${paso.segundos ?? 30} s` : paso.reps ? `/${paso.reps}` : '';
  $('e-ultima').textContent = ej ? '' : 'Este ejercicio lo cuentas tú: ajusta con - y +.';
  $('e-manual').hidden = Boolean(ej);
  $('b-fin-serie').textContent = ej ? 'Terminar serie' : 'Serie hecha';
  $('e-aviso').hidden = true;

  const colocate = ej ? ` Colócate ${ej.vista.toLowerCase()} a la cámara.` : '';
  hablar(`${paso.nombre}. Serie ${s.iSerie + 1} de ${paso.series}.${colocate}`, { urgente: true, clave: 'inicio-serie', cada: 0 });

  s.activo = true;
  if (s.archivo) { $('video').currentTime = 0; $('video').play(); }
  requestAnimationFrame(bucle);
}

function bucle() {
  if (!s?.activo) return;
  const v = $('video');
  if (s.archivo && v.ended) { finSerie(); return; }
  if (v.readyState >= 2 && v.currentTime !== s.tVideo) {
    s.tVideo = v.currentTime;
    procesarFotograma(v);
  }
  requestAnimationFrame(bucle);
}

function procesarFotograma(v) {
  const ahora = performance.now();
  const lm = s.pose.detector.detectForVideo(v, ahora).landmarks?.[0];
  const c = $('lienzo');
  if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
  const ctx = c.getContext('2d');
  if (!s.motor) { dibujar(ctx, lm, s.pose.conexiones); return; }

  const t = s.archivo ? v.currentTime : ahora / 1000;
  const est = s.motor.procesar(lm, t, v.videoWidth, v.videoHeight);
  dibujar(ctx, lm, s.pose.conexiones, indicesDe(s.ej.angulo, est.lado), est.lado);
  revisarVisibilidad(est, t);
  if (s.ej.tipo === 'iso') actualizarIso(est);
}

function revisarVisibilidad(est, t) {
  if (est.visible) { s.sinVerDesde = null; return; }
  s.sinVerDesde ??= t;
  if (t - s.sinVerDesde < SIN_VER_S) return;
  const msg = est.motivo === 'nadie' ? 'No te veo. Ponte delante de la cámara' : 'Aléjate un poco, que te vea de cabeza a pies';
  aviso(msg, true);
  hablar(msg, { clave: 'visibilidad', cada: 9000 });
}

function actualizarIso(est) {
  const seg = Math.floor(est.segundos);
  const objetivo = s.paso.segundos ?? 30;
  if (String(seg) === $('e-reps').textContent) return;
  $('e-reps').textContent = String(seg);
  const quedan = objetivo - seg;
  if (quedan === 10 || quedan === 5) hablar(`Quedan ${quedan} segundos`, { clave: `iso-${quedan}` });
  if (seg >= objetivo) finSerie();
}

function onFallo(f) {
  aviso(f.msg);
  hablar(f.msg, { urgente: true, clave: f.id });
}

function onRep(r) {
  $('e-reps').textContent = String(r.n);
  const tempo = `subida ${r.conc} s · bajada ${r.exc} s`;
  $('e-ultima').innerHTML = `Rep ${r.n}: <b>${r.nota}</b>/100 · ${tempo}`;

  const nuevos = ['rango', 'tempo'].filter((id) => r.fallos[id]);
  if (nuevos.length) aviso(r.fallos[nuevos[0]]);
  const correccion = nuevos.map((id) => VOZ_CORTA[id] ?? r.fallos[id]).join('. ');
  hablar(correccion ? `${enLetra(r.n)}. ${correccion}` : enLetra(r.n), { urgente: true, clave: `rep-${r.n}`, cada: 0 });

  if (s.paso.reps && r.n >= s.paso.reps) setTimeout(finSerie, PAUSA_TRAS_ULTIMA_MS);
}

function aviso(texto, info = false) {
  const el = $('e-aviso');
  el.textContent = texto;
  el.classList.toggle('info', info);
  el.hidden = false;
  clearTimeout(s.tAviso);
  s.tAviso = setTimeout(() => { el.hidden = true; }, AVISO_MS);
}

function finSerie() {
  if (!s?.activo) return;
  s.activo = false;
  if (s.archivo) $('video').pause();
  const iso = s.ej?.tipo === 'iso';
  const reps = s.motor?.reps ?? [];
  const res = resumirSerie(reps);
  const serie = {
    n: s.iSerie + 1,
    reps: s.motor ? (iso ? null : res.reps) : s.manualReps,
    segundos: iso ? Math.round(s.motor.segundos) : null,
    peso: s.paso.peso ?? null,
    rir: null,
    nota: res.nota, conc: res.conc, exc: res.exc,
    fallos: res.fallos, principal: res.principal,
    detalle: reps,
  };
  const iHecho = s.iEj;
  s.resultados[iHecho].series.push(serie);

  const siguiente = avanzar();
  const consejo = res.principal ? ` Para la siguiente: ${VOZ_CORTA[res.principal.id] ?? res.principal.msg}.` : '';
  hablar(`Serie terminada.${consejo}`, { urgente: true, clave: 'fin-serie', cada: 0 });

  if (!siguiente || s.archivo) { mostrarResumen(); return; }
  mostrarDescanso(serie, siguiente, iHecho);
}

function avanzar() {
  let { iEj, iSerie } = s;
  iSerie += 1;
  if (iSerie >= s.plan[iEj].series) { iEj += 1; iSerie = 0; }
  if (iEj >= s.plan.length) return null;
  s.iEj = iEj;
  s.iSerie = iSerie;
  return s.plan[iEj];
}

// ---------- Descanso ----------

function mostrarDescanso(serie, siguiente, iHecho) {
  const hecho = serie.segundos != null ? `${serie.segundos} s` : `${serie.reps} reps`;
  $('d-serie').textContent = `Serie ${serie.n}: ${hecho}${serie.nota != null ? ` · nota ${serie.nota}` : ''}`;
  $('d-fallo').textContent = serie.principal ? `${serie.principal.msg} (${serie.principal.veces} de ${serie.reps ?? 1})` : '';
  $('d-reps').value = serie.reps ?? '';
  $('d-reps').closest('label').hidden = serie.reps == null;
  $('d-peso').value = serie.peso ?? '';
  pintarRir(null);
  s.editando = serie;
  s.iHecho = iHecho;

  const ej = porId(siguiente.id);
  $('d-siguiente').textContent = `Siguiente: ${siguiente.nombre} · serie ${s.iSerie + 1} de ${siguiente.series}${ej ? ` · cámara ${ej.vista.toLowerCase()}` : ''}`;

  s.restante = s.plan[iHecho].descanso ?? 90;
  s.mostrar('descanso');
  pintarReloj();
  clearInterval(s.reloj);
  s.reloj = setInterval(tic, 1000);
}

function tic() {
  s.restante -= 1;
  pintarReloj();
  if (s.restante === 10) hablar('Diez segundos', { clave: 'descanso-10', cada: 0 });
  if (s.restante <= 0) terminarDescanso();
}

function pintarReloj() {
  const r = Math.max(0, s.restante);
  $('d-tiempo').textContent = `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
}

function terminarDescanso() {
  clearInterval(s.reloj);
  s.mostrar('entreno');
  empezarSerie();
}

function pintarRir(valor) {
  for (const b of $('d-rir').querySelectorAll('button')) b.classList.toggle('activo', b.dataset.rir === String(valor));
}

// ---------- Resumen ----------

function claseNota(n) {
  if (n == null) return '';
  return n >= 85 ? 'buena' : n >= 65 ? 'media' : 'mala';
}

function mostrarResumen() {
  clearInterval(s.reloj);
  cerrarCamara();
  const hechos = s.resultados.filter((r) => r.series.length);
  $('r-lista').innerHTML = hechos.map((r) => {
    const filas = r.series.map((x) => {
      const hecho = x.segundos != null ? `${x.segundos} s` : `${x.reps} reps`;
      const extra = [x.peso ? `${x.peso} kg` : '', x.rir != null ? `RIR ${x.rir}` : ''].filter(Boolean).join(' · ');
      return `<div class="serie-fila"><span>Serie ${x.n}: ${esc(hecho)}${extra ? ` · ${esc(extra)}` : ''}</span><span class="nota ${claseNota(x.nota)}">${x.nota ?? '-'}</span></div>`;
    }).join('');
    const total = resumirFallos(r.series);
    return `<div class="ej-res"><h3>${esc(r.nombre)}</h3>${filas}${total ? `<p class="fallo">${esc(total)}</p>` : ''}</div>`;
  }).join('') || '<p class="vacio">No has completado ninguna serie.</p>';
  $('r-titulo').textContent = s.rutina?.nombre ?? s.plan[0]?.nombre ?? 'Resumen';
  $('r-notas').value = '';
  $('r-estado').textContent = '';
  $('r-guardar').hidden = !hechos.length;
  $('r-inicio').hidden = Boolean(hechos.length);
  s.mostrar('resumen');
}

function resumirFallos(series) {
  const cuenta = {};
  for (const x of series) {
    for (const [id, n] of Object.entries(x.fallos ?? {})) cuenta[id] = { n: (cuenta[id]?.n ?? 0) + n, msg: x.principal?.id === id ? x.principal.msg : cuenta[id]?.msg };
  }
  const top = Object.entries(cuenta).sort((a, b) => b[1].n - a[1].n)[0];
  return top?.[1].msg ? `A corregir: ${top[1].msg}` : '';
}

async function guardar() {
  $('r-guardar').disabled = true;
  const sesion = {
    id: s.id ??= crypto.randomUUID(),
    rutina_id: s.rutina?.id ?? null,
    nombre: s.rutina?.nombre ?? 'Entreno libre',
    inicio: s.inicio,
    fin: new Date().toISOString(),
    ejercicios: s.resultados.filter((r) => r.series.length),
    notas: $('r-notas').value.trim() || null,
    origen: s.archivo ? 'video' : 'camara',
  };
  const quedan = await guardarSesion(sesion);
  $('r-estado').textContent = quedan
    ? 'Guardado en el móvil. Se subirá a tu entrenador cuando haya conexión.'
    : 'Guardado. Tu entrenador ya tiene los datos para la próxima rutina.';
  $('r-guardar').disabled = false;
  $('r-guardar').hidden = true;
  $('r-inicio').hidden = false;
}

function cerrarCamara() {
  pararFuente();
  s.wake?.release().catch(() => {});
  s.wake = null;
}

function pintarVoz() {
  $('b-voz').classList.toggle('mudo', estaEnSilencio());
}

function salirSinGuardar() {
  cerrarCamara();
  s.alSalir();
  s = null;
}

export function conectarEntreno() {
  $('b-fin-serie').addEventListener('click', () => finSerie());
  $('b-cerrar').addEventListener('click', () => {
    if (!s) return;
    s.activo = false;
    if (s.resultados.some((r) => r.series.length)) mostrarResumen();
    else salirSinGuardar();
  });
  $('e-volver').addEventListener('click', () => s && salirSinGuardar());
  $('b-voz').addEventListener('click', () => { alternarSilencio(); pintarVoz(); });
  $('b-camara').addEventListener('click', async () => {
    if (!s || s.archivo) return;
    s.facing = s.facing === 'user' ? 'environment' : 'user';
    try { await abrirFuente(); } catch (e) { console.error('No se pudo cambiar de cámara', e); aviso('No se pudo cambiar de cámara', true); }
  });
  $('m-mas').addEventListener('click', () => { s.manualReps += 1; $('e-reps').textContent = String(s.manualReps); });
  $('m-menos').addEventListener('click', () => { s.manualReps = Math.max(0, s.manualReps - 1); $('e-reps').textContent = String(s.manualReps); });

  $('d-mas').addEventListener('click', () => { s.restante += 15; pintarReloj(); });
  $('d-saltar').addEventListener('click', terminarDescanso);
  $('d-reps').addEventListener('change', (e) => { s.editando.reps = Number(e.target.value) || 0; });
  $('d-peso').addEventListener('change', (e) => {
    const peso = e.target.value === '' ? null : Number(e.target.value);
    s.editando.peso = peso;
    // el peso usado pasa a las siguientes series del mismo ejercicio
    if (s.iEj === s.iHecho) s.plan[s.iEj] = { ...s.plan[s.iEj], peso };
  });
  $('d-rir').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    s.editando.rir = Number(b.dataset.rir);
    pintarRir(b.dataset.rir);
  });

  $('r-guardar').addEventListener('click', guardar);
  $('r-inicio').addEventListener('click', () => { const salir = s.alSalir; s = null; salir(); });

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !s?.stream) return;
    try { await abrirFuente(); await pedirPantallaEncendida(); } catch (e) { console.error('No se pudo reabrir la cámara', e); }
  });
}
