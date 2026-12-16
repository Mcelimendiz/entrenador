// Entreno: serie en directo, resumen de serie con descanso, y resumen final.
import { cargarPose, dibujar, IDX } from './pose.js';
import { angulo } from './geo.js';
import { crearMotor, resumirSerie } from './motor.js';
import { porId } from './ejercicios.js';
import { hablar, enLetra, prepararVoz } from './voz.js';
import { guardarSesion } from './db.js';
import { abrirCamara, abrirArchivo, alFotograma, esArchivo, espejo, hayCamara, grabar, cerrar as cerrarCamara } from './camara.js';
import { prioridadMano, manoEncendida } from './mano.js';
import { lineas, barras } from './graficas.js';
import { $, esc, reloj, stepper, chips, claseNota } from './ui.js';

const AVISO_MS = 2600;
const SIN_VER_S = 2.5;
const PAUSA_TRAS_ULTIMA_MS = 900;
const VOZ_CORTA = { tempo: 'Baja más lento' };
const COLORES = { L: '#c8ff2e', R: '#e8eae4' };

let s = null;

export function iniciarEntreno({ plan, rutina = null, archivo = null, mostrar, alSalir }) {
  prepararVoz();
  s = {
    plan: plan.map((p) => ({ ...p })), rutina, archivo, mostrar, alSalir,
    iEj: 0, iSerie: 0, activo: false,
    inicio: new Date().toISOString(),
    resultados: plan.map((p) => ({
      id: p.id, nombre: p.nombre,
      objetivo: { series: p.series, reps: p.reps ?? null, segundos: p.segundos ?? null, peso: p.peso ?? null },
      series: [],
    })),
  };
  mostrar('vivo');
  arrancar();
}

async function arrancar() {
  cargando('Preparando la cámara...');
  try {
    if (s.archivo) {
      await abrirArchivo(s.archivo);
      $('video').pause();
      $('video').onended = () => finSerie();
    } else if (!hayCamara() || esArchivo()) {
      await abrirCamara();
    }
    cargando('Cargando el detector de movimiento...');
    s.pose = await cargarPose();
  } catch (e) {
    console.error('No se pudo arrancar el entreno', e);
    const permiso = e?.name === 'NotAllowedError';
    cargando(permiso ? 'Necesito permiso para usar la cámara. Actívalo en Ajustes y vuelve a entrar.' : 'No se pudo cargar. Revisa la conexión y vuelve a intentarlo.', true);
    return;
  }
  $('v-cargando').hidden = true;
  s.quitar = alFotograma(procesarFotograma);
  try { s.wake = await navigator.wakeLock?.request('screen'); } catch { /* no soportado */ }
  empezarSerie();
}

function cargando(texto, error = false) {
  $('v-cargando').hidden = false;
  $('v-cargando-txt').textContent = texto;
  $('v-volver').hidden = !error;
}

// ---------- Serie en directo ----------

function empezarSerie() {
  const paso = s.plan[s.iEj];
  const ej = porId(paso.id);
  Object.assign(s, {
    paso, ej, manualReps: paso.reps ?? 0, sinVerDesde: null, curva: [], cuadro: 0,
    t0: performance.now(), motor: ej ? crearMotor(ej, { onRep, onFallo }) : null,
  });
  const iso = ej?.tipo === 'iso';

  $('v-titulo').textContent = `Serie ${s.iSerie + 1} de ${paso.series} · ${paso.nombre}`;
  $('v-detalle').textContent = [paso.peso ? `${paso.peso} kg` : '', ej ? `Cámara ${ej.vista.toLowerCase()}` : 'Cuenta manual', paso.nota ?? ''].filter(Boolean).join(' · ');
  $('v-reps').textContent = ej ? '0' : String(s.manualReps);
  $('v-objetivo').textContent = iso ? `de ${paso.segundos ?? 30} s` : paso.reps ? `de ${paso.reps} reps` : 'reps';
  $('v-ultima').textContent = '';
  $('v-manual').hidden = Boolean(ej);
  $('v-aviso').hidden = true;
  $('v-estado').textContent = 'Contando · 0:00';

  const colocate = ej ? ` Colócate ${ej.vista.toLowerCase()} a la cámara.` : '';
  hablar(`${paso.nombre}. Serie ${s.iSerie + 1} de ${paso.series}.${colocate}`, { urgente: true, clave: 'inicio-serie', cada: 0 });

  prioridadMano(4);
  s.rec = s.archivo ? null : grabar();
  s.activo = true;
  s.mostrar('vivo');
  if (s.archivo) { $('video').currentTime = 0; $('video').play(); }
}

