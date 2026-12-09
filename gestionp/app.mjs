import {auth,db,ref,get,set,update,push,onValue,serverTimestamp,administrador} from '../formularios-firebase.js';
import {initializeApp,deleteApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut,
  createUserWithEmailAndPassword,deleteUser,inMemoryPersistence,setPersistence,sendEmailVerification} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {prepararFoto} from '../reinado-carnaval-foto.mjs';
import {urlFoto} from '../reinado-carnaval-datos.mjs';
import {NODO,MUNICIPIOS,ESTADOS,ROLES,horaCarga,hoy,responsable,estado,puedeEditar,puedeEnviarAgenda,nuevaActividad,
  cambiarEstado,nuevoReporte,aCsv,claveCorreo,ordenarAgenda,filtrarAgenda,filtrarReportes,normalizar,
  MAX_REPORTES_CORREO,nombrePdfReportes} from './datos.mjs?v=6';

const $ = id=>document.getElementById(id);
const nodo = ruta=>ref(db,NODO+(ruta?'/'+ruta:''));
const leer = async ruta=>(await get(nodo(ruta))).val();
const campos = f=>Object.fromEntries(new FormData(f));
const actividadForm = $('form-actividad');
const reporteForm = $('form-reporte');
const correoReporteForm = $('form-correo-reporte');
const correoAgendaForm = $('form-correo-agenda');
const correoConsolidadoForm = $('form-correo-consolidado');
const estadoForm = $('form-estado');
const usuariosForm = $('form-usuario');
const eliminarUsuarioForm = $('form-eliminar-usuario');
const restablecerUsuarioForm = $('form-restablecer-usuario');
const opciones = (select, valores) => select.replaceChildren(...valores.map(([v,t])=>new Option(t,v)));
let persona, miembro, rol, agenda={}, usuarios={}, dejarAgenda, dejarUsuarios, dejarPerfil, dejarVinculo, ui=0, detalle=0, cargada=false, seleccion;
let usuarioEditado, usuarioParaEliminar, usuarioParaRestablecer;
let reporteParaCorreo, filtrosParaCorreo, sesionDescargaAgenda;
let consolidadoParaCorreo, sesionDescargaReportes;
const fotos = Array(4).fill(null);
const trabajos = new Set();
const formatoNumero = new Intl.NumberFormat('es-VE');
let modoAlta = 'planificada';

function aviso(t='',error=false) {
  $('mensaje').hidden=!t;
  $('mensaje').textContent=t;
  $('mensaje').dataset.error=String(error);
}

function errorFormulario(form,t='') {
  const bloque=form.querySelector('.error');
  bloque.hidden=!t;
  bloque.textContent=t;
}

function textoError(e) {
  if(e.code==='auth/email-already-in-use') return 'Ese correo ya tiene una cuenta. Usa la cuenta existente o solicita su vinculación.';
  if(e.code==='auth/too-many-requests') return 'Se alcanzó el límite de intentos. Espera y vuelve a probar.';
  if(e.code?.startsWith('auth/')) return 'No se pudo completar el acceso. Revisa el correo y la contraseña.';
  if(/permission.denied/i.test(e.code||'')) return 'La operación no está disponible para tu rol o la actividad cambió. Actualiza y vuelve a probar.';
  return e.message || 'No se pudo completar la operación.';
}

function dialogo(id) {
  const d=$(id);
  d.querySelector('form .error')?.setAttribute('hidden','');
  if(!d.open)d.showModal();
  d.scrollTop=0;
}

function vista(nombre, enfocar = false) {
  if(nombre==='usuarios'&&rol!=='admin'||nombre==='reportes'&&rol==='consulta') return;
  for(const b of document.querySelectorAll('[data-vista]')){
    const activa=b.dataset.vista===nombre;
    $('vista-'+b.dataset.vista).hidden=!activa;
    if(activa)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  }
  if(enfocar)$('vista-'+nombre).querySelector('h1')?.focus();
}

function boton(t,accion) {
  const b=document.createElement('button');
  b.type='button';b.className='secundario';b.textContent=t;b.addEventListener('click',accion);
  return b;
}

function par(dl,t,v) {
  const dt=document.createElement('dt'), dd=document.createElement('dd');
  dt.textContent=t;dd.textContent=v;
  dl.append(dt,dd);
}

function ficha(dl,a) {
  dl.replaceChildren();
  for(const [t,v] of [
    ['Actividad',a.actividad],['Fecha y hora',a.fecha+' · '+a.hora],
    ['Fecha y hora de carga',horaCarga(a.creado_en)],['Municipio',a.municipio+', '+a.entidad],
    ['Comuna o dependencia',a.dependencia],['Responsables',responsable(a)],['Requerimientos',a.requerimientos],
    ['Tipo',a.tipo==='adicional'?'Adicional':'Planificada'],['Ejecución',estado(a)]
  ]) par(dl,t,v);
}

function filtrosAgenda() {
  return {buscar:$('buscar').value.trim(),desde:$('desde').value,hasta:$('hasta').value,estado:$('filtro').value};
}

function filtradas(actividades=ordenarAgenda(agenda),filtros=filtrosAgenda()) {
  return filtrarAgenda(actividades,filtros);
}

