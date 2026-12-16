// Rutinas fijas de la biblioteca: vista previa (sitio y nivel), sesion guiada sin camara,
// dolor 0-10 al terminar, tests de flexibilidad y subida de nivel. La logica esta en plan.js.
import { biblioteca, guardarSesion } from './db.js';
import { catalogoDe, resolver, turnos, siguienteTurno, minutosTurnos, volumenTxt, evaluarNivel, metaDe, ultimoTest } from './plan.js';
import { hablar, prepararVoz } from './voz.js';
import { animar } from './anim.js';
import { $, esc, reloj, stepper, chips, isoDia } from './ui.js';

const DIAS_ES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const RECARGA_MS = 5 * 60 * 1000;
const AMANECER_MAX_MS = 3 * 864e5;
const CLAVE_SITIO = 'sitio';
const ICONO = '<svg viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/></svg>';
const CHEVRON = '<svg class="chevron" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';

let ctx = null;          // { mostrar, alSalir }
let bib = null;
let cargadaEn = 0;
let catalogo = new Map();
let lista = [];          // sesiones de la app (historial)
let previa = null;       // { tipo, item, sitioId, n }
let g = null;            // sesion guiada en curso
let test = null;
let detenerAnim = null;

const leer = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const escribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.error('No se pudo guardar en el móvil', e); } };

// ---------- Datos ----------

const buscar = (tipo, id) => (tipo === 'programa' ? bib.programa : bib.rutina).find((x) => x.id === id);
const tipoDe = (id) => (bib.programa.some((p) => p.id === id) ? 'programa' : 'rutina');
const claveNivel = (id) => `nivel_${id}`;

function nivelDe(p) {
  const guardado = leer(claveNivel(p.id));
  const n = p.niveles.some((x) => x.n === guardado?.n) ? guardado.n : p.nivelInicial;
  return { n, desde: guardado?.n === n ? guardado.desde : null };
}

const fijarNivel = (p, n) => escribir(claveNivel(p.id), { n, desde: new Date().toISOString() });
const sitioDe = (id) => bib.sitio.find((s) => s.id === id) ?? bib.sitio.find((s) => s.id === 'casa') ?? bib.sitio[0];
const bloquesDe = (tipo, item, n) => (tipo === 'programa' ? item.niveles.find((x) => x.n === n).bloques : item.bloques);
const turnosDe = (tipo, item, n, sitio) => turnos(bloquesDe(tipo, item, n), catalogo, sitio, { descanso: item.descanso });
const jugables = (t) => t.filter((x) => !x.omitir);
const minutosDe = (tipo, item, n, sitio) => minutosTurnos(turnosDe(tipo, item, n, sitio), item.segPorRep);

// ---------- Inicio: tu dia y lista de rutinas ----------

function fila(tipo, item) {
  const sitio = sitioDe(leer(CLAVE_SITIO));
  if (tipo === 'programa') {
    const { n } = nivelDe(item);
    const nivel = item.niveles.find((x) => x.n === n);
    const vacio = !jugables(turnosDe(tipo, item, n, sitio)).length;
    const sub = vacio ? 'Faltan los ejercicios' : `${nivel.nombre} · ${minutosDe(tipo, item, n, sitio)} min`;
    return filaHtml(tipo, item, `${item.nombre} · nivel ${n}`, sub);
  }
  const vacio = !jugables(turnosDe(tipo, item, 1, sitio)).length;
  return filaHtml(tipo, item, item.nombre, vacio ? 'Faltan los ejercicios' : `${minutosDe(tipo, item, 1, sitio)} min`);
}

const filaHtml = (tipo, item, titulo, sub) => `<button class="carta fila-accion" data-lib="${tipo}:${esc(item.id)}">
  <span class="icono">${ICONO}</span><span class="texto"><b>${esc(titulo)}</b><small>${esc(sub)}</small></span>${CHEVRON}</button>`;

function pintarDia() {
  const dia = bib.semana[0]?.dias?.[DIAS_ES[new Date().getDay()]];
  const filas = (dia?.rutinas ?? []).map((id) => [tipoDe(id), id]).map(([tipo, id]) => buscar(tipo, id)).filter(Boolean);
  $('e-dia').innerHTML = dia ? `<article class="carta bloque">
    <p class="antetitulo">Tu semana tipo · hoy</p>
    <h2>${esc(dia.entreno)}</h2>
    ${dia.otros?.length ? `<p class="sub">${esc(dia.otros.join(' · '))}</p>` : ''}
    ${filas.map((x) => fila(tipoDe(x.id), x)).join('')}
  </article>` : '';
}

