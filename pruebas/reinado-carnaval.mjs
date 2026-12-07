import assert from 'node:assert/strict';
import {aCsv, calcularEdad, diaMunicipal, filtrar, nacimientoValido, prepararInscripcion} from '../reinado-carnaval-datos.mjs';

const antes = Date.parse('2026-12-07T03:59:59Z');
const despues = Date.parse('2026-12-07T04:00:00Z');
const fecha = '2009-12-07';
const nacimiento = nacimientoValido(fecha, despues);
assert.equal(diaMunicipal(antes), '2026-12-06');
assert.equal(diaMunicipal(despues), '2026-12-07');
assert.equal(calcularEdad(nacimiento, antes), 16);
assert.equal(calcularEdad(nacimiento, despues), 17);
assert.equal(nacimientoValido('2026-02-30', despues), null);
assert.equal(nacimientoValido('2028-01-01', despues), null);
assert.notEqual(nacimientoValido('2000-02-29', despues), null);

const catalogo = { comunidad_prueba: {nombre: 'Comunidad de prueba', comuna: 'Sector de prueba'} };
const campos = {
  nombre: ' María  Álvarez ', cedula: '99999101', telefono: '(0412) 000 0001',
  fecha, comunidad: 'comunidad_prueba', representante_nombre: 'José Álvarez',
  representante_cedula: '99999102', representante_telefono: '+58 (414) 000 0002'
};
const registro = {...prepararInscripcion(campos, catalogo, despues), creado_en: despues};
assert.equal(registro.candidata.nombre, 'María Álvarez');
assert.equal(registro.candidata.cedula, campos.cedula);
assert.equal(registro.representante.telefono, '+584140000002');
assert.equal(registro.comunidad_nombre, catalogo.comunidad_prueba.nombre);
assert(!Object.hasOwn(registro, 'edad'));
assert.throws(() => prepararInscripcion({...campos, comunidad: 'otro'}, catalogo, despues), /catálogo/);
assert.throws(() => prepararInscripcion({...campos, comunidad: '__proto__'}, catalogo, despues), /catálogo/);
assert.throws(() => prepararInscripcion({...campos, representante_nombre: ''}, catalogo, despues), /representante/);
assert.throws(() => prepararInscripcion({...campos, telefono: 'abcd'}, catalogo, despues), /teléfono/);
assert.equal(filtrar([registro], 'alvarez', 'comunidad_prueba').length, 1);
assert.equal(filtrar([registro], '', 'otro').length, 0);
assert.match(aCsv([registro]), /Edad al inscribirse/);
assert.match(aCsv([registro]), /"17";"Comunidad de prueba"/);
assert(aCsv([registro]).includes('\"\'+584140000002\"'));
console.log('Edad de Caracas, catálogo, datos obligatorios, búsqueda y exportación verificados.');
