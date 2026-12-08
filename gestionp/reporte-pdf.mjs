import {datosCorreoReporte,horaCarga} from './datos.mjs';
import {urlFoto} from '../reinado-carnaval-datos.mjs';
import {MARGEN,VERDE,BORDE,crearPdfInstitucional,limpiarTextoPdf} from './pdf-institucional.mjs';

const PIE=259, INTERLINEADO=5;

export function nombrePdfReporte(actividad,id) {
  const nombre=actividad.actividad.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,'-').slice(0,60).replace(/^-|-$/g,'');
  return 'reporte-'+(nombre||id)+'.pdf';
}

export class FotosReporteInvalidas extends Error {
  constructor(actividad) { super('No están disponibles las cuatro fotos de «'+actividad+'».'); }
}

export async function generarPdfReporte({id,actividad,reporte,fotos,logo}) {
  const contexto=crearPdfInstitucional({
    titulo:'Reporte de actividad municipal',logo
  });
  const {doc}=contexto;
  const fecha=new Date(reporte.creado_en??0);
  const firma=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id+'\n'+reporte.creado_en));
  doc.setFileId(Array.from(new Uint8Array(firma).subarray(0,16),b=>b.toString(16).padStart(2,'0')).join(''));
  doc.setCreationDate(Number.isFinite(fecha.getTime())
    ?'D:'+fecha.toISOString().slice(0,19).replace(/[-T:]/g,'')+"+00'00'" : "D:19700101000000+00'00'");
  dibujarReporte(contexto,{actividad,reporte,fotos});
  contexto.numerarPaginas();
  return doc.output('arraybuffer');
}

export function crearPdfConsolidado(logo) {
  const contexto=crearPdfInstitucional({titulo:'Reportes de actividades municipales',logo});
  let cantidad=0;
  return {
    agregar(datos) {
      if(cantidad)contexto.doc.addPage();
      dibujarReporte(contexto,datos,++cantidad);
    },
    finalizar() {
      contexto.numerarPaginas();
      return contexto.doc.output('arraybuffer');
    }
  };
}

function dibujarReporte({doc,ancho,texto,colocarImagen,encabezado},{actividad,reporte,fotos},indice=0) {
  const contenido=ancho-2*MARGEN;
  if(!fotos||Object.keys(fotos).length!==4)throw new FotosReporteInvalidas(actividad.actividad);
  const evidencias=Array.from({length:4},(_,i)=>{
    try{
      const datos=urlFoto(fotos[i]);
      const imagen=doc.getImageProperties(datos);
      if(!imagen.width||!imagen.height||imagen.fileType!=='JPEG')throw new Error();
      return {datos,imagen};
    }catch{throw new FotosReporteInvalidas(actividad.actividad);}
  });

  let y=53;
  function reservar(alto) {
    if(y+alto<=PIE)return;
    doc.addPage();
    encabezado();
    y=53;
  }

  function bloque(campo,valor) {
    reservar(14);
    texto(campo,MARGEN,y,{size:9,color:VERDE,estilo:'bold'});
    y+=6;
    doc.setFont('helvetica','normal').setFontSize(11);
    for(const linea of doc.splitTextToSize(limpiarTextoPdf(valor),contenido)){
      reservar(INTERLINEADO);
      texto(linea,MARGEN,y);
      y+=INTERLINEADO;
    }
    y+=5;
  }

  encabezado();
  doc.setFont('helvetica','bold').setFontSize(17);
  for(const linea of doc.splitTextToSize(limpiarTextoPdf(actividad.actividad),contenido)){
    reservar(8);
    texto(linea,MARGEN,y,{size:17,estilo:'bold'});
    y+=8;
  }
  y+=4;
  const [programacion,...campos]=datosCorreoReporte(actividad,reporte);
  bloque('Fecha y hora programadas',programacion[1]);
  bloque('Fecha y hora de carga',horaCarga(actividad.creado_en));
  bloque('Fecha y hora del reporte',horaCarga(reporte.creado_en));
  for(const [campo,valor] of campos)bloque(campo,valor);

  doc.addPage();
  encabezado('Evidencia fotográfica');
  let inicio=51,altoFoto=98;
  if(indice){
    doc.setFont('helvetica','bold').setFontSize(11);
    const titulo=doc.splitTextToSize(limpiarTextoPdf(actividad.actividad),contenido);
    titulo.forEach((linea,i)=>texto(linea,MARGEN,48+i*INTERLINEADO,{estilo:'bold'}));
    inicio=48+titulo.length*INTERLINEADO+4;
    altoFoto=(PIE-inicio-8)/2;
  }
  const anchoFoto=(contenido-7)/2;
  evidencias.forEach(({datos,imagen},i)=>{
    const x=MARGEN+(i%2)*(anchoFoto+7),arriba=inicio+Math.floor(i/2)*(altoFoto+8);
    doc.setDrawColor(BORDE).setFillColor('#f5f8fa').roundedRect(x,arriba,anchoFoto,altoFoto,2,2,'FD');
    texto('Foto '+(i+1),x+4,arriba+7,{size:10,color:VERDE,estilo:'bold'});
    colocarImagen(datos,imagen,'JPEG','foto-'+indice+'-'+i,x+4,arriba+12,anchoFoto-8,altoFoto-16);
  });
}
