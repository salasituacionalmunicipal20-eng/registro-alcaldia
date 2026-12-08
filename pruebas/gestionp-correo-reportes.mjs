import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {crearServidor} from '../gestionp/servidor.mjs';

const id='reporte-prueba',token='cabecera.carga.firma',correo='destino@example.test';
const ruta='https://gestionp.example.test/api/reportes/enviar-correo';
const rutaPdf=new URL('/api/reportes/pdf',ruta);
const databaseURL='https://rtdb.example.test';
const logo=await readFile(new URL('../logos/cristobal-rojas.png',import.meta.url));
// JPEG de prueba de 16 × 16 píxeles.
const foto='_9j_4AAQSkZJRgABAQAAAQABAAD_2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL_2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL_wAARCAAQABADASIAAhEBAxEB_8QAFAABAAAAAAAAAAAAAAAAAAAAAP_EABQQAQAAAAAAAAAAAAAAAAAAAAD_xAAUAQEAAAAAAAAAAAAAAAAAAAAA_8QAFBEBAAAAAAAAAAAAAAAAAAAAAP_aAAwDAQACEQMRAD8AAA__2Q';
const evidencias=[foto,foto,foto,foto];
const actividad={actividad:'Jornada <municipal>',fecha:'2026-12-08',hora:'09:30',entidad:'Miranda',municipio:'Cristóbal Rojas',
  dependencia:'Comuna de prueba',secretaria:'Secretaría de prueba',unidad:'Dirección de prueba',requerimientos:'Ninguno',reportado:true};
const reporte={participantes:42,cantidad:2,acuerdos:'Acuerdo A\nAcuerdo B',creado_en:1796751000000};
let adjunto;

async function probar({sesion=token,metodo='POST',datos={id,correo},statusReporte=200,statusAgenda=200,
  statusFotos=200,fotos=evidencias,registro=reporte,confirmado=true,descargar=false}={}){
  const llamadas=[];
  const env={GESTIONP_CORREO_FIRMA:'firma para pruebas',ASSETS:{fetch:async request=>{
    const url=new URL(request.url);
    llamadas.push(url.pathname);
    assert.equal(url.href,'https://gestionp.alcaldiadecharallave.com/logos/cristobal-rojas.png');
    return new Response(logo);
  }}};
  const servidor=crearServidor({databaseURL},async (direccion,opciones)=>{
    const url=new URL(direccion);
    llamadas.push(url.pathname);
    if(url.origin===databaseURL){
      assert.equal(url.searchParams.get('auth'),token);
      if(url.pathname==='/gestionp/reportes/'+id+'.json')return Response.json(registro,{status:statusReporte});
      if(url.pathname==='/gestionp/fotos/'+id+'.json')return Response.json(fotos,{status:statusFotos});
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
    assert.match(mensaje.text,/PDF con sus cuatro fotos/);
    assert.equal(mensaje.attachments.length,1);
    assert.equal(mensaje.attachments[0].type,'application/pdf');
    assert.equal(mensaje.attachments[0].filename,'reporte-jornada-municipal.pdf');
    adjunto=Buffer.from(mensaje.attachments[0].content,'base64');
    assert.equal(adjunto.subarray(0,4).toString(),'%PDF');
    const hora=opciones.headers['X-Alcaldia-Timestamp'];
    assert.equal(opciones.headers['X-Alcaldia-Signature'],createHmac('sha256',env.GESTIONP_CORREO_FIRMA).update(hora+'\n'+opciones.body).digest('hex'));
    return Response.json({queued:confirmado});
  });
  const peticion=new Request(descargar?rutaPdf:ruta,{
    method:metodo,headers:sesion?{Authorization:'Bearer '+sesion}:{},body:metodo==='POST'?JSON.stringify(datos):undefined
  });
  const respuesta=await servidor.fetch(peticion,env);
  if(descargar&&respuesta.ok){
    assert.equal(respuesta.headers.get('Cache-Control'),'private, no-store');
    assert.equal(respuesta.headers.get('Content-Type'),'application/pdf');
    assert.equal(respuesta.headers.get('Content-Disposition'),'attachment; filename="reporte-jornada-municipal.pdf"');
    assert.deepEqual(Buffer.from(await respuesta.arrayBuffer()),adjunto);
  }else{
    assert.equal(respuesta.headers.get('Cache-Control'),'no-store');
    assert(!JSON.stringify(await respuesta.json()).includes(token));
  }
  return [respuesta.status,llamadas.length];
}

assert.deepEqual(await probar(),[200,5]);
assert.deepEqual(await probar({descargar:true,datos:{id}}),[200,4]);
assert.deepEqual(await probar({datos:{id,correo,subject:'cuerpo no autorizado',from:'falso@example.test'}}),[200,5]);
assert.deepEqual(await probar({metodo:'GET'}),[405,0]);
assert.deepEqual(await probar({sesion:''}),[401,0]);
assert.deepEqual(await probar({datos:{id,correo:'uno@example.test,dos@example.test'}}),[400,0]);
assert.deepEqual(await probar({datos:{id:'id/inválido',correo}}),[400,0]);
assert.deepEqual(await probar({statusReporte:401}),[403,3]);
assert.deepEqual(await probar({statusAgenda:403}),[403,3]);
assert.deepEqual(await probar({descargar:true,statusFotos:403}),[403,3]);
assert.deepEqual(await probar({registro:null}),[404,3]);
assert.deepEqual(await probar({statusReporte:500}),[502,3]);
assert.deepEqual(await probar({fotos:evidencias.slice(0,3)}),[422,4]);
assert.deepEqual(await probar({descargar:true,fotos:[foto,foto,'X',foto]}),[422,4]);
assert.deepEqual(await probar({confirmado:false}),[502,5]);
console.log('Reportes: descarga privada, adjunto PDF idéntico, cuatro fotos, permisos y destinatario único verificados.');
