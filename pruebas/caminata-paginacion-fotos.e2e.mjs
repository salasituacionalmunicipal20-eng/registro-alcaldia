import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const files = new Map([
    ['caminata-nocturna-5k-resultados.html','text/html; charset=utf-8'],
    ['caminata-navidena-5k-resultados.html','text/html; charset=utf-8'],
    ['fotografias-demanda.mjs','text/javascript'],
    ['caminata-orden.js','text/javascript'],
    ['pdf-header.js','text/javascript'],
    ['logos-base64.js','text/javascript'],
    ['caminata-navidena-5k-datos.mjs','text/javascript'],
    ['caminata-navidena-5k-crud.mjs','text/javascript'],
    ['caminata-navidena-5k-crud-datos.mjs','text/javascript'],
    ['caminata-navidena-5k-pdf.mjs','text/javascript'],
    ['reporte-estilo.js','text/javascript']
]);
const server=createServer(async (req,res)=>{
    const archivo=new URL(req.url,'http://localhost').pathname.slice(1);
    try{
        if(!files.has(archivo)){res.writeHead(404).end();return;}
        const contenido=await readFile(new URL('../'+archivo,import.meta.url));
        res.writeHead(200,{'Content-Type':files.get(archivo)}).end(contenido);
    }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',headless:true});
const moduloDB=`
const foto='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const data=Object.fromEntries(Array.from({length:33},(_,i)=>{
    const id=String(9900000+i);
    return [id,{cedula:id,nombre_apellido:'Persona de prueba '+(i+1),fecha_registro:1796770000000+Math.floor(i/2),
        edad:20+i,sexo:'Hombre',municipio:'Cristóbal Rojas',telefono:'0000000000',tiene_fotos:true,numero_inscripcion:i+1,modalidad:'Caminata'}];
}));
const snap=(id,valor)=>({key:id,val:()=>valor,exists:()=>valor!==null,
    forEach:cb=>Object.entries(valor||{}).forEach(([k,v])=>cb(snap(k,v)))});
export const getDatabase=()=>({});
export const ref=(_db,path='')=>({path});
export const child=({path},p)=>({path:path?path+'/'+p:p});
export const query=(ref,...filters)=>({...ref,filters});
export const orderByChild=key=>({key});
export const limitToLast=limit=>({limit});
export const endBefore=(value,id)=>({value,id});
export const orderByKey=()=>({key:'key'});
export const equalTo=value=>({value});
export const limitToFirst=limit=>({limit});
export const onValue=(ref,cb)=>{
    const lim=ref.filters?.find(x=>x.limit)?.limit;
    const fin=ref.filters?.find(x=>x.id);
    let rows=Object.entries(data);
    if(fin)rows=rows.filter(([id,r])=>r.fecha_registro<fin.value||r.fecha_registro===fin.value&&id<fin.id);
    if(lim)rows=rows.slice(-lim);
    window.lecturas.push({tipo:'lista',ruta:ref.path,registros:rows.length,limite:lim??null});
    queueMicrotask(()=>cb(snap(null,Object.fromEntries(rows))));
    return ()=>{};
};
export const get=async ({path})=>{
    window.lecturas.push({tipo:'detalle',ruta:path});
    return snap(null,path.includes('_fotos/')?{foto1:foto}:null);
};
export const set=async()=>{};
export const update=async()=>{};
export const remove=async()=>{};
`;
try{
    for(const viewport of [{width:1280,height:840},{width:390,height:844}]){
        const page=await browser.newPage({viewport});
        await page.addInitScript(()=>{window.lecturas=[];});
        await page.route(/^https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|auth|database)\.js$/,route=>{
            const url=route.request().url();
            const body=url.endsWith('firebase-database.js')?moduloDB:url.endsWith('firebase-auth.js')?
                "export const getAuth=()=>({});export const onAuthStateChanged=(_,cb)=>queueMicrotask(()=>cb({email:'carlos.admin@alcaldia.com',uid:'ui-sintetica'}));export const signOut=async()=>{};":
                'export const initializeApp=()=>({});';
            return route.fulfill({contentType:'text/javascript',body});
        });
        for(const evento of ['nocturna','navidena']){
            await page.goto(`${base}/caminata-${evento}-5k-resultados.html`,{waitUntil:'domcontentloaded'});
            const filas=page.locator('#tbody tr');
            await page.locator('.ver').first().waitFor({timeout:15000});
            assert.equal(await filas.count(),30);
            if(evento==='nocturna'){
                assert.deepEqual(await page.evaluate(()=>lecturas.filter(x=>x.tipo==='lista').map(x=>x.limite)),[31]);
                const ids=await page.locator('.ver').evaluateAll(els=>els.map(el=>el.dataset.id));
                await page.locator('#siguiente').click();
                await page.waitForFunction(()=>document.querySelectorAll('.ver').length===3);
                for(const id of await page.locator('.ver').evaluateAll(els=>els.map(el=>el.dataset.id)))assert(!ids.includes(id));
                await page.locator('#anterior').click();
                await page.waitForFunction(()=>document.querySelectorAll('.ver').length===30);
            }
            await page.locator('.ver').first().click();
            assert.equal(await page.evaluate(()=>lecturas.filter(x=>x.ruta.includes('_fotos/')).length),0);
            await page.getByRole('button',{name:'Ver fotografías',exact:true}).press('Enter');
            await page.locator('#fotosEnFicha img').waitFor();
            assert.equal(await page.evaluate(()=>lecturas.filter(x=>x.ruta.includes('_fotos/')).length),1);
            assert.equal(await page.locator('#fotosEnFicha a').count(),1);
            await page.locator('#cerrarModal').click();
            if(evento==='nocturna'){
                await page.locator('#vistaCompleta').click();
                await page.locator('#filtrosEvento').waitFor({state:'visible'});
                assert.equal(await page.locator('#kTotal').textContent(),'33');
                await page.locator('#buscar').fill('Persona de prueba 1 ');
                await page.locator('#buscar').fill('9900000');
                assert.equal(await filas.count(),1);
                assert.equal(await page.evaluate(()=>lecturas.filter(x=>x.tipo==='lista'&&x.limite===null).length),1);
            }
        }
        await page.close();
    }
    console.log('Escritorio y móvil: consultas por cursor, filtros completos y fotos solo al pulsar.');
}finally{
    await browser.close();
    server.close();
}
