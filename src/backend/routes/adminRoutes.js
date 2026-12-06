import { Router } from "express";
import galeriaController from "../controllers/galeriaController.js";
import imagenController from "../controllers/imagenController.js";
import publicidadController from "../controllers/publicidadController.js";
import paqueteController from "../controllers/paqueteController.js";
import planMembresiaController from "../controllers/planMembresiaController.js";
import servicioController from "../controllers/servicioController.js";
import campaniaController from "../controllers/campaniaController.js";
import pushController from "../controllers/pushController.js";
import upload, { uploadGallery } from "../config/multer.js";

const router = Router();

/**
 * @swagger
 * /api/admin/push/config:
 *   get:
 *     tags: [Notificaciones]
 *     summary: Consultar la configuración de Web Push
 *     description: Devuelve si el backend tiene las claves VAPID y, si están disponibles, la clave pública necesaria para suscribir el navegador. Requiere una sesión de la dueña.
 *     security:
 *       - BearerAuth: []
 *     responses:
 *       200:
 *         description: Configuración pública de Web Push.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 enabled:
 *                   type: boolean
 *                 publicKey:
 *                   type: string
 *                   nullable: true
 *                 reason:
 *                   type: string
 *                   nullable: true
 *       401:
 *         description: Sesión administrativa no válida.
 */
router.get("/push/config", pushController.config);

/**
 * @swagger
 * /api/admin/push/suscripciones:
 *   post:
 *     tags: [Notificaciones]
 *     summary: Registrar un dispositivo para avisos
 *     description: Guarda o actualiza la suscripción Web Push del dispositivo actual, asociada a la cuenta de la dueña. Se admiten varios dispositivos. Solo la dueña autenticada puede usar este endpoint.
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [subscription]
 *             properties:
 *               subscription:
 *                 type: object
 *                 description: Resultado de PushSubscription.toJSON().
 *     responses:
 *       201:
 *         description: Suscripción creada.
 *       200:
 *         description: Suscripción actualizada.
 *       400:
 *         description: Suscripción inválida.
 *       409:
 *         description: Se alcanzó el límite de dispositivos.
 *       503:
 *         description: Web Push no está configurado en el servidor.
 *   delete:
 *     tags: [Notificaciones]
 *     summary: Desactivar un dispositivo
 *     description: Elimina la suscripción del endpoint indicado si pertenece a la cuenta autenticada.
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [endpoint]
 *             properties:
 *               endpoint:
 *                 type: string
 *     responses:
 *       200:
 *         description: Suscripción eliminada o inexistente.
 *       400:
 *         description: Endpoint inválido.
 */
router.post("/push/suscripciones", pushController.subscribe);
router.delete("/push/suscripciones", pushController.unsubscribe);

/**
 * @swagger
 * /api/admin/push/prueba:
 *   post:
 *     tags: [Notificaciones]
 *     summary: Enviar una notificación de prueba
 *     description: Envía un aviso fijo al dispositivo indicado o a todos los dispositivos de la cuenta. Solo la dueña autenticada puede usarlo.
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               endpoint:
 *                 type: string
 *     responses:
 *       200:
 *         description: Notificación aceptada por el servicio push.
 *       502:
 *         description: No se pudo entregar la notificación.
 *       503:
 *         description: Web Push no está configurado en el servidor.
 */
router.post("/push/prueba", pushController.test);

router.get("/imagenes", imagenController.listAdmin);
router.get("/galerias", galeriaController.list);
router.get("/servicios", servicioController.list);
router.get("/publicidad", publicidadController.listAdmin);
router.post("/publicidad", upload.single("imagen"), publicidadController.create);
router.patch("/publicidad/:id/publicacion", publicidadController.setPublished);
router.patch("/publicidad/:id", publicidadController.update);
router.get("/publicidad/:id/consultas", publicidadController.listInquiries);
router.delete("/publicidad/:id", publicidadController.remove);
router.get("/campanias", campaniaController.listAdmin);
router.post("/campanias", upload.single("imagen"), campaniaController.create);
router.patch("/campanias/:id", upload.single("imagen"), campaniaController.update);
router.patch("/campanias/:id/publicacion", campaniaController.setEnabled);
router.delete("/campanias/:id", campaniaController.remove);

