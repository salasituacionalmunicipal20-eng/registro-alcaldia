import { mostrarFechaCaracas, totalCarga } from './juguetes-traslados-core.mjs';

const $ = id => document.getElementById(id);
const escapar = valor => String(valor ?? '').replace(/[&<>"']/g, caracter =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[caracter]);
const folio = id => id.slice(-8);
const cantidades = ({ cajas, unidades }) => `${cajas} cajas · ${unidades} unidades sueltas`;

export function gestionarTraslados(guardar) {
  const listado = $('lista-traslados');
  const dialogo = $('dialogo-recepcion');
  const formulario = $('form-recepcion');
  const boton = formulario.querySelector('[type=submit]');
  let envios = {};
  let seleccionado;

  function render(actual) {
    const abiertos = new Set([...listado.querySelectorAll('details[open]')].map(detalle => detalle.dataset.envio));
    envios = actual;
    listado.innerHTML = Object.entries(envios).sort((a, b) => b[1].salida - a[1].salida).map(([id, envio]) => {
      const { transporte: t, recepcion, carga } = envio;
      const filas = Object.entries(carga).map(([clave, item]) => {
        const recibido = recepcion?.carga?.[clave];
        return `<tr><td>${escapar(item.codigo)}<small>${escapar(item.descripcion)}</small></td>
          <td>${escapar(cantidades(item))}</td><td>${recibido ? escapar(cantidades(recibido)) : 'Pendiente'}</td></tr>`;
      });
      return `<details class="traslado" data-envio="${escapar(id)}" ${abiertos.has(id) ? 'open' : ''}>
        <summary><span class="estado-traslado" data-recibido="${Boolean(recepcion)}">${recepcion ? 'Recibido en PSUV' : 'En tránsito'}</span>
          · ${escapar(folio(id))} · Placa ${escapar(t.placa)} · ${escapar(cantidades(totalCarga(carga)))}</summary>
        <p><strong>Salida de Los Teques</strong> · ${escapar(mostrarFechaCaracas(envio.salida))}</p>
        <p><strong>Chofer</strong> · ${escapar(t.chofer)} · Documento ${escapar(t.documento)} · ${escapar(t.telefono)}</p>
        <p><strong>Camión</strong> · ${escapar(t.vehiculo)} · Placa ${escapar(t.placa)}</p>
        <p><strong>Propietario</strong> · ${escapar(t.dueno)} · ${escapar(t.telefono_dueno)}</p>
        <div class="tabla-contenedor tabla-traslado"><table>
          <thead><tr><th scope="col">Juguete</th><th scope="col">Enviado</th><th scope="col">Recibido</th></tr></thead>
          <tbody>${filas.join('')}</tbody>
        </table></div>
        ${recepcion
          ? `<p><strong>Recepción en PSUV</strong> · ${escapar(mostrarFechaCaracas(recepcion.fecha))} · ${escapar(recepcion.receptor)} · ${escapar(cantidades(totalCarga(recepcion.carga)))}</p>
             ${recepcion.notas ? `<p><strong>Observaciones</strong> · ${escapar(recepcion.notas)}</p>` : ''}`
          : `<div class="acciones-traslado"><button class="principal" type="button" data-recibir="${escapar(id)}">Marcar recibido en el PSUV</button></div>`}
      </details>`;
    }).join('') || '<p class="nota">Todavía no hay despachos registrados.</p>';
  }

  listado.addEventListener('click', evento => {
    const accion = evento.target.closest('[data-recibir]');
    const id = accion?.dataset.recibir;
    const envio = envios[id];
    if (!envio || envio.recepcion) return;
    seleccionado = id;
    formulario.reset();
    $('resumen-recepcion').textContent = `Envío ${folio(id)} · Placa ${envio.transporte.placa}`;
    $('error-recepcion').textContent = '';
    $('conteo-recepcion').innerHTML = Object.entries(envio.carga).map(([clave, item]) => `
      <fieldset class="renglon-traslado" data-recibido-item="${escapar(clave)}">
        <legend>${escapar(item.codigo)} · ${escapar(item.descripcion)}</legend>
        <p class="nota">Enviado · ${escapar(cantidades(item))}</p>
        <div class="campos recepcion-linea">
          <label>Cajas recibidas<input type="number" name="cajas-${escapar(clave)}" min="0" max="10000000" step="1" required value="${escapar(item.cajas)}"></label>
          <label>Unidades sueltas recibidas<input type="number" name="unidades-${escapar(clave)}" min="0" max="10000000" step="1" required value="${escapar(item.unidades)}"></label>
        </div>
      </fieldset>`).join('');
    dialogo.showModal();
    formulario.elements.receptor.focus();
  });

  $('cerrar-recepcion').addEventListener('click', () => { if (!boton.disabled) dialogo.close(); });
  dialogo.addEventListener('cancel', evento => { if (boton.disabled) evento.preventDefault(); });
  formulario.addEventListener('submit', async evento => {
    evento.preventDefault();
    if (boton.disabled || !seleccionado) return;
    const id = seleccionado;
    const carga = Object.fromEntries([...formulario.querySelectorAll('[data-recibido-item]')].map(fila => {
      const clave = fila.dataset.recibidoItem;
      return [clave, {
        cajas: Number(formulario.elements['cajas-' + clave].value),
        unidades: Number(formulario.elements['unidades-' + clave].value),
      }];
    }));
    boton.disabled = true;
    boton.textContent = 'Registrando…';
    $('error-recepcion').textContent = '';
    try {
      await guardar(id, {
        carga, fecha: Date.now(), receptor: formulario.elements.receptor.value, notas: formulario.elements.notas.value,
      });
      dialogo.close();
      $('mensaje-traslados').textContent = `Se recibió el envío ${folio(id)} en el PSUV. Existencias actualizadas.`;
      [...listado.querySelectorAll('details')].find(detalle => detalle.dataset.envio === id)?.querySelector('summary').focus();
    } catch (error) {
      $('error-recepcion').textContent = error.message;
    } finally {
      boton.disabled = false;
      boton.textContent = 'Confirmar recepción';
    }
  });
  return { render };
}
