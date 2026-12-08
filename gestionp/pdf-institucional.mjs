import {jsPDF} from 'jspdf';

export const MARGEN=17;
export const MARINO='#172e42', VERDE='#0e6258', SECUNDARIO='#43596a', BORDE='#d6e3e9';
export const limpiarTextoPdf=valor=>String(valor??'').normalize('NFC').replace(/\r\n?/g,'\n')
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').trim()||'—';

export function crearPdfInstitucional({titulo,logo,orientation='portrait'}) {
  const doc=new jsPDF({format:'letter',unit:'mm',orientation,compress:true,putOnlyUsedFonts:true});
  const {getWidth,getHeight}=doc.internal.pageSize;
  const ancho=getWidth(),alto=getHeight();
  const escudo=doc.getImageProperties(logo);
  doc.setProperties({title:titulo,author:'Alcaldía de Cristóbal Rojas'});

  function texto(valor,x,y,{size=11,color=MARINO,estilo='normal',align='left'}={}) {
    doc.setFont('helvetica',estilo).setFontSize(size).setTextColor(color);
    doc.text(valor,x,y,{align});
  }

  function colocarImagen(datos,imagen,tipo,alias,x,y,w,h) {
    const escala=Math.min(w/imagen.width,h/imagen.height);
    const iw=imagen.width*escala,ih=imagen.height*escala;
    doc.addImage(datos,tipo,x+(w-iw)/2,y+(h-ih)/2,iw,ih,alias);
  }

  function encabezado(tituloPagina=titulo) {
    doc.setFillColor(MARINO).rect(0,0,ancho,38,'F');
    doc.setFillColor(VERDE).rect(0,38,ancho,1.5,'F');
    doc.setFillColor('#ffffff').roundedRect(MARGEN,7,25,24,2,2,'F');
    colocarImagen(logo,escudo,'PNG','escudo',MARGEN+2,9,21,20);
    texto('Alcaldía de Cristóbal Rojas',48,16,{size:10,color:'#cce8e3'});
    texto(tituloPagina,48,27,{size:20,color:'#ffffff',estilo:'bold'});
  }

  function numerarPaginas() {
    const total=doc.getNumberOfPages();
    for(let pagina=1;pagina<=total;pagina++){
      const corte=alto-13.4,base=alto-7.4;
      doc.setPage(pagina).setDrawColor(BORDE).line(MARGEN,corte,ancho-MARGEN,corte);
      texto('Gestión Municipal · Alcaldía de Cristóbal Rojas',MARGEN,base,{size:8,color:SECUNDARIO});
      texto('Página '+pagina+' de '+total,ancho-MARGEN,base,{size:8,color:SECUNDARIO,align:'right'});
    }
  }

  return {doc,ancho,alto,texto,colocarImagen,encabezado,numerarPaginas};
}