function procesarFotograma(v, ahora) {
  if (!s?.activo || !s.pose) return;
  const seg = (ahora - s.t0) / 1000;
  const est = `Contando · ${reloj(seg)}`;
  if ($('v-estado').textContent !== est) $('v-estado').textContent = est;

  const lm = s.pose.detector.detectForVideo(v, ahora).landmarks?.[0];
  const c = $('lienzo');
  if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
  const W = v.videoWidth, H = v.videoHeight;
  const angs = s.ej?.angulo && lm ? angulosLados(lm, W, H) : {};
  const etiquetas = Object.entries(angs).map(([lado, a]) => ({ i: IDX[lado][s.ej.angulo[1]], texto: `${Math.round(a)}°` }));
  dibujar(c.getContext('2d'), lm, s.pose.conexiones, {
    espejo: espejo(), etiquetas, resaltar: etiquetas.map((e) => e.i),
  });
  if (!s.motor) return;

  const t = s.archivo ? v.currentTime : ahora / 1000;
  if (++s.cuadro % 2 === 0) s.curva.push({ t: seg, ...angs });
  const r = s.motor.procesar(lm, t, W, H);
  revisarVisibilidad(r, t);
  if (s.ej.tipo === 'iso') actualizarIso(r);
}

function angulosLados(lm, W, H) {
  const res = {};
  for (const lado of ['L', 'R']) {
    const [a, b, c] = s.ej.angulo.map((n) => lm[IDX[lado][n]]);
    if (Math.min(a.visibility, b.visibility, c.visibility) < 0.5) continue;
    const P = (p) => ({ x: p.x * W, y: p.y * H });
    res[lado] = angulo(P(a), P(b), P(c));
  }
  return res;
}

function revisarVisibilidad(r, t) {
  if (r.visible) { s.sinVerDesde = null; return; }
  s.sinVerDesde ??= t;
  if (t - s.sinVerDesde < SIN_VER_S) return;
  const msg = r.motivo === 'nadie' ? 'No te veo. Ponte delante de la cámara' : 'Aléjate un poco, que te vea de cabeza a pies';
  aviso(msg, true);
  hablar(msg, { clave: 'visibilidad', cada: 9000 });
}

function actualizarIso(r) {
  const seg = Math.floor(r.segundos);
  const objetivo = s.paso.segundos ?? 30;
  if (String(seg) === $('v-reps').textContent) return;
  $('v-reps').textContent = String(seg);
  const quedan = objetivo - seg;
  if (quedan === 10 || quedan === 5) hablar(`Quedan ${quedan} segundos`, { clave: `iso-${quedan}` });
  if (seg >= objetivo) finSerie();
}

function onFallo(f) {
  aviso(f.msg);
  hablar(f.msg, { urgente: true, clave: f.id });
}

function onRep(r) {
  $('v-reps').textContent = String(r.n);
  $('v-ultima').innerHTML = `Rep ${r.n} · <b class="${claseNota(r.nota)}">${r.nota}</b> · subida ${r.conc} s · bajada ${r.exc} s`;
  const nuevos = ['rango', 'tempo'].filter((id) => r.fallos[id]);
  if (nuevos.length) aviso(r.fallos[nuevos[0]]);
  const correccion = nuevos.map((id) => VOZ_CORTA[id] ?? r.fallos[id]).join('. ');
  hablar(correccion ? `${enLetra(r.n)}. ${correccion}` : enLetra(r.n), { urgente: true, clave: `rep-${r.n}`, cada: 0 });
  if (s.paso.reps && r.n >= s.paso.reps) setTimeout(finSerie, PAUSA_TRAS_ULTIMA_MS);
}

function aviso(texto, info = false) {
  const el = $('v-aviso');
  el.textContent = texto;
  el.classList.toggle('info', info);
  el.hidden = false;
  clearTimeout(s.tAviso);
  s.tAviso = setTimeout(() => { el.hidden = true; }, AVISO_MS);
}

// ---------- Fin de serie ----------

async function finSerie() {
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
    duracion: Math.round((performance.now() - s.t0) / 1000),
    detalle: reps,
  };
  const iHecho = s.iEj;
  s.resultados[iHecho].series.push(serie);
  const siguiente = s.archivo ? null : avanzar();
  const consejo = res.principal ? ` Para la siguiente: ${VOZ_CORTA[res.principal.id] ?? res.principal.msg}.` : '';
  hablar(`Serie terminada.${consejo}`, { urgente: true, clave: 'fin-serie', cada: 0 });

  const video = await s.rec?.parar();
  mostrarSerie(serie, siguiente, iHecho, video);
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

