import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {NODO,nuevaActividad,cambiarEstado,nuevoReporte,claveCorreo} from '../gestionp/datos.mjs';

const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
assert(/^127\.0\.0\.1:\d+$/.test(host||''),'Solo se permite la base del emulador.');
const config={projectId:'demo-reinado',databaseURL:'https://demo-reinado-default-rtdb.firebaseio.com'};
const timestamp={'.sv':'timestamp'};
const appAdmin=initializeApp(config,'semilla');
const papeles={admin:'admin',secretario:'secretario',otro:'secretario',consulta:'consulta'};
const robot='gestionp-recuperacion-sistema';
const apps=Object.fromEntries(Object.keys(papeles).concat('anonimo','ajeno','sinverificar','nuevo-correo',robot,'otro-robot').map(uid=>[uid,initializeApp(
  {...config,databaseAuthVariableOverride:uid==='anonimo'?null:{uid,token:[robot,'otro-robot'].includes(uid)
    ? {gestionp_recuperacion:true} : {email:uid+'@example.test',email_verified:uid!=='sinverificar'}}},uid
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
    body:JSON.stringify({rules:{[NODO]:reglas.rules[NODO],operadores:reglas.rules.operadores}})
  });
  assert(carga.ok,await carga.text());
  const usuarios=Object.fromEntries(Object.entries({...papeles,sinverificar:'secretario'}).map(([uid,rol])=>[uid,{rol,nombre:uid,correo:uid+'@example.test'}]));
  await base.ref(NODO).update({usuarios,correos:Object.fromEntries(Object.entries(usuarios).map(([uid,u])=>[claveCorreo(u.correo),uid]))});
  const indice='correos/'+claveCorreo(usuarios.secretario.correo);
  assert.equal((await db[robot].child(indice).get()).val(),'secretario');
  assert.equal((await db[robot].child('correos/'+claveCorreo('ausente@example.test')).get()).val(),null);
  for(const ruta of ['','correos','usuarios','usuarios/secretario','agenda','reportes','fotos']){
    await rechazado((ruta?db[robot].child(ruta):db[robot]).get());
  }
  await rechazado(db[robot].child(indice).set('otro'));
  await rechazado(db['otro-robot'].child(indice).get());
  await rechazado(db.anonimo.child(indice).get());
  await base.ref('operadores').set({delegado:{rol:'admin'},lector:{rol:'operador'}});
  const operadores=getDatabase(apps[robot]).ref('operadores');
  assert.equal((await operadores.child('delegado/rol').get()).val(),'admin');
  for(const ruta of ['delegado','lector/rol','ausente/rol'])await rechazado(operadores.child(ruta).get());
  await rechazado(operadores.get());
  const perfilNuevo={nombre:'Usuario de prueba',correo:'alta+crud@example.test',rol:'consulta',revision:1};
  const alta={['usuarios/alta']:perfilNuevo,['correos/'+claveCorreo(perfilNuevo.correo)]:'alta'};
  for(const papel of ['secretario','consulta','anonimo','sinverificar'])await rechazado(db[papel].update(alta));
  await rechazado(db.admin.child('usuarios/alta').set(perfilNuevo));
  await db.admin.update(alta);
  assert.deepEqual((await db.admin.child('usuarios/alta').get()).val(),perfilNuevo);
  await rechazado(db.otro.child('usuarios/alta').get());
  await rechazado(db.consulta.child('correos/'+claveCorreo(perfilNuevo.correo)).get());
  await rechazado(db.admin.child('correos/'+claveCorreo(perfilNuevo.correo)).remove());
  await rechazado(db.admin.update({['usuarios/duplicado']:perfilNuevo,['correos/'+claveCorreo(perfilNuevo.correo)]:'duplicado'}));
  const editado={...perfilNuevo,nombre:'Usuario editado',rol:'secretario',revision:2};
  await db.admin.child('usuarios/alta').set(editado);
  await rechazado(db.admin.child('usuarios/alta').set(perfilNuevo));
  await rechazado(db.consulta.child('usuarios/alta').set({...editado,revision:3}));
  await rechazado(db.secretario.child('usuarios/alta').remove());
  await rechazado(db.admin.child('usuarios/admin/rol').set('consulta'));
  await rechazado(db.admin.update({'usuarios/admin':null,['correos/'+claveCorreo(usuarios.admin.correo)]:null}));
  await db.admin.update({'usuarios/alta':null,['correos/'+claveCorreo(perfilNuevo.correo)]:null});
  assert(!(await db.admin.child('usuarios/alta').get()).exists());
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
  const emailNuevo='nuevo-correo@example.test';
  const perfilReligado={...usuarios.secretario,correo:emailNuevo,revision:1};
  const traslado={'usuarios/secretario':perfilReligado,['correos/'+claveCorreo(emailNuevo)]:'secretario',
    ['correos/'+claveCorreo(usuarios.secretario.correo)]:null};
  await rechazado(db.admin.child('usuarios/secretario').set(perfilReligado));
  await rechazado(db.secretario.update(traslado));
  await db.admin.update(traslado);
  await rechazado(db.secretario.child('agenda').get());
  await rechazado(db.secretario.child('fotos/'+id).get());
  assert.equal((await db['nuevo-correo'].child('fotos/'+id).get()).numChildren(),4);
  assert.equal((await db['nuevo-correo'].child('correos/'+claveCorreo(emailNuevo)).get()).val(),'secretario');
  await rechazado(db['nuevo-correo'].child('usuarios').get());
  const nuevaAsignada=db['nuevo-correo'].child('agenda').push();
  await rechazado(nuevaAsignada.set(nuevaActividad(maqueta,'nuevo-correo',timestamp)));
  await nuevaAsignada.set(nuevaActividad(maqueta,'secretario',timestamp));
  await db.admin.update({'usuarios/secretario':null,['correos/'+claveCorreo(emailNuevo)]:null});
  await rechazado(db['nuevo-correo'].child('agenda').get());
  assert((await db.admin.child(ruta).get()).exists());
  assert.equal((await db.admin.child('fotos/'+id).get()).numChildren(),4);
  const extra=db.admin.child('agenda').push();
  await extra.set(nuevaActividad({...maqueta,tipo:'adicional',entidad:'Distrito Capital',municipio:'Libertador'},'admin',timestamp));
  for(const estado of ['suspendida','no_ejecutada','ejecutada']){
    const anterior=(await extra.get()).val();
    await extra.set(cambiarEstado(anterior,{estado},timestamp));
    assert.equal((await extra.child('estado').get()).val(),estado);
  }
  console.log('Gestión Municipal: CRUD de accesos limitado a administradores, correo único, cambio de identidad con historial, agenda, reporte y fotos privadas.');
}finally{
  await Promise.all([appAdmin,...Object.values(apps)].map(app=>{getDatabase(app).goOffline();return deleteApp(app);}));
}
