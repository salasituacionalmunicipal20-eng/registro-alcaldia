import {ESTADOS,MAX_REPORTES_CORREO,claveCorreo,datosCorreoReporte,filtrarAgenda,filtrarReportes,hoy,
  nombrePdfReportes,ordenarAgenda,puedeEnviarAgenda} from './datos.mjs';
import {FotosReporteInvalidas,crearPdfConsolidado,generarPdfReporte,nombrePdfReporte} from './reporte-pdf.mjs';
import {generarPdfAgenda} from './agenda-pdf.mjs';

const RUTA = '/api/usuarios/restablecer-contrasena';
const RECUPERAR = '/api/recuperar-contrasena';
const REPORTE = '/api/reportes/enviar-correo';
const PDF = '/api/reportes/pdf';
const AGENDA_CORREO = '/api/agenda/enviar-correo';
const REPORTES_CORREO = '/api/reportes/enviar-consolidado';
const NO_DISPONIBLE = 'No se pudo confirmar el envío del enlace. Inténtalo más tarde.';
const REPORTE_NO_ENVIADO = 'No se pudo confirmar el envío del reporte. Revisa antes de volver a enviarlo.';
const AGENDA_NO_ENVIADA = 'No se pudo confirmar el envío de la agenda. Revisa antes de volver a enviarla.';
const REPORTES_NO_ENVIADOS = 'No se pudo confirmar el envío de los reportes. Revisa antes de volver a enviarlos.';
const ADJUNTO_DEMASIADO_GRANDE = 'El PDF supera los 15 MB. Acota los filtros o usa Descargar PDF.';
const MAX_BYTES_ADJUNTO=15*1024*1024;
const PROYECTO = 'alcaldia-admin';
const SITIO = 'https://gestionp.alcaldiadecharallave.com';
const OAUTH = 'https://oauth2.googleapis.com/token';
const SALIDA = 'https://correo-salida.alcaldiadecharallave.com/send';
const utf8 = new TextEncoder();

const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
function base64Adjunto(pdf) {
  const bytes=new Uint8Array(pdf);
  let binario='';
  for(let i=0;i<bytes.length;i+=16384)binario+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(binario);
}
const segmento=valor=>base64url(utf8.encode(JSON.stringify(valor)));
const remitenteMunicipal={email:'admin@alcaldiadecharallave.com',name:'Gestión Municipal · Alcaldía de Cristóbal Rojas'};
const correoValido=correo=>correo.length<=180&&/^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d.-]+\.[a-z]{2,}$/i.test(correo);
const adjuntoPdf=(pdf,nombre)=>({filename:nombre,type:'application/pdf',content:base64Adjunto(pdf)});
const sinPermiso=r=>r.status===401||r.status===403;

function correoDeSesion(token) {
  try{
    // El correo solo localiza el vínculo. Firebase valida el token en cada lectura.
    const carga=token.split('.')[1].replaceAll('-','+').replaceAll('_','/');
    const bytes=Uint8Array.from(atob(carga),c=>c.charCodeAt(0));
    const {email}=JSON.parse(new TextDecoder().decode(bytes));
    return typeof email==='string'&&correoValido(email)?email:'';
  }catch{return '';}
}

function validarFiltros(f) {
  if(!f||!['desde','hasta','estado','buscar'].every(campo=>typeof f[campo]==='string'))return false;
  const fecha=/^\d{4}-\d{2}-\d{2}$/;
  return (!f.desde||fecha.test(f.desde))&&(!f.hasta||fecha.test(f.hasta))&&
    (!f.estado||f.estado==='reportada'||Object.hasOwn(ESTADOS,f.estado))&&f.buscar.length<=1500;
}
const escapar=texto=>texto.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function autorizarCorreo(consultar,secreto) {
  const {email,key}=JSON.parse(secreto);
  const pem=key.replace(/-----[^-]+-----|\s/g,'');
  const algoritmo={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
  const privada=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),algoritmo,false,['sign']);
  const ahora=Math.floor(Date.now()/1000);
  const pedido=segmento({alg:'RS256',typ:'JWT'})+'.'+segmento({
    iss:email,scope:'https://www.googleapis.com/auth/identitytoolkit',aud:OAUTH,iat:ahora,exp:ahora+300
  });
  const firma=await crypto.subtle.sign(algoritmo,privada,utf8.encode(pedido));
  const res=await consultar(OAUTH,{
    method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:pedido+'.'+base64url(new Uint8Array(firma))}),
    signal:AbortSignal.timeout(4000)
  });
  const datos=await res.json();
  if(!res.ok||typeof datos.access_token!=='string')throw new Error('No se autorizó la generación del enlace.');
  return datos.access_token;
}