// Velocidad de subida de cada rep en grados por segundo.
const velocidades = (reps) => reps.filter((r) => r.conc > 0).map((r) => ({ etiqueta: String(r.n), v: r.recorrido / r.conc }));

function fatiga(vels) {
  if (vels.length < 3) return null;
  const primero = (vels[0].v + vels[1].v) / 2;
  const ultimo = (vels.at(-1).v + vels.at(-2).v) / 2;
  return Math.max(0, Math.round(((primero - ultimo) / primero) * 100));
}

function textoFatiga(f) {
  if (f == null) return 'Faltan reps para medirla';
  if (f < 10) return 'Velocidad estable de la primera a la última';
  if (f < 25) return 'Algo de fatiga: la subida se frena al final';
  return 'Fatiga alta: baja peso o deja más reps en reserva';
}

function extremoLado(lado) {
  const vals = s.curva.map((p) => p[lado]).filter((v) => v != null);
  if (!vals.length || !s.ej?.angulo) return null;
  return Math.round(s.ej.fin > s.ej.inicio ? Math.max(...vals) : Math.min(...vals));
}

function mostrarSerie(serie, siguiente, iHecho, video) {
  prioridadMano(1);
  const paso = s.plan[iHecho];
  const nombre = s.resultados[iHecho].nombre;
  $('s-titulo').textContent = `Serie ${serie.n} · ${nombre}`;
  $('s-reps').textContent = serie.segundos != null ? `${serie.segundos}` : `${serie.reps}`;
  $('s-reps-ud').textContent = serie.segundos != null ? 'segundos' : 'reps';
  $('s-tiempo').textContent = reloj(serie.duracion);
  $('s-nota').textContent = serie.nota ?? '-';
  $('s-nota').className = `cifra ${claseNota(serie.nota)}`;

  const izq = extremoLado('L'), der = extremoLado('R');
  $('s-ext-l').textContent = izq != null ? `${izq}°` : '-';
  $('s-ext-r').textContent = der != null ? `${der}°` : '-';

  const vels = velocidades(serie.detalle);
  const f = fatiga(vels);
  $('s-fatiga').textContent = f != null ? `${f}%` : '-';
  $('s-fatiga-txt').textContent = textoFatiga(f);
  $('s-fatiga-barra').style.width = `${Math.min(100, f ?? 0)}%`;
  $('s-fallo').textContent = serie.principal ? `${serie.principal.msg} (${serie.principal.veces} de ${serie.reps ?? 1})` : 'Sin fallos de técnica. Buen trabajo.';

  const replay = $('s-replay');
  if (s.urlReplay) URL.revokeObjectURL(s.urlReplay);
  s.urlReplay = video ? URL.createObjectURL(video) : null;
  replay.closest('.tile').hidden = !s.urlReplay;
  if (s.urlReplay) { replay.src = s.urlReplay; replay.play().catch(() => {}); }

  stepper($('s-ajuste-reps'), { valor: serie.reps, min: 0, max: 100, alCambiar: (v) => { serie.reps = v; } });
  $('s-ajuste-reps').closest('.ajuste-fila').hidden = serie.reps == null;
  stepper($('s-ajuste-peso'), {
    valor: serie.peso, min: 0, max: 400, paso: 2.5, formato: (v) => `${v} kg`,
    alCambiar: (v) => {
      serie.peso = v;
      if (s.iEj === iHecho && siguiente) s.plan[iHecho] = { ...s.plan[iHecho], peso: v };
    },
  });
  chips($('s-rir'), [0, 1, 2, 3, 4].map((v) => ({ v, t: v === 4 ? '4+' : String(v) })), { alCambiar: (v) => { serie.rir = v; } });

  $('s-siguiente').hidden = !siguiente;
  $('s-mas').hidden = !siguiente;
  $('s-terminar').textContent = siguiente ? 'Terminar entreno' : 'Ver resumen';
  if (siguiente) {
    const ej = porId(siguiente.id);
    $('s-proxima').textContent = `Siguiente: ${siguiente.nombre} · serie ${s.iSerie + 1} de ${siguiente.series}${ej ? ` · cámara ${ej.vista.toLowerCase()}` : ''}`;
    s.restante = paso.descanso ?? 90;
    pintarDescanso();
    clearInterval(s.reloj);
    s.reloj = setInterval(tic, 1000);
  } else {
    $('s-proxima').textContent = s.archivo ? 'Análisis del vídeo terminado' : 'Última serie hecha';
    $('s-descanso').hidden = true;
  }
  s.mostrar('serie');
  requestAnimationFrame(() => {
    const pts = (lado) => s.curva.filter((p) => p[lado] != null).map((p) => ({ t: p.t, v: p[lado] }));
    lineas($('s-curva'), [
      { nombre: 'Izquierdo', color: COLORES.L, puntos: pts('L') },
      { nombre: 'Derecho', color: COLORES.R, puntos: pts('R') },
    ]);
    barras($('s-velocidad'), vels, { sufijo: '°/s' });
  });
}

