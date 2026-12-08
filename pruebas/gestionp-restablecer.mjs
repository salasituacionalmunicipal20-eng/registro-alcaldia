import assert from 'node:assert/strict';
import {crearServidor} from '../gestionp/servidor.mjs';

const id='usuario-prueba';
const correo='usuario@example.test';
const token='cabecera.carga.firma';
const url='https://gestionp.example.test/api/usuarios/restablecer-contrasena';
const config={databaseURL:'https://rtdb.example.test',apiKey:'clave-web-de-prueba'};

async function probar({autorizacion=token,metodo='POST',datos={id,revision:2},perfil={correo,revision:2},permiso=200,envio=200,codigo}={}) {
  const llamadas=[];
  const servidor=crearServidor(config,async (destino,opciones)=>{
    llamadas.push(destino.hostname);
    if(destino.origin===config.databaseURL){
      assert.equal(destino.pathname,'/gestionp/usuarios.json');
      assert.equal(destino.searchParams.get('auth'),token);
      assert.equal(destino.searchParams.get('orderBy'),'"$key"');
      assert.equal(destino.searchParams.get('equalTo'),JSON.stringify(id));
      return Response.json(perfil?{[id]:perfil}:null,{status:permiso});
    }
    assert.equal(destino.hostname,'identitytoolkit.googleapis.com');
    assert.equal(destino.pathname,'/v1/accounts:sendOobCode');
    assert.equal(opciones.headers['X-Firebase-Locale'],'es');
    assert.deepEqual(JSON.parse(opciones.body),{requestType:'PASSWORD_RESET',email:correo});
    return Response.json(codigo?{error:{message:codigo}}:{email:correo},{status:envio});
  });
  const peticion=new Request(url,{
    method:metodo,headers:autorizacion?{Authorization:'Bearer '+autorizacion}:{},
    body:metodo==='POST'?JSON.stringify(datos):undefined
  });
  const respuesta=await servidor.fetch(peticion);
  assert.equal(respuesta.headers.get('Cache-Control'),'no-store');
  const resultado=await respuesta.json();
  assert(!JSON.stringify(resultado).includes(correo));
  return [respuesta.status,llamadas.length];
}

assert.deepEqual(await probar({metodo:'GET'}),[405,0]);
assert.deepEqual(await probar({autorizacion:''}),[401,0]);
assert.deepEqual(await probar({datos:{id:'ruta/inválida',revision:2}}),[400,0]);
assert.deepEqual(await probar({permiso:401}),[403,1]);
assert.deepEqual(await probar({permiso:403}),[403,1]);
assert.deepEqual(await probar({perfil:null}),[404,1]);
assert.deepEqual(await probar({datos:{id,revision:1}}),[409,1]);
assert.deepEqual(await probar({datos:{id,revision:0},perfil:{correo}}),[200,2]);
assert.deepEqual(await probar({datos:{id,revision:2,correo:'otro@example.test'}}),[200,2]);
assert.deepEqual(await probar({envio:400,codigo:'EMAIL_NOT_FOUND'}),[422,2]);
assert.deepEqual(await probar({envio:400,codigo:'TOO_MANY_ATTEMPTS_TRY_LATER'}),[429,2]);
assert.deepEqual(await probar({envio:500}),[502,2]);
console.log('Restablecimiento de Gestión Municipal: 12 casos aprobados.');