function pintarLista() {
  const todas = [...bib.programa.map((p) => ['programa', p]), ...bib.rutina.map((r) => ['rutina', r])];
  $('r-biblioteca').innerHTML = todas.map(([tipo, x]) => fila(tipo, x)).join('');
}

export async function pintarGuia(historial) {
  lista = historial;
  if (!bib || Date.now() - cargadaEn > RECARGA_MS) {
    const datos = await biblioteca();
    if (datos?.ejercicio?.length) { bib = datos; catalogo = catalogoDe(datos.ejercicio); cargadaEn = Date.now(); }
  }
  if (!bib) { $('e-dia').innerHTML = ''; $('r-biblioteca').innerHTML = '<p class="carta vacio">La biblioteca aún no está disponible.</p>'; return; }
  pintarDia();
  pintarLista();
}

// ---------- Previa ----------

function abrirPrevia(tipo, id) {
  const item = buscar(tipo, id);
  if (!item) return;
  previa = { tipo, item, sitioId: sitioDe(leer(CLAVE_SITIO)).id, n: tipo === 'programa' ? nivelDe(item).n : 1 };
  pintarPrevia();
  ctx.mostrar('previa');
}

function sesionSinAmanecer(p) {
  const ultima = lista.filter((x) => x.origen === 'guiado' && metaDe(x)?.programa === p.id && metaDe(x).tipo !== 'test')
    .sort((a, b) => b.inicio.localeCompare(a.inicio))[0];
  if (!ultima || metaDe(ultima).amanecer || metaDe(ultima).dolor == null) return null;
  const antes = isoDia(new Date(ultima.inicio)) !== isoDia();
  return antes && Date.now() - new Date(ultima.inicio).getTime() < AMANECER_MAX_MS ? ultima : null;
}

function pintarAmanecer() {
  const { tipo, item } = previa;
  const s = tipo === 'programa' && item.dolor?.preguntas?.length > 1 ? sesionSinAmanecer(item) : null;
  $('pv-amanecer').hidden = !s;
  if (!s) return;
  $('pv-amanecer-txt').textContent = `¿Cómo amaneció hoy la ${item.dolor.zona}?`;
  $('pv-amanecer-opciones').innerHTML = [['peor', 'Peor'], ['igual', 'Igual'], ['mejor', 'Mejor']]
    .map(([v, t]) => `<button type="button" data-amanecer="${v}">${t}</button>`).join('');
}

function pintarNivel() {
  const { tipo, item, n } = previa;
  $('pv-nivel').hidden = tipo !== 'programa';
  if (tipo !== 'programa') return;
  const nivel = item.niveles.find((x) => x.n === n);
  const ev = evaluarNivel(item, n, lista, nivelDe(item).desde);
  const avance = ev.necesarias ? ` (${Math.min(ev.hechas, ev.necesarias)} de ${ev.necesarias})` : '';
  const propuesta = ev.accion === 'seguir' ? '' : `<p><b>${ev.accion === 'subir' ? `Puedes subir al nivel ${n + 1}` : `Mejor baja al nivel ${n - 1}`}</b></p>
    <button class="boton primario" data-nivel="${ev.accion === 'subir' ? n + 1 : n - 1}">${ev.accion === 'subir' ? 'Subir' : 'Bajar'} de nivel</button>`;
  $('pv-nivel').innerHTML = `<p class="antetitulo">Nivel ${n} de ${item.niveles.length}</p>
    <h3>${esc(nivel.nombre)}</h3><p class="sub">${esc(nivel.objetivo ?? '')}</p>
    <div class="filtros">${item.niveles.map((x) => `<button type="button" data-nivel="${x.n}" class="${x.n === n ? 'activo' : ''}">${x.n}</button>`).join('')}</div>
    ${nivel.subir ? `<p class="sub">Para subir: ${esc(nivel.subir.texto)}${avance}</p>` : ''}
    ${nivel.bajar && ev.accion !== 'bajar' ? `<p class="sub">Para bajar: ${esc(nivel.bajar.texto)}</p>` : ''}
    ${propuesta}`;
}