export function correoRestablecer({nombre,correo},enlace,alta=false) {
  const saludo=nombre?'Hola, '+nombre+'.':'Hola.';
  const titulo=alta?'Establece tu contraseña':'Restablece tu contraseña';
  const boton=alta?'Establecer contraseña':'Restablecer contraseña';
  const motivo=alta?'Ya tienes acceso a Gestión Municipal. Establece tu contraseña para entrar.'
    :'Se solicitó restablecer la contraseña de tu cuenta de Gestión Municipal.';
  const orientacion=alta?'Para establecer tu contraseña, abre este enlace:':'Para elegir una nueva contraseña, abre este enlace:';
  const seguridad='Si no esperabas este mensaje, puedes ignorarlo.';
  const ayuda='Este buzón no se monitorea. Si necesitas ayuda, comunícate con tu administrador de Gestión Municipal.';
  const contenido=`<p style="margin:0 0 10px;line-height:1.55;color:#172e42">${escapar(saludo)}</p>
<p style="margin:0 0 24px;line-height:1.55;color:#31485b">${motivo}</p>`;
  return {
    from:{email:'noreply@alcaldiadecharallave.com',name:'Gestión Municipal · Alcaldía de Cristóbal Rojas'},
    to:[correo],subject:titulo+' de Gestión Municipal',
    text:`${saludo}\n\n${motivo}\n${orientacion}\n${enlace}\n\n${seguridad}\n${ayuda}\n\nGestión Municipal\nAlcaldía de Cristóbal Rojas`,
    html:plantillaCorreo({titulo,contenido,boton,enlace,nota:seguridad,ayuda})
  };
}

function plantillaCorreo({titulo,contenido,boton,enlace,nota,ayuda}) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${titulo}</title></head>
<body style="margin:0;background:#edf3f5;color:#172e42;font:16px Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#edf3f5"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #cedde2;border-radius:16px;border-collapse:separate">
<tr><td style="padding:20px 24px;background:#11283e;color:#fff;border-radius:15px 15px 0 0;border-bottom:4px solid #63c6ae">
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="padding-right:14px"><img src="${SITIO}/logos/cristobal-rojas.png" width="48" height="48" alt="Escudo municipal" style="display:block;border-radius:8px;background:#fff"></td><td style="color:#fff"><strong style="font-size:17px">Gestión Municipal</strong><br><span style="font-size:13px;color:#dceaf1">Alcaldía de Cristóbal Rojas</span></td></tr></table>
</td></tr>
<tr><td style="padding:28px 24px 24px">
<h1 style="margin:0 0 16px;font-size:25px;line-height:1.2;color:#172e42">${titulo}</h1>
${contenido}
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#0e6258" style="background:#0e6258;border-radius:8px"><a href="${escapar(enlace)}" style="display:inline-block;padding:14px 18px;font:bold 15px Arial,sans-serif;color:#fff;text-decoration:none">${boton}</a></td></tr></table>
<p style="margin:24px 0 0;font-size:14px;line-height:1.5;color:#43596a">${nota}</p>
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #dee8eb;color:#43596a;font-size:13px;line-height:1.5">${ayuda?ayuda+'<br><br>':''}Alcaldía de Cristóbal Rojas<br><a href="${SITIO}/" style="color:#0e6258">gestionp.alcaldiadecharallave.com</a></td></tr>
</table></td></tr></table>
</body></html>`;
}

function correoReporte(actividad,reporte,correo,id,pdf,nombre) {
  const enlace=new URL('/',SITIO);
  enlace.searchParams.set('reporte',id);
  const titulo='Reporte de actividad municipal';
  const asunto=titulo+' · '+actividad.actividad.replace(/\s+/g,' ').trim();
  const nota='Adjuntamos el reporte en PDF con sus cuatro fotos. También puedes consultar el registro en línea con una cuenta autorizada.';
  const datos=datosCorreoReporte(actividad,reporte);
  const contenido=`<p style="margin:0 0 12px;font-weight:bold;line-height:1.5;color:#172e42">${escapar(actividad.actividad)}</p>
