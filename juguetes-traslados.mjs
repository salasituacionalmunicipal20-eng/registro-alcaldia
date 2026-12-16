import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { push, ref, serverTimestamp, set } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { abrirSesionJuguetes, perfilJuguetes } from './juguetes-sesion.mjs';
import { fechaCaracasParaCampo, maximoRenglones, mostrarFechaCaracas, prepararTraslado, totalCarga } from './juguetes-traslados-core.mjs';

const $ = id => document.getElementById(id);
const form = $('form-despacho');
const carga = $('carga');
const botonEnviar = form.querySelector('[type=submit]');
const renglones = () => [...carga.querySelectorAll('fieldset')];
const leerCarga = () => renglones().map(renglon => Object.fromEntries(
  [...renglon.querySelectorAll('input')].map(campo => [campo.name, campo.value]),
));
let aplicacion;
let usuario;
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
  if (!usuario || enviando) return;
  const resultado = prepararTraslado(Object.fromEntries(new FormData(form)), leerCarga());
  if (resultado.error) {
    $('mensaje-despacho').textContent = resultado.error;
    return;
  }
  enviando = true;
  botonEnviar.disabled = true;
  botonEnviar.textContent = 'Registrando…';
  $('mensaje-despacho').textContent = '';
  const referencia = ref(aplicacion.db, 'juguetes_municipio/traslados');
  borrador ||= push(referencia).key;
  try {
    const envio = resultado.envio;
    await set(ref(aplicacion.db, `juguetes_municipio/traslados/${borrador}`), {
      ...envio, usuario: usuario.uid, registrado_en: serverTimestamp(),
    });
    const total = totalCarga(envio.carga);
    $('resumen-salida').textContent = `Envío ${borrador.slice(-8)} · ${envio.transporte.placa} · ${mostrarFechaCaracas(envio.salida)} · ${total.cajas} cajas y ${total.unidades} unidades sueltas.`;
    form.hidden = true;
    $('salida-guardada').hidden = false;
    $('salida-guardada').focus();
  } catch {
    $('mensaje-despacho').textContent = 'No se pudo confirmar la salida. Revisa la conexión o tu acceso y vuelve a intentar. Conservamos el formulario y el identificador del envío.';
  } finally {
    enviando = false;
    botonEnviar.disabled = false;
    botonEnviar.textContent = 'Registrar salida';
  }
});

try {
  aplicacion = await abrirSesionJuguetes();
  onAuthStateChanged(aplicacion.auth, async cuenta => {
    usuario = null;
    form.hidden = true;
    $('salida-guardada').hidden = true;
    $('estado').hidden = false;
    $('iniciar').hidden = Boolean(cuenta);
    if (!cuenta) {
      $('estado').textContent = 'Inicia sesión con tu cuenta de Sala Situacional.';
      return;
    }
    try {
      const perfil = await perfilJuguetes(aplicacion.db, cuenta);
      if (perfil?.cambio_obligatorio) {
        location.href = 'password.html';
        return;
      }
      if (!['admin', 'operador'].includes(perfil?.rol)) {
        $('estado').textContent = 'Tu cuenta no tiene acceso al registro de salidas.';
        return;
      }
      usuario = cuenta;
      prepararFormulario();
      $('estado').hidden = true;
      form.hidden = false;
    } catch {
      $('estado').textContent = 'No se pudo comprobar tu acceso. Vuelve a cargar esta página.';
    }
  });
} catch {
  $('estado').textContent = 'No se pudo conectar con Sala Situacional. Vuelve a cargar esta página.';
}
