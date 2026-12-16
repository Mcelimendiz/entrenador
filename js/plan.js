// Logica de la biblioteca sin DOM ni red: material por sitio, turnos de una sesion guiada y niveles.
// Los datos vienen de datos/*.json (tabla biblioteca de Supabase).

const SEG_POR_REP = 3.5;
const DESCANSO_BASE = 30;
const DIA_MS = 864e5;
const SESIONES_SEMANA_COMPLETA = 3;

export const catalogoDe = (ejercicios) => new Map(ejercicios.map((e) => [e.id, e]));

// material: lista; una sublista vale con tener cualquiera de ellos.
export function tieneMaterial(ej, sitio) {
  if (!sitio || sitio.todo) return true;
  const hay = new Set(sitio.material ?? []);
  return (ej.material ?? []).every((m) => (Array.isArray(m) ? m.some((x) => hay.has(x)) : hay.has(m)));
}

// Devuelve el ejercicio a hacer en ese sitio: el mismo, su variante, o motivo 'sin_material'.
export function resolver(id, catalogo, sitio) {
  const ej = catalogo.get(id);
  if (!ej) return { ej: null, motivo: 'desconocido' };
  if (tieneMaterial(ej, sitio)) return { ej };
  const alt = catalogo.get(ej.variantes?.[sitio.id]);
  if (alt && tieneMaterial(alt, sitio)) return { ej: alt, original: ej };
  return { ej, motivo: 'sin_material' };
}

export function volumenTxt(p) {
  const reps = p.rango ? `${p.rango[0]}-${p.rango[1]}` : p.reps;
  const lado = p.porLado ? ' por lado' : '';
  const cuerpo = p.segundos ? `${p.segundos} s${lado}` : `${reps}${lado}`;
  const series = p.series ? `${p.series} x ` : '';
  return `${series}${cuerpo}${p.peso ? ` · ${p.peso} kg` : ''}`;
}

const LADOS = ['izquierdo', 'derecho'];

function turnosDe(p, bl, ctx, ronda, serie) {
  const { ej, original, motivo } = resolver(p.id, ctx.catalogo, ctx.sitio);
  const porLado = p.porLado ?? ej?.porLado ?? false;
  const circuito = Boolean(bl.rondas);
  const ultimoDeRonda = circuito && p === bl.ejercicios.at(-1);
  const descansoSerie = circuito
    ? (ultimoDeRonda ? bl.descansoRonda ?? ctx.descanso : p.descanso ?? bl.descanso ?? 0)
    : p.descanso ?? bl.descanso ?? ctx.descanso;
  const base = {
    id: p.id, nombre: ej?.nombre ?? p.id, ej, sustituyeA: original?.nombre ?? null,
    omitir: motivo === 'sin_material' || motivo === 'desconocido' ? motivo : null,
    bloque: bl.nombre, ronda, rondas: bl.rondas ?? 1, serie, series: circuito ? bl.rondas : p.series,
    reps: p.reps ?? null, rango: p.rango ?? null, segundos: p.segundos ?? null,
    peso: p.peso ?? null, lastre: p.lastre ?? null, nota: p.nota ?? null,
  };
  if (!porLado) return [{ ...base, lado: null, descanso: descansoSerie }];
  return LADOS.map((lado, i) => ({ ...base, lado, descanso: i === LADOS.length - 1 ? descansoSerie : 0 }));
}

// Lista plana de turnos. Circuito (bloque con rondas): una serie de cada ejercicio por ronda.
// Resto: todas las series de un ejercicio seguidas.
export function turnos(bloques, catalogo, sitio, { descanso = DESCANSO_BASE } = {}) {
  const ctx = { catalogo, sitio, descanso };
  const lista = [];
  for (const bl of bloques) {
    if (bl.rondas) {
      for (let r = 1; r <= bl.rondas; r += 1) for (const p of bl.ejercicios) lista.push(...turnosDe(p, bl, ctx, r, r));
    } else {
      for (const p of bl.ejercicios) for (let s = 1; s <= p.series; s += 1) lista.push(...turnosDe(p, bl, ctx, 1, s));
    }
  }
  if (lista.length) lista.at(-1).descanso = 0;
  return lista.map((t, i) => ({ ...t, i }));
}

// Primer turno despues de i que no se omite ni esta en saltados (set de ids). -1 si no queda ninguno.
export function siguienteTurno(lista, i, saltados) {
  return lista.findIndex((t, j) => j > i && !t.omitir && !saltados.has(t.id));
}

