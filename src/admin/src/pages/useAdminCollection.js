import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

const API_BASE_URL_CONFIGURADA = import.meta.env.VITE_API_URL;
const API_BASE_URL_PREDETERMINADA = import.meta.env.PROD
  ? "https://studio13-backend.onrender.com"
  : "http://localhost:3001";

export const API_BASE_URL = (API_BASE_URL_CONFIGURADA || API_BASE_URL_PREDETERMINADA)
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

export function adminHeaders(json = false) {
  const token = sessionStorage.getItem("studio13AdminToken");
  return { ...(json ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export function useAdminCollection(endpoint, { refreshIntervalMs = 0, preserveCategoryDuringAutomaticRefresh = null } = {}) {
  const navigate = useNavigate();
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [actualizacion, setActualizacion] = useState(0);
  const actualizacionAutomaticaRef = useRef(false);
  const hayDatosCargadosRef = useRef(false);
  const recargar = useCallback(() => {
    actualizacionAutomaticaRef.current = false;
    setCargando(true);
    setActualizacion((valor) => valor + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const actualizacionAutomatica = actualizacionAutomaticaRef.current;
    actualizacionAutomaticaRef.current = false;
    fetch(`${API_BASE_URL}${endpoint}`, { signal: controller.signal, headers: adminHeaders(), cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (response.status === 401) {
          sessionStorage.removeItem("studio13AdminToken");
          sessionStorage.removeItem("studio13Admin");
          navigate("/iniciar-sesion", { replace: true });
          throw new Error("La sesión expiró. Inicia sesión nuevamente.");
        }
        if (!response.ok) throw new Error(body.error || "No se pudieron cargar los datos.");
        if (!Array.isArray(body)) throw new Error("El servidor devolvió un formato de datos no válido.");
        return body;
      })
      .then((body) => {
        if (!controller.signal.aborted) {
          if (actualizacionAutomatica && preserveCategoryDuringAutomaticRefresh) {
            setFilas((actuales) => [
              ...body.filter((fila) => fila.categoriaServicio !== preserveCategoryDuringAutomaticRefresh),
              ...actuales.filter((fila) => fila.categoriaServicio === preserveCategoryDuringAutomaticRefresh),
            ]);
          } else {
            setFilas(body);
          }
          hayDatosCargadosRef.current = true;
          setError("");
          setCargando(false);
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          if (!actualizacionAutomatica || !hayDatosCargadosRef.current) {
            setError(reason instanceof TypeError ? "No se pudo contactar con el servidor." : reason.message);
          }
          setCargando(false);
        }
      });
    return () => controller.abort();
  }, [endpoint, navigate, actualizacion, preserveCategoryDuringAutomaticRefresh]);

  useEffect(() => {
    if (!refreshIntervalMs) return undefined;
    const actualizarEnSegundoPlano = () => {
      if (document.visibilityState === "hidden") return;
      actualizacionAutomaticaRef.current = true;
      setActualizacion((valor) => valor + 1);
    };
    const intervalo = window.setInterval(actualizarEnSegundoPlano, refreshIntervalMs);
    document.addEventListener("visibilitychange", actualizarEnSegundoPlano);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", actualizarEnSegundoPlano);
    };
  }, [refreshIntervalMs]);

  return { filas, setFilas, cargando, error, recargar };
}

export function mensajeError(reason) {
  return reason instanceof TypeError ? "No se pudo contactar con el servidor." : reason.message;
}

export function redirigirSiNoAutorizado(response, navigate) {
  if (response.status !== 401) return;
  sessionStorage.removeItem("studio13AdminToken");
  sessionStorage.removeItem("studio13Admin");
  navigate("/iniciar-sesion", { replace: true });
}