/**
 * @swagger
 * /api/admin/imagenes:
 *   post:
 *     tags: [Imágenes]
 *     summary: Crear una imagen
 *     description: Crea un registro por JSON o sube una imagen de galería desde multipart/form-data. Toda imagen de galería se publica automáticamente. Las imágenes de galería admiten archivos de hasta 30 MB y se redimensionan a un máximo de 1920 px de ancho y convierten a WebP calidad 80 antes de almacenarse.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [nombre, url, seccion]
 *             properties:
 *               nombre:
 *                 type: string
 *               url:
 *                 type: string
 *               seccion:
 *                 type: string
 *               descripcion:
 *                 type: string
 *               publicId:
 *                 type: string
 *               orden:
 *                 type: integer
 *               enfoqueX:
 *                 type: integer
 *                 minimum: 0
 *                 maximum: 100
 *               enfoqueY:
 *                 type: integer
 *                 minimum: 0
 *                 maximum: 100
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [nombre, seccion, imagen]
 *             properties:
 *               nombre:
 *                 type: string
 *               seccion:
 *                 type: string
 *               enfoqueX:
 *                 type: integer
 *                 minimum: 0
 *                 maximum: 100
 *               enfoqueY:
 *                 type: integer
 *                 minimum: 0
 *                 maximum: 100
 *               imagen:
 *                 type: string
 *                 format: binary
 *     responses:
 *       201:
 *         description: Imagen creada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Imagen'
 *       400:
 *         description: Datos inválidos.
 *       413:
 *         description: El archivo supera el límite de 30 MB.
 */
router.post("/imagenes", uploadGallery.single("imagen"), imagenController.create);
/**
 * @swagger
 * /api/admin/imagenes/{id}:
 *   patch:
 *     tags: [Imágenes]
 *     summary: Actualizar una imagen
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ImagenActualizacion'
 *     responses:
 *       200:
 *         description: Imagen actualizada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Imagen'
 *       404:
 *         description: Imagen no encontrada.
 */
router.patch("/imagenes/:id", uploadGallery.single("imagen"), imagenController.update);
/**
 * @swagger
 * /api/admin/imagenes/{id}:
 *   delete:
 *     tags: [Imágenes]
 *     summary: Eliminar una imagen
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Imagen eliminada.
 *       404:
 *         description: Imagen no encontrada.
 */
router.delete("/imagenes/:id", imagenController.remove);

/**
 * @swagger
 * /api/admin/galerias:
 *   post:
 *     tags: [Galerías]
 *     summary: Crear una galería
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [nombre, slug]
 *             properties:
 *               nombre:
 *                 type: string
 *               slug:
 *                 type: string
 *               descripcion:
 *                 type: string
 *               orden:
 *                 type: integer
 *               activo:
 *                 type: boolean
 *     responses:
 *       201:
 *         description: Galería creada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Galeria'
 *       400:
 *         description: Datos inválidos.
 */
router.post("/galerias", galeriaController.create);
/**
 * @swagger
 * /api/admin/galerias/{id}:
 *   patch:
 *     tags: [Galerías]
 *     summary: Actualizar una galería
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/GaleriaActualizacion'
 *     responses:
 *       200:
 *         description: Galería actualizada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Galeria'
 *       404:
 *         description: Galería no encontrada.
 */
router.patch("/galerias/:id", galeriaController.update);
/**
 * @swagger
 * /api/admin/galerias/{id}:
 *   delete:
 *     tags: [Galerías]
 *     summary: Eliminar una galería
 *     description: También elimina sus imágenes relacionadas por la cascada definida en Prisma.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Galería eliminada.
 *       404:
 *         description: Galería no encontrada.
 */
