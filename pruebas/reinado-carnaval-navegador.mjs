import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {chromium} from 'playwright';
import {NODO} from '../reinado-carnaval-datos.mjs';

const raiz = new URL('../', import.meta.url);
const origen = 'http://127.0.0.1:45421';
const formulario = '/reinado-carnaval-2027.html';
const panel = '/reinado-carnaval-2027-resultados.html';
const registro = `${NODO}/inscripciones`;
const datos = {
  [`${NODO}/catalogo`]: {comunidad_prueba: {nombre: 'Comunidad de prueba', comuna: 'Comuna de prueba'}},
  [`${NODO}/abierta`]: true, [registro]: {}
};
const firebase = `
  const api = (ruta, valores) => fetch('/datos-de-prueba?ruta=' + encodeURIComponent(ruta),
    valores === undefined ? {} : {method:'PUT',body:JSON.stringify(valores)}).then(r => r.json());
  export const db = {}, ref = (_,ruta) => ruta;
  export const get = async ruta => {
    const dato = await api(ruta);
    return {val: () => dato};
  };
  export const sesion = async () => location.search ? {rol:'admin'} : null;
  export const administrador = async usuario => usuario?.rol === 'admin';
  export const push = () => ({key:'id-de-prueba'});
  export const update = (ruta,valores) => api(ruta,valores);
  export const set = (ruta,valor) => api(ruta,valor);
  export const serverTimestamp = () => Date.now();
  export function onValue(ruta, cambio) {
    let previo;
    const revisar = async () => {
      const valor = ruta === '.info/connected' || await api(ruta);
      const texto = JSON.stringify(valor);
      if (texto !== previo) { previo = texto; cambio({val: () => valor}); }
    };
    revisar();
    const tarea = setInterval(revisar,100);
    return () => clearInterval(tarea);
  }
`;
const tipos = {html:'text/html',css:'text/css',js:'application/javascript',mjs:'application/javascript',svg:'image/svg+xml',png:'image/png'};
const require = createRequire(import.meta.url);
const jspdf = join(dirname(require.resolve('jspdf')), 'jspdf.umd.min.js');
const browser = await chromium.launch({channel:'chrome', headless:true});
try {
  const contexto = await browser.newContext({viewport:{width:375,height:812}, colorScheme:'light'});
  const errores = [];
  await contexto.route('https://cdnjs.cloudflare.com/ajax/libs/jspdf/4.2.1/jspdf.umd.min.js',
    ruta => ruta.fulfill({contentType:'application/javascript', path:jspdf}));
  await contexto.route(origen + '/**', async request => {
    const url = new URL(request.request().url());
    if (url.pathname === '/datos-de-prueba') {
      const ruta = url.searchParams.get('ruta');
      if (request.request().method() === 'PUT') {
        const valor = request.request().postDataJSON();
        if (ruta === NODO) {
          for (const [destino, contenido] of Object.entries(valor)) {
            if (destino.startsWith('inscripciones/')) datos[registro][destino.split('/')[1]] = contenido;
            else datos[`${NODO}/${destino}`] = contenido;
          }
        }
        else datos[ruta] = valor;
      }
      return request.fulfill({json: datos[ruta] ?? null});
    }
    if (url.pathname === '/formularios-firebase.js') return request.fulfill({contentType:'application/javascript',body:firebase});
    const tipo = tipos[url.pathname.split('.').at(-1)];
    if (!tipo || url.pathname.includes('..')) return request.fulfill({status:404});
    return request.fulfill({contentType:tipo,body:await readFile(new URL('.' + url.pathname, raiz))});
  });
  const publico = await contexto.newPage();
  const tablero = await contexto.newPage();
  for (const pagina of [publico, tablero]) pagina.on('pageerror', error => errores.push(error.message));
  await Promise.all([publico.goto(origen + formulario), tablero.goto(origen + panel)]);
  await tablero.getByRole('link', {name:'Ingresar a la Sala Situacional'}).waitFor();
  assert.equal(await tablero.locator('#panel').isVisible(), false);
  await tablero.goto(origen + panel + '?admin');
  await tablero.getByText('Resultados en vivo').waitFor();
  await publico.getByRole('button', {name:'Enviar inscripción'}).waitFor();
  const datosFormulario = {
    nombre: 'Candidata Álvarez', cedula: '99999101', telefono: '04120000001', fecha: '2009-04-10',
    representante_nombre: 'Representante Álvarez', representante_cedula: '99999102', representante_telefono: '04140000002'
  };
  for (const [nombre, valor] of Object.entries(datosFormulario)) await publico.locator(`[name="${nombre}"]`).fill(valor);
  await publico.getByLabel('Comunidad', {exact:true}).selectOption('comunidad_prueba');
  assert.match(await publico.locator('#edad').textContent(), /^\d+ años$/);
  const foto = publico.locator('#foto-candidata');
  const red = publico.locator('#redes .red-social').first();
  const valida = () => publico.locator('#formulario').evaluate(f => f.checkValidity());
  assert.equal(await valida(), false);
  await red.locator('select').selectOption('Instagram');
  await red.locator('input').fill('@candidata.prueba');
  assert.equal(await valida(), false, 'La foto es obligatoria aunque ya haya una red.');
  await foto.setInputFiles({name:'foto-de-prueba.png',mimeType:'image/png',buffer:
    await readFile(new URL('../reinado-carnaval-2027-qr.png',import.meta.url))});
  await publico.locator('#foto-previa').waitFor();
  await red.locator('input').clear();
  assert.equal(await valida(), false, 'La red es obligatoria aunque ya haya foto.');
  await red.locator('input').fill('@candidata.prueba');
  assert.equal(await valida(), true);
  assert(await publico.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
  assert(await tablero.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
  await publico.getByRole('button', {name:'Enviar inscripción'}).click();
  await publico.getByRole('heading', {name:'Inscripción recibida'}).waitFor();
  await tablero.getByText('Candidata Álvarez', {exact:true}).waitFor();
  await tablero.getByText('https://www.instagram.com/candidata.prueba', {exact:false}).first().waitFor();
  await tablero.getByRole('button',{name:'Ver foto de Candidata Álvarez'}).click();
  await tablero.locator('#foto-inscrita').waitFor();
  assert(await tablero.locator('#foto-inscrita').evaluate(img => img.decode().then(()=>img.naturalWidth > 0)));
  await tablero.getByRole('button',{name:'Cerrar foto'}).click();
  assert.equal(await tablero.locator('#total').textContent(), '1');
  await tablero.getByRole('searchbox').fill('no coincide');
  await tablero.getByText('No hay coincidencias con esos filtros.').waitFor();
  await tablero.getByRole('searchbox').fill('alvarez');
  await tablero.getByText('Representante Álvarez', {exact:true}).waitFor();
  const descarga = tablero.waitForEvent('download');
  await tablero.getByRole('button', {name:'Descargar CSV'}).click();
  const archivo = await descarga;
  const csv = await readFile(await archivo.path(),'utf8');
  assert.match(csv, /"Representante Álvarez";"99999102"/);
  assert.match(csv, /instagram\.com\/candidata\.prueba/);
  assert.doesNotMatch(csv, /data:image|_9j_/);
  const carpetaPdf = process.env.REINADO_PDF_PRUEBA_DIR;
  if (carpetaPdf) await mkdir(carpetaPdf, {recursive:true});
  const probarPdf = async (nombreBoton, nombreArchivo) => {
    await tablero.getByRole('button', {name:nombreBoton, exact:true}).click();
    const dialogo = tablero.getByRole('dialog', {name:'Vista previa del PDF'});
    await dialogo.waitFor({timeout:8000}).catch(async error => {
      throw new Error(await tablero.locator('#estado-pdf').textContent() || error.message);
    });
    const descargar = dialogo.getByRole('link', {name:'Descargar PDF'});
    const enlace = await descargar.getAttribute('href');
    assert(enlace?.startsWith('blob:'));
    assert.equal(await dialogo.getByRole('link', {name:'Abrir para imprimir'}).getAttribute('href'), enlace);
    const evento = tablero.waitForEvent('download');
    await descargar.click();
    const pdf = await evento;
    assert.match(pdf.suggestedFilename(), nombreArchivo);
    const bytes = await readFile(await pdf.path());
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.equal([...bytes.toString('latin1').matchAll(/\/Type \/Page\b/g)].length, 1);
    if (carpetaPdf) await pdf.saveAs(join(carpetaPdf, pdf.suggestedFilename()));
    await dialogo.getByRole('button', {name:'Cerrar', exact:true}).click();
    assert.equal(await dialogo.isVisible(), false);
  };
  await probarPdf('Resumen PDF', /reinado-carnaval-2027-resumen-.*\.pdf$/);
  await probarPdf('Ficha PDF de Candidata Álvarez', /reinado-carnaval-2027-ficha-id-de-prueba\.pdf$/);
  await tablero.setViewportSize({width:1366,height:900});
  await tablero.emulateMedia({colorScheme:'dark'});
  assert(await tablero.getByRole('img',{name:'Código QR del formulario público de inscripción'})
    .evaluate(img => img.complete && img.naturalWidth > 0));
  await tablero.getByRole('button', {name:'Cerrar inscripciones',exact:true}).click();
  await publico.reload();
  await publico.getByText('Las inscripciones están cerradas.').waitFor();
  await tablero.getByRole('button', {name:'Abrir inscripciones',exact:true}).click();
  await publico.getByRole('button', {name:'Enviar inscripción'}).waitFor();
  assert.deepEqual(errores, []);
  console.log('Navegador verificado: móvil y escritorio, inscripción, filtros, PDF carta de una página, CSV, QR y cierre.');
} finally {
  await browser.close();
}
