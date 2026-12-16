import assert from 'node:assert/strict';
import { edadEn, rangoEdad, registrarMovimiento } from '../juguetes-core.mjs';
import { existenciasConTraslados, fechaCaracasParaCampo, prepararTraslado, recibirTraslado } from '../juguetes-traslados-core.mjs';
const hoy = new Date(2026, 9, 27, 12);
assert.equal(edadEn('2013-10-28', hoy), 12);
assert.equal(edadEn('2013-10-27', hoy), 13);
assert.equal(edadEn('2026-10-27', hoy), 0);
assert.equal(edadEn('2026-10-28', hoy), null);
assert.equal(edadEn('2020-02-30', hoy), null);
assert.equal(edadEn('', hoy), null);
for (const [edad,rango] of [[0,'0 a 2'],[2,'0 a 2'],[3,'3 a 6'],[6,'3 a 6'],[7,'7 a 9'],[9,'7 a 9'],[10,'10 a 12'],[12,'10 a 12'],[13,'']]) assert.equal(rangoEdad(edad),rango);
const base = {id:'m1',tipo:'recepcion',codigo:'MUNECA-1',descripcion:'Muñeca',cantidad:2,presentacion:'caja',responsable:'Responsable',telefono_responsable:'123',dueno:'Dueño',telefono_dueno:'456',fecha:'2026-10-27T00:00:00Z',usuario:'operador',comuna:'',comunidad:''};
const inicial = {};
const recibida = registrarMovimiento(inicial, base).estado;
assert.equal(recibida.inventario['MUNECA-1'].caja,2);
assert.deepEqual(inicial,{});
const salida = {...base,id:'m2',tipo:'salida',cantidad:1,comuna:'Comuna A',comunidad:'La Chivera'};
const despues = registrarMovimiento(recibida,salida).estado;
assert.equal(despues.inventario['MUNECA-1'].caja,1);
assert.equal(despues.movimientos.m2.comunidad,'La Chivera');
assert.match(registrarMovimiento(despues,{...salida,id:'m3',cantidad:2}).error,/existencia/);
assert.match(registrarMovimiento(despues,{...salida,id:'m3',presentacion:'unidad'}).error,/existencia/);
assert.match(registrarMovimiento(despues,{...salida,id:'m3',comunidad:''}).error,/campos/);
assert.match(registrarMovimiento(despues,{...base,id:'m3',descripcion:'Balón'}).error,/código/);
assert.match(registrarMovimiento(despues,{...base,id:'m2'}).error,/registrado/);
console.log('Juguetes: edades, saldos y movimientos verificados.');

const fecha = Date.parse('2026-12-16T16:15:00Z');
const datosCamion = {
  chofer: 'Chofer de ensayo', documento: 'V-12345678', telefono: '04120000000', placa: 'AB123CD',
  vehiculo: 'Camión de ensayo', dueno: 'Propietario de ensayo', telefono_dueno: '04120000001',
  salida: '2026-12-16T11:00',
};
const lista = [{ codigo: 'MUNECA-1', descripcion: 'Muñeca', cajas: '4', unidades: '2' },
  { codigo: 'PELOTA-1', descripcion: 'Pelota', cajas: '1', unidades: '5' }];
assert.equal(fechaCaracasParaCampo(fecha), '2026-12-16T12:15');
assert.match(prepararTraslado({ ...datosCamion, salida: '2026-02-30T11:00' }, lista, fecha).error, /hora/);
assert.match(prepararTraslado(datosCamion, [lista[0], lista[0]], fecha).error, /repetido/);
const { envio } = prepararTraslado(datosCamion, lista, fecha);
assert.equal(envio.salida, Date.parse('2026-12-16T15:00:00Z'));
const id = '-0123456789ABCDEFGHI';
const enTransito = { ...despues, traslados: { [id]: envio } };
const existenciaDe = (estado, codigo) => existenciasConTraslados(estado).find(item => item.codigo === codigo);
assert.deepEqual(existenciaDe(enTransito, 'PELOTA-1'), {
  codigo: 'PELOTA-1', descripcion: 'Pelota', cajas: 0, unidades: 0, cajasEnTransito: 1, unidadesEnTransito: 5,
});
assert.equal(existenciaDe(enTransito, 'MUNECA-1').cajasEnTransito, Number(lista[0].cajas));
assert.equal(existenciaDe(enTransito, 'MUNECA-1').cajas, 1);
const otroEnvio = '-0123456789ABCDEFGHJ';
assert.equal(existenciaDe({ ...enTransito, traslados: { [id]: envio, [otroEnvio]: envio } }, 'PELOTA-1').unidadesEnTransito, 10);
const confirmado = { fecha, usuario: 'gestor', receptor: 'Receptor de ensayo', notas: '',
  carga: { '00': { cajas: 4, unidades: 2 }, '01': { cajas: 0, unidades: 5 } } };
assert.match(recibirTraslado(enTransito, id, confirmado).error, /diferencia/);
assert.match(recibirTraslado(enTransito, id, { ...confirmado, fecha: envio.salida - 1 }).error, /posterior/);
const salidaRecibida = recibirTraslado(enTransito, id, { ...confirmado, notas: 'Faltó una caja.' }).estado;
assert.equal(enTransito.inventario['MUNECA-1'].caja, 1);
assert.equal(salidaRecibida.inventario['MUNECA-1'].caja, 5);
assert.equal(salidaRecibida.inventario['PELOTA-1'].unidad, 5);
assert.equal(salidaRecibida.inventario['PELOTA-1'].caja, 0);
assert.deepEqual(existenciaDe(salidaRecibida, 'PELOTA-1'), {
  codigo: 'PELOTA-1', descripcion: 'Pelota', cajas: 0, unidades: 5, cajasEnTransito: 0, unidadesEnTransito: 0,
});
assert.equal(existenciaDe(salidaRecibida, 'MUNECA-1').cajasEnTransito, 0);
assert.equal(salidaRecibida.traslados[id].recepcion.receptor, 'Receptor de ensayo');
assert.equal(Object.values(salidaRecibida.movimientos).filter(m => m.traslado_id === id).length, 3);
assert.match(recibirTraslado(salidaRecibida, id, confirmado).error, /ya fue recibido/);
const conflictivo = structuredClone(enTransito);
conflictivo.inventario['PELOTA-1'] = { descripcion: 'Otro juguete', caja: 0, unidad: 0 };
assert.match(recibirTraslado(conflictivo, id, { ...confirmado, notas: 'Faltó una caja.' }).error, /código/);
assert.equal(conflictivo.inventario['MUNECA-1'].caja, 1);
assert.equal(conflictivo.traslados[id].recepcion, undefined);
console.log('Traslados: horario de Venezuela, verificación de cantidades, recepción atómica y duplicados verificados.');
