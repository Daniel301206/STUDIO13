import assert from 'node:assert/strict';
import test from 'node:test';
import { subirImagenesEnSecuencia } from './subidasGaleria.js';

test('completa cinco subidas consecutivas con un FormData nuevo y sin concurrencia', async () => {
  const imagenes = Array.from({ length: 5 }, (_, indice) => ({ nombre: `imagen-${indice + 1}.jpg`, archivo: `archivo-${indice + 1}` }));
  const formularios = new Set();
  const confirmadas = [];
  let peticionesActivas = 0;
  let maximoPeticionesActivas = 0;

  const subidas = await subirImagenesEnSecuencia(imagenes, {
    comprimir: async (archivo) => archivo,
    crearFormulario: (imagen, archivo) => {
      const formulario = new FormData();
      formulario.append('nombre', imagen.nombre);
      formulario.append('imagen', archivo);
      assert.equal(formularios.has(formulario), false);
      formularios.add(formulario);
      return formulario;
    },
    enviar: async (_imagen, formulario) => {
      peticionesActivas += 1;
      maximoPeticionesActivas = Math.max(maximoPeticionesActivas, peticionesActivas);
      assert.equal(formularios.has(formulario), true);
      await new Promise((resolver) => setTimeout(resolver, 1));
      peticionesActivas -= 1;
      return { ok: true };
    },
    leerRespuesta: async (_respuesta, imagen) => ({ id: confirmadas.length + 1, nombre: imagen.nombre }),
    confirmar: async (_imagen, resultado) => { confirmadas.push(resultado); },
  });

  assert.equal(subidas, 5);
  assert.equal(formularios.size, 5);
  assert.equal(confirmadas.length, 5);
  assert.equal(maximoPeticionesActivas, 1);
});

test('mantiene el detalle de un error de compresión para no confundirlo con la red', async () => {
  await assert.rejects(
    subirImagenesEnSecuencia([{ nombre: 'fallida.jpg', archivo: {} }], {
      comprimir: async () => { throw new TypeError('El dispositivo no pudo decodificar la imagen'); },
      crearFormulario: () => new FormData(),
      enviar: async () => ({ ok: true }),
      leerRespuesta: async () => ({}),
      confirmar: async () => undefined,
    }),
    /No se pudo preparar la imagen "fallida.jpg": El dispositivo no pudo decodificar la imagen/,
  );
});

test('identifica por separado el error de red durante el envío', async () => {
  await assert.rejects(
    subirImagenesEnSecuencia([{ nombre: 'fallida.jpg', archivo: {} }], {
      comprimir: async (archivo) => archivo,
      crearFormulario: () => new FormData(),
      enviar: async () => { throw new TypeError('Failed to fetch'); },
      leerRespuesta: async () => ({}),
      confirmar: async () => undefined,
    }),
    /No se pudo enviar la imagen "fallida.jpg" al servidor: Failed to fetch/,
  );
});

test('conserva el progreso confirmado si falla una imagen posterior', async () => {
  const confirmadas = [];
  await assert.rejects(
    subirImagenesEnSecuencia([
      { nombre: 'primera.jpg', archivo: {} },
      { nombre: 'segunda.jpg', archivo: {} },
    ], {
      comprimir: async (archivo) => archivo,
      crearFormulario: () => new FormData(),
      enviar: async (imagen) => {
        if (imagen.nombre === 'segunda.jpg') throw new TypeError('Failed to fetch');
        return { ok: true };
      },
      leerRespuesta: async (_respuesta, imagen) => imagen,
      confirmar: async (_imagen, resultado) => { confirmadas.push(resultado.nombre); },
    }),
    (error) => error.subidas === 1 && /segunda\.jpg/.test(error.message),
  );
  assert.deepEqual(confirmadas, ['primera.jpg']);
});