router.delete("/galerias/:id", galeriaController.remove);
/**
 * @swagger
 * /api/admin/galerias/{id}/imagenes:
 *   post:
 *     tags: [Galerías]
 *     summary: Añadir una imagen a una galería
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PaqueteActualizacion'
 *             required: [url]
 *             properties:
 *               url:
 *                 type: string
 *               titulo:
 *                 type: string
 *               descripcion:
 *                 type: string
 *               publicId:
 *                 type: string
 *               orden:
 *                 type: integer
 *               activo:
 *                 type: boolean
 *     responses:
 *       201:
 *         description: Imagen agregada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GaleriaImagen'
 *       404:
 *         description: Galería no encontrada.
 */
router.post("/galerias/:id/imagenes", galeriaController.addImage);
/**
 * @swagger
 * /api/admin/galerias/{id}/imagenes/{imagenId}:
 *   patch:
 *     tags: [Galerías]
 *     summary: Actualizar una imagen de galería
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *       - in: path
 *         name: imagenId
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/GaleriaImagenActualizacion'
 *     responses:
 *       200:
 *         description: Imagen actualizada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GaleriaImagen'
 *       404:
 *         description: Imagen de galería no encontrada.
 */
router.patch("/galerias/:id/imagenes/:imagenId", galeriaController.updateImage);
/**
 * @swagger
 * /api/admin/galerias/{id}/imagenes/{imagenId}:
 *   delete:
 *     tags: [Galerías]
 *     summary: Eliminar una imagen de galería
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *       - in: path
 *         name: imagenId
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Imagen de galería eliminada.
 *       404:
 *         description: Imagen de galería no encontrada.
 */
router.delete("/galerias/:id/imagenes/:imagenId", galeriaController.removeImage);

/**
 * @swagger
 * /api/admin/servicios:
 *   post:
 *     tags: [Servicios]
 *     summary: Crear un servicio
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [nombre]
 *             properties:
 *               nombre:
 *                 type: string
 *               descripcion:
 *                 type: string
 *               precio:
 *                 type: number
 *               imagenUrl:
 *                 type: string
 *               publicId:
 *                 type: string
 *               orden:
 *                 type: integer
 *               activo:
 *                 type: boolean
 *     responses:
 *       201:
 *         description: Servicio creado.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Servicio'
 */
router.post("/servicios", servicioController.create);
/**
 * @swagger
 * /api/admin/servicios/{id}:
 *   patch:
 *     tags: [Servicios]
 *     summary: Actualizar un servicio
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ServicioActualizacion'
 *     responses:
 *       200:
 *         description: Servicio actualizado.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Servicio'
 *       404:
 *         description: Servicio no encontrado.
 */
router.patch("/servicios/:id", servicioController.update);
/**
 * @swagger
 * /api/admin/servicios/{id}:
 *   delete:
 *     tags: [Servicios]
 *     summary: Eliminar un servicio
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Servicio eliminado.
 *       404:
 *         description: Servicio no encontrado.
 */
router.delete("/servicios/:id", servicioController.remove);

router.get("/paquetes", paqueteController.listAdmin);
/**
 * @swagger
 * /api/admin/paquetes:
 *   get:
 *     tags: [Paquetes]
 *     summary: Listar todos los paquetes para administración
 *     responses:
 *       200:
 *         description: Paquetes publicados y ocultos con sus beneficios.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Paquete'
 *   post:
 *     tags: [Paquetes]
 *     summary: Crear un paquete
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [nombre]
 *             properties:
 *               nombre:
 *                 type: string
 *               descripcion:
 *                 type: string
 *               precio:
 *                 type: number
 *               imagenUrl:
 *                 type: string
 *               publicId:
 *                 type: string
 *               orden:
 *                 type: integer
 *               activo:
 *                 type: boolean
 *     responses:
 *       201:
 *         description: Paquete creado.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Paquete'
 */
router.post("/paquetes", paqueteController.create);
/**
 * @swagger
 * /api/admin/paquetes/{id}:
 *   patch:
 *     tags: [Paquetes]
 *     summary: Actualizar un paquete
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PaqueteActualizacion'
 *     responses:
 *       200:
 *         description: Paquete actualizado.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Paquete'
 *       404:
 *         description: Paquete no encontrado.
 */
