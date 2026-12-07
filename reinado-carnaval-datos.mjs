export const NODO = 'reinado_carnaval_2027';
export const PRIMERA_FECHA = '1900-01-01';
const fechaMunicipal = new Intl.DateTimeFormat('es-VE', {
  timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit'
});
const fechaNacimiento = new Intl.DateTimeFormat('es-VE', {
  timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit'
});
const fechaRegistro = new Intl.DateTimeFormat('es-VE', {
  timeZone: 'America/Caracas', dateStyle: 'short', timeStyle: 'short'
});

export function diaMunicipal(instante = Date.now()) {
  const partes = Object.fromEntries(fechaMunicipal.formatToParts(instante).map(({type, value}) => [type, value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}

export function nacimientoValido(valor, instante = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor < PRIMERA_FECHA || valor > diaMunicipal(instante)) return null;
  const fecha = Date.parse(valor + 'T00:00:00Z');
  return Number.isFinite(fecha) && new Date(fecha).toISOString().slice(0, 10) === valor ? fecha : null;
}

export function calcularEdad(nacimiento, instante = Date.now()) {
  const fecha = new Date(nacimiento).toISOString().slice(0, 10);
  const hoy = diaMunicipal(instante);
  return Number(hoy.slice(0, 4)) - Number(fecha.slice(0, 4)) - Number(hoy.slice(5) < fecha.slice(5));
}

function persona(nombre, cedula, telefono, rol) {
  const nom = nombre.trim().replace(/\s+/g, ' ').normalize('NFC');
  if (!/^[\p{L}\p{M} .'’\-]{3,120}$/u.test(nom) || nom.split(' ').length < 2) {
    throw new Error(`Escribe el nombre y apellido ${rol}.`);
  }
  if (!/^\d{5,10}$/.test(cedula.trim())) throw new Error(`Revisa la cédula ${rol}.`);
  const tel = telefono.trim();
  const compacto = tel.replace(/[ ().-]/g, '');
  if (!/^\+?\d{7,15}$/.test(compacto)) throw new Error(`Revisa el teléfono ${rol}.`);
  return {nombre: nom, cedula: cedula.trim(), telefono: compacto};
}

export function prepararInscripcion(valores, catalogo, instante = Date.now()) {
  const candidata = persona(valores.nombre, valores.cedula, valores.telefono, 'de la candidata');
  const nacimiento = nacimientoValido(valores.fecha, instante);
  if (nacimiento === null) throw new Error('Selecciona una fecha de nacimiento válida.');
  const comunidad = valores.comunidad;
  if (!Object.hasOwn(catalogo, comunidad)) throw new Error('Selecciona una comunidad del catálogo municipal.');
  const representante = persona(valores.representante_nombre, valores.representante_cedula,
    valores.representante_telefono, 'del representante');
  return {candidata, nacimiento, comunidad, comunidad_nombre: catalogo[comunidad].nombre, representante};
}

export function ordenarComunidades(catalogo) {
  return Object.entries(catalogo).sort(([, a], [, b]) =>
    a.nombre.localeCompare(b.nombre, 'es') || a.comuna.localeCompare(b.comuna, 'es'));
}

const normalizar = valor => String(valor).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function filtrar(registros, texto, comunidad) {
  const busqueda = normalizar(texto);
  return registros.filter(r => (!comunidad || r.comunidad === comunidad) &&
    normalizar([r.candidata.nombre, r.candidata.cedula, r.candidata.telefono, r.comunidad_nombre,
      r.representante.nombre, r.representante.cedula, r.representante.telefono].join(' ')).includes(busqueda));
}

export function columnas(r) {
  return [r.candidata.nombre, r.candidata.cedula, r.candidata.telefono,
    fechaNacimiento.format(r.nacimiento), calcularEdad(r.nacimiento, r.creado_en),
    r.comunidad_nombre, r.representante.nombre, r.representante.cedula, r.representante.telefono,
    fechaRegistro.format(r.creado_en)];
}

export function aCsv(registros) {
  const encabezados = ['Candidata', 'Cédula', 'Teléfono', 'Fecha de nacimiento', 'Edad al inscribirse',
    'Comunidad', 'Representante', 'Cédula del representante', 'Teléfono del representante', 'Fecha de inscripción'];
  return '\uFEFF' + [encabezados, ...registros.map(columnas)].map(fila => fila.map(valor =>
    '"' + String(valor).replace(/^[\s]*[=+@\-\t\r]/, "'$&").replaceAll('"', '""') + '"'
  ).join(';')).join('\r\n');
}
