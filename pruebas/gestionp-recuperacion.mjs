import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {claveCorreo} from '../gestionp/datos.mjs';
import {crearServidor,registrarRecuperacion} from '../gestionp/servidor.mjs';

const esquema=await readFile(new URL('../gestionp/recuperacion.sql',import.meta.url),'utf8');
function basePrueba() {
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec(esquema);
  return {
    sqlite,prepare:sql=>({bind:(...params)=>()=>{
      const sentencia=sqlite.prepare(sql);
      const numerados=sql.includes('?13');
      return {results:numerados?sentencia.all(Object.fromEntries(params.map((p,i)=>[i+1,p]))):sentencia.all(...params)};
    }}),batch:async sentencias=>sentencias.map(ejecutar=>ejecutar())
  };
}

const base=basePrueba();
const firma='firma-sintetica-del-relay';
const ip='192.0.2.5',correo='persona@example.test';
const minuto=60;
assert(await registrarRecuperacion(base,firma,ip,correo,0));
assert(!(await registrarRecuperacion(base,firma,'192.0.2.6',correo,10)));
assert(await registrarRecuperacion(base,firma,ip,correo,5*minuto));
assert(await registrarRecuperacion(base,firma,ip,correo,10*minuto));
assert(!(await registrarRecuperacion(base,firma,'192.0.2.6',correo,20*minuto)));
assert(await registrarRecuperacion(base,firma,ip,correo,60*minuto));
for(let i=1;i<8;i++)assert(await registrarRecuperacion(base,firma,ip,`persona-${i}@example.test`,60*minuto));
assert(!(await registrarRecuperacion(base,firma,ip,'persona-otra@example.test',60*minuto)));
const guardados=base.sqlite.prepare('SELECT clave FROM recuperacion_limites').all();
assert(!JSON.stringify(guardados).includes(correo));
assert(!JSON.stringify(guardados).includes(ip));
base.sqlite.close();

const global=basePrueba();
for(let i=1;i<=45;i++)assert(await registrarRecuperacion(global,firma,`192.0.2.${i}`,`persona-${i}@example.test`,0));
assert(!(await registrarRecuperacion(global,firma,'192.0.2.80',correo,0)));
global.sqlite.close();

const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const env={
  GESTIONP_RECUPERACION:basePrueba(),GESTIONP_RECUPERACION_SESION:'refresh-sintetico',
  GESTIONP_AUTH_CORREO:JSON.stringify({email:'servicio@example.test',key:privateKey}),GESTIONP_CORREO_FIRMA:firma
};
const origen='https://gestionp.alcaldiadecharallave.com';
const delegado='delegado@example.test',lector='lector@example.test',administradorGeneral='general@example.test';
const consultas=[],envios=[],trabajos=[];
const worker=crearServidor({databaseURL:'https://base.example.test',apiKey:'clave-sintetica',administradorGeneral},async(direccion,opciones)=>{
  const url=new URL(direccion);
  consultas.push(url.hostname);
  if(url.hostname==='securetoken.googleapis.com'){
    assert.equal(opciones.body.get('refresh_token'),'refresh-sintetico');
    return Response.json({user_id:'gestionp-recuperacion-sistema',id_token:'robot-sintetico',expires_in:3600});
  }
  if(url.hostname==='base.example.test'){
    assert.equal(url.searchParams.get('auth'),'robot-sintetico');
    if(url.pathname==='/operadores/delegado/rol.json')return Response.json('admin');
    if(url.pathname==='/operadores/lector/rol.json')return Response.json(null,{status:401});
    assert(url.pathname.startsWith('/gestionp/correos/'));
    return Response.json(url.pathname==='/gestionp/correos/'+encodeURIComponent(claveCorreo(correo))+'.json'?'usuario':null);
  }
  if(url.hostname==='oauth2.googleapis.com')return Response.json({access_token:'oauth-sintetico'});
  if(url.hostname==='identitytoolkit.googleapis.com'){
    assert.equal(opciones.headers.Authorization,'Bearer oauth-sintetico');
    const datos=JSON.parse(opciones.body);
    if(url.pathname==='/v1/accounts:lookup'){
      const [email]=datos.email;
      const localId=email===delegado?'delegado':email===lector?'lector':null;
      return Response.json(localId?{users:[{email,localId}]}:{});
    }
    assert([correo,delegado,administradorGeneral].includes(datos.email));
    return Response.json({oobLink:'https://alcaldia-admin.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=codigo-ficticio'});
  }
  assert.equal(url.hostname,'correo-salida.alcaldiadecharallave.com');
  envios.push(JSON.parse(opciones.body));
  return Response.json({queued:true});
});

async function solicitar(email,{metodo='POST',origin=origen,envio=env}={}) {
  const cuerpo=JSON.stringify({correo:email});
  const respuesta=await worker.fetch(new Request(origen+'/api/recuperar-contrasena',{
    method:metodo,headers:{Origin:origin,'CF-Connecting-IP':ip,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(cuerpo))},
    body:metodo==='POST'?cuerpo:undefined
  }),envio,{waitUntil:t=>trabajos.push(t)});
  await Promise.all(trabajos.splice(0));
  return [respuesta.status,await respuesta.json()];
}

assert.equal((await solicitar(correo,{metodo:'GET'}))[0],405);
assert.equal((await solicitar(correo,{origin:'https://otro.example.test'}))[0],403);
assert.equal((await solicitar('incorrecto'))[0],400);
assert.equal((await solicitar(correo,{envio:{}}))[0],503);
assert.deepEqual(consultas,[]);
const conocida=await solicitar('  PERSONA@example.test  ');
assert.deepEqual(conocida,[202,{ok:true}]);
assert.deepEqual(envios[0].to,[correo]);
assert.equal(envios[0].from.email,'noreply@alcaldiadecharallave.com');
assert(envios[0].html.includes('Escudo municipal')&&envios[0].html.includes('Restablecer contraseña</a>'));
assert.deepEqual(await solicitar('ausente@example.test'),conocida);
assert.deepEqual(await solicitar(correo),conocida);
assert.equal(envios.length,1);
assert.deepEqual(await solicitar(lector),conocida);
assert.deepEqual(await solicitar(delegado),conocida);
assert.deepEqual(await solicitar(administradorGeneral),conocida);
assert.deepEqual(envios.map(m=>m.to),[[correo],[delegado],[administradorGeneral]]);
assert.equal(consultas.filter(x=>x==='securetoken.googleapis.com').length,1);
env.GESTIONP_RECUPERACION.sqlite.close();
console.log('Recuperación pública: límites, permisos de origen, privacidad y envío institucional aprobados.');