function tic() {
  s.restante -= 1;
  pintarDescanso();
  if (s.restante === 10) hablar('Diez segundos', { clave: 'descanso-10', cada: 0 });
  if (s.restante <= 0) siguienteSerie();
}

function pintarDescanso() {
  $('s-descanso').hidden = false;
  $('s-descanso-t').textContent = reloj(s.restante);
}

function siguienteSerie() {
  clearInterval(s.reloj);
  $('s-replay').pause();
  empezarSerie();
}

// ---------- Resumen final ----------

function resumirFallos(series) {
  const cuenta = {};
  for (const x of series) {
    for (const [id, n] of Object.entries(x.fallos ?? {})) {
      cuenta[id] = { n: (cuenta[id]?.n ?? 0) + n, msg: x.principal?.id === id ? x.principal.msg : cuenta[id]?.msg };
    }
  }
  const top = Object.entries(cuenta).sort((a, b) => b[1].n - a[1].n)[0];
  return top?.[1].msg ? `A corregir: ${top[1].msg}` : '';
}

function mostrarResumen() {
  clearInterval(s.reloj);
  $('s-replay').pause();
  const hechos = s.resultados.filter((r) => r.series.length);
  $('r-lista').innerHTML = hechos.map((r) => {
    const filas = r.series.map((x) => {
      const hecho = x.segundos != null ? `${x.segundos} s` : `${x.reps} reps`;
      const extra = [x.peso ? `${x.peso} kg` : '', x.rir != null ? `RIR ${x.rir}` : ''].filter(Boolean).join(' · ');
      return `<div class="fila"><span>Serie ${x.n} · ${esc(hecho)}${extra ? ` · ${esc(extra)}` : ''}</span><span class="cifra-p ${claseNota(x.nota)}">${x.nota ?? '-'}</span></div>`;
    }).join('');
    const total = resumirFallos(r.series);
    return `<section class="cristal ej-res"><h3>${esc(r.nombre)}</h3>${filas}${total ? `<p class="fallo">${esc(total)}</p>` : ''}</section>`;
  }).join('') || '<p class="cristal vacio">No has completado ninguna serie.</p>';
  $('r-titulo').textContent = s.rutina?.nombre ?? s.plan[0]?.nombre ?? 'Resumen';
  $('r-estado').textContent = '';
  $('r-guardar').hidden = !hechos.length;
  $('r-inicio').hidden = Boolean(hechos.length);
  s.mostrar('resumen');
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

function salir() {
  clearInterval(s.reloj);
  s.quitar?.();
  s.wake?.release().catch(() => {});
  if (s.urlReplay) URL.revokeObjectURL(s.urlReplay);
  $('video').onended = null;
  if (s.archivo || !manoEncendida()) cerrarCamara();
  const fin = s.alSalir;
  s = null;
  fin();
}

export function conectarEntreno() {
  $('v-fin').addEventListener('click', () => finSerie());
  $('v-cerrar').addEventListener('click', () => {
    if (!s) return;
    s.activo = false;
    if (s.resultados.some((r) => r.series.length)) mostrarResumen();
    else salir();
  });
  $('v-volver').addEventListener('click', () => s && salir());
  $('m-mas').addEventListener('click', () => { s.manualReps += 1; $('v-reps').textContent = String(s.manualReps); });
  $('m-menos').addEventListener('click', () => { s.manualReps = Math.max(0, s.manualReps - 1); $('v-reps').textContent = String(s.manualReps); });

  $('s-siguiente').addEventListener('click', siguienteSerie);
  $('s-mas').addEventListener('click', () => { s.restante += 15; pintarDescanso(); });
  $('s-terminar').addEventListener('click', mostrarResumen);

  $('r-guardar').addEventListener('click', guardar);
  $('r-inicio').addEventListener('click', salir);
}
