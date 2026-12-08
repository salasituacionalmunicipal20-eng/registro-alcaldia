import {createServer} from 'node:http';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile,readdir,stat,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {crearServidor} from './servidor.mjs';
import {nombrePdfReportes} from './datos.mjs';
import {ARCHIVO_CONSOLIDADO,ENVIO_CONSOLIDADO,ID_TEMPORAL,LIMITE_SOLICITUD,
  firmaConsolidado,respuestaConsolidado} from './consolidado-transporte.mjs';

const SITIO='https://gestionp.alcaldiadecharallave.com';
const VIGENCIA=48*60*60*1000;
const ESTADO_VIGENCIA=30*60*1000;
const DESTINO_CORREO='https://correo-salida.alcaldiadecharallave.com/send';
const ERROR_ENVIO='No se pudo confirmar el envío de los reportes. Revisa antes de volver a enviarlos.';
const token=()=>randomBytes(32).toString('base64url');

export function crearArchivosReportes(carpeta,ahora=Date.now) {
  const trabajos=new Map();
  let activo=false;
  const ruta=id=>join(carpeta,createHash('sha256').update(id).digest('hex')+'.pdf');
  const ausente=()=>respuestaConsolidado(404,{error:'El enlace venció o no está disponible.'});
  const vencido=marca=>ahora()-marca>=VIGENCIA;
  return {
    iniciar(trabajo) {
      if(activo)return respuestaConsolidado(429,{error:'Hay un PDF en preparación. Intenta de nuevo en unos momentos.'});
      activo=true;
      const id=token(),estado={status:202,datos:{pendiente:true},creado:ahora()};
      trabajos.set(id,estado);
      void Promise.resolve().then(trabajo).then(async resultado=>{
        estado.status=resultado.status;
        estado.datos=await resultado.json();
      }).catch(()=>{
        estado.status=502;
        estado.datos={error:ERROR_ENVIO};
      }).finally(()=>{estado.creado=ahora();activo=false;});
      return respuestaConsolidado(202,{ok:true,id});
    },
    estado(id) {
      const estado=trabajos.get(id);
      if(!estado)return respuestaConsolidado(404,{error:'No se pudo consultar el estado del envío.'});
      return respuestaConsolidado(estado.status,estado.datos);
    },
    async guardar(pdf) {
      const id=token();
      await writeFile(ruta(id),Buffer.from(pdf),{flag:'wx',mode:0o600});
      return SITIO+ARCHIVO_CONSOLIDADO+id;
    },
    async archivo(id) {
      const path=ruta(id);
      let info;
      try{info=await stat(path);}catch(error){
        if(error.code==='ENOENT')return ausente();
        throw error;
      }
      if(vencido(info.mtimeMs))return ausente();
      return new Response(Readable.toWeb(createReadStream(path)),{headers:{
        'Content-Type':'application/pdf','Content-Length':String(info.size),
        'Content-Disposition':'attachment; filename="'+nombrePdfReportes(info.mtimeMs)+'"',
        'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
      }});
    },
    async limpiar() {
      for(const [id,estado] of trabajos)if(estado.status!==202&&ahora()-estado.creado>=ESTADO_VIGENCIA)trabajos.delete(id);
      for(const archivo of await readdir(carpeta)){
        if(!/^[a-f0-9]{64}\.pdf$/.test(archivo))continue;
        const path=join(carpeta,archivo);
        if(vencido((await stat(path)).mtimeMs))await unlink(path);
      }
    }
  };
}

export async function servirConsolidados(config) {
  const secreto=(await readFile('/etc/gestionp-reportes/firma','utf8')).trim();
  const logo=await readFile('/opt/gestionp-reportes/cristobal-rojas.png');
  const archivos=crearArchivosReportes('/var/lib/gestionp-reportes');
  const env={GESTIONP_CORREO_FIRMA:secreto,ARCHIVOS_REPORTES:archivos,ASSETS:{fetch:async()=>new Response(logo)}};
  const app=crearServidor(config,(url,opciones)=>fetch(url===DESTINO_CORREO?'http://127.0.0.1:8092/send':url,opciones));
  const limpiar=()=>archivos.limpiar().catch(()=>console.error('No se pudieron limpiar los archivos vencidos.'));
  await limpiar();
  setInterval(limpiar,60*60*1000).unref();
  createServer(async (entrada,salida)=>{
    let resultado;
    try{
      resultado=await procesar(entrada);
    }catch{
      resultado=respuestaConsolidado(502,{error:'El servicio de reportes está temporalmente indisponible.'});
    }
    salida.writeHead(resultado.status,Object.fromEntries(resultado.headers));
    if(resultado.body)await pipeline(Readable.fromWeb(resultado.body),salida).catch(()=>salida.destroy());
    else salida.end();
  }).listen(19452,'127.0.0.1');

  async function procesar(entrada) {
    if(entrada.url==='/health'&&entrada.method==='GET')return respuestaConsolidado(200,{ok:true});
    if(entrada.url!=='/gestionp/reportes'||entrada.method!=='POST')return respuestaConsolidado(404,{error:'Ruta no disponible.'});
    const hora=entrada.headers['x-gestionp-timestamp'],firma=entrada.headers['x-gestionp-signature'];
    if(typeof hora!=='string'||!/^\d{10}$/.test(hora)||Math.abs(Date.now()-Number(hora)*1000)>60000
      ||typeof firma!=='string'||!/^[a-f0-9]{64}$/.test(firma))return respuestaConsolidado(403,{error:'Solicitud no autorizada.'});
    const partes=[];
    let total=0;
    for await(const parte of entrada){
      total+=parte.length;
      if(total>LIMITE_SOLICITUD+8192)return respuestaConsolidado(413,{error:'La selección supera el tamaño permitido.'});
      partes.push(parte);
    }
    const cuerpo=Buffer.concat(partes,total).toString('utf8');
    const esperada=await firmaConsolidado(secreto,hora,cuerpo);
    if(!timingSafeEqual(Buffer.from(esperada,'hex'),Buffer.from(firma,'hex')))
      return respuestaConsolidado(403,{error:'Solicitud no autorizada.'});
    const datos=JSON.parse(cuerpo);
    if(datos.accion==='enviar')return app.fetch(new Request(SITIO+ENVIO_CONSOLIDADO,{
      method:'POST',body:JSON.stringify(datos.contenido),headers:{Authorization:'Bearer '+datos.token}
    }),env);
    if(!ID_TEMPORAL.test(datos.id))return respuestaConsolidado(404,{error:'El enlace no está disponible.'});
    if(datos.accion==='archivo')return archivos.archivo(datos.id);
    if(datos.accion==='estado')return archivos.estado(datos.id);
    return respuestaConsolidado(404,{error:'Ruta no disponible.'});
  }
}