export function minutosTurnos(lista, segPorRep = SEG_POR_REP) {
  const seg = lista.filter((t) => !t.omitir).reduce((total, t) => {
    const reps = t.reps ?? t.rango?.[1] ?? 10;
    return total + (t.segundos ?? reps * segPorRep) + t.descanso;
  }, 0);
  return Math.max(1, Math.round(seg / 60));
}

// ---------- Niveles ----------

const porInicioDesc = (a, b) => b.inicio.localeCompare(a.inicio);
export const metaDe = (x) => x.ejercicios?.[0]?.meta ?? null;

function guiadas(lista, programaId, desde) {
  return lista
    .filter((x) => x.origen === 'guiado' && metaDe(x)?.programa === programaId && (!desde || x.inicio >= desde))
    .sort(porInicioDesc);
}

// Sesion que cuenta para subir: completa, sin saltos por dolor y con dolor dentro del limite.
export const cumple = (m, dolorMax) => m.tipo !== 'test' && !m.incompleta && m.dolor != null && m.dolor <= dolorMax
  && m.amanecer !== 'peor' && !(m.saltados ?? []).some((s) => s.motivo === 'dolor');

function testsCumplen(programa, subir, tests) {
  return Object.entries(subir.tests).every(([id, umbral]) => {
    const def = programa.tests?.find((t) => t.id === id);
    const ultimos = tests.filter((x) => metaDe(x).test === id).slice(0, subir.seguidos ?? 1).map((x) => metaDe(x).valor);
    if (!def || ultimos.length < (subir.seguidos ?? 1)) return false;
    return ultimos.every((v) => (def.mejor === 'menor' ? v <= umbral : v >= umbral));
  });
}

export const DOLOR_MAX_BASE = 2;

// n: nivel actual. desde: ISO del momento en que se fijo ese nivel (lo anterior no cuenta).
// Devuelve { accion: 'subir' | 'bajar' | 'seguir', hechas, necesarias, texto }.
export function evaluarNivel(programa, n, lista, desde = null, ahora = Date.now()) {
  const nivel = programa.niveles.find((x) => x.n === n);
  const todas = guiadas(lista, programa.id, desde);
  const sesiones = todas.filter((x) => metaDe(x).tipo !== 'test' && metaDe(x).nivel === n);
  const tests = todas.filter((x) => metaDe(x).tipo === 'test' && metaDe(x).nivel === n);
  const sub = nivel.subir;
  const dolorMax = sub?.dolorMax ?? DOLOR_MAX_BASE;

  const ultima = sesiones[0] && metaDe(sesiones[0]);
  if (nivel.bajar && ultima && (ultima.dolor > nivel.bajar.dolorMas || ultima.amanecer === 'peor')) {
    return { accion: 'bajar', hechas: 0, necesarias: 0, texto: nivel.bajar.texto };
  }
  if (!sub) return { accion: 'seguir', hechas: 0, necesarias: 0, texto: 'Es el último nivel' };

  const seguidas = sesiones.findIndex((x) => !cumple(metaDe(x), dolorMax));
  const buenas = seguidas === -1 ? sesiones.length : seguidas;

  if (sub.sesiones) {
    return { accion: buenas >= sub.sesiones ? 'subir' : 'seguir', hechas: buenas, necesarias: sub.sesiones, texto: sub.texto };
  }
  if (sub.semanas) {
    const ventana = ahora - sub.semanas * 7 * DIA_MS;
    const enVentana = sesiones.filter((x) => new Date(x.inicio).getTime() >= ventana);
    const antigua = sesiones.at(-1) && new Date(sesiones.at(-1).inicio).getTime() <= ventana;
    const necesarias = sub.semanas * SESIONES_SEMANA_COMPLETA;
    const todasBien = enVentana.every((x) => cumple(metaDe(x), dolorMax));
    const hechas = todasBien ? enVentana.length : 0;
    return { accion: antigua && todasBien && hechas >= necesarias ? 'subir' : 'seguir', hechas, necesarias, texto: sub.texto };
  }
  const bien = testsCumplen(programa, sub, tests) && (!ultima || cumple(ultima, dolorMax) || ultima.dolor == null);
  return { accion: bien ? 'subir' : 'seguir', hechas: 0, necesarias: 0, texto: sub.texto };
}

export const ultimoTest = (lista, programaId, testId) => guiadas(lista, programaId)
  .find((x) => metaDe(x).tipo === 'test' && metaDe(x).test === testId);
