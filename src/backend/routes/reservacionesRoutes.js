import { Router } from "express";
import reservacionController from "../controllers/reservacionController.js";
import { getSigningSecret, verifyAdminToken } from "../auth/adminToken.js";
import requireAdmin from "../middleware/requireAdmin.js";
import requireRole from "../middleware/requireRole.js";
import { ADMIN_ROLES } from "../auth/adminRoles.js";

const router = Router();

const allowPublicOrAdminCreate = (req, res, next) => {
  const authorization = req.get("authorization");
  if (!authorization) return next();
  const match = authorization.match(/^Bearer ([^\s]+)$/i);
  const secret = getSigningSecret();
  const admin = match && secret ? verifyAdminToken(match[1], secret) : null;
  if (!admin) return res.status(401).json({ error: "La sesión administrativa no es válida." });
  if (admin.role !== ADMIN_ROLES.OWNER) {
    return res.status(403).json({ error: "Solo la dueña puede crear reservaciones desde el panel." });
  }
  req.admin = admin;
  return next();
};

/**
 * @swagger
 * /api/reservaciones:
 *   post:
 *     tags: [Reservaciones]
 *     summary: Crear una reservación
 *     description: Las solicitudes públicas crean o reutilizan el cliente por correo y quedan PENDIENTE. Una solicitud con token administrativo válido usa un cliente existente y queda CONFIRMADA.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ReservacionActualizacion'
 *             required: [nombre, email, tipoSesion]
 *             properties:
 *               nombre:
 *                 type: string
 *               email:
 *                 type: string
 *                 format: email
 *               telefono:
 *                 type: string
 *               tipoSesion:
 *                 type: string
 *               fecha:
 *                 type: string
 *                 format: date-time
 *                 nullable: true
 *               fechaHora:
 *                 type: string
 *                 description: Fecha y hora local de Lima en formato YYYY-MM-DDTHH:mm; obligatoria para solicitudes públicas excepto Membresías.
 *                 example: '2026-12-18T15:30'
 *               hora:
 *                 type: string
 *               mensaje:
 *                 type: string
 *     responses:
 *       201:
 *         description: Reservación creada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Reservacion'
 *       400:
 *         description: Datos o estado inválidos.
 */
router.post("/", allowPublicOrAdminCreate, reservacionController.create);
/**
 * @swagger
 * /api/reservaciones:
 *   get:
 *     tags: [Reservaciones]
 *     summary: Listar reservaciones
 *     description: Incluye el cliente asociado. Requiere autenticación administrativa.
 *     responses:
 *       200:
 *         description: Lista de reservaciones.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Reservacion'
 */
router.get("/", requireAdmin, requireRole(ADMIN_ROLES.OWNER), reservacionController.list);

/**
 * @swagger
 * /api/reservaciones/disponibilidad:
 *   get:
 *     tags: [Reservaciones]
 *     summary: Consultar disponibilidad de reservaciones
 *     description: Devuelve únicamente intervalos ocupados de Google Calendar y Neon, sin detalles privados de los eventos.
 *     parameters:
 *       - in: query
 *         name: desde
 *         required: true
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: hasta
 *         required: true
 *         description: Fecha final exclusiva.
 *         schema:
 *           type: string
 *           format: date
 *     responses:
 *       200:
 *         description: Intervalos ocupados verificados para la zona horaria America/Lima.
 *       400:
 *         description: Rango de fechas inválido.
 *       503:
 *         description: Google Calendar no está configurado o no está disponible.
 */
router.get("/disponibilidad", reservacionController.availability);

/**
 * @swagger
 * /api/reservaciones/{id}:
 *   get:
 *     tags: [Reservaciones]
 *     summary: Obtener una reservación
 *     description: Requiere autenticación administrativa.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Reservación encontrada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Reservacion'
 *       404:
 *         description: Reservación no encontrada.
 */
router.get("/:id", requireAdmin, requireRole(ADMIN_ROLES.OWNER), reservacionController.getById);
/**
 * @swagger
 * /api/reservaciones/{id}:
 *   patch:
 *     tags: [Reservaciones]
 *     summary: Actualizar una reservación
 *     description: Permite actualizar por separado los datos de agenda, el estado de la reservación o el estado del pago. Requiere autenticación administrativa.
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
 *     responses:
 *       200:
 *         description: Reservación actualizada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Reservacion'
 *       404:
 *         description: Reservación no encontrada.
 */
router.patch("/:id", requireAdmin, requireRole(ADMIN_ROLES.OWNER), reservacionController.update);
/**
 * @swagger
 * /api/reservaciones/{id}:
 *   delete:
 *     tags: [Reservaciones]
 *     summary: Eliminar una reservación
 *     description: Requiere autenticación administrativa.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Reservación y, si ya no tenía otras reservaciones, cliente eliminados.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 reservacionId:
 *                   type: integer
 *                 clienteId:
 *                   type: integer
 *                   nullable: true
 *                 clienteEliminado:
 *                   type: boolean
 *       404:
 *         description: Reservación no encontrada.
 */
router.delete("/:id", requireAdmin, requireRole(ADMIN_ROLES.OWNER), reservacionController.remove);

export default router;
