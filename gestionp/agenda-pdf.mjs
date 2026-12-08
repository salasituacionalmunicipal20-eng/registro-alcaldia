import {COLUMNAS_AGENDA,filaAgenda,horaCarga} from './datos.mjs';
import {MARGEN,MARINO,SECUNDARIO,BORDE,crearPdfInstitucional,limpiarTextoPdf} from './pdf-institucional.mjs';

const TIPO_TEXTO=10, INTERLINEADO=4.5;

export function generarPdfAgenda(actividades,logo,fechaDescarga) {
  const {doc,ancho,alto,texto,encabezado,numerarPaginas}=crearPdfInstitucional({
    titulo:'Agenda de actividades',logo,orientation:'landscape'
  });
  const contenido=ancho-2*MARGEN;
  const anchos=[25,18,87,79,contenido-209];
  const posiciones=[MARGEN];
  for(const w of anchos.slice(0,-1))posiciones.push(posiciones.at(-1)+w);
  const cantidad=new Intl.NumberFormat('es-VE').format(actividades.length);
  const corte=alto-19;

  function encabezadoTabla() {
    encabezado();
    texto(cantidad+(actividades.length===1?' actividad':' actividades')+' · Hora de Venezuela',
      MARGEN,49,{size:10,color:SECUNDARIO});
    texto('Generado el '+horaCarga(fechaDescarga),ancho-MARGEN,49,{size:10,color:SECUNDARIO,align:'right'});
    doc.setFillColor(MARINO).rect(MARGEN,55,contenido,9,'F');
    COLUMNAS_AGENDA.forEach((campo,i)=>texto(campo,posiciones[i]+3,61,{
      size:TIPO_TEXTO,color:'#ffffff',estilo:'bold'
    }));
    return 64;
  }

  let y=encabezadoTabla();
  actividades.forEach((actividad,indice)=>{
    doc.setFont('helvetica','normal').setFontSize(TIPO_TEXTO);
    const celdas=filaAgenda(actividad).map((v,i)=>
      doc.splitTextToSize(limpiarTextoPdf(v).replace(/\s+/g,' '),anchos[i]-6));
    const altura=6+Math.max(...celdas.map(c=>c.length))*INTERLINEADO;
    if(y+altura>corte){
      doc.addPage();
      y=encabezadoTabla();
    }
    doc.setFillColor(indice%2?'#f4f8fa':'#ffffff').rect(MARGEN,y,contenido,altura,'F');
    doc.setDrawColor(BORDE).line(MARGEN,y+altura,ancho-MARGEN,y+altura);
    celdas.forEach((lineas,i)=>lineas.forEach((linea,j)=>texto(linea,posiciones[i]+3,
      y+5.5+j*INTERLINEADO,{size:TIPO_TEXTO})));
    y+=altura;
  });

  numerarPaginas();
  return doc.output('arraybuffer');
}
