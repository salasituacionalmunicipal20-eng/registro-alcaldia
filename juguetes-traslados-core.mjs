import { registrarMovimientos } from './juguetes-core.mjs';

export const maximoRenglones = 50;
const claveEnvio = /^-[A-Za-z0-9_-]{19}$/;
const codigoJuguete = /^[A-Z0-9_-]{1,40}$/;
const maximoCantidad = 10000000;
const caracteresTelefono = /^[+0-9() .-]{7,25}$/;
const limpiar = texto => String(texto ?? '').trim();
const cantidadValida = numero => Number.isSafeInteger(numero) && numero >= 0 && numero <= maximoCantidad;
const fechaLocal = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
const fechaVisible = new Intl.DateTimeFormat('es-VE', {
  timeZone: 'America/Caracas', dateStyle: 'short', timeStyle: 'short',
});

export function fechaCaracasParaCampo(fecha = Date.now()) {
  return fechaLocal.format(fecha).replace(' ', 'T');
}

export function mostrarFechaCaracas(fecha) {
  return fechaVisible.format(fecha);
}

function leerFechaCaracas(valor) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor)) return NaN;
  const fecha = Date.parse(valor + ':00-04:00');
  return Number.isFinite(fecha) && fechaCaracasParaCampo(fecha) === valor ? fecha : NaN;
}

function textoCompleto(texto, maximo) {
  return texto.length >= 2 && texto.length <= maximo;
}

function telefonoValido(telefono) {
  return caracteresTelefono.test(telefono) && telefono.replace(/\D/g, '').length >= 7;
}

export function prepararTraslado(campos, renglones, fechaActual = Date.now()) {
  const transporte = {
    chofer: limpiar(campos.chofer),
    documento: limpiar(campos.documento).toUpperCase().replace(/[ .-]/g, ''),
    telefono: limpiar(campos.telefono),
    placa: limpiar(campos.placa).toUpperCase(),
    vehiculo: limpiar(campos.vehiculo),
    dueno: limpiar(campos.dueno),
    telefono_dueno: limpiar(campos.telefono_dueno),
  };
  if (!textoCompleto(transporte.chofer, 120) || !/^[A-Z0-9]{4,20}$/.test(transporte.documento) ||
      !telefonoValido(transporte.telefono) || !/^[A-Z0-9-]{3,15}$/.test(transporte.placa) ||
      !textoCompleto(transporte.vehiculo, 100) || !textoCompleto(transporte.dueno, 120) ||
      !telefonoValido(transporte.telefono_dueno)) {
    return { error: 'Revisa el nombre, documento y teléfono del chofer, la placa, el vehículo y el contacto del propietario.' };
  }

  const salida = leerFechaCaracas(limpiar(campos.salida));
  if (!Number.isSafeInteger(salida) || salida <= 0 || salida > fechaActual + 300000) {
    return { error: 'Indica una fecha y hora de salida válida en horario de Venezuela.' };
  }
  if (!renglones.length || renglones.length > maximoRenglones) {
    return { error: `Agrega entre 1 y ${maximoRenglones} tipos de juguete.` };
  }
  const carga = {};
  const codigos = new Set();
  for (const [indice, item] of renglones.entries()) {
    const codigo = limpiar(item.codigo).toUpperCase();
    const descripcion = limpiar(item.descripcion);
    const cajas = Number(item.cajas);
    const unidades = Number(item.unidades);
    if (!codigoJuguete.test(codigo) || !descripcion || descripcion.length > 150 ||
        !cantidadValida(cajas) || !cantidadValida(unidades) || cajas + unidades === 0) {
      return { error: `Completa el código, la descripción y las cantidades del renglón ${indice + 1}.` };
    }
    if (codigos.has(codigo)) return { error: `El código ${codigo} está repetido. Reúne sus cantidades en un solo renglón.` };
    codigos.add(codigo);
    carga[String(indice).padStart(2, '0')] = { codigo, descripcion, cajas, unidades };
  }
  return { envio: { transporte, salida, carga } };
}

