// Supabase: login, rutinas y sesiones. Las sesiones se guardan antes en el movil
// y se suben cuando hay conexion, para no perder nada en el gimnasio.
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

const CLAVE_COLA = 'sesiones_pendientes';
const CLAVE_RUTINAS = 'rutinas_cache';
let cliente = null;

export const hayServidor = () => Boolean(SUPABASE_URL && SUPABASE_KEY);

async function db() {
  if (!hayServidor()) return null;
  if (cliente) return cliente;
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');
  cliente = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  return cliente;
}

const leer = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const escribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.error('No se pudo guardar en el móvil', e); } };

export async function usuario() {
  const c = await db();
  if (!c) return null;
  const { data } = await c.auth.getSession();
  return data.session?.user ?? null;
}

export async function entrar(email, password) {
  const c = await db();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email o contraseña incorrectos' : error.message);
}

export async function salir() {
  const c = await db();
  await c?.auth.signOut();
}

const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Rutinas desde ayer en adelante; si no hay red, las ultimas guardadas.
export async function rutinas() {
  const c = await db();
  if (!c) return { lista: [], offline: false };
  const ayer = new Date(Date.now() - 864e5);
  const desde = `${ayer.getFullYear()}-${String(ayer.getMonth() + 1).padStart(2, '0')}-${String(ayer.getDate()).padStart(2, '0')}`;
  const { data, error } = await c.from('rutinas').select('*').gte('fecha', desde).order('fecha').limit(10);
  if (error) {
    console.error('Error cargando rutinas', error);
    return { lista: leer(CLAVE_RUTINAS, []), offline: true };
  }
  escribir(CLAVE_RUTINAS, data);
  return { lista: data, offline: false };
}

export const esHoy = (fecha) => fecha === hoyISO();

export function pendientes() {
  return leer(CLAVE_COLA, []).length;
}

export async function guardarSesion(sesion) {
  escribir(CLAVE_COLA, [...leer(CLAVE_COLA, []), sesion]);
  return sincronizar();
}

// Sube las sesiones pendientes. Devuelve cuantas quedan sin subir.
export async function sincronizar() {
  const cola = leer(CLAVE_COLA, []);
  const c = await db();
  if (!c || !cola.length || !(await usuario())) return cola.length;
  const fallidas = [];
  for (const s of cola) {
    const { error } = await c.from('sesiones').upsert(s, { onConflict: 'id' });
    if (error) { console.error('Error subiendo sesión', error); fallidas.push(s); }
  }
  escribir(CLAVE_COLA, fallidas);
  return fallidas.length;
}
