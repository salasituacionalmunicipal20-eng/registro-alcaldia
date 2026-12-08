import {copyFile,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const raiz=new URL('../',import.meta.url);
const destino=await mkdtemp(join(tmpdir(),'gestionp-pages-'));
const archivos=[
  ['gestionp/index.html','index.html'],['gestionp/app.mjs','gestionp/app.mjs'],
  ['gestionp/datos.mjs','gestionp/datos.mjs'],['gestionp/estilo.css','gestionp/estilo.css'],
  ['formularios-firebase.js','formularios-firebase.js'],['reinado-carnaval-foto.mjs','reinado-carnaval-foto.mjs'],
  ['reinado-carnaval-datos.mjs','reinado-carnaval-datos.mjs'],['logos/cristobal-rojas.png','logos/cristobal-rojas.png']
];
for(const [fuente,relativo] of archivos) {
  const salida=join(destino,relativo);
  await mkdir(dirname(salida),{recursive:true});
  await copyFile(new URL(fuente,raiz),salida);
}
await writeFile(join(destino,'_headers'),[
  '/*','  X-Robots-Tag: noindex, nofollow','  X-Frame-Options: DENY',
  '  X-Content-Type-Options: nosniff','  Referrer-Policy: same-origin',''
].join('\n'));
const cliente=await readFile(new URL('formularios-firebase.js',raiz),'utf8');
const apiKey=cliente.match(/\bapiKey:\s*"([^"]+)"/)?.[1];
const databaseURL=cliente.match(/\bdatabaseURL:\s*"([^"]+)"/)?.[1];
const administradorGeneral=cliente.match(/\bSUPER\s*=\s*'([^']+)'/)?.[1];
if(!apiKey||!databaseURL||!administradorGeneral)throw new Error('Falta la configuración pública de Firebase.');
const worker=join(destino,'_worker.js');
await mkdir(worker);
const opcionesBundle={bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true};
await Promise.all([
  build({
    ...opcionesBundle,outfile:join(worker,'index.js'),
    stdin:{
      contents:`import {crearServidor} from './gestionp/servidor.mjs';\nexport default crearServidor(${JSON.stringify({databaseURL,apiKey,administradorGeneral})});\n`,
      resolveDir:fileURLToPath(raiz),sourcefile:'gestionp-worker.mjs'
    }
  }),
  build({
    ...opcionesBundle,outfile:join(destino,'gestionp','agenda-pdf.bundle.mjs'),
    stdin:{
      contents:"export {generarPdfAgenda} from './gestionp/agenda-pdf.mjs';\nexport {crearPdfConsolidado} from './gestionp/reporte-pdf.mjs';",
      resolveDir:fileURLToPath(raiz),sourcefile:'gestionp-pdf.mjs'
    }
  })
]);
await writeFile(join(destino,'_routes.json'),JSON.stringify({version:1,include:[
  '/api/usuarios/restablecer-contrasena','/api/recuperar-contrasena','/api/reportes/enviar-correo',
  '/api/reportes/pdf','/api/agenda/enviar-correo','/api/reportes/enviar-consolidado'
],exclude:[]}));
console.log(destino);
