// Ejecutar únicamente con el emulador de Firebase y datos ficticios.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { registrarMovimiento } from '../juguetes-core.mjs';
import { recibirTraslado } from '../juguetes-traslados-core.mjs';
if (!process.env.FIREBASE_DATABASE_EMULATOR_HOST) throw new Error('Se requiere el emulador local.');
assert.deepEqual(JSON.parse(fs.readFileSync('firebase-rules.json','utf8')).rules.juguetes_municipio,JSON.parse(fs.readFileSync('pruebas/juguetes-reglas-emulador.json','utf8')).rules.juguetes_municipio,'Las reglas del emulador deben coincidir con las del proyecto.');
const url='https://demo-juguetes-default-rtdb.firebaseio.com';
const admin=initializeApp({projectId:'demo-juguetes',databaseURL:url},'semilla');
const operador=initializeApp({projectId:'demo-juguetes',databaseURL:url,databaseAuthVariableOverride:{uid:'operador',token:{email:'operador@example.test'}}},'operador');
const gestor=initializeApp({projectId:'demo-juguetes',databaseURL:url,databaseAuthVariableOverride:{uid:'gestor',token:{email:'gestor@example.test'}}},'gestor');
const anonimo=initializeApp({projectId:'demo-juguetes',databaseURL:url,databaseAuthVariableOverride:null},'anonimo');
const db=getDatabase(admin);
try {
  await db.ref('operadores').set({gestor:{rol:'admin'},operador:{rol:'operador'}});
  const nuevo={inventario:{MU1:{descripcion:'Muñeca',caja:2,unidad:0}},movimientos:{m1:{id:'m1',tipo:'recepcion',codigo:'MU1',descripcion:'Muñeca',cantidad:2,presentacion:'caja',responsable:'Conductor',telefono_responsable:'123',dueno:'Dueño',telefono_dueno:'456',fecha:'2026-10-27',usuario:'gestor'}},asignaciones:{n1:{cantidad:1,descripcion:'Muñeca',fecha:'2026-10-27',usuario:'gestor'}}};
  await getDatabase(gestor).ref('juguetes_municipio').set(nuevo);
  assert.equal((await getDatabase(gestor).ref('juguetes_municipio/inventario/MU1/caja').once('value')).val(),2);
  await new Promise(resolve => getDatabase(gestor).ref('juguetes_municipio').on('value',resolve));
  const salida={...nuevo.movimientos.m1,id:'m2',tipo:'salida',cantidad:1,comuna:'Comuna A',comunidad:'La Chivera'};
  const transaccion=await getDatabase(gestor).ref('juguetes_municipio').transaction(actual=>registrarMovimiento(actual,salida).estado);
  assert.equal(transaccion.committed,true);
  assert.equal((await getDatabase(gestor).ref('juguetes_municipio/inventario/MU1/caja').once('value')).val(),1);
  assert.equal((await getDatabase(gestor).ref('juguetes_municipio/movimientos/m2/comunidad').once('value')).val(),'La Chivera');
  await assert.rejects(getDatabase(anonimo).ref('juguetes_municipio').once('value'));
  await assert.rejects(getDatabase(operador).ref('juguetes_municipio').once('value'));
  await assert.rejects(getDatabase(operador).ref('juguetes_municipio').set(nuevo));
  await assert.rejects(getDatabase(gestor).ref('juguetes_municipio/inventario/MU1/caja').set(-1));
  await assert.rejects(getDatabase(gestor).ref('juguetes_municipio/asignaciones/n1/cantidad').set(1001));
  const salidaId = '-0123456789ABCDEFGHI';
  const fecha = Date.now();
  const traslado = {
    transporte: { chofer: 'Chofer de ensayo', documento: 'V12345678', telefono: '04120000000', placa: 'AB123CD',
      vehiculo: 'Camión de ensayo', dueno: 'Propietario de ensayo', telefono_dueno: '04120000001' },
    salida: fecha - 60000, registrado_en: fecha, usuario: 'operador',
    carga: { '00': { codigo: 'MU1', descripcion: 'Muñeca', cajas: 3, unidades: 2 } },
  };
  const destino = 'juguetes_municipio/traslados/' + salidaId;
  const publicoDB = getDatabase(anonimo);
  const salidaPublica = '-1123456789ABCDEFGHI';
  const referenciaPublica = publicoDB.ref('juguetes_municipio/traslados/' + salidaPublica);
  const despachoPublico = { ...traslado, usuario: 'enlace-publico' };
  await assert.rejects(publicoDB.ref(destino).set(traslado));
  await assert.rejects(referenciaPublica.set({ ...despachoPublico, recepcion: { fecha, usuario: 'gestor' } }));
  await assert.rejects(referenciaPublica.set({ ...despachoPublico, carga: { '00': { ...traslado.carga['00'], cajas: 0.5 } } }));
  await referenciaPublica.set(despachoPublico);
  await assert.rejects(referenciaPublica.once('value'));
  await assert.rejects(publicoDB.ref('juguetes_municipio/traslados').once('value'));
  await assert.rejects(referenciaPublica.set(despachoPublico));
  await assert.rejects(referenciaPublica.remove());
  await assert.rejects(referenciaPublica.child('recepcion').set({ fecha, usuario: 'gestor' }));
  await assert.rejects(publicoDB.ref('juguetes_municipio/inventario/MU1/caja').set(500));
  await assert.rejects(getDatabase(operador).ref(destino).set({ ...traslado, usuario: 'gestor' }));
  await assert.rejects(getDatabase(operador).ref(destino).set({ ...traslado, carga: { '00': { ...traslado.carga['00'], cajas: -1 } } }));
  const operadorDB = getDatabase(operador);
  await operadorDB.ref(destino).set(traslado);
  await assert.rejects(operadorDB.ref(destino).once('value'));
  await assert.rejects(operadorDB.ref(destino).set(traslado));
  await assert.rejects(operadorDB.ref(destino + '/recepcion').set({ fecha, usuario: 'operador' }));
  const gestorDB = getDatabase(gestor);
  assert.equal((await gestorDB.ref('juguetes_municipio/inventario/MU1/caja').once('value')).val(), 1);
  const recepcion = { fecha: Date.now(), usuario: 'gestor', receptor: 'Receptor de ensayo',
    notas: 'Una caja sin entregar.', carga: { '00': { cajas: 2, unidades: 2 } } };
  const destinoPublico = 'juguetes_municipio/traslados/' + salidaPublica;
  assert.equal((await gestorDB.ref(destinoPublico + '/usuario').once('value')).val(), 'enlace-publico');
  const recibido = await gestorDB.ref('juguetes_municipio').transaction(actual => recibirTraslado(actual, salidaPublica, recepcion).estado);
  assert.equal(recibido.committed, true);
  assert.equal((await gestorDB.ref(destinoPublico + '/recepcion/receptor').once('value')).val(), recepcion.receptor);
  assert.equal((await gestorDB.ref('juguetes_municipio/inventario/MU1/caja').once('value')).val(), 3);
  const repetido = await gestorDB.ref('juguetes_municipio').transaction(actual => recibirTraslado(actual, salidaPublica, recepcion).estado);
  assert.equal(repetido.committed, false);
  console.log('Traslados: creación pública validada, datos de chofer de lectura privada e inventario protegido. El administrador recibe una sola vez.');
} finally {await Promise.all([admin,operador,gestor,anonimo].map(deleteApp));}