router.patch("/paquetes/:id", paqueteController.update);
/**
 * @swagger
 * /api/admin/paquetes/{id}:
 *   delete:
 *     tags: [Paquetes]
 *     summary: Eliminar un paquete
 *     description: También elimina sus características relacionadas por la cascada definida en Prisma.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Paquete eliminado.
 *       404:
 *         description: Paquete no encontrado.
 */
router.delete("/paquetes/:id", paqueteController.remove);
/**
 * @swagger
 * /api/admin/paquetes/{id}/caracteristicas:
 *   post:
 *     tags: [Paquetes]
 *     summary: Añadir una característica a un paquete
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [nombre]
 *             properties:
 *               nombre:
 *                 type: string
 *               orden:
 *                 type: integer
 *     responses:
 *       201:
 *         description: Característica agregada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PaqueteCaracteristica'
 *       404:
 *         description: Paquete no encontrado.
 */
router.post("/paquetes/:id/caracteristicas", paqueteController.addCharacteristic);
/**
 * @swagger
 * /api/admin/paquetes/{id}/caracteristicas/{caracteristicaId}:
 *   patch:
 *     tags: [Paquetes]
 *     summary: Actualizar una característica
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *       - in: path
 *         name: caracteristicaId
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PaqueteCaracteristicaActualizacion'
 *     responses:
 *       200:
 *         description: Característica actualizada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PaqueteCaracteristica'
 *       404:
 *         description: Característica no encontrada.
 */
router.patch(
  "/paquetes/:id/caracteristicas/:caracteristicaId",
  paqueteController.updateCharacteristic,
);
/**
 * @swagger
 * /api/admin/paquetes/{id}/caracteristicas/{caracteristicaId}:
 *   delete:
 *     tags: [Paquetes]
 *     summary: Eliminar una característica
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *       - in: path
 *         name: caracteristicaId
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Característica eliminada.
 *       404:
 *         description: Característica no encontrada.
 */
router.delete(
  "/paquetes/:id/caracteristicas/:caracteristicaId",
  paqueteController.removeCharacteristic,
);

/**
 * @swagger
 * /api/admin/planes-membresia:
 *   get:
 *     tags: [Planes de membresía]
 *     summary: Listar planes de membresía para administración
 *     responses:
 *       200:
 *         description: Lista de planes con cantidad de membresías adquiridas.
 */
router.get("/planes-membresia", planMembresiaController.listAdmin);
/**
 * @swagger
 * /api/admin/planes-membresia:
 *   post:
 *     tags: [Planes de membresía]
 *     summary: Crear un plan de membresía
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [nombre, descripcion, precio, periodo, beneficiosItems]
 *             properties:
 *               nombre:
 *                 type: string
 *               descripcion:
 *                 type: string
 *               precio:
 *                 type: number
 *               duracionDias:
 *                 type: integer
 *               periodo:
 *                 type: string
 *                 enum: [MENSUAL, TRIMESTRAL, ANUAL]
 *               limiteSesiones:
 *                 type: integer
 *                 nullable: true
 *               beneficiosItems:
 *                 type: array
 *                 items:
 *                   type: string
 *               activo:
 *                 type: boolean
 *               orden:
 *                 type: integer
 *     responses:
 *       201:
 *         description: Plan creado.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PlanMembresia'
 */
router.post("/planes-membresia", planMembresiaController.create);
/**
 * @swagger
 * /api/admin/planes-membresia/{id}:
 *   patch:
 *     tags: [Planes de membresía]
 *     summary: Actualizar un plan de membresía
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PlanMembresiaActualizacion'
 *     responses:
 *       200:
 *         description: Plan actualizado.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PlanMembresia'
 *       404:
 *         description: Plan no encontrado.
 */
router.patch("/planes-membresia/:id", planMembresiaController.update);
/**
 * @swagger
 * /api/admin/planes-membresia/{id}:
 *   delete:
 *     tags: [Planes de membresía]
 *     summary: Eliminar un plan de membresía
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Plan eliminado.
 *       404:
 *         description: Plan no encontrado.
 */
router.delete("/planes-membresia/:id", planMembresiaController.remove);

export default router;
