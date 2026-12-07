import {db, ref, get, onValue, push, update, serverTimestamp} from './formularios-firebase.js';
import {NODO, calcularEdad, diaMunicipal, nacimientoValido, ordenarComunidades,
  prepararInscripcion, prepararRedes, PLATAFORMAS} from './reinado-carnaval-datos.mjs?v=20261207-perfil';
import {prepararFoto} from './reinado-carnaval-foto.mjs?v=20261207-perfil';

const $ = id => document.getElementById(id);
const forma = $('formulario');
const fecha = $('nacimiento');
const enviar = $('enviar');
const estado = $('estado');
const error = $('error');
const foto = $('foto-candidata');
const redes = $('redes');
const agregar = $('agregar-red');
let catalogo = null;
let abierta = null;
let conectado = false;
let enviando = false;
let recibido = false;
let disponible = true;
let imagen = null;
let preparando = false;

function renderizar() {
  if (!disponible) return;
  forma.hidden = recibido || abierta !== true || !catalogo;
  enviar.disabled = enviando || preparando || !conectado || forma.hidden;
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

function agregarRed(obligatoria) {
  const fila = $('red-social').content.firstElementChild.cloneNode(true);
  const opciones = fila.querySelector('select');
  opciones.add(new Option('Selecciona una red', ''));
  for (const plataforma of Object.keys(PLATAFORMAS)) opciones.add(new Option(plataforma, plataforma));
  const quitar = fila.querySelector('button');
  quitar.hidden = obligatoria;
  quitar.addEventListener('click', () => {
    fila.remove();
    agregar.hidden = false;
    agregar.focus();
  });
  redes.append(fila);
  agregar.hidden = redes.childElementCount >= 3;
  if (!obligatoria) opciones.focus();
}

agregarRed(true);
agregar.addEventListener('click', () => agregarRed(false));

foto.addEventListener('change', async () => {
  const archivo = foto.files[0];
  const previa = $('foto-previa');
  const aviso = $('foto-estado');
  imagen = null;
  previa.hidden = true;
  previa.removeAttribute('src');
  foto.setCustomValidity('');
  preparando = Boolean(archivo);
  aviso.hidden = !archivo;
  aviso.textContent = archivo ? 'Preparando la foto…' : '';
  renderizar();
  if (!archivo) return;
  try {
    const seleccion = await prepararFoto(archivo);
    if (foto.files[0] !== archivo) return;
    imagen = seleccion;
    previa.src = seleccion.url;
    previa.hidden = false;
    aviso.textContent = 'Foto lista para enviar.';
  } catch (problema) {
    if (foto.files[0] !== archivo) return;
    aviso.textContent = problema.message;
    foto.setCustomValidity(problema.message);
  } finally {
    if (foto.files[0] === archivo) {
      preparando = false;
      renderizar();
    }
  }
});

forma.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (enviar.disabled) return;
  fallo('');
  let datos;
  try {
    if (!imagen) throw new Error('Agrega una foto válida de la candidata.');
    datos = prepararInscripcion(Object.fromEntries(new FormData(forma)), catalogo);
    datos.redes = prepararRedes([...redes.children].map(campo => ({
      plataforma: campo.querySelector('select').value,
      perfil: campo.querySelector('input').value
    })));
  } catch (problema) {
    fallo(problema.message);
    return;
  }
  enviando = true;
  renderizar();
  try {
    const id = push(ref(db, `${NODO}/inscripciones`)).key;
    await update(ref(db, NODO), {
      [`inscripciones/${id}`]: {...datos, tiene_foto: true, creado_en: serverTimestamp()},
      [`fotos/${id}`]: imagen.datos
    });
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