function filaEjercicio(p, sitio) {
  const { ej, original, motivo } = resolver(p.id, catalogo, sitio);
  const nombre = ej?.nombre ?? p.id;
  const notas = [
    original ? `Variante de ${original.nombre}` : '',
    motivo === 'sin_material' ? 'Falta material aquí: se salta' : '',
    ej?.pendiente ? 'Sin explicación todavía' : '',
    p.lastre ?? '', p.nota ?? '',
  ].filter(Boolean).join(' · ');
  const vol = volumenTxt({ ...p, series: p.series, porLado: p.porLado ?? ej?.porLado });
  return `<li><span>${esc(nombre)}${notas ? `<br><small>${esc(notas)}</small>` : ''}</span><span class="vol">${esc(vol)}</span></li>`;
}

function pintarBloques(sitio) {
  const { tipo, item, n } = previa;
  $('pv-bloques').innerHTML = bloquesDe(tipo, item, n).map((bl) => `<article class="carta rutina">
    <div class="rutina-cab"><h3>${esc(bl.nombre)}</h3>${bl.rondas ? `<span class="fecha">${bl.rondas} rondas</span>` : ''}</div>
    ${bl.ejercicios.length ? `<ol>${bl.ejercicios.map((p) => filaEjercicio(p, sitio)).join('')}</ol>` : `<p class="sub">${esc(bl.pendiente ?? 'Sin ejercicios')}</p>`}
  </article>`).join('');
}

function pintarTests() {
  const { tipo, item } = previa;
  const hay = tipo === 'programa' && item.tests?.length;
  $('pv-tests').hidden = !hay;
  if (!hay) return;
  $('pv-tests').innerHTML = `<p class="antetitulo">Tests cada ${esc(item.tests[0].cada)}</p>${item.tests.map((t) => {
    const u = ultimoTest(lista, item.id, t.id);
    const ultimo = u ? `Último: ${metaDe(u).valor} ${t.unidad}` : 'Sin medir todavía';
    return `<button class="carta fila-accion" data-test="${esc(t.id)}"><span class="icono">${ICONO}</span><span class="texto"><b>${esc(t.nombre)}</b><small>${esc(ultimo)}</small></span>${CHEVRON}</button>`;
  }).join('')}`;
}

function pintarPrevia() {
  const { tipo, item, n, sitioId } = previa;
  const sitio = sitioDe(sitioId);
  $('pv-tipo').textContent = tipo === 'programa' ? 'Programa con niveles' : 'Rutina';
  $('pv-nombre').textContent = item.nombre;
  $('pv-sub').textContent = item.frecuencia ?? '';
  pintarAmanecer();
  pintarNivel();
  $('pv-sitios').innerHTML = bib.sitio.map((s) => `<button type="button" data-sitio="${esc(s.id)}" class="${s.id === sitioId ? 'activo' : ''}">${esc(s.nombre)}</button>`).join('');
  pintarBloques(sitio);
  pintarTests();

  const t = turnosDe(tipo, item, n, sitio);
  const faltan = bloquesDe(tipo, item, n).filter((b) => b.pendiente).map((b) => b.nombre);
  $('pv-aviso').textContent = [
    ...(item.reglas ?? []),
    item.pendiente ?? '',
    faltan.length ? `Faltan ejercicios en: ${faltan.join(', ')}` : '',
    t.some((x) => x.omitir) ? 'Algún ejercicio se salta porque aquí no hay material.' : '',
  ].filter(Boolean).join('. ');
  const vacio = !jugables(t).length;
  $('pv-empezar').disabled = vacio;
  $('pv-empezar').textContent = vacio ? 'Faltan los ejercicios' : `Empezar · ${minutosTurnos(t, item.segPorRep)} min`;
}

async function responderAmanecer(valor) {
  const s = sesionSinAmanecer(previa.item);
  if (!s) return;
  const nueva = { ...s, ejercicios: [{ meta: { ...metaDe(s), amanecer: valor } }, ...s.ejercicios.slice(1)] };
  lista = lista.map((x) => (x.id === s.id ? nueva : x));
  pintarPrevia();
  await guardarSesion(nueva);
}

// ---------- Sesion guiada ----------

