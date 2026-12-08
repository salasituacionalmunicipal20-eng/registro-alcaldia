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
for(const archivo of ['servidor.mjs','datos.mjs'])await copyFile(new URL('gestionp/'+archivo,raiz),join(worker,archivo));
await Promise.all([
  ['gestionp/reporte-pdf.mjs',join(worker,'reporte-pdf.mjs')],
  ['gestionp/agenda-pdf.mjs',join(destino,'gestionp','agenda-pdf.bundle.mjs')]
].map(([entrada,salida])=>build({
  entryPoints:[fileURLToPath(new URL(entrada,raiz))],outfile:salida,
  bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true
})));
await writeFile(join(worker,'index.js'),`import {crearServidor} from './servidor.mjs';\nexport default crearServidor(${JSON.stringify({databaseURL,apiKey,administradorGeneral})});\n`);
await writeFile(join(destino,'_routes.json'),JSON.stringify({version:1,include:['/api/usuarios/restablecer-contrasena','/api/recuperar-contrasena','/api/reportes/enviar-correo','/api/reportes/pdf'],exclude:[]}));
console.log(destino);