function tarjeta(a) {
  const articulo=document.createElement('article');
  articulo.className='actividad';
  const horario=document.createElement('div'), tiempo=document.createElement('time'), marca=document.createElement('span');
  tiempo.dateTime=a.fecha+'T'+a.hora;
  tiempo.textContent=a.fecha+' · '+a.hora;
  marca.className='etiqueta';marca.dataset.estado=a.reportado?'reportada':a.estado;marca.textContent=estado(a);
  horario.append(tiempo,document.createElement('br'),marca);
  const info=document.createElement('div'), nombre=document.createElement('h3'), detalle=document.createElement('p');
  nombre.textContent=a.actividad;
  detalle.textContent=[a.municipio,responsable(a),a.tipo==='adicional'?'Actividad adicional':''].filter(Boolean).join(' · ');
  info.append(nombre,detalle);
  const acciones=document.createElement('div');
  acciones.className='acciones';
  acciones.append(boton('Ver actividad',()=>verActividad(a.id)));
  if(puedeEditar(rol,miembro,a)) {
    if(a.reportado) acciones.append(boton('Ver reporte',()=>verActividad(a.id,true)));
    else {
      acciones.append(boton('Actualizar estado',()=>abrirEstado(a)));
      if(!['suspendida','no_ejecutada'].includes(a.estado))
        acciones.append(boton('Cargar reporte',()=>abrirReporte(a)));
    }
  }
  articulo.append(horario,info,acciones);
  return articulo;
}

function pintar() {
  if(!cargada||!persona)return;
  const actividades=ordenarAgenda(agenda);
  const filtros=filtrosAgenda();
  const visibles=filtradas(actividades,filtros);
  $('total-agenda').textContent=formatoNumero.format(actividades.length);
  $('total-pendientes').textContent=formatoNumero.format(actividades.filter(a=>['planificada','reprogramada'].includes(a.estado)).length);
  $('total-ejecutadas').textContent=formatoNumero.format(actividades.filter(a=>a.estado==='ejecutada').length);
  $('total-reportadas').textContent=formatoNumero.format(actividades.filter(a=>a.reportado).length);
  $('agenda').replaceChildren(...visibles.map(tarjeta));
  $('agenda-resumen').hidden=false;
  $('agenda-resumen').textContent=formatoNumero.format(visibles.length)+(visibles.length===1?' actividad':' actividades');
  $('vacio-agenda').hidden=!!visibles.length;
  $('texto-vacio-agenda').textContent=actividades.length?'No hay coincidencias con estos filtros':'Todavía no hay actividades en la agenda';
  $('limpiar-filtros').hidden=!Object.values(filtros).some(Boolean);
  $('exportar').disabled=!visibles.length;
  $('exportar-pdf').disabled=!visibles.length||sesionDescargaAgenda===ui;
  $('enviar-agenda').disabled=!visibles.length||!puedeEnviarAgenda(rol);
  pintarReportes(actividades,true);
}

function filtrosReportes() {
  return {buscar:$('buscar-reporte').value.trim(),desde:$('reportes-desde').value,hasta:$('reportes-hasta').value,
    municipio:$('reportes-municipio').value,responsable:$('reportes-responsable').value,estado:''};
}

function pintarReportes(actividades=ordenarAgenda(agenda),actualizarOpciones=false) {
  if(!cargada||rol==='consulta')return;
  const permitidos=filtrarReportes(actividades,{buscar:''},rol,miembro);
  if(actualizarOpciones){
    const select=$('reportes-responsable'),actual=select.value;
    const valores=[...new Set([...permitidos.map(responsable),actual].filter(Boolean))]
      .sort((a,b)=>a.localeCompare(b,'es'));
    opciones(select,[['','Todos los responsables'],...valores.map(v=>[v,v])]);
    select.value=actual;
  }
  const filtros=filtrosReportes();
  const reportes=filtrarReportes(actividades,filtros,rol,miembro);
  $('reportes-resumen').textContent=formatoNumero.format(reportes.length)+(reportes.length===1?' reporte':' reportes');
  $('limpiar-filtros-reportes').hidden=!Object.values(filtros).some(Boolean);
  $('descargar-consolidado').disabled=!reportes.length||sesionDescargaReportes===ui;
  $('enviar-consolidado').disabled=!reportes.length;
  $('limite-reportes').textContent=reportes.length>MAX_REPORTES_CORREO
    ?'El PDF completo se enviará mediante un enlace temporal.':'';
  $('vacio-reportes').hidden=!!reportes.length;
  $('texto-vacio-reportes').textContent=permitidos.length
    ?'No hay reportes que coincidan con estos filtros.':'Todavía no hay actividades reportadas.';
  $('reportes').replaceChildren(...reportes.map(tarjeta));
}

