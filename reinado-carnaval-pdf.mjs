import {dibujarHeaderPDF, dibujarFooterPDF} from './pdf-header.js';
import {columnas, diaMunicipal} from './reinado-carnaval-datos.mjs?v=20261207-perfil';

const margen = 15;
const azul = [10, 35, 81];
const tinta = [18, 33, 54];
const secundario = [69, 85, 105];
const fechaLarga = new Intl.DateTimeFormat('es-VE', {dateStyle: 'full', timeZone: 'America/Caracas'});
const fechaCorta = new Intl.DateTimeFormat('es-VE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Caracas',
});
const hora = new Intl.DateTimeFormat('es-VE', {timeStyle: 'short', timeZone: 'America/Caracas'});

function fecha(instante, conHora = false) {
  const valor = typeof instante === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(instante)
    ? new Date(instante + 'T12:00:00Z') : new Date(instante ?? NaN);
  if (!Number.isFinite(valor.getTime())) return 'Sin fecha registrada';
  return [fechaLarga.format(valor), fechaCorta.format(valor), conHora && hora.format(valor)].filter(Boolean).join(' · ');
}

function documento(JsPDF, titulo, subtitulo) {
  const doc = new JsPDF({unit: 'mm', format: 'letter', compress: true});
  doc.setProperties({title: titulo, subject: subtitulo, author: 'Alcaldía del Municipio Cristóbal Rojas'});
  const y = dibujarHeaderPDF(doc, {titulo, subtitulo, margenExterior: 6}) + 6;
  return {doc, y, ancho: doc.internal.pageSize.getWidth() - 2 * margen};
}

function seccion(doc, titulo, x, y, ancho) {
  doc.setFillColor(235, 241, 248);
  doc.roundedRect(x, y, ancho, 8, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...azul);
  doc.text(titulo, x + 3, y + 5.3);
  return y + 14;
}

function campo(doc, etiqueta, valor, x, y, ancho, tamano = 11) {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...secundario);
  doc.text(etiqueta, x, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(tamano);
  doc.setTextColor(...tinta);
  const lineas = doc.splitTextToSize(String(valor ?? '').trim() || 'Sin dato registrado', ancho);
  const separacion = tamano > 13 ? 7.5 : 4.5;
  doc.text(lineas, x, y + separacion, {lineHeightFactor: 1.23});
  return y + separacion + 2 + lineas.length * tamano * 25.4 / 72 * 1.23;
}

