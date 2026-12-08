export const ENVIO_CONSOLIDADO='/api/reportes/enviar-consolidado';
export const ESTADO_CONSOLIDADO='/api/reportes/estado-consolidado';
export const ARCHIVO_CONSOLIDADO='/api/reportes/archivo/';
export const ID_TEMPORAL=/^[A-Za-z0-9_-]{43}$/;
export const LIMITE_SOLICITUD=256*1024;
const MOTOR='https://correo-salida.alcaldiadecharallave.com/gestionp/reportes';
const utf8=new TextEncoder();

export function respuestaConsolidado(status,datos) {
  return Response.json(datos,{status,headers:{
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
  }});
}

export async function firmaConsolidado(secreto,hora,cuerpo) {
  const clave=await crypto.subtle.importKey('raw',utf8.encode(secreto),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const firma=await crypto.subtle.sign('HMAC',clave,utf8.encode(hora+'\n'+cuerpo));
  return Array.from(new Uint8Array(firma),b=>b.toString(16).padStart(2,'0')).join('');
}

export function esRutaConsolidado(ruta) {
  return ruta===ENVIO_CONSOLIDADO||ruta===ESTADO_CONSOLIDADO||ruta.startsWith(ARCHIVO_CONSOLIDADO);
}

export async function reenviarConsolidado(request,env,consultar=fetch) {
  const ruta=new URL(request.url).pathname;
  const esArchivo=ruta.startsWith(ARCHIVO_CONSOLIDADO);
  let datos;
  if(esArchivo){
    if(request.method!=='GET')return respuestaConsolidado(405,{error:'Método no permitido.'});
    const id=ruta.slice(ARCHIVO_CONSOLIDADO.length);
    if(!ID_TEMPORAL.test(id))return respuestaConsolidado(404,{error:'El enlace no está disponible.'});
    datos={accion:'archivo',id};
  }else{
    if(request.method!=='POST')return respuestaConsolidado(405,{error:'Método no permitido.'});
    const token=request.headers.get('Authorization')?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
    if(!token)return respuestaConsolidado(401,{error:'Inicia sesión para consultar o enviar reportes.'});
    if(Number(request.headers.get('Content-Length'))>LIMITE_SOLICITUD)
      return respuestaConsolidado(413,{error:'La selección supera el tamaño permitido.'});
    const texto=await request.text().catch(()=>'');
    if(utf8.encode(texto).byteLength>LIMITE_SOLICITUD)
      return respuestaConsolidado(413,{error:'La selección supera el tamaño permitido.'});
    let contenido;
    try{contenido=JSON.parse(texto);}catch{return respuestaConsolidado(400,{error:'La solicitud no es válida.'});}
    datos=ruta===ESTADO_CONSOLIDADO?{accion:'estado',id:contenido?.id}:{accion:'enviar',token,contenido};
  }
  const error={error:esArchivo?'La descarga está temporalmente indisponible.':'No se pudo confirmar el estado del envío de reportes.'};
  if(!env.GESTIONP_CORREO_FIRMA)return respuestaConsolidado(503,error);
  try{
    const cuerpo=JSON.stringify(datos),hora=String(Math.floor(Date.now()/1000));
    const firma=await firmaConsolidado(env.GESTIONP_CORREO_FIRMA,hora,cuerpo);
    const origen=await consultar(MOTOR,{
      method:'POST',body:cuerpo,headers:{
        'Content-Type':'application/json','X-Gestionp-Timestamp':hora,'X-Gestionp-Signature':firma
      },signal:AbortSignal.timeout(30000)
    });
    if(origen.status>=500&&!origen.headers.get('Content-Type')?.startsWith('application/json'))
      return respuestaConsolidado(502,error);
    const headers=new Headers(origen.headers);
    headers.set('Cache-Control','private, no-store');
    headers.set('X-Robots-Tag','noindex, nofollow');
    headers.set('X-Content-Type-Options','nosniff');
    headers.set('Referrer-Policy','no-referrer');
    return new Response(origen.body,{status:origen.status,headers});
  }catch{return respuestaConsolidado(502,error);}
}