function pintarUsuarios() {
  const termino=normalizar($('buscar-usuario').value.trim());
  const lista=Object.entries(usuarios).filter(([,u])=>normalizar(u.nombre+' '+u.correo).includes(termino))
    .sort(([,a],[,b])=>a.nombre.localeCompare(b.nombre,'es'));
  $('resumen-usuarios').textContent=lista.length
    ? formatoNumero.format(lista.length)+(lista.length===1?' usuario':' usuarios')
    : termino?'No hay coincidencias':'No hay usuarios registrados';
  $('usuarios').replaceChildren(...lista.map(([id,u])=>{
    const fila=document.createElement('article'), info=document.createElement('div'), nombre=document.createElement('h3'), correo=document.createElement('p');
    fila.className='actividad registro-usuario';nombre.textContent=u.nombre;correo.textContent=u.correo;
    info.append(nombre,correo);
    const etiqueta=document.createElement('span');
    etiqueta.className='etiqueta';etiqueta.textContent=ROLES[u.rol];
    const acciones=document.createElement('div');acciones.className='acciones';
    acciones.append(boton('Ver perfil',()=>{
      const ficha=$('datos-usuario');ficha.replaceChildren();
      for(const [campo,valor] of [['Nombre',u.nombre],['Correo de acceso',u.correo],['Rol',ROLES[u.rol]]])par(ficha,campo,valor);
      dialogo('ficha-usuario');
    }),boton('Editar',()=>abrirUsuario(id)),boton('Restablecer contraseña',()=>{
      usuarioParaRestablecer={id,revision:u.revision??0};
      const destino=$('destino-restablecer-usuario');destino.replaceChildren();
      par(destino,'Nombre',u.nombre);
      par(destino,'Correo de acceso',u.correo);
      dialogo('restablecer-usuario');
    }));
    if(id!==miembro){
      const eliminar=boton('Eliminar',()=>{
        usuarioParaEliminar={id,revision:u.revision??0};
        $('aviso-eliminar-usuario').textContent='¿Eliminar el acceso de '+u.nombre+' a Gestión Municipal?';
        dialogo('eliminar-usuario');
      });
      eliminar.classList.add('danger-link');acciones.append(eliminar);
    }
    fila.append(info,etiqueta,acciones);
    return fila;
  }));
}

function abrirUsuario(id) {
  usuariosForm.reset();
  const u=usuarios[id];
  usuarioEditado=u?{id,revision:u.revision??0}:null;
  $('usuario-titulo').textContent=u?'Editar usuario':'Crear usuario';
  $('guardar-usuario').textContent=u?'Guardar cambios':'Crear usuario';
  $('ayuda-usuario').textContent=id&&id===miembro?'Puedes editar tu nombre.':u
    ?'Si cambias el correo, la persona deberá iniciar sesión con la nueva dirección verificada.'
    :'Enviaremos un enlace al correo indicado para que la persona establezca su contraseña.';
  usuariosForm.elements.correo.readOnly=!!u&&id===miembro;
  usuariosForm.elements.rol.disabled=!!u&&id===miembro;
  if(u)for(const k of ['nombre','correo','rol'])usuariosForm.elements[k].value=u[k];
  dialogo('editor-usuario');
}

function usuarioVigente(objetivo) {
  if(rol!=='admin')throw new Error('Solo los administradores pueden gestionar usuarios.');
  const u=usuarios[objetivo.id];
  if(!u||(u.revision??0)!==objetivo.revision)throw new Error('El usuario cambió. Cierra este formulario y vuelve a abrirlo.');
  return u;
}

async function provisionarCorreo(correo,guardarAcceso) {
  const secundaria=initializeApp(auth.app.options,'gestionp-alta');
  let user;
  try{
    const alta=getAuth(secundaria);
    await setPersistence(alta,inMemoryPersistence);
    try{
      ({user}=await createUserWithEmailAndPassword(alta,correo,crypto.randomUUID()+crypto.randomUUID()));
    }catch(error){
      if(error.code!=='auth/email-already-in-use')throw error;
    }
    return await guardarAcceso(user);
  }catch(error){
    if(user&&/permission.denied/i.test(error.code||'')){
      const acceso=await leer('correos/'+claveCorreo(correo)).catch(()=>true);
      if(!acceso)await deleteUser(user).catch(()=>{});
    }
    throw error;
  }finally{await deleteApp(secundaria);}
}

async function verActividad(id,conReporte=false) {
  const a=agenda[id];
  if(!a)return;
  const token=++detalle;
  $('ver-titulo').textContent=conReporte?'Reporte de actividad':'Actividad';
  ficha($('ver-datos'),a);
  $('ver-fotos').replaceChildren();
  const verFotos=$('ver-fotos-boton');
  verFotos.hidden=true;
  verFotos.disabled=false;
  verFotos.onclick=null;
  const pdf=$('descargar-reporte');
  pdf.hidden=true;
  pdf.disabled=false;
  $('enviar-correo').hidden=true;
  $('ver-estado').textContent=conReporte?'Cargando reporte…':'';
  dialogo('ver');
  if(!conReporte)return;
  try{
    const r=await leer('reportes/'+id);
    if(token!==detalle||!$('ver').open)return;
    if(!r)throw new Error('El reporte no está disponible.');
    for(const [t,v] of [['Participación total',r.participantes],['Cantidad de acuerdos o acciones',r.cantidad],
      ['Acuerdos o acciones',r.acuerdos||'Ninguno'],['Reporte cargado',horaCarga(r.creado_en)]]) par($('ver-datos'),t,v);
    verFotos.hidden=false;
    verFotos.onclick=async()=>{
      verFotos.disabled=true;
      $('ver-estado').textContent='Cargando fotografías…';
      try{
        const imagenes=await leer('fotos/'+id);
        if(token!==detalle||!$('ver').open)return;
        if(!imagenes||!Object.keys(imagenes).length){
          $('ver-estado').textContent='No hay fotografías disponibles.';
          verFotos.disabled=false;
          return;
        }
        const fotosReporte=Object.values(imagenes).map((datos,i)=>{
          const img=document.createElement('img');
          img.alt='Foto de la actividad '+(i+1);
          img.src=urlFoto(datos);
          return img;
        });
        $('ver-fotos').replaceChildren(...fotosReporte);
        verFotos.hidden=true;
        $('ver-estado').textContent=`${fotosReporte.length} fotografías cargadas.`;
      }catch{
        if(token===detalle&&$('ver').open){
          $('ver-estado').textContent='No se pudieron cargar las fotografías. Vuelve a intentarlo.';
          verFotos.disabled=false;
        }
      }
    };
    pdf.onclick=async()=>{
      const sesion=ui;
      pdf.disabled=true;
      $('ver-estado').textContent='Preparando el PDF…';
      try{
        await descargarReporte(id,()=>sesion===ui&&token===detalle&&$('ver').open);
        if(sesion===ui&&token===detalle)$('ver-estado').textContent='';
      }catch(e){
        if(sesion===ui&&token===detalle)$('ver-estado').textContent=textoError(e);
      }finally{
        if(sesion===ui&&token===detalle)pdf.disabled=false;
      }
    };
    $('enviar-correo').onclick=()=>{
      reporteParaCorreo={id,detalle:token};
      correoReporteForm.reset();
      $('correo-reporte-actividad').textContent=a.actividad;
      dialogo('correo-reporte');
    };
    pdf.hidden=false;
    $('enviar-correo').hidden=false;
    $('ver-estado').textContent='';
  }catch(e){if(token===detalle)$('ver-estado').textContent=textoError(e);}
}

