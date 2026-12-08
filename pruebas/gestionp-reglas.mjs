import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {NODO,nuevaActividad,cambiarEstado,nuevoReporte} from '../gestionp/datos.mjs';

const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
assert(/^127\.0\.0\.1:\d+$/.test(host||''),'Solo se permite la base del emulador.');
const config={projectId:'demo-reinado',databaseURL:'https://demo-reinado-default-rtdb.firebaseio.com'};
const timestamp={'.sv':'timestamp'};
const appAdmin=initializeApp(config,'semilla');
const papeles={admin:'admin',secretario:'secretario',otro:'secretario',consulta:'consulta'};
const apps=Object.fromEntries(Object.keys(papeles).concat('anonimo','ajeno','sinverificar').map(uid=>[uid,initializeApp(
  {...config,databaseAuthVariableOverride:uid==='anonimo'?null:{uid,token:{email:uid+'@example.test',email_verified:uid!=='sinverificar'}}},uid
)]));
const base=getDatabase(appAdmin);
const db=Object.fromEntries(Object.entries(apps).map(([uid,app])=>[uid,getDatabase(app).ref(NODO)]));
const rechazado=p=>assert.rejects(p,/permission.denied/i);
const maqueta={fecha:'2026-12-09',hora:'09:00',entidad:'Miranda',municipio:'Cristóbal Rojas',dependencia:'Dependencia de prueba',
  actividad:'Planificación de prueba',secretaria:'Secretaría de prueba',unidad:'Dirección de prueba',requerimientos:'Ninguno'};
const foto='_9j_'+'A'.repeat(150);
try{
  const reglas=JSON.parse(await readFile(new URL('../firebase-rules.json',import.meta.url),'utf8'));
  const carga=await fetch('http://'+host+'/.settings/rules.json?ns=demo-reinado-default-rtdb',{
    method:'PUT',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},
    body:JSON.stringify({rules:{[NODO]:reglas.rules[NODO]}})
  });
  assert(carga.ok,await carga.text());
  await base.ref(NODO+'/usuarios').set(Object.fromEntries(Object.entries(papeles).map(([uid,rol])=>[uid,{rol,nombre:uid,correo:uid+'@example.test'}])));
  await base.ref(NODO+'/usuarios/sinverificar').set({rol:'secretario',nombre:'Sin verificar',correo:'sinverificar@example.test'});
  const id=db.secretario.child('agenda').push().key;
  const ruta='agenda/'+id;
  const inicial=nuevaActividad(maqueta,'secretario',timestamp);
  await rechazado(db.consulta.child(ruta).set(inicial));
  await rechazado(db.secretario.child(ruta).set({...inicial,municipio:'Inválido'}));
  await db.secretario.child(ruta).set(inicial);
  await rechazado(db.anonimo.child('agenda').get());
  await rechazado(db.ajeno.child('agenda').get());
  await rechazado(db.sinverificar.child('agenda').get());
  await rechazado(db.consulta.child('usuarios').get());
  assert((await db.consulta.child(ruta).get()).exists());
  assert((await db.consulta.child('usuarios/consulta').get()).exists());
  await rechazado(db.consulta.child('usuarios/consulta/rol').set('admin'));
  const original=(await db.secretario.child(ruta).get()).val();
  const cambio=cambiarEstado(original,{estado:'reprogramada',fecha:'2026-12-10',hora:'10:00'},timestamp);
  await rechazado(db.otro.child(ruta).set(cambio));
  await db.admin.child(ruta).set(cambio);
  await rechazado(db.secretario.child(ruta).set(cambio));
  const agenda=(await db.secretario.child(ruta).get()).val();
  assert.equal(agenda.fecha_original,maqueta.fecha);
  const reporte=nuevoReporte({participantes:'28',cantidad:'2',acuerdos:'Acción A\nAcción B'},Array(4).fill({datos:foto}),'secretario',timestamp);
  const fotos={0:foto,1:foto,2:foto,3:foto};
  const publicar=(papel,imagenes)=>db[papel].update({
    [ruta]:{...agenda,estado:'ejecutada',reportado:true,revision:agenda.revision+1,actualizado_en:timestamp},
    ['reportes/'+id]:reporte,['fotos/'+id]:imagenes
  });
  await rechazado(db.secretario.child('reportes/'+id).set(reporte));
  await rechazado(publicar('secretario',{...fotos,3:null}));
  await rechazado(publicar('otro',fotos));
  await publicar('secretario',fotos);
  assert.equal((await db.admin.child('reportes/'+id+'/participantes').get()).val(),28);
  assert.equal((await db.admin.child('fotos/'+id).get()).numChildren(),4);
  await rechazado(db.otro.child('fotos/'+id).get());
  await rechazado(db.consulta.child('reportes/'+id).get());
  await rechazado(db.anonimo.child('fotos/'+id).get());
  await rechazado(db.admin.child(ruta).remove());
  await rechazado(db.secretario.child('reportes/'+id).remove());
  const extra=db.admin.child('agenda').push();
  await extra.set(nuevaActividad({...maqueta,tipo:'adicional',entidad:'Distrito Capital',municipio:'Libertador'},'admin',timestamp));
  for(const estado of ['suspendida','no_ejecutada','ejecutada']){
    const anterior=(await extra.get()).val();
    await extra.set(cambiarEstado(anterior,{estado},timestamp));
    assert.equal((await extra.child('estado').get()).val(),estado);
  }
  console.log('Gestión Municipal: altas, roles, reprogramación, cancelación, reporte atómico, cuatro fotos, privacidad y control de concurrencia.');
}finally{
  await Promise.all([appAdmin,...Object.values(apps)].map(app=>{getDatabase(app).goOffline();return deleteApp(app);}));
}
