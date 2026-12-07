import {db, ref, onValue, set, sesion, administrador} from './formularios-firebase.js';
import {NODO, aCsv, columnas, diaMunicipal, filtrar} from './reinado-carnaval-datos.mjs';

const $ = id => document.getElementById(id);
const estado = $('estado');
const panel = $('panel');
const control = $('cambiar-estado');
const apertura = ref(db, `${NODO}/abierta`);
let registros = [];
let visibles = [];
let conectado = false;
let cargado = false;
let abierta = null;
let guardandoEstado = false;

function pintarControl() {
  control.disabled = !conectado || abierta === null || guardandoEstado;
  control.textContent = abierta === null ? 'Consultando inscripciones…' : abierta
    ? 'Cerrar inscripciones' : 'Abrir inscripciones';
}

function actualizarEstado() {
  estado.textContent = !cargado ? 'Cargando las inscripciones…' : conectado
    ? 'Resultados en vivo'
    : 'Sin conexión. Se muestran los datos de la última actualización.';
}

function pintar() {
  const select = $('filtro');
  const previa = select.value;
  const comunidades = new Map(registros.map(r => [r.comunidad, r.comunidad_nombre]));
  select.replaceChildren(new Option('Todas las comunidades', ''), ...[...comunidades]
    .sort(([, a], [, b]) => a.localeCompare(b, 'es')).map(([id, nombre]) => new Option(nombre, id)));
  if (comunidades.has(previa)) select.value = previa;
  const hoy = diaMunicipal();
  $('total').textContent = registros.length;
  $('hoy').textContent = registros.filter(r => diaMunicipal(r.creado_en) === hoy).length;
  $('comunidades-total').textContent = comunidades.size;
  visibles = filtrar(registros, $('buscar').value, select.value);
  $('contador').textContent = `${visibles.length} de ${registros.length} inscripciones`;
  $('exportar').disabled = !visibles.length;
  const filas = $('filas');
  if (!visibles.length) {
    const fila = document.createElement('tr');
    const celda = fila.insertCell();
    celda.colSpan = 10;
    celda.className = 'vacio';
    celda.textContent = registros.length ? 'No hay coincidencias con esos filtros.' : 'Aún no hay inscripciones.';
    filas.replaceChildren(fila);
    return;
  }
  const nuevas = document.createDocumentFragment();
  for (const registro of visibles) {
    const fila = document.createElement('tr');
    for (const valor of columnas(registro)) fila.insertCell().textContent = valor;
    nuevas.append(fila);
  }
  filas.replaceChildren(nuevas);
}

$('buscar').addEventListener('input', pintar);
$('filtro').addEventListener('change', pintar);
$('copiar').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('enlace').href);
    $('compartir-estado').textContent = 'Enlace copiado.';
  } catch {
    $('compartir-estado').textContent = 'Abre el formulario público y copia la dirección desde el navegador.';
  }
});

control.addEventListener('click', async () => {
  if (control.disabled) return;
  const nuevoEstado = !abierta;
  guardandoEstado = true;
  pintarControl();
  try {
    await set(apertura, nuevoEstado);
    $('compartir-estado').textContent = nuevoEstado ? 'Inscripciones abiertas.' : 'Inscripciones cerradas.';
  } catch {
    $('compartir-estado').textContent = 'No se pudo cambiar el estado de las inscripciones.';
  } finally {
    guardandoEstado = false;
    pintarControl();
  }
});

$('exportar').addEventListener('click', () => {
  if (!visibles.length) return;
  const url = URL.createObjectURL(new Blob([aCsv(visibles)], {type: 'text/csv;charset=utf-8'}));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = 'reinado-carnaval-2027-inscripciones.csv';
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function sinAcceso(texto) {
  panel.hidden = true;
  registros = [];
  visibles = [];
  $('filas').replaceChildren();
  $('exportar').disabled = true;
  estado.textContent = texto;
  estado.classList.add('error');
}

try {
  const usuario = await sesion();
  if (!usuario) {
    sinAcceso('Inicia sesión para consultar las inscripciones.');
    $('acceso').hidden = false;
  } else if (!await administrador(usuario)) {
    sinAcceso('Esta página está reservada a administradores de la Sala Situacional.');
  } else {
    panel.hidden = false;
    actualizarEstado();
    const desconectar = onValue(ref(db, '.info/connected'), s => {
      conectado = s.val() === true;
      actualizarEstado();
      pintarControl();
    });
    const desactivarControl = onValue(apertura, s => {
      abierta = s.val() === true;
      pintarControl();
    });
    onValue(ref(db, `${NODO}/inscripciones`), s => {
      registros = Object.values(s.val() || {}).sort((a, b) => b.creado_en - a.creado_en);
      cargado = true;
      pintar();
      actualizarEstado();
    }, () => {
      desconectar();
      desactivarControl();
      sinAcceso('No se pudieron cargar las inscripciones. Verifica tu sesión y vuelve a abrir el panel.');
    });
  }
} catch {
  sinAcceso('No se pudo comprobar el acceso. Vuelve a cargar el panel.');
}