export function totalCarga(carga = {}) {
  return Object.values(carga).reduce((total, item) => ({
    cajas: total.cajas + item.cajas, unidades: total.unidades + item.unidades,
  }), { cajas: 0, unidades: 0 });
}

// Las recepciones ya forman parte del saldo físico. Solo se agrega la carga
// pendiente, directamente del despacho guardado, sin escribir otro movimiento.
export function existenciasConTraslados({ inventario = {}, traslados = {} } = {}) {
  const existencias = new Map(Object.entries(inventario).map(([codigo, item]) => [codigo, {
    codigo, descripcion: item.descripcion, cajas: item.caja || 0, unidades: item.unidad || 0,
    cajasEnTransito: 0, unidadesEnTransito: 0,
  }]));
  for (const envio of Object.values(traslados)) {
    if (envio.recepcion) continue;
    for (const item of Object.values(envio.carga)) {
      const fila = existencias.get(item.codigo) ?? {
        codigo: item.codigo, descripcion: item.descripcion, cajas: 0, unidades: 0,
        cajasEnTransito: 0, unidadesEnTransito: 0,
      };
      fila.cajasEnTransito += item.cajas;
      fila.unidadesEnTransito += item.unidades;
      existencias.set(item.codigo, fila);
    }
  }
  return [...existencias.values()];
}

export function recibirTraslado(estado, id, recibido) {
  const envio = claveEnvio.test(id) && estado?.traslados?.[id];
  if (!envio) return { error: 'El envío no está disponible. Actualiza la lista.' };
  if (envio.recepcion) return { error: 'Este envío ya fue recibido. Las existencias ya fueron actualizadas.' };
  if (!Number.isSafeInteger(recibido.fecha) || recibido.fecha < envio.salida || !recibido.usuario) {
    return { error: 'La hora de recepción debe ser igual o posterior a la salida.' };
  }
  const receptor = limpiar(recibido.receptor);
  if (!textoCompleto(receptor, 120)) return { error: 'Indica el nombre de quien recibe la carga en el PSUV.' };
  const { transporte, carga } = envio;
  const claves = Object.keys(carga);
  const conteo = recibido.carga || {};
  if (Object.keys(conteo).length !== claves.length || claves.some(clave =>
    !cantidadValida(conteo[clave]?.cajas) || !cantidadValida(conteo[clave]?.unidades))) {
    return { error: 'Indica las cantidades recibidas en cada renglón.' };
  }
  const notas = limpiar(recibido.notas);
  const diferencia = claves.some(clave => ['cajas', 'unidades'].some(campo => carga[clave][campo] !== conteo[clave][campo]));
  if (notas.length > 500 || (diferencia && notas.length < 3)) {
    return { error: 'Indica el motivo de la diferencia en Observaciones, hasta 500 caracteres.' };
  }

  const movimientos = claves.flatMap(clave => [['cajas', 'caja'], ['unidades', 'unidad']].flatMap(([campo, presentacion]) => {
    const cantidad = conteo[clave][campo];
    if (!cantidad) return [];
    return [{
      id: `${id}_${clave}_${presentacion}`, tipo: 'recepcion', codigo: carga[clave].codigo,
      descripcion: carga[clave].descripcion, cantidad, presentacion,
      comuna: '', comunidad: '', responsable: transporte.chofer, telefono_responsable: transporte.telefono,
      dueno: transporte.dueno, telefono_dueno: transporte.telefono_dueno, traslado_id: id,
      fecha: new Date(recibido.fecha).toISOString(), usuario: recibido.usuario,
    }];
  }));
  const resultado = registrarMovimientos(estado, movimientos);
  if (resultado.error) return resultado;
  resultado.estado.traslados[id].recepcion = {
    fecha: recibido.fecha, usuario: recibido.usuario, receptor, notas, carga: conteo,
  };
  return resultado;
}