function municipio(valor) {
  const sel=actividadForm.elements.municipio;
  opciones(sel,(MUNICIPIOS[actividadForm.elements.entidad.value]||[]).map(m=>[m,m]));
  if(valor)sel.value=valor;
}

function abrirAlta(tipo) {
  modoAlta=tipo;actividadForm.reset();
  actividadForm.elements.fecha.value=hoy();
  actividadForm.elements.entidad.value='Miranda';municipio('Cristóbal Rojas');
  $('editor-titulo').textContent=tipo==='adicional'?'Cargar actividad adicional':'Planificar actividad';
  dialogo('editor');
}

function abrirEstado(a) {
  seleccion=a;estadoForm.reset();
  $('nombre-estado').textContent=a.actividad;
  estadoForm.elements.fecha.value=a.fecha;estadoForm.elements.hora.value=a.hora;
  actualizarFechas();dialogo('estado');
}

function actualizarFechas() {
  const visible=estadoForm.elements.estado.value==='reprogramada';
  for(const l of estadoForm.querySelectorAll('.fecha-estado'))l.hidden=!visible;
  for(const k of ['fecha','hora'])estadoForm.elements[k].required=visible;
}

function abrirReporte(a) {
  seleccion=a;reporteForm.reset();fotos.fill(null);trabajos.clear();
  for(const img of $('fotos-entrada').querySelectorAll('img')){img.hidden=true;img.removeAttribute('src');}
  for(const p of $('fotos-entrada').querySelectorAll('.estado-foto'))p.textContent='';
  $('guardar-reporte').disabled=false;
  ficha($('agenda-precargada'),a);dialogo('reporte');
}

async function prepararEntrada(i,input,img,indicador) {
  const archivo=input.files[0];
  fotos[i]=null;img.hidden=true;img.removeAttribute('src');indicador.textContent='';
  if(!archivo)return;
  const tarea={i};
  trabajos.add(tarea);$('guardar-reporte').disabled=true;
  indicador.textContent='Preparando foto…';
  try{
    const foto=await prepararFoto(archivo);
    if(input.files[0]!==archivo)return;
    fotos[i]=foto;img.src=foto.url;img.hidden=false;indicador.textContent='Foto lista.';
  }catch(e){
    if(input.files[0]===archivo){indicador.textContent=textoError(e);input.value='';}
  }finally{
    trabajos.delete(tarea);
    $('guardar-reporte').disabled=!!trabajos.size;
  }
}

for(let i=0;i<4;i++){
  const etiqueta=document.createElement('label'), input=document.createElement('input'), img=document.createElement('img'), indicador=document.createElement('span');
  input.type='file';input.accept='image/*';input.required=true;input.setAttribute('aria-describedby','estado-foto-'+i);
  img.hidden=true;img.alt='Vista previa de la foto '+(i+1);img.className='vista-foto';
  indicador.id='estado-foto-'+i;indicador.className='estado-foto';indicador.setAttribute('role','status');
  etiqueta.append('Foto '+(i+1),input,img,indicador);$('fotos-entrada').append(etiqueta);
  input.onchange=()=>prepararEntrada(i,input,img,indicador);
}

function guardar(form,accion) {
  form.addEventListener('submit',async e=>{
    e.preventDefault();errorFormulario(form);
    const b=e.submitter||form.querySelector('button:not([type=button])');
    if(b.disabled)return;
    b.disabled=true;
    const dialogo=form.closest('dialog');
    const cancelar=form.querySelector('[data-cerrar]');
    const impedirCancelacion=evento=>evento.preventDefault();
    if(cancelar)cancelar.disabled=true;
    dialogo.addEventListener('cancel',impedirCancelacion);
    try{await accion(campos(form));dialogo.close();}
    catch(error){errorFormulario(form,textoError(error));}
    finally{
      dialogo.removeEventListener('cancel',impedirCancelacion);
      if(cancelar)cancelar.disabled=false;
      b.disabled=false;
    }
  });
}

guardar(actividadForm,async f=>{
  const registro=nuevaActividad({...f,tipo:modoAlta},miembro,serverTimestamp());
  await set(push(nodo('agenda')),registro);
  aviso('Actividad agregada a la agenda.');
});

