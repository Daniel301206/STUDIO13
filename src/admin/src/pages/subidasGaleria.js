const detalleError = (error) => error instanceof Error ? error.message : String(error);

export async function subirImagenesEnSecuencia(imagenes, { comprimir, crearFormulario, enviar, leerRespuesta, confirmar }) {
  let subidas = 0;

  for (const imagen of imagenes) {
    try {
      let archivo;
      try {
        archivo = await comprimir(imagen.archivo);
      } catch (error) {
        throw new Error(`No se pudo preparar la imagen "${imagen.nombre}": ${detalleError(error)}`, { cause: error });
      }

      const formulario = crearFormulario(imagen, archivo);
      let respuesta;
      try {
        respuesta = await enviar(imagen, formulario);
      } catch (error) {
        throw new Error(`No se pudo enviar la imagen "${imagen.nombre}" al servidor: ${detalleError(error)}`, { cause: error });
      }

      const resultado = await leerRespuesta(respuesta, imagen);
      await confirmar(imagen, resultado);
      subidas += 1;
    } catch (error) {
      const fallo = error instanceof Error ? error : new Error(String(error));
      fallo.subidas = subidas;
      throw fallo;
    }
  }

  return subidas;
}
