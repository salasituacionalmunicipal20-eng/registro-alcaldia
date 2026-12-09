// La ficha permanece utilizable si se demora o falla la lectura de los archivos.
export function mostrarFotografiasAlAbrir(panel,{leer,nombre='',archivo='fotografia',claseBoton='btn-blue',alCargar}){
    const boton=document.createElement('button');
    boton.type='button';
    boton.className=claseBoton;
    boton.textContent='Ver fotografías';
    const estado=document.createElement('p');
    estado.setAttribute('role','status');
    const galeria=document.createElement('div');
    galeria.className='galeria';
    galeria.hidden=true;
    panel.replaceChildren(boton,estado,galeria);

    boton.addEventListener('click',async ()=>{
        const teniaFoco=document.activeElement===boton;
        boton.disabled=true;
        estado.textContent='Cargando fotografías…';
        try {
            const archivos=await leer();
            if(!panel.isConnected)return;
            const fotos=Object.values(archivos||{}).filter(src=>
                typeof src==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(src));
            if(!fotos.length){
                estado.textContent='No hay fotografías disponibles.';
                boton.disabled=false;
                return;
            }
            galeria.replaceChildren(...fotos.map((src,i)=>{
                const enlace=document.createElement('a');
                const imagen=document.createElement('img');
                const extension=src.slice(11,src.indexOf(';')).replace('jpeg','jpg');
                enlace.href=src;
                enlace.download=`${archivo}_${i+1}.${extension}`;
                imagen.src=src;
                imagen.alt=nombre?`Fotografía ${i+1} de ${nombre}`:`Fotografía ${i+1}`;
                enlace.append(imagen);
                return enlace;
            }));
            galeria.hidden=false;
            boton.hidden=true;
            estado.textContent=`${fotos.length} fotografía${fotos.length===1?'':'s'} disponible${fotos.length===1?'':'s'}.`;
            if(teniaFoco&&(document.activeElement===boton||document.activeElement===document.body)){
                galeria.firstElementChild?.focus();
            }
            alCargar?.(archivos);
        } catch {
            if(panel.isConnected){
                estado.textContent='No se pudieron cargar las fotografías. Vuelve a intentarlo.';
                boton.disabled=false;
            }
        }
    });
}