function vigente() {
  const {id,...a}=seleccion;
  if(agenda[id]?.revision!==a.revision)throw new Error('La actividad cambió. Cierra este formulario y vuelve a abrirlo.');
  return {id,a};
}

guardar(estadoForm,async f=>{
  const {id,a}=vigente();
  await set(nodo('agenda/'+id),cambiarEstado(a,f,serverTimestamp()));
  aviso('Estado actualizado.');
});

guardar(reporteForm,async f=>{
  const {id,a}=vigente();
  const marca=serverTimestamp();
  const reporte=nuevoReporte(f,fotos,persona.uid,marca);
  await update(nodo(),{
    ['agenda/'+id]:{...a,estado:'ejecutada',reportado:true,actualizado_en:marca,revision:a.revision+1},
    ['reportes/'+id]:reporte,['fotos/'+id]:Object.fromEntries(fotos.map((f,i)=>[i,f.datos]))
  });
  aviso('Reporte guardado con cuatro fotos.');
  void verActividad(id,true);
});

guardar(usuariosForm,async f=>{
  if(rol!=='admin')throw new Error('Solo los administradores pueden gestionar usuarios.');
  const sesion=ui;
  const objetivo=usuarioEditado;
  const previo=objetivo?usuarioVigente(objetivo):null;
  const nombre=f.nombre.trim(),correo=f.correo.trim().toLowerCase();
  const rolDestino=f.rol??previo?.rol;
  if(!nombre||!correo||!Object.hasOwn(ROLES,rolDestino))throw new Error('Completa los datos de la cuenta.');
  const duplicado=Object.entries(usuarios).some(([id,u])=>id!==objetivo?.id&&u.correo.toLowerCase()===correo);
  if(duplicado)throw new Error('Ese correo ya tiene acceso a Gestión Municipal.');
  const guardarAcceso=async user=>{
    const id=objetivo?.id||user?.uid||push(nodo('usuarios')).key;
    const revision=(previo?.revision??0)+1;
    const cambios={
      ['usuarios/'+id]:{nombre,correo,rol:rolDestino,revision},
      ['correos/'+claveCorreo(correo)]:id
    };
    if(previo&&previo.correo.toLowerCase()!==correo)cambios['correos/'+claveCorreo(previo.correo)]=null;
    await update(nodo(),cambios);
    return {id,revision};
  };
  const guardado=previo?.correo===correo?await guardarAcceso():await provisionarCorreo(correo,guardarAcceso);
  if(sesion!==ui)return;
  if(previo){aviso('Usuario actualizado.');return;}
  try{
    await enviarEnlaceUsuario(guardado,'alta');
    if(sesion===ui)aviso('Acceso creado. Enlace para establecer la contraseña enviado a '+correo+'.');
  }catch{
    if(sesion===ui)aviso('Acceso creado. No se pudo confirmar el envío del enlace. Puedes volver a enviarlo desde Usuarios.',true);
  }
});

guardar(eliminarUsuarioForm,async()=>{
  const u=usuarioVigente(usuarioParaEliminar);
  const {id}=usuarioParaEliminar;
  if(id===miembro)throw new Error('No puedes eliminar tu propio acceso.');
  await update(nodo(),{['usuarios/'+id]:null,['correos/'+claveCorreo(u.correo)]:null});
  aviso('Acceso eliminado de Gestión Municipal.');
});

async function peticionAutorizada(ruta,datos,mensaje) {
  const sesion=ui;
  const idToken=await persona.getIdToken();
  if(sesion!==ui)throw new Error('La sesión cambió. Vuelve a iniciar sesión.');
  const respuesta=await fetch(ruta,{
    method:'POST',headers:{Authorization:'Bearer '+idToken,'Content-Type':'application/json'},
    body:JSON.stringify(datos),signal:AbortSignal.timeout(36000)
  }).catch(()=>{throw new Error(mensaje);});
  if(sesion!==ui)throw new Error('La sesión cambió. Vuelve a iniciar sesión.');
  if(!respuesta.ok){
    const resultado=await respuesta.json().catch(()=>null);
    throw new Error(resultado?.error||mensaje);
  }
  return respuesta;
}

async function solicitarEnvio(ruta,datos) {
  const mensaje='No se pudo confirmar el envío. Revisa antes de volver a intentarlo.';
  const respuesta=await peticionAutorizada(ruta,datos,mensaje);
  const resultado=await respuesta.json().catch(()=>null);
  if(!resultado?.ok)throw new Error(resultado?.error||mensaje);
}

async function descargarReporte(id,detalleVigente) {
  const mensaje='No se pudo descargar el PDF. Inténtalo de nuevo.';
  const respuesta=await peticionAutorizada('/api/reportes/pdf',{id},mensaje);
  if(respuesta.headers.get('Content-Type')!=='application/pdf')throw new Error(mensaje);
  const archivo=await respuesta.blob();
  if(!detalleVigente())return;
  const nombre=respuesta.headers.get('Content-Disposition')?.match(/filename="([a-z0-9_-]+\.pdf)"/i)?.[1];
  guardarArchivo(archivo,nombre||'reporte-municipal.pdf');
}
const enviarEnlaceUsuario=(objetivo,motivo)=>solicitarEnvio('/api/usuarios/restablecer-contrasena',{...objetivo,motivo});

