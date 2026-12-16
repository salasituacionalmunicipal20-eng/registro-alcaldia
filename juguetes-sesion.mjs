import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getDatabase, ref, get } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

export async function abrirSesionJuguetes() {
  const respuesta = await fetch('admin.html', { cache: 'no-cache' });
  if (!respuesta.ok) throw new Error('No se pudo cargar la configuración de Sala Situacional.');
  const bloque = (await respuesta.text()).match(/const firebaseConfig\s*=\s*\{([\s\S]*?)\}/);
  if (!bloque) throw new Error('No se encontró la configuración de Sala Situacional.');
  const config = Object.fromEntries([...bloque[1].matchAll(/(\w+):\s*["']([^"']+)["']/g)].map(x => [x[1], x[2]]));
  const app = initializeApp(config);
  return { auth: getAuth(app), db: getDatabase(app) };
}

export async function perfilJuguetes(db, usuario) {
  if (usuario.email === 'carlos.admin@alcaldia.com') return { rol: 'admin' };
  return (await get(ref(db, 'operadores/' + usuario.uid))).val();
}
