const RUTA = '/api/usuarios/restablecer-contrasena';
const NO_DISPONIBLE = 'No se pudo confirmar el envío del enlace. Inténtalo más tarde.';

function respuesta(status,error) {
  return Response.json(error ? {error} : {ok:true},{
    status,
    headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(status===405?{Allow:'POST'}:{})}
  });
}

export function crearServidor({databaseURL,apiKey},consultar=fetch) {
  return {
    async fetch(request,env) {
      if(new URL(request.url).pathname!==RUTA)return env.ASSETS.fetch(request);
      if(request.method!=='POST')return respuesta(405,'Método no permitido.');
      const token=request.headers.get('Authorization')?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
      if(!token)return respuesta(401,'Inicia sesión para enviar el enlace.');
      const datos=await request.json().catch(()=>null);
      if(typeof datos?.id!=='string'||!/^[\w-]{1,128}$/.test(datos.id)
        ||!Number.isSafeInteger(datos.revision)||datos.revision<0){
        return respuesta(400,'La selección del usuario no es válida.');
      }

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

        const destino=new URL('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode');
        destino.searchParams.set('key',apiKey);
        const envio=await consultar(destino,{
          method:'POST',headers:{'Content-Type':'application/json','X-Firebase-Locale':'es'},
          body:JSON.stringify({requestType:'PASSWORD_RESET',email:perfil.correo}),signal:AbortSignal.timeout(8000)
        });
        if(envio.ok){await envio.json();return respuesta(200);}
        const codigo=(await envio.json().catch(()=>null))?.error?.message;
        if(envio.status===429||codigo==='TOO_MANY_ATTEMPTS_TRY_LATER'||codigo==='QUOTA_EXCEEDED'){
          return respuesta(429,'Se alcanzó el límite de envíos. Espera y vuelve a probar.');
        }
        if(codigo==='EMAIL_NOT_FOUND'||codigo==='USER_DISABLED')return respuesta(422,'El correo no tiene una cuenta de acceso activa.');
        return respuesta(502,NO_DISPONIBLE);
      }catch{
        return respuesta(502,NO_DISPONIBLE);
      }
    }
  };
}