guardar(correoReporteForm,async f=>{
  const objetivo=reporteParaCorreo;
  const sesion=ui;
  const correo=f.correo.trim();
  await solicitarEnvio('/api/reportes/enviar-correo',{id:objetivo.id,correo});
  if(sesion===ui&&detalle===objetivo.detalle)$('ver-estado').textContent='Reporte enviado a '+correo+'.';
});

guardar(correoAgendaForm,async f=>{
  const sesion=ui;
  const correo=f.correo.trim();
  await solicitarEnvio('/api/agenda/enviar-correo',{correo,filtros:filtrosParaCorreo});
  if(sesion===ui)$('estado-exportacion-agenda').textContent='Agenda enviada a '+correo+'.';
});

guardar(correoConsolidadoForm,async f=>{
  const sesion=ui,correo=f.correo.trim(),estadoEnvio=$('correo-consolidado-estado');
  const mensaje='No se pudo confirmar el envío. Revisa tu correo antes de volver a intentarlo.';
  estadoEnvio.textContent='Preparando el PDF…';
  try{
    const inicio=await peticionAutorizada('/api/reportes/enviar-consolidado',{correo,...consolidadoParaCorreo},mensaje);
    const {id}=await inicio.json();
    if(inicio.status!==202||typeof id!=='string')throw new Error(mensaje);
    let resultado;
    const fin=Date.now()+6*60*1000;
    do{
      await new Promise(resolve=>setTimeout(resolve,2000));
      if(sesion!==ui)return;
      resultado=await peticionAutorizada('/api/reportes/estado-consolidado',{id},mensaje);
    }while(resultado.status===202&&Date.now()<fin);
    const final=await resultado.json();
    if(!final.ok)throw new Error(mensaje);
    if(sesion===ui)$('estado-exportacion-reportes').textContent=
      (final.modo==='enlace'?'Enlace del PDF enviado a ':'Reportes enviados a ')+correo+'.';
  }finally{if(sesion===ui)estadoEnvio.textContent='';}
});

guardar(restablecerUsuarioForm,async()=>{
  const objetivo=usuarioParaRestablecer;
  const usuario=usuarioVigente(objetivo);
  const sesion=ui;
  await enviarEnlaceUsuario(objetivo,'restablecer');
  if(sesion===ui)aviso('Enlace de restablecimiento enviado a '+usuario.correo+'.');
});