function empezar() {
  prepararVoz();
  const { tipo, item, n, sitioId } = previa;
  const sitio = sitioDe(sitioId);
  const lt = turnosDe(tipo, item, n, sitio);
  const omitidos = [...new Map(lt.filter((x) => x.omitir).map((x) => [x.id, { id: x.id, nombre: x.nombre, motivo: x.omitir }])).values()];
  g = {
    tipo, item, n, sitioId, turnos: lt, i: -1, saltados: new Set(), motivos: omitidos, resultados: new Map(),
    inicio: new Date().toISOString(), fase: 'listo', timer: null, wake: null, total: jugables(lt).length,
  };
  navigator.wakeLock?.request('screen').then((w) => { if (g) g.wake = w; else w.release(); }).catch(() => {});
  avanzar();
}

function avanzar() {
  clearInterval(g.timer);
  const j = siguienteTurno(g.turnos, g.i, g.saltados);
  if (j < 0) { finalizar(false); return; }
  g.i = j;
  g.t = g.turnos[j];
  g.fase = 'listo';
  pintarTurno();
}

const cantidad = (t) => (t.segundos ? t.segundos : t.reps ?? t.rango?.[1] ?? 10);

function pintarTurno() {
  const t = g.t;
  const hechos = jugables(g.turnos).filter((x) => x.i <= t.i).length;
  const serie = t.rondas > 1 ? `Ronda ${t.ronda} de ${t.rondas}` : t.series > 1 ? `Serie ${t.serie} de ${t.series}` : '';
  $('gu-progreso').textContent = `${t.bloque} · ${hechos} de ${g.total}`;
  $('gu-nombre').textContent = t.nombre;
  $('gu-detalle').textContent = [t.lado ? `Lado ${t.lado}` : '', serie, t.peso ? `${t.peso} kg` : '', t.lastre ?? '', t.nota ?? '',
    t.sustituyeA ? `En lugar de ${t.sustituyeA}` : ''].filter(Boolean).join(' · ');
  $('gu-cifra').textContent = t.segundos ? reloj(t.segundos) : String(cantidad(t));
  $('gu-objetivo').textContent = t.segundos ? 'segundos' : t.lado ? 'repeticiones de este lado' : 'repeticiones';
  $('gu-hecho').textContent = t.segundos ? 'Empezar' : 'Hecho';
  $('gu-duele').hidden = false;
  $('gu-terminar').hidden = false;
  pintarPasos(t.ej);
  hablar(`${t.nombre}. ${t.lado ? `Lado ${t.lado}. ` : ''}${t.segundos ? `${t.segundos} segundos` : `${cantidad(t)} repeticiones`}.`, { urgente: true, clave: 'guia-turno', cada: 0 });
  ctx.mostrar('guia');
}

function pararAnim() {
  detenerAnim?.();
  detenerAnim = null;
  $('gu-anim').hidden = true;
}

// Ilumina el paso que toca segun en que punto del ciclo va la animacion.
function iluminar(fraccion) {
  const items = $('gu-pasos').children;
  const activo = Math.min(items.length - 1, Math.floor(fraccion * items.length));
  [...items].forEach((li, i) => li.classList.toggle('activo', i === activo));
}

function pintarPasos(ej) {
  pararAnim();
  if (ej?.anim && ej.pasos?.length) {
    $('gu-anim').hidden = false;
    detenerAnim = animar($('gu-anim'), ej.anim, { alFraccion: iluminar });
  }
  $('gu-como').hidden = !ej;
  $('gu-pasos').innerHTML = ej?.pasos?.length
    ? ej.pasos.map((p) => `<li>${esc(p)}</li>`).join('')
    : '<li class="sub">Sin explicación todavía.</li>';
  $('gu-voz').hidden = !ej?.pasos?.length;
}

function registrar(valor) {
  const t = g.t;
  const r = g.resultados.get(t.id) ?? { id: t.id, nombre: t.nombre, series: [] };
  const serie = { n: r.series.length + 1, [t.segundos ? 'segundos' : 'reps']: valor, lado: t.lado, peso: t.peso, ronda: t.ronda };
  g.resultados.set(t.id, { ...r, series: [...r.series, serie] });
}

function descansar() {
  const t = g.t;
  const j = siguienteTurno(g.turnos, g.i, g.saltados);
  if (j < 0) { finalizar(false); return; }
  if (t.descanso <= 0) { avanzar(); return; }
  const sig = g.turnos[j];
  g.fase = 'descanso';
  g.restante = t.descanso;
  $('gu-progreso').textContent = 'Descanso';
  $('gu-nombre').textContent = reloj(g.restante);
  $('gu-detalle').textContent = `Siguiente: ${sig.nombre}${sig.lado ? ` · lado ${sig.lado}` : ''}`;
  $('gu-cifra').textContent = '';
  $('gu-objetivo').textContent = '';
  $('gu-hecho').textContent = 'Saltar descanso';
  pararAnim();
  $('gu-duele').hidden = true;
  $('gu-como').hidden = true;
  if (t.descanso >= 15) hablar('Descansa', { clave: 'guia-descanso', cada: 0 });
  clearInterval(g.timer);
  g.timer = setInterval(() => {
    g.restante -= 1;
    $('gu-nombre').textContent = reloj(g.restante);
    if (g.restante <= 0) avanzar();
  }, 1000);
}

