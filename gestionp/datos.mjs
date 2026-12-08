export const NODO = 'gestionp';
export const MUNICIPIOS = {
  Miranda: ['Acevedo','Andrés Bello','Baruta','Brión','Buroz','Carrizal','Chacao','Cristóbal Rojas','El Hatillo','Guaicaipuro','Independencia','Lander','Los Salias','Páez','Paz Castillo','Pedro Gual','Plaza','Simón Bolívar','Sucre','Urdaneta','Zamora'],
  'Distrito Capital': ['Libertador']
};
export const ESTADOS = {planificada:'Planificada', reprogramada:'Reprogramada', suspendida:'Suspendida',
  ejecutada:'Ejecutada', no_ejecutada:'No ejecutada'};
export const ROLES = {admin:'Administrador', secretario:'Secretaría', consulta:'Solo agenda'};
export const claveCorreo = correo => correo.toLowerCase().replace(/[%.$#\[\]\/]/g, caracter =>
  '%'+caracter.charCodeAt(0).toString(16).toUpperCase());
const fechaHora = new Intl.DateTimeFormat('es-VE',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Caracas'});
const hoyCaracas = new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Caracas'});
export const horaCarga = ms => Number.isFinite(ms) ? fechaHora.format(ms) : 'Pendiente de confirmación';
export const hoy = (fecha=Date.now()) => hoyCaracas.format(fecha);
export const responsable = a => a.secretaria+' · '+a.unidad;
export const estado = a => a.reportado ? 'Reportada' : ESTADOS[a.estado];
export const puedeEditar = (rol, uid, a) => rol === 'admin' || (rol === 'secretario' && (!a || a.creado_por === uid));
export const puedeEnviarAgenda = rol => rol==='admin'||rol==='secretario';
export const normalizar = texto => String(texto).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('es');

export function ordenarAgenda(agenda) {
  return Object.entries(agenda).map(([id,a])=>({...a,id})).sort((a,b)=>
    (a.fecha+a.hora).localeCompare(b.fecha+b.hora)||a.actividad.localeCompare(b.actividad,'es'));
}

export function filtrarAgenda(actividades,{desde,hasta,estado:filtro,buscar}) {
  const q=normalizar(buscar.trim());
  return actividades.filter(a=>(!desde||a.fecha>=desde)&&(!hasta||a.fecha<=hasta)&&
    (!filtro||(a.reportado?'reportada':a.estado)===filtro)&&
    (!q||normalizar([a.actividad,a.dependencia,a.municipio,responsable(a)].join(' ')).includes(q)));
}

// Cada envío consulta dos recursos de Firebase por reporte, además de permisos y correo.
export const MAX_REPORTES_CORREO=22;
export const nombrePdfReportes=(fecha=Date.now())=>'reportes-municipales-'+hoy(fecha)+'.pdf';

export function filtrarReportes(actividades,filtros,rol,miembro) {
  return filtrarAgenda(actividades,filtros).filter(a=>a.reportado&&puedeEditar(rol,miembro,a)&&
    (!filtros.municipio||a.municipio===filtros.municipio)&&
    (!filtros.responsable||responsable(a)===filtros.responsable));
}

function horario(fecha,hora) {
  const valor = Date.parse(fecha+'T00:00:00Z');
  if(!/^20\d{2}-\d{2}-\d{2}$/.test(fecha)||!Number.isFinite(valor)||new Date(valor).toISOString().slice(0,10)!==fecha)
    throw new Error('Selecciona una fecha válida.');
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new Error('Selecciona una hora válida.');
  return {fecha,hora};
}

function requerido(texto,maximo,mensaje) {
  const valor = String(texto||'').trim();
  if(!valor||valor.length>maximo) throw new Error(mensaje);
  return valor;
}

export function nuevaActividad(f,uid,marca) {
  if(!Object.hasOwn(MUNICIPIOS,f.entidad)||!MUNICIPIOS[f.entidad].includes(f.municipio))
    throw new Error('Selecciona un municipio del catálogo.');
  return {
    ...horario(f.fecha,f.hora), fecha_original:f.fecha,hora_original:f.hora,
    entidad:f.entidad,municipio:f.municipio,dependencia:requerido(f.dependencia,160,'Escribe la comuna o dependencia.'),
    actividad:requerido(f.actividad,180,'Escribe el nombre de la actividad.'),
    secretaria:requerido(f.secretaria,160,'Escribe la secretaría responsable.'),
    unidad:requerido(f.unidad,160,'Escribe la dirección o coordinación responsable.'),
    requerimientos:requerido(f.requerimientos,1500,'Escribe los requerimientos. Indica «Ninguno» si corresponde.'),
    tipo:f.tipo==='adicional'?'adicional':'planificada',estado:'planificada',reportado:false,
    creado_por:uid,creado_en:marca,actualizado_en:marca,revision:1
  };
}

export function cambiarEstado(a, f, marca) {
  if(a.reportado || !['reprogramada','suspendida','ejecutada','no_ejecutada'].includes(f.estado))
    throw new Error('Selecciona un estado disponible para esta actividad.');
  const fechaHora = f.estado==='reprogramada' ? horario(f.fecha,f.hora) : {fecha:a.fecha,hora:a.hora};
  if(f.estado==='reprogramada' && fechaHora.fecha===a.fecha && fechaHora.hora===a.hora)
    throw new Error('Selecciona una fecha u hora distinta.');
  return {...a,...fechaHora,estado:f.estado,actualizado_en:marca,revision:a.revision+1};
}

export function nuevoReporte(f, fotos, uid, marca) {
  const participantes=Number(f.participantes), cantidad=Number(f.cantidad);
  if(f.participantes===''||!Number.isSafeInteger(participantes)||participantes<0||participantes>1000000)
    throw new Error('Indica un número válido de participantes.');
  if(f.cantidad===''||!Number.isSafeInteger(cantidad)||cantidad<0||cantidad>50)
    throw new Error('Indica entre 0 y 50 acuerdos o acciones.');
  const lineas=String(f.acuerdos||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const acuerdos=lineas.join('\n');
  if(lineas.length!==cantidad||acuerdos.length>4500)
    throw new Error('Escribe un acuerdo o acción por línea. La cantidad debe coincidir.');
  if(fotos.length!==4||fotos.some(f=>!f?.datos)) throw new Error('Adjunta cuatro fotos válidas.');
  return {participantes,cantidad,acuerdos,por:uid,creado_en:marca};
}

const protegerCsv = v => {
  const s=String(v??'');
  return '"'+(/^[=+@\-\r\n\t]/.test(s) ? "'"+s : s).replaceAll('"','""')+'"';
};
export const COLUMNAS_AGENDA=['Fecha','Hora','Actividad','Responsable','Ejecución'];
export const filaAgenda=a=>[a.fecha,a.hora,a.actividad,responsable(a),estado(a)];
export const aCsv = agenda => '\ufeff'+[COLUMNAS_AGENDA,...agenda.map(filaAgenda)]
  .map(f=>f.map(protegerCsv).join(';')).join('\r\n');

export function datosCorreoReporte(a,r) {
  return [
    ['Fecha y hora',`${a.fecha} · ${a.hora} (hora de Venezuela)`],
    ['Comuna o dependencia',a.dependencia],['Municipio',`${a.municipio}, ${a.entidad}`],
    ['Responsable',responsable(a)],['Requerimientos',a.requerimientos],['Ejecución',estado(a)],
    ['Participación total',r.participantes],['Cantidad de acuerdos o acciones',r.cantidad],
    ['Acuerdos o acciones',r.acuerdos||'Ninguno']
  ];
}

// Los clientes que tienen guardada la versión anterior aún importan este nombre.
export function correoReporte(a,r,enlace) {
  const asunto='Reporte de actividad municipal · '+a.actividad;
  const mensaje=[
    a.actividad,
    'Actividad programada · '+a.fecha+' a las '+a.hora+' (hora de Venezuela)',
    'Lugar · '+a.municipio+', '+a.entidad+' · '+a.dependencia,
    'Responsables · '+responsable(a),
    'Participación total · '+r.participantes,
    'Acuerdos o acciones · '+r.cantidad,
    r.acuerdos,
    'Reporte con evidencias fotográficas · '+enlace
  ].filter(Boolean).join('\n');
  return 'mailto:?subject='+encodeURIComponent(asunto)+'&body='+encodeURIComponent(mensaje);
}
