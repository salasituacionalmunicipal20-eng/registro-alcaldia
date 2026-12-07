import {LIMITE_FOTO} from './reinado-carnaval-datos.mjs?v=20261207-perfil';

export async function prepararFoto(archivo) {
  if (!archivo || !archivo.type.startsWith('image/')) throw new Error('Selecciona una imagen de la candidata.');
  if (archivo.size > 16 * 1024 * 1024) throw new Error('Selecciona una imagen de hasta 16 MB.');
  const local = URL.createObjectURL(archivo);
  try {
    const imagen = new Image();
    imagen.src = local;
    await imagen.decode();
    const ladoMayor = Math.max(imagen.naturalWidth, imagen.naturalHeight);
    if (!ladoMayor) throw new Error();
    const escala = Math.min(1, 900 / ladoMayor);
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(imagen.naturalWidth * escala));
    lienzo.height = Math.max(1, Math.round(imagen.naturalHeight * escala));
    const contexto = lienzo.getContext('2d', {alpha: false});
    contexto.fillStyle = '#fff';
    contexto.fillRect(0, 0, lienzo.width, lienzo.height);
    contexto.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    for (const calidad of [.8, .67, .54]) {
      const url = lienzo.toDataURL('image/jpeg', calidad);
      const datos = url.split(',')[1]?.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
      if (datos?.startsWith('_9j_') && datos.length <= LIMITE_FOTO) return {url, datos};
    }
  } catch {
    throw new Error('No se pudo abrir la foto. Selecciona otra imagen en JPG o PNG.');
  } finally {
    URL.revokeObjectURL(local);
  }
  throw new Error('No se pudo preparar la imagen. Selecciona una foto más pequeña.');
}