opciones(actividadForm.elements.entidad,Object.keys(MUNICIPIOS).map(n=>[n,n]));
opciones($('filtro'),[['','Todos'],...Object.entries(ESTADOS),['reportada','Reportada']]);
actividadForm.elements.entidad.onchange=()=>municipio();
estadoForm.elements.estado.onchange=actualizarFechas;
const camposFiltroAgenda=['buscar','desde','hasta','filtro'];
for(const id of camposFiltroAgenda)$(id).addEventListener('input',pintar);
$('limpiar-filtros').onclick=()=>{
  for(const id of camposFiltroAgenda)$(id).value='';
  pintar();
  $('buscar').focus();
};
const camposFiltroReportes=['buscar-reporte','reportes-desde','reportes-hasta','reportes-municipio','reportes-responsable'];
const municipiosReporte=Object.values(MUNICIPIOS).flat().sort((a,b)=>a.localeCompare(b,'es'));
opciones($('reportes-municipio'),[['','Todos los municipios'],...municipiosReporte.map(v=>[v,v])]);
for(const id of camposFiltroReportes)$(id).addEventListener('input',()=>pintarReportes());
$('limpiar-filtros-reportes').onclick=()=>{
  for(const id of camposFiltroReportes)$(id).value='';
  pintarReportes();
  $('buscar-reporte').focus();
};
for(const b of document.querySelectorAll('[data-vista]'))b.onclick=()=>vista(b.dataset.vista,true);
for(const b of document.querySelectorAll('[data-cerrar]'))b.onclick=()=>b.closest('dialog').close();
$('nueva').onclick=()=>abrirAlta('planificada');
$('adicional').onclick=()=>abrirAlta('adicional');
$('nuevo-usuario').onclick=()=>abrirUsuario();
$('buscar-usuario').oninput=pintarUsuarios;
function guardarArchivo(archivo,nombre) {
  const url=URL.createObjectURL(archivo);
  const link=document.createElement('a');
  link.href=url;link.download=nombre;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function cargarLogoPdf() {
  const recurso=await fetch('/logos/cristobal-rojas.png',{signal:AbortSignal.timeout(10000)});
  if(!recurso.ok)throw new Error('No se pudo cargar el logo de la Alcaldía.');
  return new Uint8Array(await recurso.arrayBuffer());
}
$('exportar').onclick=()=>{
  guardarArchivo(new Blob([aCsv(filtradas())],{type:'text/csv;charset=utf-8'}),'agenda-municipal-'+hoy()+'.csv');
};
$('exportar-pdf').onclick=async()=>{
  const actividades=filtradas();
  if(!cargada||!actividades.length||sesionDescargaAgenda===ui)return;
  const sesion=ui, fecha=Date.now(), nombre='agenda-municipal-'+hoy(fecha)+'.pdf';
  const estadoPdf=$('estado-exportacion-agenda');
  sesionDescargaAgenda=sesion;
  $('exportar-pdf').disabled=true;
  estadoPdf.textContent='Preparando el PDF…';
  try{
    const [{generarPdfAgenda},logo]=await Promise.all([import('./agenda-pdf.bundle.mjs?v=2'),cargarLogoPdf()]);
    if(ui!==sesion)return;
    const pdf=generarPdfAgenda(actividades,logo,fecha);
    guardarArchivo(new Blob([pdf],{type:'application/pdf'}),nombre);
    estadoPdf.textContent='';
  }catch{
    if(ui===sesion)estadoPdf.textContent='No se pudo preparar el PDF de la agenda. Intenta de nuevo.';
  }finally{
    if(ui===sesion){
      sesionDescargaAgenda=undefined;
      $('exportar-pdf').disabled=!filtradas().length;
    }
  }
};
$('descargar-consolidado').onclick=async()=>{
  const actividades=filtrarReportes(ordenarAgenda(agenda),filtrosReportes(),rol,miembro);
  if(!cargada||!actividades.length||sesionDescargaReportes===ui)return;
  const sesion=ui,estadoPdf=$('estado-exportacion-reportes');
  sesionDescargaReportes=sesion;
  $('descargar-consolidado').disabled=true;
  estadoPdf.textContent='Preparando el PDF de los reportes…';
  try{
    const [{crearPdfConsolidado},logo]=await Promise.all([import('./agenda-pdf.bundle.mjs?v=2'),cargarLogoPdf()]);
    const documento=crearPdfConsolidado(logo);
    for(let i=0;i<actividades.length;i+=2){
      if(sesion!==ui)return;
      const lote=await Promise.all(actividades.slice(i,i+2).map(async actividad=>{
        const [reporte,fotos]=await Promise.all([leer('reportes/'+actividad.id),leer('fotos/'+actividad.id)]);
        if(!reporte)throw new Error('El reporte de «'+actividad.actividad+'» ya no está disponible.');
        return {actividad,reporte,fotos};
      }));
      if(sesion!==ui)return;
      for(const datos of lote)documento.agregar(datos);
    }
    guardarArchivo(new Blob([documento.finalizar()],{type:'application/pdf'}),nombrePdfReportes());
    estadoPdf.textContent='';
  }catch(error){
    if(sesion===ui)estadoPdf.textContent=textoError(error);
  }finally{
    if(sesion===ui){
      sesionDescargaReportes=undefined;
      $('descargar-consolidado').disabled=!filtrarReportes(ordenarAgenda(agenda),filtrosReportes(),rol,miembro).length;
    }
  }
};
$('enviar-consolidado').onclick=()=>{
  const filtros=filtrosReportes();
  const reportes=filtrarReportes(ordenarAgenda(agenda),filtros,rol,miembro);
  if(!cargada||!reportes.length)return;
  consolidadoParaCorreo={filtros,ids:reportes.map(a=>a.id)};
  correoConsolidadoForm.reset();
  const ficha=$('correo-consolidado-filtros');
  ficha.replaceChildren();
  for(const [campo,valor] of [['Buscar',filtros.buscar],['Desde',filtros.desde],['Hasta',filtros.hasta],
    ['Municipio',filtros.municipio],['Responsable',filtros.responsable]])if(valor)par(ficha,campo,valor);
  ficha.hidden=!ficha.childElementCount;
  const total=formatoNumero.format(reportes.length)+(reportes.length===1?' reporte':' reportes');
  $('correo-consolidado-resumen').textContent='Se generará un solo PDF con '+total
    +' y sus fotos. Si supera el límite de adjuntos, enviaremos un enlace que vence en 48 horas.';
  dialogo('correo-consolidado');
};
$('enviar-agenda').onclick=()=>{
  if(!cargada||!puedeEnviarAgenda(rol))return;
  const filtros=filtrosAgenda();
  if(!filtradas(ordenarAgenda(agenda),filtros).length)return;
  filtrosParaCorreo=filtros;
  correoAgendaForm.reset();
  const ficha=$('correo-agenda-filtros');
  ficha.replaceChildren();
  for(const [campo,valor] of [['Buscar',filtros.buscar],['Desde',filtros.desde],['Hasta',filtros.hasta],
    ['Estado',filtros.estado==='reportada'?'Reportada':ESTADOS[filtros.estado]]]){
    if(valor)par(ficha,campo,valor);
  }
  ficha.hidden=!ficha.childElementCount;
  $('correo-agenda-resumen').textContent=ficha.hidden
    ?'El PDF adjunto incluirá todas las actividades de la agenda.'
    :'El PDF adjunto incluirá las actividades que coincidan con estos filtros.';
  dialogo('correo-agenda');
};
$('mostrar-clave').onchange=e=>{
  $('login').elements.clave.type=e.target.checked?'text':'password';
};
$('salir').onclick=()=>signOut(auth).catch(e=>aviso(textoError(e),true));
$('login').onsubmit=async e=>{
  e.preventDefault();
  const {correo,clave}=campos(e.target);
  e.submitter.disabled=true;
  try{
    await signInWithEmailAndPassword(auth,correo.trim(),clave);
    e.target.elements.clave.value='';
    e.target.elements.clave.type='password';
    $('mostrar-clave').checked=false;
  }
  catch(error){aviso(textoError(error),true);}
  finally{e.submitter.disabled=false;}
};
$('recuperar').onclick=async()=>{
  const input=$('login').elements.correo;
  if(!input.reportValidity())return;
  $('recuperar').disabled=true;
  try{
    const respuesta=await fetch('/api/recuperar-contrasena',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({correo:input.value.trim()}),signal:AbortSignal.timeout(9000)
    });
    if(!respuesta.ok)throw new Error('No se pudo solicitar el enlace. Inténtalo más tarde.');
    aviso('Si el correo está registrado, recibirás un enlace desde noreply@alcaldiadecharallave.com.');
  }catch(e){aviso(textoError(e),true);}
  finally{$('recuperar').disabled=false;}
};

