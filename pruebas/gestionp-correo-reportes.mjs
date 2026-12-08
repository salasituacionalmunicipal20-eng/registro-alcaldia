import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {crearServidor} from '../gestionp/servidor.mjs';

const id='reporte-prueba',token='cabecera.carga.firma',correo='destino@example.test';
const ruta='https://gestionp.example.test/api/reportes/enviar-correo';
const databaseURL='https://rtdb.example.test';
const env={GESTIONP_CORREO_FIRMA:'firma para pruebas'};
const actividad={actividad:'Jornada <municipal>',fecha:'2026-12-08',hora:'09:30',entidad:'Miranda',municipio:'Cristóbal Rojas',
  dependencia:'Comuna de prueba',secretaria:'Secretaría de prueba',unidad:'Dirección de prueba',requerimientos:'Ninguno',reportado:true};
const reporte={participantes:42,cantidad:2,acuerdos:'Acuerdo A\nAcuerdo B'};

async function probar({sesion=token,metodo='POST',datos={id,correo},statusReporte=200,statusAgenda=200,registro=reporte,confirmado=true}={}){
  const llamadas=[];
  const servidor=crearServidor({databaseURL},async (direccion,opciones)=>{
    const url=new URL(direccion);
    llamadas.push(url.pathname);
    if(url.origin===databaseURL){
      assert.equal(url.searchParams.get('auth'),token);
      if(url.pathname==='/gestionp/reportes/'+id+'.json')return Response.json(registro,{status:statusReporte});
      assert.equal(url.pathname,'/gestionp/agenda/'+id+'.json');
      return Response.json(actividad,{status:statusAgenda});
    }
    assert.equal(url.href,'https://correo-salida.alcaldiadecharallave.com/send');
    const mensaje=JSON.parse(opciones.body);
    assert.equal(mensaje.subject,'Reporte de actividad municipal · Jornada <municipal>');
    assert.equal(mensaje.from.email,'admin@alcaldiadecharallave.com');
    assert.deepEqual(mensaje.to,[correo]);
    assert.match(mensaje.html,/Jornada &lt;municipal&gt;/);
    assert.match(mensaje.html,/Acuerdo A<br>Acuerdo B/);
    assert.match(mensaje.html,/Participación total:<\/strong> 42/);
    assert(mensaje.html.includes('alt="Escudo municipal"'));
    assert(mensaje.text.includes('https://gestionp.alcaldiadecharallave.com/?reporte='+id));
    assert(!mensaje.attachments);
    const hora=opciones.headers['X-Alcaldia-Timestamp'];
    assert.equal(opciones.headers['X-Alcaldia-Signature'],createHmac('sha256',env.GESTIONP_CORREO_FIRMA).update(hora+'\n'+opciones.body).digest('hex'));
    return Response.json({queued:confirmado});
  });
  const peticion=new Request(ruta,{
    method:metodo,headers:sesion?{Authorization:'Bearer '+sesion}:{},body:metodo==='POST'?JSON.stringify(datos):undefined
  });
  const respuesta=await servidor.fetch(peticion,env);
  assert.equal(respuesta.headers.get('Cache-Control'),'no-store');
  assert(!JSON.stringify(await respuesta.json()).includes(token));
  return [respuesta.status,llamadas.length];
}

assert.deepEqual(await probar(),[200,3]);
assert.deepEqual(await probar({datos:{id,correo,subject:'cuerpo no autorizado',from:'falso@example.test'}}),[200,3]);
assert.deepEqual(await probar({metodo:'GET'}),[405,0]);
assert.deepEqual(await probar({sesion:''}),[401,0]);
assert.deepEqual(await probar({datos:{id,correo:'uno@example.test,dos@example.test'}}),[400,0]);
assert.deepEqual(await probar({datos:{id:'id/inválido',correo}}),[400,0]);
assert.deepEqual(await probar({statusReporte:401}),[403,2]);
assert.deepEqual(await probar({statusAgenda:403}),[403,2]);
assert.deepEqual(await probar({registro:null}),[404,2]);
assert.deepEqual(await probar({statusReporte:500}),[502,2]);
assert.deepEqual(await probar({confirmado:false}),[502,3]);
console.log('Correo de reportes: destinatario único, permisos, plantillas y manejo de entrega verificados.');
