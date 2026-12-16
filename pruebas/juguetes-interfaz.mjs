// Prueba aislada con datos ficticios y Firebase simulado; no accede a producción.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'file:///C:/Users/carlo/node_modules/playwright/index.mjs';
const raiz=path.resolve(import.meta.dirname,'..');
const servidor=http.createServer((req,res)=>{
  const p=path.resolve(raiz,'.'+new URL(req.url,'http://localhost').pathname);
  if(!p.startsWith(raiz+path.sep)){res.writeHead(403).end();return;}
  try {res.setHeader('Content-Type',p.endsWith('.mjs')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.png')?'image/png':'text/html');res.end(fs.readFileSync(p));}
  catch {res.writeHead(404).end();}
});
await new Promise(r=>servidor.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+servidor.address().port;
let navegador;
try {
  navegador=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  for (const ancho of [1280,375]) {
    const pagina=await navegador.newPage({viewport:{width:ancho,height:850}, permissions:['clipboard-read','clipboard-write']});
    const errores=[];pagina.on('pageerror',e=>errores.push(e.message));
    await pagina.addInitScript(()=>{
      window.pruebaDB={
        habitantes:{
          n1:{nombre:'Ana',apellido:'Prueba',sexo:'femenino',fecha_nacimiento:'2020-01-02',comuna:'Comuna A',comunidad:'La Chivera',calle:'Calle Uno',numero_casa:'1'},
          n2:{nombre:'Luis',apellido:'Prueba',sexo:'masculino',fecha_nacimiento:'2023-01-02',comuna:'Comuna A',comunidad:'La Chivera',calle:'Calle Dos',numero_casa:'2'},
          adulto:{nombre:'Adulto',apellido:'Prueba',sexo:'femenino',fecha_nacimiento:'1980-01-02',comuna:'Comuna A',comunidad:'La Chivera'},
          pendiente:{nombre:'Fecha',apellido:'Pendiente',fecha_nacimiento:'',comuna:'Comuna A',comunidad:'La Chivera'}
        },
        filtros_territoriales:{'Comuna A':['La Chivera']},
        juguetes_municipio:JSON.parse(sessionStorage.getItem('juguetes-fixture') || '{}'),
        operadores:{admin:{rol:'admin'},operador:{rol:'operador'}}
      };
      window.pruebaOyentes=[];window.pruebaSecuencia=0;
    });
    await pagina.route('https://www.gstatic.com/firebasejs/10.14.1/**',async route=>{
      const url=route.request().url();let body='';
      if(url.endsWith('firebase-app.js'))body='export const initializeApp=x=>x;';
      if(url.endsWith('firebase-auth.js'))body=`
        export const getAuth=()=>({});
        export const onAuthStateChanged=(_,fn)=>{
          if(location.pathname.endsWith('/juguetes-traslados.html'))throw Error('El despacho no debe consultar una sesión');
          fn({uid:'admin',email:'admin@alcaldia.com'});
        };`;
      if(url.endsWith('firebase-database.js'))body=`
        export const getDatabase=()=>({});
        export const ref=(_,p)=>p;
        const valor=p=>p.split('/').reduce((a,k)=>a?.[k],window.pruebaDB);
        const snap=v=>({val:()=>v,exists:()=>v!=null});
        export const get=async p=>snap(valor(p));
        export const onValue=(p,fn)=>{window.pruebaOyentes.push(fn);fn(snap(valor(p)))};
        export const push=p=>({key:p.endsWith('/traslados')?'-0123456789ABCDEFGHI':'m'+(++window.pruebaSecuencia)});
        export const serverTimestamp=()=>Date.now();
        export const set=async(p,v)=>{
          const [nodo,coleccion,id]=p.split('/');
          window.pruebaDB[nodo][coleccion] ||= {};
          window.pruebaDB[nodo][coleccion][id]=v;
          sessionStorage.setItem('juguetes-fixture',JSON.stringify(window.pruebaDB[nodo]));
        };
        export const runTransaction=async(p,fn)=>{const v=fn(structuredClone(valor(p)||null));if(v===undefined)return {committed:false};window.pruebaDB[p]=v;sessionStorage.setItem('juguetes-fixture',JSON.stringify(v));for(const f of window.pruebaOyentes)f(snap(v));return {committed:true};};`;
      await route.fulfill({status:200,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body});
    });
    await pagina.goto(base+'/juguetes-municipio.html');
    await pagina.waitForSelector('#aplicacion:not([hidden])');
    await pagina.screenshot({path:'output/juguetes-vista-'+ancho+'.png',fullPage:true});
    assert.equal(await pagina.locator('#total-ninos').innerText(),'2');
    assert.equal(await pagina.locator('#total-fechas').innerText(),'1');
    assert.equal(await pagina.locator('#lista-ninos tr').count(),2);
    await pagina.selectOption('#f-sexo','femenino');
    assert.equal(await pagina.locator('#lista-ninos tr').count(),1);
    await pagina.locator('[data-regalo]').click();
    await pagina.locator('#form-regalo [name=cantidad]').fill('2');
    await pagina.locator('#form-regalo [name=descripcion]').fill('Muñeca');
    await pagina.locator('#form-regalo button[type=submit]').click();
    await pagina.waitForFunction(()=>!document.querySelector('#dialogo-regalo').open);
    assert.match(await pagina.locator('#lista-ninos').innerText(),/2 · Muñeca/);
    await pagina.locator('[data-vista=movimientos]').click();
    for(const [campo,valor] of Object.entries({codigo:'MU-1',descripcion:'Muñeca',cantidad:'2',responsable:'Responsable',telefono_responsable:'123',dueno:'Dueño',telefono_dueno:'456'})) await pagina.locator('#form-movimiento [name='+campo+']').fill(valor);
    await pagina.locator('#form-movimiento button[type=submit]').click();
    await pagina.waitForFunction(()=>document.querySelector('#mensaje-movimiento').textContent.includes('correctamente'));
    assert.match(await pagina.locator('#lista-existencias').innerText(),/MU-1/);
    await pagina.selectOption('#form-movimiento [name=tipo]','salida');
    for(const [campo,valor] of Object.entries({codigo:'MU-1',descripcion:'Muñeca',cantidad:'1',responsable:'Responsable',telefono_responsable:'123',dueno:'Dueño',telefono_dueno:'456'})) await pagina.locator('#form-movimiento [name='+campo+']').fill(valor);
    await pagina.selectOption('#form-movimiento [name=comuna]','Comuna A');
    await pagina.selectOption('#form-movimiento [name=comunidad]','La Chivera');
    await pagina.locator('#form-movimiento button[type=submit]').click();
    await pagina.waitForFunction(()=>document.querySelectorAll('#lista-movimientos tr').length===2,null,{timeout:5000}).catch(async e=>{
      console.error('Estado del formulario:',await pagina.locator('#mensaje-movimiento').innerText(),'errores:',errores,'fixture:',await pagina.evaluate(()=>({inventario:window.pruebaDB.juguetes_municipio.inventario,descripcion:document.querySelector('#form-movimiento [name=descripcion]').value})));
      throw e;
    });
    assert.match(await pagina.locator('#lista-entregas').innerText(),/La Chivera/);
    assert.match(await pagina.locator('#lista-entregas').innerText(),/Muñeca/);
    await pagina.locator('[data-vista=traslados]').click();
    assert.match(await pagina.locator('#lista-traslados').innerText(),/Todavía no hay/);
    const qr = pagina.getByRole('img',{name:/Código QR del formulario/});
    assert.ok(await qr.evaluate(img => img.complete && img.naturalWidth > 0));
    await pagina.getByRole('button',{name:'Copiar enlace'}).click();
    await pagina.getByText('Enlace copiado.',{exact:true}).waitFor();
    assert.equal(await pagina.evaluate(() => navigator.clipboard.readText()),'https://salasituacional.alcaldiadecharallave.com/juguetes-traslados.html');
    await pagina.screenshot({path:'output/traslados-compartir-'+ancho+'.png',fullPage:true});
    await pagina.goto(base+'/juguetes-traslados.html');
    await pagina.locator('#form-despacho:not([hidden])').waitFor();
    await pagina.keyboard.press('Tab');
    assert.equal(await pagina.locator('[name=chofer]').evaluate(input=>input===document.activeElement),true);
    for (const [campo, valor] of Object.entries({
      chofer:'Chofer de ensayo', documento:'V-12345678', telefono:'04120000000', placa:'AB123CD',
      vehiculo:'Camión blanco', dueno:'Propietario de ensayo', telefono_dueno:'04120000001',
    })) await pagina.locator(`#form-despacho [name=${campo}]`).fill(valor);
    for (const [campo, valor] of Object.entries({codigo:'MU-1',descripcion:'Muñeca',cajas:'4',unidades:'2'})) {
      await pagina.locator(`#carga fieldset:first-child [name=${campo}]`).fill(valor);
    }
    await pagina.locator('#agregar-juguete').click();
    for (const [campo, valor] of Object.entries({codigo:'PE-1',descripcion:'Pelota',cajas:'3',unidades:'5'})) {
      await pagina.locator(`#carga fieldset:last-child [name=${campo}]`).fill(valor);
    }
    assert.match(await pagina.locator('#totales-carga').innerText(),/7 cajas · 7 unidades/);
    assert.equal(await pagina.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    const confirmarSalida = pagina.getByRole('button',{name:'Registrar salida',exact:true});
    await confirmarSalida.scrollIntoViewIfNeeded();
    await confirmarSalida.click();
    await pagina.locator('#salida-guardada:not([hidden])').waitFor({timeout:10000});
    assert.match(await pagina.locator('#resumen-salida').innerText(),/AB123CD/);
    assert.equal(await pagina.evaluate(()=>Object.values(window.pruebaDB.juguetes_municipio.traslados)[0].usuario),'enlace-publico');
    await pagina.goto(base+'/juguetes-municipio.html');
    await pagina.locator('#aplicacion:not([hidden])').waitFor();
    await pagina.locator('[data-vista=existencias]').click();
    const pelotas = pagina.locator('#lista-existencias tr').filter({hasText:'PE-1'});
    const cajasPelotas = pelotas.getByRole('cell').nth(2);
    const unidadesPelotas = pelotas.getByRole('cell').nth(3);
    assert.equal(await cajasPelotas.locator('strong').innerText(), '3');
    assert.match(await cajasPelotas.innerText(), /0 disponibles\s+3 en tránsito/);
    assert.equal(await unidadesPelotas.locator('strong').innerText(), '5');
    assert.match(await unidadesPelotas.innerText(), /0 disponibles\s+5 en tránsito/);
    assert.match(await pagina.locator('#lista-existencias tr').filter({hasText:'MU-1'}).getByRole('cell').nth(2).innerText(), /1 disponibles\s+4 en tránsito/);
    assert.equal(await pagina.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
    await pagina.locator('[data-vista=traslados]').click();
    assert.match(await pagina.locator('#lista-traslados summary').innerText(),/En tránsito.*AB123CD/);
    assert.match(await pagina.locator('#estado-despachos').innerText(),/1 en tránsito · 0 recibidos/);
    assert.equal(await pagina.evaluate(()=>window.pruebaDB.juguetes_municipio.inventario['PE-1']),undefined);
    await pagina.locator('#lista-traslados summary').click();
    await pagina.getByRole('button',{name:'Marcar recibido en el PSUV'}).click();
    await pagina.locator('#form-recepcion [name=receptor]').fill('Recepción de ensayo');
    await pagina.locator('#form-recepcion [name=cajas-01]').fill('2');
    await pagina.getByRole('button',{name:'Confirmar recepción'}).click();
    assert.match(await pagina.locator('#error-recepcion').innerText(),/diferencia/);
    await pagina.locator('#form-recepcion [name=notas]').fill('Faltó una caja en esta prueba.');
    const confirmarRecepcion = pagina.getByRole('button',{name:'Confirmar recepción'});
    await confirmarRecepcion.scrollIntoViewIfNeeded();
    await confirmarRecepcion.click();
    await pagina.locator('#dialogo-recepcion').waitFor({state:'hidden'});
    assert.match(await pagina.locator('#lista-traslados summary').innerText(),/Recibido en PSUV/);
    assert.match(await pagina.locator('#lista-traslados summary').innerText(),/Con diferencias/);
    assert.match(await pagina.locator('#estado-despachos').innerText(),/0 en tránsito · 1 recibido/);
    assert.equal(await pagina.locator('[data-recibir]').count(),0);
    assert.deepEqual(await pagina.evaluate(()=>{
      const i=window.pruebaDB.juguetes_municipio.inventario;
      return [i['MU-1'].caja,i['MU-1'].unidad,i['PE-1'].caja,i['PE-1'].unidad];
    }),[5,2,2,5]);
    await pagina.locator('[data-vista=existencias]').click();
    assert.equal(await cajasPelotas.locator('strong').innerText(), '2');
    assert.match(await cajasPelotas.innerText(), /2 disponibles\s+0 en tránsito/);
    assert.equal(await unidadesPelotas.locator('strong').innerText(), '5');
    assert.match(await unidadesPelotas.innerText(), /5 disponibles\s+0 en tránsito/);
    assert.deepEqual(errores,[]);
    console.log('Interfaz ficticia: copia, QR, despacho sin sesión, estado y recepción verificados a '+ancho+' px.');
    await pagina.close();
  }
} finally {if(navegador)await navegador.close();servidor.close();}
