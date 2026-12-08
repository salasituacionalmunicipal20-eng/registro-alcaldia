import {jsPDF} from 'jspdf';
import {datosCorreoReporte,horaCarga} from './datos.mjs';
import {urlFoto} from '../reinado-carnaval-datos.mjs';

const MARGEN=17, PIE=259, INTERLINEADO=5;
const MARINO='#172e42', VERDE='#0e6258', SECUNDARIO='#43596a', BORDE='#d6e3e9';
const limpiar=valor=>String(valor??'').normalize('NFC').replace(/\r\n?/g,'\n')
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').trim()||'—';

export function nombrePdfReporte(actividad,id) {
  const nombre=actividad.actividad.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,'-').slice(0,60).replace(/^-|-$/g,'');
  return 'reporte-'+(nombre||id)+'.pdf';
}

export class FotosReporteInvalidas extends Error {}

export async function generarPdfReporte({id,actividad,reporte,fotos,logo}) {
  const doc=new jsPDF({format:'letter',unit:'mm',compress:true,putOnlyUsedFonts:true});
  const ancho=doc.internal.pageSize.getWidth();
  const contenido=ancho-2*MARGEN;
  const fecha=new Date(reporte.creado_en??0);
  const firma=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id+'\n'+reporte.creado_en));
  doc.setFileId(Array.from(new Uint8Array(firma).subarray(0,16),b=>b.toString(16).padStart(2,'0')).join(''));
  doc.setCreationDate(Number.isFinite(fecha.getTime())
    ?'D:'+fecha.toISOString().slice(0,19).replace(/[-T:]/g,'')+"+00'00'" : "D:19700101000000+00'00'");
  doc.setProperties({title:'Reporte de actividad municipal',author:'Alcaldía de Cristóbal Rojas'});
  const escudo=doc.getImageProperties(logo);

  if(!fotos||Object.keys(fotos).length!==4)throw new FotosReporteInvalidas();
  const evidencias=Array.from({length:4},(_,i)=>{
    try{
      const datos=urlFoto(fotos[i]);
      const imagen=doc.getImageProperties(datos);
      if(!imagen.width||!imagen.height||imagen.fileType!=='JPEG')throw new Error();
      return {datos,imagen};
    }catch{throw new FotosReporteInvalidas();}
  });

  function texto(valor,x,y,{size=11,color=MARINO,estilo='normal',align='left'}={}) {
    doc.setFont('helvetica',estilo).setFontSize(size).setTextColor(color);
    doc.text(valor,x,y,{align});
  }

  function colocarImagen(datos,imagen,tipo,alias,x,y,w,h) {
    const escala=Math.min(w/imagen.width,h/imagen.height);
    const iw=imagen.width*escala,ih=imagen.height*escala;
    doc.addImage(datos,tipo,x+(w-iw)/2,y+(h-ih)/2,iw,ih,alias);
  }

  function encabezado(titulo) {
    doc.setFillColor(MARINO).rect(0,0,ancho,38,'F');
    doc.setFillColor(VERDE).rect(0,38,ancho,1.5,'F');
    doc.setFillColor('#ffffff').roundedRect(MARGEN,7,25,24,2,2,'F');
    colocarImagen(logo,escudo,'PNG','escudo',MARGEN+2,9,21,20);
    texto('Alcaldía de Cristóbal Rojas',48,16,{size:10,color:'#cce8e3'});
    texto(titulo,48,27,{size:20,color:'#ffffff',estilo:'bold'});
  }

  let y=53;
  function reservar(alto) {
    if(y+alto<=PIE)return;
    doc.addPage();
    encabezado('Reporte de actividad municipal');
    y=53;
  }

  function bloque(campo,valor) {
    reservar(14);
    texto(campo,MARGEN,y,{size:9,color:VERDE,estilo:'bold'});
    y+=6;
    doc.setFont('helvetica','normal').setFontSize(11);
    for(const linea of doc.splitTextToSize(limpiar(valor),contenido)){
      reservar(INTERLINEADO);
      texto(linea,MARGEN,y);
      y+=INTERLINEADO;
    }
    y+=5;
  }

  encabezado('Reporte de actividad municipal');
  doc.setFont('helvetica','bold').setFontSize(17);
  for(const linea of doc.splitTextToSize(limpiar(actividad.actividad),contenido)){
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
  const anchoFoto=(contenido-7)/2,altoFoto=98;
  evidencias.forEach(({datos,imagen},i)=>{
    const x=MARGEN+(i%2)*(anchoFoto+7),arriba=51+Math.floor(i/2)*(altoFoto+8);
    doc.setDrawColor(BORDE).setFillColor('#f5f8fa').roundedRect(x,arriba,anchoFoto,altoFoto,2,2,'FD');
    texto('Foto '+(i+1),x+4,arriba+7,{size:10,color:VERDE,estilo:'bold'});
    colocarImagen(datos,imagen,'JPEG','foto-'+i,x+4,arriba+12,anchoFoto-8,altoFoto-16);
  });

  const total=doc.getNumberOfPages();
  for(let pagina=1;pagina<=total;pagina++){
    doc.setPage(pagina).setDrawColor(BORDE).line(MARGEN,266,ancho-MARGEN,266);
    texto('Gestión Municipal · Alcaldía de Cristóbal Rojas',MARGEN,272,{size:8,color:SECUNDARIO});
    texto('Página '+pagina+' de '+total,ancho-MARGEN,272,{size:8,color:SECUNDARIO,align:'right'});
  }
  return doc.output('arraybuffer');
}