<div style="margin:0 0 24px;color:#31485b;line-height:1.5;overflow-wrap:anywhere">${datos.map(([campo,valor])=>
  `<p style="margin:0 0 8px"><strong>${escapar(campo)}:</strong> ${escapar(String(valor)).replace(/\r?\n/g,'<br>')}</p>`).join('')}</div>`;
  return {
    from:remitenteMunicipal,
    to:[correo],subject:asunto,
    attachments:[adjuntoPdf(pdf,nombre)],
    text:[actividad.actividad,...datos.map(([campo,valor])=>campo+' · '+valor),'',nota,enlace.href].join('\n'),
    html:plantillaCorreo({titulo,contenido,boton:'Abrir reporte',enlace:enlace.href,nota})
  };
}

function correoAgenda(correo,pdf,dia,total) {
  const titulo='Agenda de actividades';
  const enlace=SITIO+'/';
  const cantidad=new Intl.NumberFormat('es-VE').format(total)+(total===1?' actividad':' actividades');
  const nota='La agenda incluye fecha, hora, actividad, responsable y ejecución.';
  const introduccion='Adjuntamos la agenda en PDF con '+cantidad+' según los filtros seleccionados en Gestión Municipal.';
  return {
    from:remitenteMunicipal,to:[correo],subject:titulo+' · '+dia,
    attachments:[adjuntoPdf(pdf,'agenda-municipal-'+dia+'.pdf')],
    text:[introduccion,nota,enlace].join('\n\n'),
    html:plantillaCorreo({
      titulo,contenido:`<p style="margin:0 0 24px;color:#31485b;line-height:1.5">${escapar(introduccion)}</p>`,
      boton:'Abrir Gestión Municipal',enlace,nota
    })
  };
}

function correoReportes(correo,pdf,fecha,total,descarga) {
  const titulo='Reportes de actividades municipales';
  const enlace=descarga||SITIO+'/?vista=reportes';
  const cantidad=new Intl.NumberFormat('es-VE').format(total)+(total===1?' reporte':' reportes');
  const introduccion=descarga
    ?'Ya puedes descargar un solo PDF con '+cantidad+' según los filtros seleccionados en Gestión Municipal.'
    :'Adjuntamos un solo PDF con '+cantidad+' según los filtros seleccionados en Gestión Municipal.';
  const nota='El documento incluye el detalle y las cuatro fotos de cada actividad.'
    +(descarga?' El enlace vence 48 horas después del envío.':'');
  return {
    from:remitenteMunicipal,to:[correo],subject:titulo+' · '+hoy(fecha),
    ...(descarga?{}:{attachments:[adjuntoPdf(pdf,nombrePdfReportes(fecha))]}),
    text:[introduccion,nota,enlace].join('\n\n'),
    html:plantillaCorreo({
      titulo,contenido:`<p style="margin:0 0 24px;color:#31485b;line-height:1.5">${escapar(introduccion)}</p>`,
      boton:descarga?'Descargar PDF completo':'Abrir Reportes',enlace,nota
    })
  };
}

async function enviarCorreo(consultar,secreto,mensaje) {
  const cuerpo=JSON.stringify({...mensaje,idempotency_key:crypto.randomUUID()});
  const hora=String(Math.floor(Date.now()/1000));
  const llave=await crypto.subtle.importKey('raw',utf8.encode(secreto),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const datos=await crypto.subtle.sign('HMAC',llave,utf8.encode(hora+'\n'+cuerpo));
  const firma=Array.from(new Uint8Array(datos),byte=>byte.toString(16).padStart(2,'0')).join('');
  const envio=await consultar(SALIDA,{
    method:'POST',headers:{'Content-Type':'application/json','X-Alcaldia-Timestamp':hora,'X-Alcaldia-Signature':firma},
    body:cuerpo,signal:AbortSignal.timeout(10000)
  });
  return envio.ok&&(await envio.json()).queued===true;
}

function respuesta(status,error) {
  return Response.json(error ? {error} : {ok:true},{
    status,
    headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(status===405?{Allow:'POST'}:{})}
  });
}

async function generarYEnviar(consultar,env,perfil,acceso,alta=false) {
  const generado=await consultar('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode',{
    method:'POST',headers:{Authorization:'Bearer '+acceso,'Content-Type':'application/json','X-Firebase-Locale':'es'},
    body:JSON.stringify({requestType:'PASSWORD_RESET',email:perfil.correo,targetProjectId:PROYECTO,returnOobLink:true}),
    signal:AbortSignal.timeout(6000)
  });
  const datosEnlace=await generado.json();
  const codigo=datosEnlace?.error?.message;
  if(generado.status===429||codigo==='TOO_MANY_ATTEMPTS_TRY_LATER'||codigo==='QUOTA_EXCEEDED'){
    return respuesta(429,'Se alcanzó el límite de envíos. Espera y vuelve a probar.');
  }
  if(codigo==='EMAIL_NOT_FOUND'||codigo==='USER_DISABLED')return respuesta(422,'El correo no tiene una cuenta de acceso activa.');
  if(!generado.ok||typeof datosEnlace.oobLink!=='string')return respuesta(502,NO_DISPONIBLE);
  const enlace=new URL(datosEnlace.oobLink);
  if(enlace.origin!=='https://'+PROYECTO+'.firebaseapp.com'||enlace.pathname!=='/__/auth/action'
    ||enlace.searchParams.get('mode')!=='resetPassword'||!enlace.searchParams.get('oobCode'))return respuesta(502,NO_DISPONIBLE);
  enlace.searchParams.set('lang','es');
  const enviado=await enviarCorreo(consultar,env.GESTIONP_CORREO_FIRMA,correoRestablecer(perfil,enlace.href,alta));
  return enviado ? respuesta(200) : respuesta(502,NO_DISPONIBLE);
}

const registrarIntento = `
  WITH reglas(clave, tope, hasta) AS (VALUES (?1, ?2, ?3), (?4, ?5, ?6), (?7, ?8, ?9), (?10, ?11, ?12))
  INSERT INTO recuperacion_limites (clave, usados, hasta)
  SELECT clave, 1, hasta FROM reglas
  WHERE NOT EXISTS (
    SELECT 1 FROM reglas JOIN recuperacion_limites USING (clave)
    WHERE recuperacion_limites.hasta > ?13 AND recuperacion_limites.usados >= reglas.tope
  )
  ON CONFLICT (clave) DO UPDATE SET
    usados = CASE WHEN recuperacion_limites.hasta <= ?13 THEN 1 ELSE recuperacion_limites.usados + 1 END,
    hasta = CASE WHEN recuperacion_limites.hasta <= ?13 THEN excluded.hasta ELSE recuperacion_limites.hasta END
  RETURNING clave`;

export async function registrarRecuperacion(db,secreto,ip,correo,ahora=Math.floor(Date.now()/1000)) {
  const llave=await crypto.subtle.importKey('raw',utf8.encode(secreto),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const huella=async (tipo,valor)=>base64url(new Uint8Array(await crypto.subtle.sign('HMAC',llave,utf8.encode('gestionp-recuperacion:'+tipo+':'+valor))));
  const [origen,destino]=await Promise.all([huella('ip',ip),huella('correo',correo)]);
  const [resultado]=await db.batch([
    db.prepare(registrarIntento).bind('ip:'+origen,8,ahora+900,'breve:'+destino,1,ahora+300,
      'correo:'+destino,3,ahora+3600,'global',45,ahora+3600,ahora),
    db.prepare('DELETE FROM recuperacion_limites WHERE hasta <= ?').bind(ahora-86400)
  ]);
  return resultado.results.length===4;
}

export function crearServidor({databaseURL,apiKey,administradorGeneral},consultar=fetch) {
  let sesion;

  function leerFirebase(ruta,token,parametros={}) {
    const url=new URL('/gestionp/'+ruta+'.json',databaseURL);
    url.search=new URLSearchParams({auth:token,...parametros});
    return consultar(url,{cache:'no-store',signal:AbortSignal.timeout(6000)});
  }

  async function accesoExportacion(token) {
    // Una consulta de solo claves comprueba el mismo permiso administrativo que la gestión de usuarios.
    const admin=await leerFirebase('usuarios',token,{shallow:'true'});
    const esAdmin=admin.ok;
    await admin.body?.cancel();
    if(esAdmin)return {rol:'admin'};
    if(!sinPermiso(admin))throw new Error('No se pudo comprobar el rol.');
    const correo=correoDeSesion(token);
    if(!correo)return null;
    const acceso=await leerFirebase('correos/'+encodeURIComponent(claveCorreo(correo)),token);
    if(sinPermiso(acceso))return null;
    if(!acceso.ok)throw new Error('No se pudo comprobar el vínculo.');
    const id=await acceso.json();
    if(typeof id!=='string'||!/^[\w-]{1,128}$/.test(id))return null;
    const perfil=await leerFirebase('usuarios/'+id,token);
    if(sinPermiso(perfil))return null;
    if(!perfil.ok)throw new Error('No se pudo comprobar el perfil.');
    const miembro=await perfil.json();
    return miembro?.correo===correo.toLowerCase()&&puedeEnviarAgenda(miembro.rol)?{rol:miembro.rol,id}:null;
  }

  async function leerLogo(env) {
    const recurso=await env.ASSETS.fetch(new Request(SITIO+'/logos/cristobal-rojas.png'));
    if(!recurso.ok)throw new Error('Logo institucional no disponible.');
    return new Uint8Array(await recurso.arrayBuffer());
  }

  async function enviarAgenda(datos,token,env) {
    const correo=typeof datos?.correo==='string'?datos.correo.trim():'';
    if(!correoValido(correo))return respuesta(400,'Escribe un correo de destino válido.');
    if(!validarFiltros(datos.filtros))return respuesta(400,'Revisa los filtros de la agenda y vuelve a intentarlo.');
    if(!env.GESTIONP_CORREO_FIRMA)return respuesta(502,AGENDA_NO_ENVIADA);
    const mensajePermiso='Solo los administradores y las secretarías pueden enviar la agenda.';
    try{
      if(!await accesoExportacion(token))return respuesta(403,mensajePermiso);
      const registro=await leerFirebase('agenda',token);
      if(sinPermiso(registro))return respuesta(403,mensajePermiso);
      if(!registro.ok)return respuesta(502,AGENDA_NO_ENVIADA);
      const actividades=filtrarAgenda(ordenarAgenda(await registro.json()||{}),datos.filtros);
      if(!actividades.length)return respuesta(422,'No hay actividades que coincidan con los filtros seleccionados.');
      const fecha=Date.now();
      const pdf=generarPdfAgenda(actividades,await leerLogo(env),fecha);
      const enviado=await enviarCorreo(consultar,env.GESTIONP_CORREO_FIRMA,correoAgenda(correo,pdf,hoy(fecha),actividades.length));
      return enviado?respuesta(200):respuesta(502,AGENDA_NO_ENVIADA);
    }catch{
      return respuesta(502,AGENDA_NO_ENVIADA);
    }
  }

  async function enviarReportes(datos,token,env) {
    const correo=typeof datos?.correo==='string'?datos.correo.trim():'';
    if(!correoValido(correo))return respuesta(400,'Escribe un correo de destino válido.');
    const {filtros,ids}=datos;
    if(!validarFiltros(filtros)||!['municipio','responsable'].every(c=>typeof filtros[c]==='string'&&filtros[c].length<=325)
      ||!Array.isArray(ids)||!ids.length)return respuesta(400,'Revisa los filtros de Reportes y vuelve a intentarlo.');
    if(!env.ARCHIVOS_REPORTES&&ids.length>MAX_REPORTES_CORREO)
      return respuesta(413,'El envío de enlaces temporales no está disponible.');
    if(ids.some(id=>typeof id!=='string'||!/^[\w-]{1,128}$/.test(id)))return respuesta(400,'La selección de reportes no es válida.');
    if(!env.GESTIONP_CORREO_FIRMA)return respuesta(502,REPORTES_NO_ENVIADOS);
    const mensajePermiso='No tienes permiso para enviar estos reportes.';
    try{
      const acceso=await accesoExportacion(token);
      if(!acceso)return respuesta(403,mensajePermiso);
      const registro=await leerFirebase('agenda',token);
      if(sinPermiso(registro))return respuesta(403,mensajePermiso);
      if(!registro.ok)return respuesta(502,REPORTES_NO_ENVIADOS);
      const seleccion=filtrarReportes(ordenarAgenda(await registro.json()||{}),filtros,acceso.rol,acceso.id);
      const solicitados=new Set(ids);
      if(seleccion.length!==ids.length||seleccion.some(a=>!solicitados.has(a.id)))
        return respuesta(409,'La lista de reportes cambió. Cierra el formulario y vuelve a abrirlo.');
      const trabajo=()=>completarConsolidado(seleccion,correo,token,env,mensajePermiso);
      return env.ARCHIVOS_REPORTES?env.ARCHIVOS_REPORTES.iniciar(trabajo):await trabajo();
    }catch{
      return respuesta(502,REPORTES_NO_ENVIADOS);
    }
  }

  async function completarConsolidado(seleccion,correo,token,env,mensajePermiso) {
    try{
      const consolidado=crearPdfConsolidado(await leerLogo(env));
      let bytesFotos=0;
      for(let i=0;i<seleccion.length;i+=2){
        const lote=await Promise.all(seleccion.slice(i,i+2).map(async actividad=>({
          actividad,lecturas:await Promise.all(['reportes','fotos'].map(c=>leerFirebase(c+'/'+actividad.id,token)))
        })));
        for(const {actividad,lecturas} of lote){
          if(lecturas.some(sinPermiso))return respuesta(403,mensajePermiso);
          if(lecturas.some(r=>!r.ok))return respuesta(502,REPORTES_NO_ENVIADOS);
          const [reporte,fotos]=await Promise.all(lecturas.map(r=>r.json()));
          if(!reporte)return respuesta(409,'Un reporte ya no está disponible. Actualiza la lista.');
          for(const foto of Object.values(fotos||{}))if(typeof foto==='string')bytesFotos+=foto.length*0.75;
          if(!env.ARCHIVOS_REPORTES&&bytesFotos>MAX_BYTES_ADJUNTO)return respuesta(413,ADJUNTO_DEMASIADO_GRANDE);
          consolidado.agregar({actividad,reporte,fotos});
        }
      }
      const pdf=consolidado.finalizar();
      const grande=seleccion.length>MAX_REPORTES_CORREO||pdf.byteLength>MAX_BYTES_ADJUNTO;
      if(grande&&!env.ARCHIVOS_REPORTES)return respuesta(413,ADJUNTO_DEMASIADO_GRANDE);
      const fecha=Date.now();
      const descarga=grande?await env.ARCHIVOS_REPORTES.guardar(pdf):undefined;
      const enviado=await enviarCorreo(consultar,env.GESTIONP_CORREO_FIRMA,correoReportes(correo,pdf,fecha,seleccion.length,descarga));
      return enviado?Response.json({ok:true,modo:grande?'enlace':'adjunto'},{
        headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
      }):respuesta(502,REPORTES_NO_ENVIADOS);
    }catch(error){
      if(error instanceof FotosReporteInvalidas)return respuesta(422,error.message);
      return respuesta(502,REPORTES_NO_ENVIADOS);
    }
  }

  async function procesarReporte(datos,token,env,descargar) {
    const id=datos?.id;
    const correo=typeof datos?.correo==='string'?datos.correo.trim():'';
    const errorGeneral=descargar?'No se pudo preparar el PDF. Inténtalo de nuevo.':REPORTE_NO_ENVIADO;
    if(typeof id!=='string'||!/^[\w-]{1,128}$/.test(id))return respuesta(400,'Selecciona un reporte válido.');
    if(!descargar&&!correoValido(correo))return respuesta(400,'Escribe un correo de destino válido.');
    if(!descargar&&!env.GESTIONP_CORREO_FIRMA)return respuesta(502,errorGeneral);
    try{
      // Firebase autoriza con la sesión de quien descarga o envía el reporte.
      const lecturas=await Promise.all(['reportes','agenda','fotos'].map(c=>leerFirebase(c+'/'+id,token)));
      if(lecturas.some(sinPermiso))return respuesta(403,'No tienes permiso para acceder a este reporte.');
      if(lecturas.some(r=>!r.ok))return respuesta(502,errorGeneral);
      const [reporte,actividad,fotos]=await Promise.all(lecturas.map(r=>r.json()));
      if(!reporte||!actividad?.reportado)return respuesta(404,'El reporte ya no está disponible.');
      const logo=await leerLogo(env);
      const pdf=await generarPdfReporte({id,actividad,reporte,fotos,logo});
      const nombre=nombrePdfReporte(actividad,id);
      if(descargar)return new Response(pdf,{headers:{
        'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+nombre+'"',
        'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
      }});
      const enviado=await enviarCorreo(consultar,env.GESTIONP_CORREO_FIRMA,correoReporte(actividad,reporte,correo,id,pdf,nombre));
      return enviado?respuesta(200):respuesta(502,errorGeneral);
    }catch(error){
      if(error instanceof FotosReporteInvalidas)return respuesta(422,'El reporte debe tener sus cuatro fotos disponibles para generar el PDF.');
      return respuesta(502,errorGeneral);
    }
  }

  async function idRecuperacion(secreto) {
    if(sesion?.hasta>Date.now())return sesion.token;
    const url=new URL('https://securetoken.googleapis.com/v1/token');
    url.searchParams.set('key',apiKey);
    const r=await consultar(url,{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',refresh_token:secreto}),signal:AbortSignal.timeout(3500)});
    const datos=await r.json();
    if(!r.ok||datos.user_id!=='gestionp-recuperacion-sistema'||typeof datos.id_token!=='string')throw new Error('Sesión de recuperación inválida.');
    sesion={token:datos.id_token,hasta:Date.now()+(Number(datos.expires_in)-120)*1000};
    return sesion.token;
  }

  async function recuperarCuenta(env,correo) {
    try{
      const [token,acceso]=await Promise.all([idRecuperacion(env.GESTIONP_RECUPERACION_SESION),autorizarCorreo(consultar,env.GESTIONP_AUTH_CORREO)]);
      const vinculacion=new URL('/gestionp/correos/'+encodeURIComponent(claveCorreo(correo))+'.json',databaseURL);
      vinculacion.searchParams.set('auth',token);
      const resultado=await consultar(vinculacion,{cache:'no-store',signal:AbortSignal.timeout(3500)});
      if(!resultado.ok){console.error('Gestión Municipal: consulta de recuperación fallida.');return;}
      if(typeof await resultado.json()!=='string'&&correo!==administradorGeneral){
        const consulta=new URL('https://identitytoolkit.googleapis.com/v1/accounts:lookup');
        consulta.searchParams.set('fields','users(localId,email,disabled)');
        const perfil=await consultar(consulta,{
          method:'POST',headers:{Authorization:'Bearer '+acceso,'Content-Type':'application/json'},
          body:JSON.stringify({email:[correo],targetProjectId:PROYECTO}),signal:AbortSignal.timeout(2500)
        });
        if(!perfil.ok)return;
        const usuario=(await perfil.json()).users?.find(u=>u.email?.toLowerCase()===correo&&!u.disabled);
        if(!usuario?.localId)return;
        const rol=new URL('/operadores/'+encodeURIComponent(usuario.localId)+'/rol.json',databaseURL);
        rol.searchParams.set('auth',token);
        const permiso=await consultar(rol,{cache:'no-store',signal:AbortSignal.timeout(2500)});
        if(!permiso.ok||await permiso.json()!=='admin')return;
      }
      const envio=await generarYEnviar(consultar,env,{correo},acceso);
      if(!envio.ok&&envio.status!==422)console.error('Gestión Municipal: envío de recuperación fallido.',envio.status);
    }catch{
      console.error('Gestión Municipal: no se pudo completar la recuperación.');
    }
  }

  async function recuperar(request,env,contexto) {
    const ip=request.headers.get('CF-Connecting-IP');
    if(new URL(request.url).origin!==SITIO||request.headers.get('Origin')!==SITIO||!ip)return respuesta(403,'Abre Gestión Municipal para solicitar el enlace.');
    const longitud=Number(request.headers.get('Content-Length'));
    if(!Number.isInteger(longitud)||longitud<2||longitud>1024||!request.headers.get('Content-Type')?.startsWith('application/json'))return respuesta(400,'Escribe un correo válido.');
    const datos=await request.json().catch(()=>null);
    const correo=typeof datos?.correo==='string'?datos.correo.trim().toLowerCase():'';
    if(correo.length>180||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))return respuesta(400,'Escribe un correo válido.');
    if(!env.GESTIONP_RECUPERACION||!env.GESTIONP_RECUPERACION_SESION||!env.GESTIONP_AUTH_CORREO||!env.GESTIONP_CORREO_FIRMA)return respuesta(503,NO_DISPONIBLE);
    try{
      const permitido=await registrarRecuperacion(env.GESTIONP_RECUPERACION,env.GESTIONP_CORREO_FIRMA,ip,correo);
      if(permitido)contexto.waitUntil(recuperarCuenta(env,correo));
      return respuesta(202);
    }catch{
      return respuesta(503,NO_DISPONIBLE);
    }
  }

  return {
    async fetch(request,env,contexto) {
      const ruta=new URL(request.url).pathname;
      if(ruta!==RUTA&&ruta!==RECUPERAR&&ruta!==REPORTE&&ruta!==PDF&&ruta!==AGENDA_CORREO&&ruta!==REPORTES_CORREO)
        return env.ASSETS.fetch(request);
      if(request.method!=='POST')return respuesta(405,'Método no permitido.');
      if(ruta===RECUPERAR)return recuperar(request,env,contexto);
      const token=request.headers.get('Authorization')?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
      if(!token&&ruta===AGENDA_CORREO)return respuesta(401,'Inicia sesión para enviar la agenda.');
      if(!token&&ruta===REPORTES_CORREO)return respuesta(401,'Inicia sesión para enviar los reportes.');
      if(!token)return respuesta(401,ruta===REPORTE||ruta===PDF?'Inicia sesión para acceder al reporte.':'Inicia sesión para enviar el enlace.');
      const datos=await request.json().catch(()=>null);
      if(ruta===AGENDA_CORREO)return enviarAgenda(datos,token,env);
      if(ruta===REPORTES_CORREO)return enviarReportes(datos,token,env);
      if(ruta===REPORTE||ruta===PDF)return procesarReporte(datos,token,env,ruta===PDF);
      if(typeof datos?.id!=='string'||!/^[\w-]{1,128}$/.test(datos.id)
        ||!Number.isSafeInteger(datos.revision)||datos.revision<0){
        return respuesta(400,'La selección del usuario no es válida.');
      }
      const motivo=datos.motivo??'restablecer';
      if(motivo!=='alta'&&motivo!=='restablecer')return respuesta(400,'El tipo de enlace no es válido.');

      try{
        // La lectura de la colección de usuarios está reservada a administradores.
        // La consulta por clave evita usar el permiso que cada usuario tiene sobre su propio perfil.
        const consulta=new URL('/gestionp/usuarios.json',databaseURL);
        consulta.search=new URLSearchParams({auth:token,orderBy:'"$key"',equalTo:JSON.stringify(datos.id)});
        const perfiles=await consultar(consulta,{cache:'no-store',signal:AbortSignal.timeout(6000)});
        if(perfiles.status===401||perfiles.status===403)return respuesta(403,'Solo los administradores pueden enviar enlaces.');
        if(!perfiles.ok)return respuesta(502,NO_DISPONIBLE);
        const perfil=(await perfiles.json())?.[datos.id];
        if(!perfil)return respuesta(404,'El usuario ya no tiene acceso a Gestión Municipal.');
        if((perfil.revision??0)!==datos.revision)return respuesta(409,'El usuario cambió. Cierra este formulario y vuelve a abrirlo.');
        if(typeof perfil.correo!=='string'||!perfil.correo.includes('@'))return respuesta(422,'El usuario no tiene un correo válido.');

        if(!env.GESTIONP_AUTH_CORREO||!env.GESTIONP_CORREO_FIRMA)return respuesta(502,NO_DISPONIBLE);
        const acceso=await autorizarCorreo(consultar,env.GESTIONP_AUTH_CORREO);
        return await generarYEnviar(consultar,env,perfil,acceso,motivo==='alta');
      }catch{
        return respuesta(502,NO_DISPONIBLE);
      }
    }
  };
}
