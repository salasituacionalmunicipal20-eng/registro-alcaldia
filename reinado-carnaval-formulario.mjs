import {db, ref, get, onValue, push, set, serverTimestamp} from './formularios-firebase.js';
import {NODO, calcularEdad, diaMunicipal, nacimientoValido, ordenarComunidades,
  prepararInscripcion} from './reinado-carnaval-datos.mjs';

const $ = id => document.getElementById(id);
const forma = $('formulario');
const fecha = $('nacimiento');
const enviar = $('enviar');
const estado = $('estado');
const error = $('error');
let catalogo = null;
let abierta = null;
let conectado = false;
let enviando = false;
let recibido = false;
let disponible = true;

function renderizar() {
  if (!disponible) return;
  forma.hidden = recibido || abierta !== true || !catalogo;
  enviar.disabled = enviando || !conectado || forma.hidden;
  enviar.textContent = enviando ? 'Enviando…' : 'Enviar inscripción';
  estado.textContent = mensajeDeEstado();
  estado.hidden = !estado.textContent;
}

function mensajeDeEstado() {
  if (recibido) return '';
  if (abierta === false) return 'Las inscripciones están cerradas.';
  if (!catalogo || abierta === null) return 'Cargando el formulario…';
  if (!conectado) return 'Sin conexión. El formulario se podrá enviar al volver a conectarte.';
  return '';
}

function fallo(texto) {
  error.textContent = texto;
  error.hidden = !texto;
}

fecha.max = diaMunicipal();
fecha.addEventListener('input', () => {
  const nacimiento = nacimientoValido(fecha.value);
  $('edad').textContent = nacimiento === null ? 'Se calcula con la fecha' : `${calcularEdad(nacimiento)} años`;
});

forma.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (enviar.disabled) return;
  fallo('');
  let datos;
  try {
    datos = prepararInscripcion(Object.fromEntries(new FormData(forma)), catalogo);
  } catch (problema) {
    fallo(problema.message);
    return;
  }
  enviando = true;
  renderizar();
  try {
    await set(push(ref(db, `${NODO}/inscripciones`)), {...datos, creado_en: serverTimestamp()});
    recibido = true;
    forma.reset();
    $('confirmacion').hidden = false;
    $('confirmacion').focus();
  } catch {
    fallo('No se pudo guardar la inscripción. Revisa la conexión e inténtalo de nuevo.');
  } finally {
    enviando = false;
    renderizar();
  }
});

function noDisponible() {
  disponible = false;
  forma.hidden = true;
  estado.hidden = false;
  estado.classList.add('error');
  estado.textContent = 'El formulario no está disponible. Vuelve a cargar la página para intentarlo de nuevo.';
}

try {
  const datos = (await get(ref(db, `${NODO}/catalogo`))).val();
  if (!datos || !Object.keys(datos).length) throw new Error('Catálogo no disponible');
  catalogo = datos;
  for (const [id, {nombre, comuna}] of ordenarComunidades(catalogo)) {
    forma.elements.comunidad.add(new Option(`${nombre} · ${comuna}`, id));
  }
  onValue(ref(db, `${NODO}/abierta`), s => {
    abierta = s.val() === true;
    renderizar();
  }, noDisponible);
  onValue(ref(db, '.info/connected'), s => {
    conectado = s.val() === true;
    renderizar();
  });
} catch {
  noDisponible();
}
