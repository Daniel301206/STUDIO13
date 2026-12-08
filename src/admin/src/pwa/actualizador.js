const INTERVALO_COMPROBACION_MS = 2000
const TIEMPO_COMPROBACION_PESTANAS_MS = 300

function instalarSeguimientoDeEscrituras() {
  let escriturasActivas = 0
  const formulariosEnviados = new Set()
  const fetchOriginal = window.fetch.bind(window)

  document.addEventListener('input', (evento) => {
    if (evento.target instanceof HTMLElement) {
      const formulario = evento.target.closest('form')
      if (formulario) formulario.dataset.pwaModificado = 'true'
    }
  }, true)

  document.addEventListener('change', (evento) => {
    if (evento.target instanceof HTMLElement) {
      const formulario = evento.target.closest('form')
      if (formulario) formulario.dataset.pwaModificado = 'true'
    }
  }, true)

  document.addEventListener('reset', (evento) => {
    if (evento.target instanceof HTMLFormElement) {
      formulariosEnviados.delete(evento.target)
      delete evento.target.dataset.pwaModificado
    }
  }, true)

  document.addEventListener('submit', (evento) => {
    if (evento.target instanceof HTMLFormElement) formulariosEnviados.add(evento.target)
  }, true)

  window.fetch = async (input, init) => {
    const metodo = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
    if (['GET', 'HEAD', 'OPTIONS'].includes(metodo)) return fetchOriginal(input, init)

    escriturasActivas += 1
    try {
      const respuesta = await fetchOriginal(input, init)
      if (respuesta.ok) {
        window.setTimeout(() => {
          if (escriturasActivas > 1) return
          formulariosEnviados.forEach((formulario) => {
            formulariosEnviados.delete(formulario)
            delete formulario.dataset.pwaModificado
          })
        }, 300)
      }
      return respuesta
    } finally {
      escriturasActivas -= 1
    }
  }

  return {
    hayEscriturasActivas: () => escriturasActivas > 0,
    hayFormularioModificado: () => {
      for (const formulario of formulariosEnviados) {
        if (formulario.isConnected) return true
      }
      return document.querySelector('form') !== null && formularioTieneCambios()
    },
  }

  function formularioTieneCambios() {
    const formularios = document.querySelectorAll('form')
    for (const formulario of formularios) {
      if (formulario.dataset.pwaModificado === 'true') return true
      const elementos = formulario.querySelectorAll('input, textarea, select')
      for (const elemento of elementos) {
        if (elemento instanceof HTMLInputElement && elemento.type === 'file' && elemento.files?.length) return true
      }
    }
    return false
  }
}

function hayTrabajoPendiente(seguimiento) {
  return seguimiento.hayEscriturasActivas()
    || seguimiento.hayFormularioModificado()
    || document.querySelector('[role="dialog"], [role="alertdialog"], [data-pwa-update-busy="true"]') !== null
}

export function iniciarActualizacionesPwa() {
  let registroActual = null
  let activacionSolicitada = false
  let comprobacionActiva = false
  let recargaRealizada = false
  const yaControladaAlInicio = Boolean(navigator.serviceWorker.controller)
  const seguimiento = instalarSeguimientoDeEscrituras()
  let canalPestanas = null
  try {
    if ('BroadcastChannel' in window) canalPestanas = new BroadcastChannel('studio13-admin-actualizacion')
  } catch {
    // Navegadores con restricciones de almacenamiento continúan actualizando la pestaña activa.
  }
  const comprobacionesPendientes = new Map()

  canalPestanas?.addEventListener('message', (evento) => {
    if (evento.data?.type === 'COMPROBAR_TRABAJO') {
      canalPestanas.postMessage({
        type: 'ESTADO_TRABAJO',
        id: evento.data.id,
        ocupado: hayTrabajoPendiente(seguimiento),
      })
      return
    }
    if (evento.data?.type === 'ESTADO_TRABAJO') {
      comprobacionesPendientes.get(evento.data.id)?.(evento.data.ocupado === true)
    }
  })

  const hayTrabajoEnOtrasPestanas = async () => {
    if (!canalPestanas) return false
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    let hayOtraPestanaOcupada = false
    const responder = (ocupada) => { hayOtraPestanaOcupada ||= ocupada }
    comprobacionesPendientes.set(id, responder)
    canalPestanas.postMessage({ type: 'COMPROBAR_TRABAJO', id })
    await new Promise((resolver) => window.setTimeout(resolver, TIEMPO_COMPROBACION_PESTANAS_MS))
    comprobacionesPendientes.delete(id)
    return hayOtraPestanaOcupada
  }

  const activarSiEsSeguro = async () => {
    const trabajadorEnEspera = registroActual?.waiting
    if (!trabajadorEnEspera || activacionSolicitada || comprobacionActiva || hayTrabajoPendiente(seguimiento)) return
    comprobacionActiva = true
    const hayTrabajoEnOtraPestana = await hayTrabajoEnOtrasPestanas()
    comprobacionActiva = false
    if (trabajadorEnEspera !== registroActual?.waiting || hayTrabajoEnOtraPestana || hayTrabajoPendiente(seguimiento)) return
    activacionSolicitada = true
    trabajadorEnEspera.postMessage({ type: 'ACTIVATE_UPDATE' })
  }

  const comprobarVersion = async () => {
    if (document.visibilityState === 'hidden') return
    try {
      if (registroActual) await registroActual.update()
    } catch {
      // La aplicación sigue operativa si el hosting no responde a la comprobación.
    }
    activarSiEsSeguro()
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!yaControladaAlInicio || recargaRealizada) return
    recargaRealizada = true
    window.location.reload()
  })

  const iniciar = async () => {
    try {
      registroActual = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
        updateViaCache: 'none',
      })
      registroActual.addEventListener('updatefound', () => {
        const trabajadorNuevo = registroActual?.installing
        trabajadorNuevo?.addEventListener('statechange', () => {
          if (trabajadorNuevo.state === 'installed') activarSiEsSeguro()
        })
      })
      activarSiEsSeguro()
      await comprobarVersion()
    } catch {
      // Sin Service Worker el panel sigue funcionando; se pierde la actualización automática.
    }
  }

  window.addEventListener('load', iniciar, { once: true })
  window.addEventListener('focus', comprobarVersion)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') comprobarVersion()
    activarSiEsSeguro()
  })
  window.setInterval(activarSiEsSeguro, INTERVALO_COMPROBACION_MS)
}
