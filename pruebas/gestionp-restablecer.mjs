import assert from 'node:assert/strict';
import {createHmac,generateKeyPairSync} from 'node:crypto';
import {crearServidor} from '../gestionp/servidor.mjs';

const id='usuario-prueba';
const correo='usuario@example.test';
const token='cabecera.carga.firma';
const url='https://gestionp.example.test/api/usuarios/restablecer-contrasena';
const config={databaseURL:'https://rtdb.example.test'};
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const env={GESTIONP_AUTH_CORREO:JSON.stringify({email:'servicio@example.test',key:privateKey}),GESTIONP_CORREO_FIRMA:'firma de un entorno de prueba'};
const enlace='https://alcaldia-admin.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=codigo-sintetico';

async function probar({autorizacion=token,metodo='POST',datos={id,revision:2},perfil={correo,nombre:'Prueba <Municipal>',revision:2},permiso=200,generacion=200,codigo,urlEnlace=enlace,confirmado=true}={}) {
  const llamadas=[];
  const servidor=crearServidor(config,async (direccion,opciones)=>{
    const destino=new URL(direccion);
    llamadas.push(destino.hostname);
    if(destino.origin===config.databaseURL){
      assert.equal(destino.pathname,'/gestionp/usuarios.json');
      assert.equal(destino.searchParams.get('auth'),token);
      assert.equal(destino.searchParams.get('orderBy'),'"$key"');
      assert.equal(destino.searchParams.get('equalTo'),JSON.stringify(id));
      return Response.json(perfil?{[id]:perfil}:null,{status:permiso});
    }
    if(destino.hostname==='oauth2.googleapis.com'){
      assert.equal(destino.pathname,'/token');
      assert.equal(opciones.body.get('assertion').split('.').length,3);
      return Response.json({access_token:'token de prueba'});
    }
    if(destino.hostname==='identitytoolkit.googleapis.com'){
      assert.equal(destino.pathname,'/v1/accounts:sendOobCode');
      assert.equal(opciones.headers['X-Firebase-Locale'],'es');
      assert.equal(opciones.headers.Authorization,'Bearer token de prueba');
      assert.deepEqual(JSON.parse(opciones.body),{requestType:'PASSWORD_RESET',email:correo,targetProjectId:'alcaldia-admin',returnOobLink:true});
      return Response.json(codigo?{error:{message:codigo}}:{oobLink:urlEnlace},{status:generacion});
    }
    assert.equal(destino.href,'https://correo-salida.alcaldiadecharallave.com/send');
    const {html,text,to,from,subject}=JSON.parse(opciones.body);
    assert.deepEqual(to,[correo]);
    assert.equal(from.email,'noreply@alcaldiadecharallave.com');
    assert(html.includes('Este buzón no se monitorea.'));
    assert(text.includes('Este buzón no se monitorea.'));
    assert.match(html,/<a href="https:\/\/alcaldia-admin\.firebaseapp\.com\/__\/auth\/action[^>]+>(Establecer|Restablecer) contraseña<\/a>/);
    const alta=datos.motivo==='alta';
    assert.equal(subject,(alta?'Establece':'Restablece')+' tu contraseña de Gestión Municipal');
    assert(html.includes('>'+(alta?'Establecer':'Restablecer')+' contraseña</a>'));
    assert(html.includes('alt="Escudo municipal"'));
    if(perfil.nombre)assert(html.includes('Prueba &lt;Municipal&gt;'));
    assert(text.includes(enlace+'&lang=es'));
    const hora=opciones.headers['X-Alcaldia-Timestamp'];
    assert.equal(opciones.headers['X-Alcaldia-Signature'],createHmac('sha256',env.GESTIONP_CORREO_FIRMA).update(hora+'\n'+opciones.body).digest('hex'));
    return Response.json({queued:confirmado});
  });
  const peticion=new Request(url,{
    method:metodo,headers:autorizacion?{Authorization:'Bearer '+autorizacion}:{},
    body:metodo==='POST'?JSON.stringify(datos):undefined
  });
  const respuesta=await servidor.fetch(peticion,env);
  assert.equal(respuesta.headers.get('Cache-Control'),'no-store');
  const resultado=await respuesta.json();
  assert(!JSON.stringify(resultado).includes(correo));
  assert(!JSON.stringify(resultado).includes('codigo-sintetico'));
  return [respuesta.status,llamadas.length];
}

assert.deepEqual(await probar({metodo:'GET'}),[405,0]);
assert.deepEqual(await probar({autorizacion:''}),[401,0]);
assert.deepEqual(await probar({datos:{id:'ruta/inválida',revision:2}}),[400,0]);
assert.deepEqual(await probar({permiso:401}),[403,1]);
assert.deepEqual(await probar({permiso:403}),[403,1]);
assert.deepEqual(await probar({perfil:null}),[404,1]);
assert.deepEqual(await probar({datos:{id,revision:1}}),[409,1]);
assert.deepEqual(await probar({datos:{id,revision:0},perfil:{correo}}),[200,4]);
assert.deepEqual(await probar({datos:{id,revision:2,correo:'otro@example.test'}}),[200,4]);
assert.deepEqual(await probar({generacion:400,codigo:'EMAIL_NOT_FOUND'}),[422,3]);
assert.deepEqual(await probar({generacion:400,codigo:'TOO_MANY_ATTEMPTS_TRY_LATER'}),[429,3]);
assert.deepEqual(await probar({generacion:500}),[502,3]);
assert.deepEqual(await probar({urlEnlace:'https://otro.example.test/__/auth/action?mode=resetPassword&oobCode=codigo-sintetico'}),[502,3]);
assert.deepEqual(await probar({confirmado:false}),[502,4]);
assert.deepEqual(await probar({datos:{id,revision:1,motivo:'alta'},perfil:{correo,revision:1}}),[200,4]);
assert.deepEqual(await probar({datos:{id,revision:2,motivo:'alta'},permiso:403}),[403,1]);
assert.deepEqual(await probar({datos:{id,revision:2,motivo:'otro'}}),[400,0]);
console.log('Enlaces de contraseña de Gestión Municipal: 17 casos aprobados.');
