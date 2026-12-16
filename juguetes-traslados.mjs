import { push, ref, serverTimestamp, set } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { abrirBaseDespacho } from './juguetes-sesion.mjs';
import { fechaCaracasParaCampo, maximoRenglones, mostrarFechaCaracas, prepararTraslado, totalCarga } from './juguetes-traslados-core.mjs';

const $ = id => document.getElementById(id);
const form = $('form-despacho');
const carga = $('carga');
const botonEnviar = form.querySelector('[type=submit]');
const renglones = () => [...carga.querySelectorAll('fieldset')];
const leerCarga = () => renglones().map(renglon => Object.fromEntries(
  [...renglon.querySelectorAll('input')].map(campo => [campo.name, campo.value]),
));
let baseDespacho;
let borrador;
let enviando = false;

function actualizarRenglones() {
  renglones().forEach((renglon, indice) => {
    renglon.querySelector('legend').textContent = `Juguete ${indice + 1}`;
    const quitar = renglon.querySelector('button');
    quitar.setAttribute('aria-label', `Quitar juguete ${indice + 1}`);
    quitar.hidden = carga.children.length === 1;
  });
  $('agregar-juguete').disabled = carga.children.length >= maximoRenglones;
  const total = totalCarga(leerCarga().map(item => ({ cajas: Number(item.cajas) || 0, unidades: Number(item.unidades) || 0 })));
  $('totales-carga').textContent = `${total.cajas} cajas · ${total.unidades} unidades sueltas`;
}

function agregarRenglon(enfocar = false) {
  if (carga.children.length >= maximoRenglones) return;
  carga.append($('renglon-juguete').content.cloneNode(true));
  actualizarRenglones();
  if (enfocar) carga.lastElementChild.querySelector('input').focus();
}

function prepararFormulario() {
  borrador = null;
  form.reset();
  carga.replaceChildren();
  form.elements.salida.value = fechaCaracasParaCampo();
  $('mensaje-despacho').textContent = '';
  agregarRenglon();
}

$('agregar-juguete').addEventListener('click', () => agregarRenglon(true));
$('hora-actual').addEventListener('click', () => { form.elements.salida.value = fechaCaracasParaCampo(); });
$('copiar-chofer').addEventListener('click', () => {
  form.elements.dueno.value = form.elements.chofer.value;
  form.elements.telefono_dueno.value = form.elements.telefono.value;
});
carga.addEventListener('input', actualizarRenglones);
carga.addEventListener('click', evento => {
  const boton = evento.target.closest('.quitar-juguete');
  if (!boton || carga.children.length < 2) return;
  const renglon = boton.closest('fieldset');
  const destino = renglon.nextElementSibling || renglon.previousElementSibling;
  renglon.remove();
  actualizarRenglones();
  destino.querySelector('input').focus();
});
$('otra-salida').addEventListener('click', () => {
  prepararFormulario();
  $('salida-guardada').hidden = true;
  form.hidden = false;
  form.elements.chofer.focus();
});

form.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (!baseDespacho || enviando) return;
  const resultado = prepararTraslado(Object.fromEntries(new FormData(form)), leerCarga());
  if (resultado.error) {
    $('mensaje-despacho').textContent = resultado.error;
    return;
  }
  enviando = true;
  botonEnviar.disabled = true;
  botonEnviar.textContent = 'Registrando…';
  $('mensaje-despacho').textContent = '';
  const referencia = ref(baseDespacho, 'juguetes_municipio/traslados');
  borrador ||= push(referencia).key;
  try {
    const envio = resultado.envio;
    await set(ref(baseDespacho, `juguetes_municipio/traslados/${borrador}`), {
      ...envio, usuario: 'enlace-publico', registrado_en: serverTimestamp(),
    });
    const total = totalCarga(envio.carga);
    $('resumen-salida').textContent = `Envío ${borrador.slice(-8)} · ${envio.transporte.placa} · ${mostrarFechaCaracas(envio.salida)} · ${total.cajas} cajas y ${total.unidades} unidades sueltas.`;
    form.hidden = true;
    $('salida-guardada').hidden = false;
    $('salida-guardada').focus();
  } catch {
    $('mensaje-despacho').textContent = 'No se pudo confirmar la salida. Revisa la conexión y vuelve a intentar. Conservamos el formulario y el identificador del envío.';
  } finally {
    enviando = false;
    botonEnviar.disabled = false;
    botonEnviar.textContent = 'Registrar salida';
  }
});

try {
  baseDespacho = await abrirBaseDespacho();
  prepararFormulario();
  $('estado').hidden = true;
  form.hidden = false;
} catch {
  $('estado').textContent = 'No se pudo conectar con Sala Situacional. Vuelve a cargar esta página.';
}
