import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getDatabase } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

export async function abrirBaseDespacho() {
  const respuesta = await fetch('admin.html', { cache: 'no-cache' });
  if (!respuesta.ok) throw new Error('No se pudo cargar la configuración de Sala Situacional.');
  const bloque = (await respuesta.text()).match(/const firebaseConfig\s*=\s*\{([\s\S]*?)\}/);
  if (!bloque) throw new Error('No se encontró la configuración de Sala Situacional.');
  const config = Object.fromEntries([...bloque[1].matchAll(/(\w+):\s*["']([^"']+)["']/g)].map(x => [x[1], x[2]]));
  return getDatabase(initializeApp(config, 'despacho-juguetes'));
}
