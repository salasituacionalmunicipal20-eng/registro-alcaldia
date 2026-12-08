import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import {claveCorreo} from '../gestionp/datos.mjs';
import {crearServidor} from '../gestionp/servidor.mjs';

const databaseURL='https://rtdb.example.test';
const destinatario='destino@example.test',cuenta='secretaria@example.test';
const token='cabecera.'+Buffer.from(JSON.stringify({email:cuenta})).toString('base64url')+'.firma';
const claveVinculo=encodeURIComponent(claveCorreo(cuenta));
const logo=await readFile(new URL('../logos/cristobal-rojas.png',import.meta.url));
const filtros={buscar:'mAnAnA',desde:'2026-12-08',hasta:'2026-12-09',estado:'reportada'};
const campos={hora:'10:00',actividad:'Mañana de cultura',dependencia:'Casa de Cultura',municipio:'Cristóbal Rojas',
  secretaria:'Secretaría',unidad:'Dirección de cultura',reportado:true,estado:'ejecutada'};
const registros={
  valido:{...campos,fecha:'2026-12-08',actividad:'Mañana de cultura en plaza central'},
  posterior:{...campos,fecha:'2026-12-10',actividad:'Mañana de cultura posterior'},
  anterior:{...campos,fecha:'2026-12-07',actividad:'Mañana de cultura anterior'},
  texto:{...campos,fecha:'2026-12-08',actividad:'Jornada de lectura'},
  estado:{...campos,fecha:'2026-12-09',actividad:'Mañana de cultura suspendida',reportado:false,estado:'suspendida'}
};

function textoPdf(pdf) {
  const texto=pdf.toString('latin1');
  return [...texto.matchAll(/\/Length (\d+)\s*\/Filter \/FlateDecode\s*>>\s*stream\r?\n/g)]
    .map(m=>inflateSync(pdf.subarray(m.index+m[0].length,m.index+m[0].length+Number(m[1]))).toString('latin1'))
    .join('\n');
}

async function probar({rol='admin',sesion=token,datos={correo:destinatario,filtros},vinculo=true,
  coincideCorreo=true,agendaStatus=200,confirmado=true}={}){
  const llamadas=[];
  let mensaje;
  const env={GESTIONP_CORREO_FIRMA:'prueba',ASSETS:{fetch:async request=>{
    assert.equal(new URL(request.url).pathname,'/logos/cristobal-rojas.png');
    llamadas.push('logo');
    return new Response(logo);
  }}};
  const app=crearServidor({databaseURL},async (direccion,opciones)=>{
    const url=new URL(direccion);
    if(url.origin===databaseURL){
      assert.equal(url.searchParams.get('auth'),token);
      assert.equal(opciones.cache,'no-store');
      const ruta=url.pathname;
      llamadas.push(ruta);
      if(ruta==='/gestionp/usuarios.json'){
        assert.equal(url.searchParams.get('shallow'),'true');
        return Response.json({}, {status:rol==='admin'?200:403});
      }
      if(ruta==='/gestionp/correos/'+claveVinculo+'.json')return Response.json(vinculo?'miembro-prueba':null);
      if(ruta==='/gestionp/usuarios/miembro-prueba.json')return Response.json({rol,correo:coincideCorreo?cuenta:destinatario});
      assert.equal(ruta,'/gestionp/agenda.json');
      return Response.json(registros,{status:agendaStatus});
    }
    assert.equal(url.href,'https://correo-salida.alcaldiadecharallave.com/send');
    llamadas.push('relay');
    mensaje=JSON.parse(opciones.body);
    return Response.json({queued:confirmado});
  });
  const respuesta=await app.fetch(new Request('https://gestionp.example.test/api/agenda/enviar-correo',{
    method:'POST',headers:sesion?{Authorization:'Bearer '+sesion}:{},body:JSON.stringify(datos)
  }),env);
  assert.equal(respuesta.headers.get('Cache-Control'),'no-store');
  return {status:respuesta.status,llamadas,mensaje};
}

const exito=await probar({datos:{correo:destinatario,filtros,actividades:[registros.anterior]}});
assert.equal(exito.status,200);
assert.deepEqual(exito.llamadas,['/gestionp/usuarios.json','/gestionp/agenda.json','logo','relay']);
assert.deepEqual(exito.mensaje.to,[destinatario]);
assert.equal(exito.mensaje.from.email,'admin@alcaldiadecharallave.com');
assert.equal(exito.mensaje.attachments.length,1);
assert.equal(exito.mensaje.attachments[0].type,'application/pdf');
assert.match(exito.mensaje.attachments[0].filename,/^agenda-municipal-\d{4}-\d{2}-\d{2}\.pdf$/);
assert.match(exito.mensaje.html,/Escudo municipal/);
assert.match(exito.mensaje.html,/1 actividad según los filtros/);
const pdf=Buffer.from(exito.mensaje.attachments[0].content,'base64');
assert.equal(pdf.subarray(0,4).toString(),'%PDF');
const texto=textoPdf(pdf);
assert(texto.includes('Mañana de cultura en plaza central'));
for(const [id,registro] of Object.entries(registros))
  if(id!=='valido')assert(!texto.includes(registro.actividad),id);
assert.equal((await probar({sesion:''})).status,401);
assert.equal((await probar({rol:'consulta'})).status,403);
assert.equal((await probar({rol:'secretario'})).status,200);
assert.equal((await probar({rol:'secretario',vinculo:false})).status,403);
assert.equal((await probar({rol:'secretario',coincideCorreo:false})).status,403);
assert.equal((await probar({agendaStatus:403})).status,403);
assert.deepEqual((await probar({datos:{correo:'uno@example.test,dos@example.test',filtros}})).llamadas,[]);
assert.equal((await probar({datos:{correo:destinatario}})).status,400);
assert.equal((await probar({datos:{correo:destinatario,filtros:{...filtros,buscar:'sin coincidencia'}}})).status,422);
assert.equal((await probar({confirmado:false})).status,502);
console.log('Correo de agenda: PDF filtrado, destinatario único, validación de sesión y permisos verificados.');