export function crearFichaReinadoPDF(JsPDF, registro, foto = '') {
  const {doc, ancho, y: inicio} = documento(JsPDF, 'Ficha de inscripción', 'Reinado de Carnaval 2027');
  const [nombre, cedula, telefono, , edad, comunidad, representante, cedulaRepresentante, telefonoRepresentante] =
    columnas(registro);
  const nacimientoCivil = new Date(registro.nacimiento).toISOString().slice(0, 10);
  const anchoFoto = 50;
  const anchoCandidata = ancho - anchoFoto - 9;
  const xFoto = margen + ancho - anchoFoto;
  const altoFoto = 63;
  let y = seccion(doc, 'Candidata', margen, inicio, anchoCandidata);
  doc.setFillColor(235, 241, 248);
  doc.roundedRect(xFoto, inicio, anchoFoto, altoFoto, 1.5, 1.5, 'F');
  if (foto) {
    const imagen = doc.getImageProperties(foto);
    const proporcion = Math.min(anchoFoto / imagen.width, altoFoto / imagen.height);
    const w = imagen.width * proporcion;
    const h = imagen.height * proporcion;
    doc.addImage(foto, 'JPEG', xFoto + (anchoFoto - w) / 2, inicio + (altoFoto - h) / 2, w, h);
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...secundario);
    doc.text('Sin foto registrada', xFoto + anchoFoto / 2, inicio + altoFoto / 2, {align: 'center'});
  }
  y = campo(doc, 'Nombre y apellido', nombre, margen, y, anchoCandidata);
  const mitadCandidata = (anchoCandidata - 8) / 2;
  y = Math.max(
    campo(doc, 'Cédula', cedula, margen, y, mitadCandidata),
    campo(doc, 'Teléfono', telefono, margen + mitadCandidata + 8, y, mitadCandidata),
  );
  y = campo(doc, 'Fecha de nacimiento', fecha(nacimientoCivil), margen, y, anchoCandidata);
  y = Math.max(
    campo(doc, 'Edad al inscribirse', edad + ' años', margen, y, mitadCandidata),
    campo(doc, 'Comunidad', comunidad, margen + mitadCandidata + 8, y, mitadCandidata),
  );
  y = Math.max(y, inicio + 68);

  y = seccion(doc, 'Representante', margen, y + 2, ancho);
  y = campo(doc, 'Nombre y apellido', representante, margen, y, ancho);
  const mitad = (ancho - 8) / 2;
  y = Math.max(
    campo(doc, 'Cédula', cedulaRepresentante, margen, y, mitad),
    campo(doc, 'Teléfono', telefonoRepresentante, margen + mitad + 8, y, mitad),
  );
  y = campo(doc, 'Fecha de inscripción', fecha(registro.creado_en, true), margen, y, ancho);

  y = seccion(doc, 'Redes sociales', margen, y + 2, ancho);
  const redes = Object.values(registro.redes ?? {});
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...tinta);
  const perfiles = redes.map(red => red.plataforma + ': ' + red.perfil);
  const pie = doc.internal.pageSize.getHeight() - 23;
  let tamano = 9;
  let lineas = perfiles.map(perfil => doc.splitTextToSize(perfil, ancho));
  const altoRedes = () => lineas.reduce((suma, grupo) => suma + grupo.length * tamano * 25.4 / 72 * 1.24 + 2, 0);
  while (y + altoRedes() > pie && tamano > 7.5) {
    tamano -= .5;
    doc.setFontSize(tamano);
    lineas = perfiles.map(perfil => doc.splitTextToSize(perfil, ancho));
  }
  if (!perfiles.length) doc.text('Sin redes registradas', margen, y);
  for (const grupo of lineas) {
    doc.text(grupo, margen, y, {lineHeightFactor: 1.24});
    y += grupo.length * tamano * 25.4 / 72 * 1.24 + 2;
  }
  dibujarFooterPDF(doc, {margen, distanciaInferior: 13, pagina: 1, total: 1});
  return doc;
}

function indicadores(registros, hoy) {
  return [
    ['Candidatas inscritas', registros.length],
    ['Inscritas hoy', registros.filter(r => diaMunicipal(r.creado_en) === hoy).length],
    ['Comunidades', new Set(registros.map(r => r.comunidad)).size],
  ];
}

export function crearResumenReinadoPDF(JsPDF, {registros, visibles, filtro, abierto, ahora = Date.now()}) {
  const {doc, ancho, y: inicio} = documento(JsPDF, 'Resumen de inscripciones', 'Reinado de Carnaval 2027');
  let y = campo(doc, 'Fecha de consulta (Venezuela)', fecha(ahora, true), margen, inicio, ancho);
  y = campo(doc, 'Estado de las inscripciones', abierto === null ? 'Sin actualizar' : abierto ? 'Abiertas' : 'Cerradas',
    margen, y, ancho);
  const hoy = diaMunicipal(ahora);
  const anchoColumna = (ancho - 16) / 3;
  for (const [titulo, grupo] of [
    ['Totales del dashboard', registros],
    ['Resultados según los filtros', visibles],
  ]) {
    y = seccion(doc, titulo, margen, y + 3, ancho);
    const finales = indicadores(grupo, hoy).map(([etiqueta, total], i) =>
      campo(doc, etiqueta, total, margen + i * (anchoColumna + 8), y, anchoColumna, 17));
    y = Math.max(...finales);
  }
  y = campo(doc, 'Comunidad seleccionada', filtro.comunidad || 'Todas las comunidades', margen, y + 2, ancho);
  campo(doc, 'Filtro de búsqueda', filtro.busqueda ? 'Aplicado en el panel' : 'Sin filtro', margen, y, ancho);
  dibujarFooterPDF(doc, {margen, distanciaInferior: 13, pagina: 1, total: 1});
  return doc;
}