function cuenta() {
  g.fase = 'cuenta';
  g.restante = g.t.segundos;
  $('gu-hecho').textContent = 'Parar';
  clearInterval(g.timer);
  g.timer = setInterval(() => {
    g.restante -= 1;
    $('gu-cifra').textContent = reloj(g.restante);
    if (g.restante === 10 || g.restante === 5) hablar(`Quedan ${g.restante} segundos`, { clave: `guia-${g.restante}`, cada: 0 });
    if (g.restante <= 0) { clearInterval(g.timer); registrar(g.t.segundos); descansar(); }
  }, 1000);
}

function pulsarHecho() {
  if (!g) return;
  if (g.fase === 'descanso') { avanzar(); return; }
  if (g.fase === 'cuenta') {
    clearInterval(g.timer);
    registrar(g.t.segundos - g.restante);
    descansar();
    return;
  }
  if (g.t.segundos) { cuenta(); return; }
  registrar(cantidad(g.t));
  descansar();
}

function pulsarDuele() {
  if (!g || g.fase === 'descanso') return;
  clearInterval(g.timer);
  g.saltados.add(g.t.id);
  if (!g.motivos.some((m) => m.id === g.t.id)) g.motivos.push({ id: g.t.id, nombre: g.t.nombre, motivo: 'dolor' });
  hablar('Saltado', { urgente: true, clave: 'guia-salto', cada: 0 });
  avanzar();
}

function limpiar() {
  clearInterval(g?.timer);
  pararAnim();
  g?.wake?.release().catch(() => {});
}

// ---------- Fin ----------

function finalizar(incompleta) {
  clearInterval(g.timer);
  g.incompleta = incompleta;
  g.dolor = null;
  const hechas = [...g.resultados.values()];
  if (!hechas.length) { limpiar(); g = null; ctx.alSalir(); return; }
  const { item } = g;
  $('gf-titulo').textContent = item.nombre;
  const porDolor = g.motivos.some((m) => m.motivo === 'dolor');
  $('gf-sub').textContent = incompleta || porDolor ? 'Rutina incompleta: no cuenta para subir de nivel.' : '¡Rutina completa!';
  $('gf-dolor').hidden = !item.dolor;
  if (item.dolor) {
    $('gf-dolor-txt').textContent = item.dolor.preguntas?.[0] ?? `Dolor o molestia (${item.dolor.zona})`;
    chips($('gf-dolor-chips'), Array.from({ length: 11 }, (_, v) => ({ v, t: String(v) })), { alCambiar: (v) => { g.dolor = v; } });
    $('gf-dolor-chips').style.gridTemplateColumns = 'repeat(6, minmax(0, 1fr))';
  }
  const saltados = g.motivos.map((m) => `${m.nombre} (${m.motivo === 'dolor' ? 'dolor' : 'sin material'})`);
  $('gf-lista').innerHTML = hechas.map((r) => `<section class="carta bloque"><b>${esc(r.nombre)}</b><small class="sub">${r.series.length} series hechas</small></section>`).join('')
    + (saltados.length ? `<p class="sub">Saltados: ${esc(saltados.join(', '))}</p>` : '');
  $('gf-notas').value = '';
  $('gf-estado').textContent = '';
  $('gf-guardar').hidden = false;
  $('gf-guardar').disabled = false;
  $('gf-inicio').hidden = true;
  ctx.mostrar('guia-fin');
}

