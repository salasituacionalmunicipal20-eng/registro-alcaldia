import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeApp, deleteApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {NODO} from '../reinado-carnaval-datos.mjs';

if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIREBASE_DATABASE_EMULATOR_HOST || '')) {
  throw new Error('Esta prueba se ejecuta únicamente en el emulador local.');
}
const configuracion = {projectId: 'demo-reinado', databaseURL: 'https://demo-reinado-default-rtdb.firebaseio.com'};
const apps = [
  initializeApp(configuracion, 'semilla'),
  initializeApp({...configuracion, databaseAuthVariableOverride: null}, 'anonimo'),
  initializeApp({...configuracion, databaseAuthVariableOverride: {uid: 'editor', token: {email: 'editor@example.test'}}}, 'editor'),
  initializeApp({...configuracion, databaseAuthVariableOverride: {uid: 'operador', token: {email: 'operador@example.test'}}}, 'operador')
];
const [semilla, anonimo, admin, operador] = apps.map(app => getDatabase(app));
const comunidad = 'comunidad_prueba';
const dato = {
  candidata: {nombre: 'Candidata Prueba', cedula: '99999101', telefono: '04120000001'},
  nacimiento: Date.UTC(2009, 11, 7),
  representante: {nombre: 'Representante Prueba', cedula: '99999102', telefono: '+584140000002'},
  comunidad, comunidad_nombre: 'Comunidad de prueba', creado_en: {'.sv': 'timestamp'}
};
const bloqueado = promesa => assert.rejects(promesa, /permission[ _]denied/i);
const inscripciones = db => db.ref(`${NODO}/inscripciones`);
try {
  const reglas = JSON.parse(await readFile(new URL('../firebase-rules.json', import.meta.url), 'utf8'));
  const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
  const carga = await fetch(`http://${host}/.settings/rules.json?ns=demo-reinado-default-rtdb`, {
    method: 'PUT',
    headers: {Authorization: 'Bearer owner', 'Content-Type': 'application/json'},
    body: JSON.stringify({rules: {[NODO]: reglas.rules[NODO]}})
  });
  assert(carga.ok, await carga.text());
  await semilla.ref().set({
    operadores: {editor: {rol: 'admin'}, operador: {rol: 'operador'}},
    [NODO]: {abierta: false, catalogo: {[comunidad]: {nombre: dato.comunidad_nombre, comuna: 'Comuna de prueba'}}}
  });
  assert.equal((await anonimo.ref(`${NODO}/catalogo/${comunidad}/nombre`).get()).val(), dato.comunidad_nombre);
  await bloqueado(anonimo.ref(`${NODO}/abierta`).set(true));
  await bloqueado(inscripciones(anonimo).push().set(dato));
  await bloqueado(operador.ref(`${NODO}/abierta`).set(true));
  await admin.ref(`${NODO}/abierta`).set(true);
  await bloqueado(inscripciones(anonimo).push().set({...dato, comunidad: 'inventada'}));
  await bloqueado(inscripciones(anonimo).push().set({...dato, comunidad_nombre: 'Nombre inventado'}));
  await bloqueado(inscripciones(anonimo).push().set({...dato, representante: null}));
  await bloqueado(inscripciones(anonimo).push().set({...dato, edad: 99}));
  await bloqueado(inscripciones(anonimo).push().set({...dato, nacimiento: Date.UTC(2040, 0, 1)}));
  await bloqueado(inscripciones(anonimo).push().set({...dato, creado_en: 1}));
  const alta = inscripciones(anonimo).push();
  await alta.set(dato);
  const guardado = (await inscripciones(admin).child(alta.key).get()).val();
  assert.equal(guardado.comunidad, comunidad);
  assert.equal(typeof guardado.creado_en, 'number');
  await bloqueado(inscripciones(anonimo).get());
  await bloqueado(inscripciones(operador).child(alta.key).get());
  await bloqueado(alta.get());
  await bloqueado(alta.set(dato));
  await bloqueado(alta.remove());
  await semilla.ref(`${NODO}/exigir_perfil`).set(true);
  await bloqueado(inscripciones(anonimo).push().set(dato));
  const id = inscripciones(anonimo).push().key;
  const foto = '_9j_' + 'A'.repeat(150);
  const fotoRef = db => db.ref(`${NODO}/fotos/${id}`);
  const redes = [{plataforma: 'Instagram', perfil: 'https://www.instagram.com/candidata.prueba'}];
  const perfil = {...dato, redes, tiene_foto: true};
  const publicar = (registro, imagen) => anonimo.ref(NODO).update({
    [`inscripciones/${id}`]: registro, [`fotos/${id}`]: imagen
  });
  await bloqueado(fotoRef(anonimo).set(foto));
  await bloqueado(inscripciones(anonimo).child(id).set(perfil));
  await bloqueado(publicar({...perfil, redes: null}, foto));
  await bloqueado(publicar({...perfil, redes: [{plataforma: 'Instagram', perfil: 'http://example.test'}]}, foto));
  await bloqueado(publicar(perfil, 'data:image/svg+xml,incorrecto'));
  await publicar(perfil, foto);
  assert.deepEqual((await inscripciones(admin).child(id).child('redes').get()).val(), redes);
  assert.equal((await fotoRef(admin).get()).val(), foto);
  await bloqueado(fotoRef(anonimo).get());
  await bloqueado(fotoRef(operador).get());
  await bloqueado(fotoRef(anonimo).set(foto));
  await bloqueado(fotoRef(anonimo).remove());
  await admin.ref(`${NODO}/abierta`).set(false);
  await bloqueado(inscripciones(anonimo).push().set(dato));
  assert.equal((await inscripciones(admin).get()).numChildren(), 2);
  console.log('Reglas verificadas: alta atómica, foto y redes obligatorias, privacidad y cierre administrativo.');
} finally {
  await Promise.all(apps.map(app => {getDatabase(app).goOffline(); return deleteApp(app);}));
}