$('verificar-correo').onclick=async()=>{
  $('verificar-correo').disabled=true;
  try{await sendEmailVerification(persona);aviso('Se envió el enlace de verificación.');}
  catch(e){aviso(textoError(e),true);$('verificar-correo').disabled=false;}
};
$('correo-verificado').onclick=async()=>{
  try{
    await persona.reload();
    if(!persona.emailVerified){aviso('El correo sigue sin verificar. Abre el enlace que recibiste y vuelve a intentar.',true);return;}
    await persona.getIdToken(true);await iniciar(persona);
  }catch(e){aviso(textoError(e),true);}
};

async function iniciar(user){
  const token=++ui;
  dejarAgenda?.();dejarUsuarios?.();dejarPerfil?.();dejarVinculo?.();
  $('acceso').hidden=!!user;$('cuenta').hidden=!user;$('sistema').hidden=true;$('verificacion').hidden=true;
  $('presentacion').hidden=!!user;
  $('rol-cuenta').hidden=true;
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  agenda={};usuarios={};rol=null;miembro=null;cargada=false;persona=user;
  $('estado-exportacion-agenda').textContent='';
  $('estado-exportacion-reportes').textContent='';
  $('limite-reportes').textContent='';
  $('reportes-resumen').textContent='Cargando reportes…';
  $('reportes').replaceChildren();
  $('vacio-reportes').hidden=true;
  $('limpiar-filtros-reportes').hidden=true;
  $('descargar-consolidado').disabled=true;
  $('enviar-consolidado').disabled=true;
  filtrosParaCorreo=undefined;
  consolidadoParaCorreo=undefined;
  for(const id of camposFiltroReportes)$(id).value='';
  if(!user){aviso();return;}
  aviso('Comprobando el acceso…');$('usuario').textContent=user.email;
  try{
    const global=await administrador(user);
    if(token!==ui)return;
    if(!global&&!user.emailVerified){
      $('verificar-correo').disabled=false;
      $('verificacion').hidden=false;aviso();return;
    }
    const vinculo=user.email?'correos/'+claveCorreo(user.email):null;
    const relacionado=vinculo?await leer(vinculo).catch(e=>{if(!global)throw e;return null;}):null;
    if(token!==ui)return;
    if(!global&&vinculo)dejarVinculo=onValue(nodo(vinculo),s=>{
      if(token===ui&&s.val()!==relacionado)void iniciar(user);
    });
    if(!global&&!relacionado){aviso('Esta cuenta no está habilitada para Gestión Municipal.',true);return;}
    const id=relacionado||user.uid;
    const membresia=await leer('usuarios/'+id).catch(e=>{
      if(!global&&!/permission.denied/i.test(e.code||e.message||''))throw e;
      return null;
    });
    if(token!==ui)return;
    rol=global?'admin':membresia?.rol;
    if(!Object.hasOwn(ROLES,rol)){aviso('Esta cuenta no está habilitada para Gestión Municipal.',true);return;}
    miembro=id;
    $('usuario').textContent=membresia?.nombre||user.email;
    $('rol-cuenta').textContent=ROLES[rol];$('rol-cuenta').hidden=false;
    $('sistema').dataset.rol=rol;
    $('nav-reportes').hidden=rol==='consulta';$('nav-usuarios').hidden=rol!=='admin';
    $('nueva').hidden=rol==='consulta';$('adicional').hidden=rol==='consulta';
    $('enviar-agenda').hidden=!puedeEnviarAgenda(rol);$('enviar-agenda').disabled=true;
    $('sistema').hidden=false;
    $('agenda-resumen').hidden=false;$('agenda-resumen').textContent='Cargando agenda…';
    $('vacio-agenda').hidden=true;$('agenda').replaceChildren();
    for(const id of ['total-agenda','total-pendientes','total-ejecutadas','total-reportadas'])$(id).textContent='—';
    const parametros=new URLSearchParams(location.search);
    vista(parametros.get('vista')==='reportes'&&rol!=='consulta'?'reportes':'agenda');aviso();
    let abrir=parametros.get('reporte');
    dejarAgenda=onValue(nodo('agenda'),s=>{
      if(token!==ui)return;
      agenda=s.val()||{};cargada=true;pintar();
      if(abrir&&agenda[abrir]&&puedeEditar(rol,miembro,agenda[abrir]))void verActividad(abrir,true);
      abrir=null;
    },()=>{if(token===ui)aviso('No se pudo cargar la agenda.',true);});
    if(rol==='admin')dejarUsuarios=onValue(nodo('usuarios'),s=>{if(token===ui){usuarios=s.val()||{};pintarUsuarios();}});
    if(!global)dejarPerfil=onValue(nodo('usuarios/'+id),s=>{
      if(token!==ui)return;
      const perfil=s.val();
      if(perfil?.rol!==rol||perfil?.correo!==membresia?.correo){void iniciar(user);return;}
      $('usuario').textContent=perfil.nombre;
    },()=>{if(token===ui)void iniciar(user);});
  }catch(e){if(token===ui)aviso(textoError(e),true);}
}
onAuthStateChanged(auth,iniciar);