async function guardar() {
  $('gf-guardar').disabled = true;
  const { item, tipo, n, sitioId } = g;
  const sesion = {
    id: g.id ??= crypto.randomUUID(),
    rutina_id: null,
    nombre: tipo === 'programa' ? `${item.nombre} · nivel ${n}` : item.nombre,
    inicio: g.inicio,
    fin: new Date().toISOString(),
    ejercicios: [
      { meta: { tipo: 'sesion', programa: item.id, nivel: n, sitio: sitioId, dolor: g.dolor, incompleta: g.incompleta, saltados: g.motivos } },
      ...g.resultados.values(),
    ],
    notas: $('gf-notas').value.trim() || null,
    origen: 'guiado',
  };
  lista = [sesion, ...lista];
  const quedan = await guardarSesion(sesion);
  $('gf-estado').textContent = quedan ? 'Guardado en el móvil. Se subirá cuando haya conexión.' : 'Guardado. Tu entrenador ya tiene los datos.';
  $('gf-guardar').hidden = true;
  $('gf-inicio').hidden = false;
}

function salirGuia() {
  limpiar();
  g = null;
  ctx.alSalir();
}

// ---------- Tests ----------

function abrirTest(id) {
  const { item, n } = previa;
  const def = item.tests.find((t) => t.id === id);
  const u = ultimoTest(lista, item.id, id);
  test = { def, programa: item, n, valor: null };
  $('t-nombre').textContent = def.nombre;
  $('t-ultimo').textContent = u ? `Último: ${metaDe(u).valor} ${def.unidad}` : 'Sin medir todavía';
  $('t-pasos').innerHTML = def.pasos.map((p) => `<li>${esc(p)}</li>`).join('');
  $('t-etiqueta').textContent = `Tu mejor intento (${def.unidad})${def.mejor === 'mayor' ? ': negativo si no llegas' : ''}`;
  test.valor = stepper($('t-valor'), {
    valor: u ? metaDe(u).valor : 0, min: def.mejor === 'mayor' ? -80 : 0, max: def.mejor === 'mayor' ? 40 : 100,
    formato: (v) => `${v} ${def.unidad}`,
  });
  $('t-estado').textContent = '';
  $('t-guardar').disabled = false;
  ctx.mostrar('test');
}

async function guardarTest() {
  $('t-guardar').disabled = true;
  const { def, programa, n } = test;
  const ahora = new Date().toISOString();
  const sesion = {
    id: crypto.randomUUID(), rutina_id: null, nombre: `Test ${def.nombre}`, inicio: ahora, fin: ahora, notas: null, origen: 'guiado',
    ejercicios: [{ meta: { tipo: 'test', programa: programa.id, nivel: n, test: def.id, valor: test.valor.valor } }],
  };
  lista = [sesion, ...lista];
  await guardarSesion(sesion);
  pintarPrevia();
  ctx.mostrar('previa');
}

// ---------- Conexion ----------

export function conectarGuia(contexto) {
  ctx = contexto;
  document.body.addEventListener('click', (e) => {
    const f = e.target.closest('[data-lib]');
    if (f && bib) { const [tipo, id] = f.dataset.lib.split(':'); abrirPrevia(tipo, id); }
  });
  $('pv-sitios').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sitio]');
    if (!b) return;
    previa.sitioId = b.dataset.sitio;
    escribir(CLAVE_SITIO, b.dataset.sitio);
    pintarPrevia();
  });
  $('pv-nivel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nivel]');
    if (!b) return;
    previa.n = Number(b.dataset.nivel);
    fijarNivel(previa.item, previa.n);
    pintarPrevia();
  });
  $('pv-amanecer-opciones').addEventListener('click', (e) => {
    const b = e.target.closest('[data-amanecer]');
    if (b) responderAmanecer(b.dataset.amanecer);
  });
  $('pv-tests').addEventListener('click', (e) => {
    const b = e.target.closest('[data-test]');
    if (b) abrirTest(b.dataset.test);
  });
  $('pv-empezar').addEventListener('click', empezar);
  $('gu-hecho').addEventListener('click', pulsarHecho);
  $('gu-duele').addEventListener('click', pulsarDuele);
  $('gu-voz').addEventListener('click', () => {
    const pasos = g?.t?.ej?.pasos ?? [];
    hablar(pasos.map((p, i) => `Paso ${i + 1}. ${p}`).join(' '), { urgente: true, clave: 'guia-pasos', cada: 0 });
  });
  $('gu-terminar').addEventListener('click', () => {
    if (!g || !confirm('¿Terminar la rutina ahora?')) return;
    finalizar(true);
  });
  $('gf-guardar').addEventListener('click', guardar);
  $('gf-inicio').addEventListener('click', salirGuia);
  $('t-volver').addEventListener('click', () => ctx.mostrar('previa'));
  $('t-guardar').addEventListener('click', guardarTest);
}
