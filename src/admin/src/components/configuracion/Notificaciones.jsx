import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  activarNotificaciones,
  consultarConfiguracion,
  desactivarNotificaciones,
  enviarNotificacionPrueba,
  esIOS,
  esModoAplicacion,
  obtenerSuscripcionActual,
  soportaNotificacionesPush,
} from "../../push/notificaciones.js";
import TarjetaConfiguracion from "./TarjetaConfiguracion.jsx";

const botonPrincipal = "border border-[#a51c1c] bg-[#a51c1c] px-4 py-2.5 text-xs font-semibold! text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:opacity-60";
const botonSecundario = "border border-neutral-800 bg-white px-4 py-2.5 text-xs font-semibold! text-neutral-900 transition-colors hover:border-[#a51c1c] hover:text-[#a51c1c] disabled:cursor-not-allowed disabled:opacity-60";

export default function Notificaciones() {
  const navigate = useNavigate();
  const [configuracion, setConfiguracion] = useState(null);
  const [suscripcion, setSuscripcion] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  const ios = esIOS();
  const instalada = esModoAplicacion();
  const soportado = soportaNotificacionesPush();
  const permiso = typeof Notification !== "undefined" ? Notification.permission : "unsupported";
  const activo = Boolean(suscripcion) && permiso === "granted" && configuracion?.enabled;

  useEffect(() => {
    let vigente = true;
    const cargar = async () => {
      try {
        const config = await consultarConfiguracion();
        if (!vigente) return;
        setConfiguracion(config);
        if (soportaNotificacionesPush()) {
          const actual = await obtenerSuscripcionActual();
          if (vigente) setSuscripcion(actual);
        }
      } catch (reason) {
        if (!vigente) return;
        if (reason.code === "unauthorized") {
          navigate("/iniciar-sesion", { replace: true });
          return;
        }
        setError(reason.message || "No se pudo consultar el estado de las notificaciones.");
      } finally {
        if (vigente) setCargando(false);
      }
    };
    cargar();
    return () => { vigente = false; };
  }, [navigate]);

  const limpiarAvisos = () => {
    setError("");
    setMensaje("");
  };

  const manejarError = useCallback((reason) => {
    if (reason.code === "unauthorized") {
      navigate("/iniciar-sesion", { replace: true });
      return;
    }
    setError(reason.message || "No se pudieron actualizar las notificaciones.");
  }, [navigate]);

  const activar = async () => {
    if (procesando) return;
    limpiarAvisos();
    setProcesando(true);
    try {
      const nueva = await activarNotificaciones({ configuracion });
      setSuscripcion(nueva);
      setMensaje("Notificaciones activadas en este dispositivo.");
    } catch (reason) {
      manejarError(reason);
    } finally {
      setProcesando(false);
    }
  };

  const desactivar = async () => {
    if (procesando) return;
    limpiarAvisos();
    setProcesando(true);
    try {
      await desactivarNotificaciones();
      setSuscripcion(null);
      setMensaje("Avisos desactivados en este dispositivo.");
    } catch (reason) {
      manejarError(reason);
    } finally {
      setProcesando(false);
    }
  };

  const probar = async () => {
    if (procesando) return;
    limpiarAvisos();
    setProcesando(true);
    try {
      await enviarNotificacionPrueba(suscripcion?.endpoint);
      setMensaje("Notificación de prueba enviada. Si no aparece, revisa los ajustes de notificaciones del dispositivo.");
    } catch (reason) {
      manejarError(reason);
    } finally {
      setProcesando(false);
    }
  };

  const estado = (() => {
    if (cargando) return "Comprobando…";
    if (!window.isSecureContext) return "Requiere HTTPS";
    if (!soportado) return "No disponible en este navegador";
    if (ios && !instalada) return "Falta añadirla a la pantalla de inicio";
    if (permiso === "denied") return "Permiso bloqueado";
    if (configuracion && !configuracion.enabled) return "Pendiente de configuración en el servidor";
    if (activo) return "Activas en este dispositivo";
    return "Desactivadas en este dispositivo";
  })();

  return (
    <TarjetaConfiguracion
      etiqueta="Avisos"
      titulo="Notificaciones push"
      descripcion="Recibe en tu iPhone o Android un aviso cuando entre una nueva solicitud o una reserva confirmada, aunque el panel esté cerrado."
    >
      <div className="grid gap-4">
        <p className={`m-0 flex items-center gap-2 border px-3 py-2.5 text-xs font-semibold! ${activo ? "border-green-200 bg-green-50 text-green-800" : "border-neutral-200 bg-neutral-50 text-neutral-700"}`}>
          <span className={`h-2 w-2 rounded-full ${activo ? "bg-green-600" : "bg-neutral-400"}`} aria-hidden="true" />
          {estado}
        </p>

        {!window.isSecureContext && (
          <p className="m-0 text-xs leading-6 text-neutral-600">
            iOS y los navegadores actuales solo permiten notificaciones Web Push en conexiones HTTPS.
            Publica el panel con un certificado válido para activarlas.
          </p>
        )}

        {!cargando && !soportado && window.isSecureContext && (
          <p className="m-0 text-xs leading-6 text-neutral-600">
            Este navegador no expone las APIs de Web Push. Prueba con una versión reciente de Safari,
            Chrome o Edge.
          </p>
        )}

        {ios && !instalada && (
          <div className="border-l-2 border-[#a51c1c] bg-[#faf7f7] px-4 py-3 text-xs leading-6 text-neutral-700">
            <strong className="mb-1 block font-semibold! text-neutral-900">En iPhone o iPad</strong>
            <ol className="m-0 grid list-decimal gap-1 pl-5">
              <li>Abre Studio13 Administración en Safari.</li>
              <li>Toca el botón Compartir y elige “Añadir a pantalla de inicio”.</li>
              <li>Abre la app desde el icono nuevo de Studio13.</li>
              <li>Pulsa “Activar notificaciones” y concede el permiso.</li>
            </ol>
            <p className="mb-0 mt-2 text-neutral-500">
              Es un requisito de iOS 16.4 y posteriores: los avisos Web Push solo funcionan en apps añadidas
              a la pantalla de inicio, no en una pestaña normal de Safari.
            </p>
          </div>
        )}

        {!configuracion?.enabled && !cargando && (
          <p className="m-0 border-l-2 border-amber-400 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900" role="status">
            <strong className="block font-semibold!">El servidor aún no puede enviar avisos.</strong>
            {configuracion?.reason || "Faltan las claves VAPID en la configuración del backend."}
          </p>
        )}

        {permiso === "denied" && (
          <p className="m-0 border-l-2 border-[#a51c1c] bg-red-50 px-3 py-2 text-xs leading-6 text-red-800" role="alert">
            El permiso está bloqueado. {ios
              ? "En iPhone abre Ajustes → Notificaciones → Studio13 Admin y permite los avisos. Si la app no aparece allí, elimínala de la pantalla de inicio, vuelve a añadirla y concede el permiso de nuevo."
              : "Revisa los permisos de notificaciones de este sitio en la configuración del navegador y vuelve a intentarlo."}
          </p>
        )}

        {error && <p className="m-0 text-sm text-[#a51c1c]" role="alert">{error}</p>}
        {mensaje && <p className="m-0 text-sm text-[#187443]" role="status">{mensaje}</p>}

        <div className="flex flex-wrap gap-3">
          {!activo ? (
            <button
              className={botonPrincipal}
              type="button"
              onClick={activar}
              disabled={cargando || procesando || !soportado || !configuracion?.enabled || permiso === "denied" || (ios && !instalada)}
            >
              {procesando ? "Activando…" : "Activar notificaciones"}
            </button>
          ) : (
            <>
              <button className={botonPrincipal} type="button" onClick={probar} disabled={procesando}>
                {procesando ? "Enviando…" : "Enviar notificación de prueba"}
              </button>
              <button className={botonSecundario} type="button" onClick={desactivar} disabled={procesando}>
                Desactivar avisos
              </button>
            </>
          )}
        </div>

        <p className="m-0 text-xs leading-6 text-neutral-500">
          La suscripción queda asociada a tu cuenta y a este dispositivo. Puedes activarla también en otros
          teléfonos o computadoras; los avisos se envían a todos los dispositivos suscritos. No se muestran
          nombres, teléfonos ni correos en la pantalla bloqueada.
        </p>
      </div>
    </TarjetaConfiguracion>
  );
}
