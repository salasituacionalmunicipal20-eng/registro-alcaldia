import assert from 'node:assert/strict';
import {mkdtemp,readdir,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {crearArchivosReportes} from '../gestionp/consolidado-vps.mjs';
import {firmaConsolidado,reenviarConsolidado} from '../gestionp/consolidado-transporte.mjs';

const carpeta=await mkdtemp(join(tmpdir(),'gestionp-prueba-enlaces-'));
let ahora=Date.now();
const archivos=crearArchivosReportes(carpeta,()=>ahora);
const pdf=Buffer.from('%PDF-1.3\n%%EOF\n');
try{
  const enlace=await archivos.guardar(pdf);
  const id=new URL(enlace).pathname.split('/').at(-1);
  const respuesta=await archivos.archivo(id);
  assert.equal(respuesta.status,200);
  assert.equal(respuesta.headers.get('Content-Type'),'application/pdf');
  assert.equal(respuesta.headers.get('Cache-Control'),'private, no-store');
  assert.deepEqual(Buffer.from(await respuesta.arrayBuffer()),pdf);
  assert.equal((await archivos.archivo('d'.repeat(43))).status,404);
  const secreto='secreto solo para pruebas';
  const simulada=await reenviarConsolidado(new Request(enlace),{GESTIONP_CORREO_FIRMA:secreto},async (url,opciones)=>{
    assert.equal(url,'https://correo-salida.alcaldiadecharallave.com/gestionp/reportes');
    const hora=opciones.headers['X-Gestionp-Timestamp'];
    assert.equal(opciones.headers['X-Gestionp-Signature'],await firmaConsolidado(secreto,hora,opciones.body));
    assert.deepEqual(JSON.parse(opciones.body),{accion:'archivo',id});
    return archivos.archivo(id);
  });
  assert.equal(simulada.headers.get('X-Robots-Tag'),'noindex, nofollow');
  assert.deepEqual(Buffer.from(await simulada.arrayBuffer()),pdf);
  ahora+=49*60*60*1000;
  assert.equal((await archivos.archivo(id)).status,404);
  await archivos.limpiar();
  assert.deepEqual(await readdir(carpeta),[]);
}finally{await rmdir(carpeta);}
console.log('Descarga temporal: contenido original, firma del servicio, acceso inválido y vencimiento verificados.');
