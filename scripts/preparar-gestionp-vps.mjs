import {copyFile,mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const raiz=new URL('../',import.meta.url);
const codigo=await readFile(new URL('formularios-firebase.js',raiz),'utf8');
const databaseURL=codigo.match(/\bdatabaseURL:\s*"([^"]+)"/)?.[1];
const apiKey=codigo.match(/\bapiKey:\s*"([^"]+)"/)?.[1];
const administradorGeneral=codigo.match(/\bSUPER\s*=\s*'([^']+)'/)?.[1];
if(!databaseURL||!apiKey||!administradorGeneral)throw new Error('Falta la configuración pública de Firebase.');
const destino=await mkdtemp(join(tmpdir(),'gestionp-vps-'));
const config=JSON.stringify({databaseURL,apiKey,administradorGeneral});
await build({
  stdin:{contents:`import {servirConsolidados} from './gestionp/consolidado-vps.mjs'; servirConsolidados(${config}).catch(error=>{console.error(error.message);process.exitCode=1;});`,
    resolveDir:fileURLToPath(raiz),sourcefile:'entrada-vps.mjs'},
  bundle:true,format:'cjs',platform:'node',target:'node24',outfile:join(destino,'servicio.cjs')
});
await Promise.all([
  copyFile(new URL('logos/cristobal-rojas.png',raiz),join(destino,'cristobal-rojas.png')),
  copyFile(new URL('gestionp/gestionp-reportes.service',raiz),join(destino,'gestionp-reportes.service'))
]);
console.log(destino);
