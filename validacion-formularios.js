/**
 * @file validacion-formularios.js
 * @description Motor modular de validación, integridad de datos y micro-interacciones
 * para el formulario de reservas (#citaForm) de JeniNails (ElOriginal650/jeninails).
 *
 * Incluye:
 *  - Validación estricta de los 9 campos (servicio, fecha, turno, nombre, diseño y 4 extras).
 *  - Listas blancas inmutables (Object.freeze) y recálculo íntegro del total.
 *  - Sanitización contra HTML/XSS, caracteres de control y enlaces spam.
 *  - Interacciones móviles nativas (390px): barra de progreso de pasos, contador
 *    en vivo para diseño, pulso en #totalMonto, micro-shake en errores, toast
 *    flotante no intrusivo, háptica sutil y confirmación visual al abrir WhatsApp.
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.JeniNailsValidator = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // ============================================================================
  // 1. ESQUEMAS INMUTABLES (FUENTE DE VERDAD)
  // ============================================================================

  /** @type {Readonly<Record<string, number>>} */
  const CATALOGO_SERVICIOS = Object.freeze({
    "Manicura Semipermanente": 6,
    "Pedicura Spa en Cualquier Color": 6,
    "Nivelación con Base Rubber": 8,
    "Jelly Tip (Soft Gel)": 9,
    "Polygel Esculpido o Tips": 11,
    "Combo Dúo Clásico (Manos + Pies)": 10,
    "Combo Dúo Rubber + Pedi Spa": 12,
    "Combo Dúo Jelly Tip + Pedi Spa": 13,
  });

  /** @type {ReadonlyArray<string>} */
  const TURNOS_PERMITIDOS = Object.freeze([
    "Mañana (9:00 AM - 1:00 PM)",
    "Tarde (2:00 PM - 6:00 PM)",
  ]);

  /** @type {Readonly<Record<string, Readonly<{ id: string, label: string, precio: number }>>>} */
  const CATALOGO_EXTRAS = Object.freeze({
    extraCatEye: Object.freeze({
      id: "extraCatEye",
      label: "Efecto Ojo de Gato (+$1)",
      precio: 1,
    }),
    extraFrancesa: Object.freeze({
      id: "extraFrancesa",
      label: "Francesa / Chrome (+$1)",
      precio: 1,
    }),
    extraRetiro: Object.freeze({
      id: "extraRetiro",
      label: "Retiro Previo (+$2)",
      precio: 2,
    }),
    extraCristales: Object.freeze({
      id: "extraCristales",
      label: "Cristales / Glitter (+$1)",
      precio: 1,
    }),
  });

  /** Días laborales permitidos: Domingo (0), Viernes (5), Sábado (6) */
  const DIAS_LABORALES = Object.freeze([0, 5, 6]);

  /** Reglas de límites y patrones */
  const REGLAS = Object.freeze({
    NOMBRE_MIN: 2,
    NOMBRE_MAX: 60,
    NOMBRE_REGEX: /^[\p{L}][\p{L}\s'.-]{1,59}$/u,
    REPETICION_ABSURDA_REGEX: /(.)\1{4,}/u,
    DISENO_MAX: 160,
    DISENO_ALERTA_UMBRAL: 130,
    URL_SPAM_REGEX: /(https?:\/\/|www\.|\.com\b|\.net\b|\.org\b|wa\.me\/)/i,
    ISO_DATE_REGEX: /^(\d{4})-(\d{2})-(\d{2})$/,
    MAX_DIAS_ANTICIPACION: 90,
  });

  // ============================================================================
  // 2. UTILIDADES DE SANITIZACIÓN Y FECHAS
  // ============================================================================

  /**
   * Limpia caracteres de control, etiquetas HTML y espacios redundantes.
   * @param {unknown} valor
   * @returns {string}
   */
  function sanitizarTexto(valor) {
    if (typeof valor !== "string") return "";
    return valor
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /**
   * Parsea una fecha ISO (YYYY-MM-DD) validando que exista en el calendario real.
   * @param {string} iso
   * @returns {Date | null}
   */
  function parsearFechaISOSegura(iso) {
    if (typeof iso !== "string") return null;
    const match = REGLAS.ISO_DATE_REGEX.exec(iso.trim());
    if (!match) return null;

    const anio = Number(match[1]);
    const mes = Number(match[2]);
    const dia = Number(match[3]);

    const fecha = new Date(anio, mes - 1, dia);
    if (
      fecha.getFullYear() !== anio ||
      fecha.getMonth() !== mes - 1 ||
      fecha.getDate() !== dia
    ) {
      return null;
    }
    fecha.setHours(0, 0, 0, 0);
    return fecha;
  }

  /**
   * Normaliza una fecha de referencia a medianoche local (00:00:00).
   * @param {Date} [fechaBase]
   * @returns {Date}
   */
  function normalizarHoy(fechaBase) {
    const hoy = fechaBase ? new Date(fechaBase.getTime()) : new Date();
    hoy.setHours(0, 0, 0, 0);
    return hoy;
  }

  /**
   * Crea un resultado estándar de validación.
   * @template T
   * @param {boolean} valido
   * @param {T} valor
   * @param {string | null} error
   * @returns {{ valido: boolean, valor: T, error: string | null }}
   */
  function resultado(valido, valor, error = null) {
    return Object.freeze({ valido, valor, error });
  }

  // ============================================================================
  // 3. VALIDADORES POR CAMPO (FUNCIONES PURAS)
  // ============================================================================

  /**
   * Campo 1: Servicio (#servicioSelect / #servicioPills)
   * @param {string} servicioNombre
   * @param {number | string} [precioReportado]
   */
  function validarServicio(servicioNombre, precioReportado) {
    const nombreLimpio = sanitizarTexto(servicioNombre);
    if (!nombreLimpio) {
      return resultado(false, null, "Elige un servicio para tu cita.");
    }
    if (!Object.prototype.hasOwnProperty.call(CATALOGO_SERVICIOS, nombreLimpio)) {
      return resultado(
        false,
        null,
        "El servicio seleccionado no pertenece al catálogo oficial de JeniNails."
      );
    }

    const precioOficial = CATALOGO_SERVICIOS[nombreLimpio];
    const manipulacionDetectada =
      precioReportado !== undefined &&
      precioReportado !== null &&
      Number(precioReportado) !== precioOficial;

    return resultado(
      true,
      Object.freeze({
        nombre: nombreLimpio,
        precio: precioOficial,
        precioCorregido: manipulacionDetectada,
      }),
      null
    );
  }

  /**
   * Campo 2: Fecha de cita (#fechaCita / #weekendPills)
   * @param {string} fechaISO
   * @param {Date} [fechaReferencia]
   */
  function validarFecha(fechaISO, fechaReferencia) {
    const limpia = typeof fechaISO === "string" ? fechaISO.trim() : "";
    if (!limpia) {
      return resultado(false, null, "Selecciona el día de tu cita (Viernes, Sábado o Domingo).");
    }

    const fecha = parsearFechaISOSegura(limpia);
    if (!fecha) {
      return resultado(false, null, "La fecha ingresada no es válida.");
    }

    const hoy = normalizarHoy(fechaReferencia);
    if (fecha < hoy) {
      return resultado(false, null, "No puedes agendar en una fecha pasada.");
    }

    const limiteMax = new Date(hoy.getTime());
    limiteMax.setDate(limiteMax.getDate() + REGLAS.MAX_DIAS_ANTICIPACION);
    if (fecha > limiteMax) {
      return resultado(
        false,
        null,
        `Solo se permiten reservas con hasta ${REGLAS.MAX_DIAS_ANTICIPACION} días de anticipación.`
      );
    }

    if (!DIAS_LABORALES.includes(fecha.getDay())) {
      return resultado(
        false,
        null,
        "Jeni atiende solo Viernes, Sábado y Domingo. Elige un día de fin de semana."
      );
    }

    return resultado(true, limpia, null);
  }

  /**
   * Campo 3: Turno (#horaCita / #turnoPills)
   * @param {string} turno
   */
  function validarTurno(turno) {
    const limpio = sanitizarTexto(turno);
    if (!limpio || !TURNOS_PERMITIDOS.includes(limpio)) {
      return resultado(false, null, "Selecciona un turno válido: Mañana o Tarde.");
    }
    return resultado(true, limpio, null);
  }

  /**
   * Campo 4: Nombre de la clienta (#nombreCliente)
   * @param {string} nombre
   */
  function validarNombre(nombre) {
    const limpio = sanitizarTexto(nombre);
    if (!limpio) {
      return resultado(false, "", "Te faltó escribir tu nombre para agendar la cita.");
    }
    if (limpio.length < REGLAS.NOMBRE_MIN) {
      return resultado(
        false,
        limpio,
        `Tu nombre debe tener al menos ${REGLAS.NOMBRE_MIN} letras.`
      );
    }
    if (limpio.length > REGLAS.NOMBRE_MAX) {
      return resultado(
        false,
        limpio,
        `Tu nombre no puede superar los ${REGLAS.NOMBRE_MAX} caracteres.`
      );
    }
    if (!REGLAS.NOMBRE_REGEX.test(limpio)) {
      return resultado(
        false,
        limpio,
        "Usa solo letras y espacios en tu nombre (sin números ni símbolos)."
      );
    }
    if (REGLAS.REPETICION_ABSURDA_REGEX.test(limpio)) {
      return resultado(false, limpio, "Por favor escribe un nombre real.");
    }
    return resultado(true, limpio, null);
  }

  /**
   * Campo 5: Idea o modelo de diseño (#disenoIdea) — Opcional
   * @param {string} diseno
   */
  function validarDiseno(diseno) {
    const limpio = sanitizarTexto(diseno);
    if (!limpio) {
      return resultado(true, "", null);
    }
    if (limpio.length > REGLAS.DISENO_MAX) {
      return resultado(
        false,
        limpio,
        `La nota de diseño no puede exceder ${REGLAS.DISENO_MAX} caracteres.`
      );
    }
    if (REGLAS.URL_SPAM_REGEX.test(limpio)) {
      return resultado(
        false,
        limpio,
        "No pegues enlaces aquí; descríbelo brevemente y envías la foto directo por WhatsApp."
      );
    }
    return resultado(true, limpio, null);
  }

  /**
   * Campos 6–9: Extras (#extraCatEye, #extraFrancesa, #extraRetiro, #extraCristales)
   * @param {Record<string, boolean>} seleccionExtras
   */
  function validarExtras(seleccionExtras) {
    if (!seleccionExtras || typeof seleccionExtras !== "object") {
      return resultado(false, null, "Formato inválido en la selección de extras.");
    }

    const seleccionados = [];
    let subtotalExtras = 0;

    for (const [clave, marcado] of Object.entries(seleccionExtras)) {
      if (!Object.prototype.hasOwnProperty.call(CATALOGO_EXTRAS, clave)) {
        return resultado(false, null, `Extra no reconocido: ${clave}`);
      }
      if (typeof marcado !== "boolean") {
        return resultado(false, null, `Estado inválido para el extra ${clave}.`);
      }
      if (marcado) {
        const extra = CATALOGO_EXTRAS[clave];
        seleccionados.push(extra);
        subtotalExtras += extra.precio;
      }
    }

    return resultado(
      true,
      Object.freeze({
        lista: Object.freeze(seleccionados),
        subtotal: subtotalExtras,
      }),
      null
    );
  }

  /**
   * Calcula el progreso de los 4 pasos obligatorios del formulario (para feedback visual).
   * @param {object} payload
   * @param {Date} [fechaReferencia]
   */
  function calcularProgresoCita(payload, fechaReferencia) {
    const pasos = Object.freeze({
      servicio: validarServicio(payload.servicioNombre, payload.servicioPrecio).valido,
      fecha: validarFecha(payload.fechaISO, fechaReferencia).valido,
      turno: validarTurno(payload.turno).valido,
      nombre: validarNombre(payload.nombre).valido,
    });
    const completados = Object.values(pasos).filter(Boolean).length;
    const total = 4;
    const porcentaje = Math.round((completados / total) * 100);
    return Object.freeze({
      pasos,
      completados,
      total,
      porcentaje,
      listoParaEnviar: completados === total && validarDiseno(payload.diseno ?? "").valido,
    });
  }

  /**
   * Validación integral del formulario completo #citaForm.
   */
  function validarFormularioCita(payload, fechaReferencia) {
    const errores = {};

    const rServicio = validarServicio(payload.servicioNombre, payload.servicioPrecio);
    if (!rServicio.valido) errores.servicioSelect = rServicio.error;

    const rFecha = validarFecha(payload.fechaISO, fechaReferencia);
    if (!rFecha.valido) errores.fechaCita = rFecha.error;

    const rTurno = validarTurno(payload.turno);
    if (!rTurno.valido) errores.horaCita = rTurno.error;

    const rNombre = validarNombre(payload.nombre);
    if (!rNombre.valido) errores.nombreCliente = rNombre.error;

    const rDiseno = validarDiseno(payload.diseno ?? "");
    if (!rDiseno.valido) errores.disenoIdea = rDiseno.error;

    const rExtras = validarExtras(payload.extras || {});
    if (!rExtras.valido) errores.extras = rExtras.error;

    const valido = Object.keys(errores).length === 0;
    const totalExacto =
      rServicio.valido && rExtras.valido
        ? Number((rServicio.valor.precio + rExtras.valor.subtotal).toFixed(2))
        : null;

    return Object.freeze({
      valido,
      errores: Object.freeze(errores),
      progreso: calcularProgresoCita(payload, fechaReferencia),
      datosLimpios: valido
        ? Object.freeze({
            servicioNombre: rServicio.valor.nombre,
            servicioPrecio: rServicio.valor.precio,
            fechaISO: rFecha.valor,
            turno: rTurno.valor,
            nombre: rNombre.valor,
            diseno: rDiseno.valor,
            extras: rExtras.valor.lista,
            subtotalExtras: rExtras.valor.subtotal,
            total: totalExacto,
            totalFormateado: `$${totalExacto.toFixed(2)}`,
          })
        : null,
    });
  }

  // ============================================================================
  // 4. CAPA DE MICRO-INTERACCIONES Y UX MÓVIL (SUB-300MS, CERO RUIDO)
  // ============================================================================

  /** Dispara vibración háptica suave en dispositivos compatibles */
  function vibrar(patron) {
    try {
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.vibrate === "function" &&
        !(typeof window !== "undefined" &&
          window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      ) {
        navigator.vibrate(patron);
      }
    } catch (_) {
      // Silencioso en navegadores sin soporte háptico
    }
  }

  /** Inyecta estilos mínimos para animaciones de feedback (respetando reduced-motion) */
  function inyectarEstilosInteraccion() {
    if (typeof document === "undefined" || document.getElementById("jn-validacion-styles")) {
      return;
    }
    const style = document.createElement("style");
    style.id = "jn-validacion-styles";
    style.textContent = `
      @keyframes jn-shake {
        0%, 100% { transform: translateX(0); }
        20% { transform: translateX(-5px); }
        45% { transform: translateX(5px); }
        70% { transform: translateX(-3px); }
        85% { transform: translateX(2px); }
      }
      @keyframes jn-pop {
        0% { transform: scale(1); }
        45% { transform: scale(1.07); }
        100% { transform: scale(1); }
      }
      .jn-shake {
        animation: jn-shake 240ms cubic-bezier(0.36, 0.07, 0.19, 0.97);
      }
      .jn-pop {
        animation: jn-pop 220ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .jn-toast {
        position: fixed;
        left: 50%;
        bottom: calc(env(safe-area-inset-bottom, 0px) + 5.5rem);
        transform: translate(-50%, 16px);
        opacity: 0;
        pointer-events: none;
        z-index: 60;
        max-width: min(92vw, 360px);
        transition: opacity 200ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .jn-toast[data-visible="true"] {
        opacity: 1;
        transform: translate(-50%, 0);
        pointer-events: auto;
      }
      @media (prefers-reduced-motion: reduce) {
        .jn-shake, .jn-pop { animation: none !important; }
        .jn-toast { transition: none !important; }
      }
    `;
    document.head.appendChild(style);
  }

  /** Activa una animación CSS de un solo disparo en un elemento */
  function dispararAnimacion(el, clase) {
    if (!el) return;
    el.classList.remove(clase);
    void el.offsetWidth;
    el.classList.add(clase);
  }

  /** Crea y gestiona un toast flotante elegante */
  function crearControladorToast() {
    let toastEl = document.getElementById("jnValidacionToast");
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.id = "jnValidacionToast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      toastEl.className =
        "jn-toast px-4 py-2.5 rounded-xl border text-xs font-medium shadow-xl backdrop-blur-md flex items-center gap-2";
      document.body.appendChild(toastEl);
    }

    let timer = null;
    return function mostrarToast(mensaje, tipo = "info") {
      if (timer) clearTimeout(timer);
      const estilos = {
        error: "bg-zinc-950/95 border-rose-400/50 text-rose-200",
        ok: "bg-zinc-950/95 border-emerald-400/50 text-emerald-200",
        info: "bg-zinc-950/95 border-amber-300/40 text-amber-100",
      };
      toastEl.className = `jn-toast px-4 py-2.5 rounded-xl border text-xs font-medium shadow-xl backdrop-blur-md flex items-center gap-2 ${
        estilos[tipo] || estilos.info
      }`;
      toastEl.textContent = mensaje;
      toastEl.setAttribute("data-visible", "true");
      timer = setTimeout(() => {
        toastEl.setAttribute("data-visible", "false");
      }, 3200);
    };
  }

  /**
   * Crea o reutiliza un contenedor accesible de mensaje debajo de un campo.
   * @param {HTMLElement} inputEl
   * @param {string} msgId
   */
  function obtenerOCrearMensajeEl(inputEl, msgId) {
    let el = document.getElementById(msgId);
    if (!el) {
      el = document.createElement("p");
      el.id = msgId;
      el.setAttribute("role", "alert");
      el.setAttribute("aria-live", "polite");
      el.className = "hidden text-[11px] mt-1.5 font-medium transition-colors duration-150";
      inputEl.insertAdjacentElement("afterend", el);
    }
    return el;
  }

  /**
   * Aplica feedback visual (error, válido o neutro) y ARIA a un campo.
   * @param {HTMLElement | null} inputEl
   * @param {string} msgId
   * @param {{ estado: 'error' | 'ok' | 'neutro', texto?: string | null, shake?: boolean }} opciones
   */
  function aplicarEstadoCampo(inputEl, msgId, opciones) {
    if (!inputEl) return;
    const msgEl = obtenerOCrearMensajeEl(inputEl, msgId);
    const { estado, texto = null, shake = false } = opciones;

    inputEl.classList.remove(
      "border-rose-400",
      "ring-1",
      "ring-rose-400/50",
      "border-emerald-400/70",
      "ring-emerald-400/30"
    );

    if (estado === "error" && texto) {
      inputEl.setAttribute("aria-invalid", "true");
      inputEl.setAttribute("aria-describedby", msgId);
      inputEl.classList.add("border-rose-400", "ring-1", "ring-rose-400/50");
      msgEl.className = "text-[11px] text-rose-400 mt-1.5 font-medium";
      msgEl.textContent = texto;
      if (shake) dispararAnimacion(inputEl, "jn-shake");
    } else if (estado === "ok" && texto) {
      inputEl.setAttribute("aria-invalid", "false");
      inputEl.setAttribute("aria-describedby", msgId);
      inputEl.classList.add("border-emerald-400/70", "ring-1", "ring-emerald-400/30");
      msgEl.className = "text-[11px] text-emerald-400/90 mt-1.5 font-medium";
      msgEl.textContent = texto;
    } else {
      inputEl.setAttribute("aria-invalid", "false");
      inputEl.removeAttribute("aria-describedby");
      msgEl.className = "hidden text-[11px] mt-1.5 font-medium";
      msgEl.textContent = "";
    }
  }

  // ============================================================================
  // 5. INTEGRACIÓN DOM COMPLETA PARA #citaForm
  // ============================================================================

  function initValidacionJeniNails() {
    if (typeof document === "undefined") return;

    const form = document.getElementById("citaForm");
    if (!form || form.dataset.validacionActiva === "true") return;
    form.dataset.validacionActiva = "true";
    form.noValidate = true;

    inyectarEstilosInteraccion();
    const mostrarToast = crearControladorToast();

    const selectEl = /** @type {HTMLSelectElement | null} */ (document.getElementById("servicioSelect"));
    const fechaEl = /** @type {HTMLInputElement | null} */ (document.getElementById("fechaCita"));
    const horaEl = /** @type {HTMLInputElement | null} */ (document.getElementById("horaCita"));
    const nombreEl = /** @type {HTMLInputElement | null} */ (document.getElementById("nombreCliente"));
    const disenoEl = /** @type {HTMLInputElement | null} */ (document.getElementById("disenoIdea"));
    const totalEl = document.getElementById("totalMonto");
    const fechaAvisoEl = document.getElementById("fechaAviso");
    const submitBtn = /** @type {HTMLButtonElement | null} */ (
      form.querySelector('button[type="submit"]')
    );

    // 5.1 Barra sutil de progreso de pasos en la cabecera del formulario
    let barraWrap = document.getElementById("jnProgresoWrap");
    if (!barraWrap) {
      barraWrap = document.createElement("div");
      barraWrap.id = "jnProgresoWrap";
      barraWrap.className = "space-y-1.5 pb-1";
      barraWrap.innerHTML = `
        <div class="flex items-center justify-between text-[11px] text-champagne/75">
          <span id="jnProgresoTexto">Paso 3 de 4 completados</span>
          <span id="jnExtrasResumen" class="text-gold/90 font-medium"></span>
        </div>
        <div class="w-full h-1 rounded-full bg-champagne/10 overflow-hidden">
          <div id="jnProgresoBar" class="h-full bg-gold transition-all duration-200 ease-out rounded-full" style="width: 75%"></div>
        </div>
      `;
      form.insertAdjacentElement("afterbegin", barraWrap);
    }
    const progresoTextoEl = document.getElementById("jnProgresoTexto");
    const extrasResumenEl = document.getElementById("jnExtrasResumen");
    const progresoBarEl = document.getElementById("jnProgresoBar");

    // 5.2 Contador de caracteres en vivo para #disenoIdea
    let disenoContadorEl = document.getElementById("jnDisenoContador");
    if (disenoEl && !disenoContadorEl) {
      disenoContadorEl = document.createElement("div");
      disenoContadorEl.id = "jnDisenoContador";
      disenoContadorEl.className = "text-[10px] text-champagne/55 text-right mt-1 tabular-nums";
      disenoContadorEl.textContent = `0 / ${REGLAS.DISENO_MAX}`;
      disenoEl.insertAdjacentElement("afterend", disenoContadorEl);
    }

    // 5.3 Refuerzo de atributos HTML5 sin romper estilos
    if (nombreEl) {
      nombreEl.minLength = REGLAS.NOMBRE_MIN;
      nombreEl.maxLength = REGLAS.NOMBRE_MAX;
      nombreEl.autocomplete = "name";
    }
    if (disenoEl) {
      disenoEl.maxLength = REGLAS.DISENO_MAX;
    }
    if (fechaEl) {
      const hoy = normalizarHoy();
      const maxFecha = new Date(hoy.getTime());
      maxFecha.setDate(maxFecha.getDate() + REGLAS.MAX_DIAS_ANTICIPACION);
      const aISO = (d) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      fechaEl.min = aISO(hoy);
      fechaEl.max = aISO(maxFecha);
    }

    const leerExtrasDOM = () => {
      const estado = {};
      for (const id of Object.keys(CATALOGO_EXTRAS)) {
        const cb = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
        if (cb) {
          const precioOficial = String(CATALOGO_EXTRAS[id].precio);
          if (cb.value !== precioOficial) cb.value = precioOficial;
          estado[id] = Boolean(cb.checked);
        } else {
          estado[id] = false;
        }
      }
      return estado;
    };

    const leerPayloadDOM = () => {
      const opcion = selectEl && selectEl.options[selectEl.selectedIndex];
      const servicioNombre = opcion
        ? opcion.dataset.name || opcion.textContent || ""
        : "";
      const servicioPrecio = opcion ? opcion.value : "";

      return {
        servicioNombre,
        servicioPrecio,
        fechaISO: fechaEl ? fechaEl.value : "",
        turno: horaEl ? horaEl.value : "",
        nombre: nombreEl ? nombreEl.value : "",
        diseno: disenoEl ? disenoEl.value : "",
        extras: leerExtrasDOM(),
      };
    };

    let ultimoTotal = totalEl ? totalEl.textContent : "";

    /** Actualiza barra de progreso, contador de extras y pulso de #totalMonto */
    const actualizarUIProgreso = (animarTotal = false) => {
      const payload = leerPayloadDOM();
      const prog = calcularProgresoCita(payload);
      const rServ = validarServicio(payload.servicioNombre, payload.servicioPrecio);
      const rExtras = validarExtras(payload.extras);

      if (progresoBarEl) {
        progresoBarEl.style.width = `${prog.porcentaje}%`;
      }
      if (progresoTextoEl) {
        progresoTextoEl.textContent = prog.listoParaEnviar
          ? "✓ Todo listo para confirmar tu cita"
          : `${prog.completados} de ${prog.total} pasos listos`;
      }
      if (extrasResumenEl && rExtras.valido) {
        const n = rExtras.valor.lista.length;
        extrasResumenEl.textContent =
          n > 0 ? `+${n} extra${n > 1 ? "s" : ""} ($${rExtras.valor.subtotal})` : "";
      }

      if (totalEl && rServ.valido && rExtras.valido) {
        const nuevoTotal = `$${(rServ.valor.precio + rExtras.valor.subtotal).toFixed(2)}`;
        if (totalEl.textContent !== nuevoTotal) {
          totalEl.textContent = nuevoTotal;
        }
        if (animarTotal && nuevoTotal !== ultimoTotal) {
          dispararAnimacion(totalEl, "jn-pop");
          vibrar(10);
        }
        ultimoTotal = nuevoTotal;
      }
    };

    // 5.4 Listeners interactivos en tiempo real
    if (nombreEl) {
      let tocado = false;
      const evaluarNombre = (mostrarOk = true) => {
        const r = validarNombre(nombreEl.value);
        if (!r.valido) {
          aplicarEstadoCampo(nombreEl, "errorNombreCliente", {
            estado: "error",
            texto: r.error,
          });
        } else if (mostrarOk) {
          aplicarEstadoCampo(nombreEl, "errorNombreCliente", {
            estado: "ok",
            texto: `✓ Perfecto, ${r.valor.split(" ")[0]}`,
          });
        }
        actualizarUIProgreso(false);
      };

      nombreEl.addEventListener("blur", () => {
        tocado = true;
        evaluarNombre(true);
      });
      nombreEl.addEventListener("input", () => {
        if (tocado || nombreEl.value.trim().length >= REGLAS.NOMBRE_MIN) {
          evaluarNombre(true);
        } else {
          actualizarUIProgreso(false);
        }
      });
    }

    if (disenoEl) {
      const evaluarDiseno = () => {
        const longitud = disenoEl.value.length;
        if (disenoContadorEl) {
          disenoContadorEl.textContent = `${longitud} / ${REGLAS.DISENO_MAX}`;
          disenoContadorEl.className =
            longitud > REGLAS.DISENO_MAX
              ? "text-[10px] text-rose-400 text-right mt-1 tabular-nums font-medium"
              : longitud >= REGLAS.DISENO_ALERTA_UMBRAL
              ? "text-[10px] text-gold text-right mt-1 tabular-nums"
              : "text-[10px] text-champagne/55 text-right mt-1 tabular-nums";
        }
        const r = validarDiseno(disenoEl.value);
        if (!r.valido) {
          aplicarEstadoCampo(disenoEl, "errorDisenoIdea", {
            estado: "error",
            texto: r.error,
          });
        } else {
          aplicarEstadoCampo(disenoEl, "errorDisenoIdea", { estado: "neutro" });
        }
        actualizarUIProgreso(false);
      };
      disenoEl.addEventListener("input", evaluarDiseno);
    }

    if (fechaEl) {
      fechaEl.addEventListener("change", () => {
        const r = validarFecha(fechaEl.value);
        if (!r.valido && fechaAvisoEl) {
          fechaAvisoEl.textContent = r.error;
          fechaAvisoEl.classList.remove("hidden");
          vibrar([15, 25, 15]);
        }
        actualizarUIProgreso(false);
      });
    }

    // Reacciona a clics en píldoras de servicio, fecha, turno y checkboxes de extras
    form.addEventListener("click", (e) => {
      const target = /** @type {HTMLElement | null} */ (e.target);
      if (!target) return;
      if (target.closest(".serv-pill") || target.closest(".custom-check")) {
        setTimeout(() => actualizarUIProgreso(true), 0);
      } else if (target.closest(".wk-pill") || target.closest(".turno-pill")) {
        vibrar(8);
        setTimeout(() => actualizarUIProgreso(false), 0);
      }
    });

    form.addEventListener("change", (e) => {
      const target = /** @type {HTMLElement | null} */ (e.target);
      if (target && (target.id === "servicioSelect" || target.classList.contains("custom-check"))) {
        actualizarUIProgreso(true);
      }
    });

    // 5.5 Intercepción del submit en fase de captura ANTES del onsubmit inline
    form.addEventListener(
      "submit",
      function (event) {
        const payload = leerPayloadDOM();
        const reporte = validarFormularioCita(payload);

        aplicarEstadoCampo(nombreEl, "errorNombreCliente", {
          estado: reporte.errores.nombreCliente ? "error" : "ok",
          texto:
            reporte.errores.nombreCliente ||
            (reporte.datosLimpios ? `✓ Perfecto, ${reporte.datosLimpios.nombre.split(" ")[0]}` : null),
          shake: Boolean(reporte.errores.nombreCliente),
        });

        aplicarEstadoCampo(disenoEl, "errorDisenoIdea", {
          estado: reporte.errores.disenoIdea ? "error" : "neutro",
          texto: reporte.errores.disenoIdea || null,
          shake: Boolean(reporte.errores.disenoIdea),
        });

        if (fechaAvisoEl) {
          if (reporte.errores.fechaCita) {
            fechaAvisoEl.textContent = reporte.errores.fechaCita;
            fechaAvisoEl.classList.remove("hidden");
          } else {
            fechaAvisoEl.classList.add("hidden");
          }
        }

        if (!reporte.valido) {
          event.preventDefault();
          event.stopImmediatePropagation();
          vibrar([20, 35, 20]);
          if (submitBtn) dispararAnimacion(submitBtn, "jn-shake");

          const primerMensaje = Object.values(reporte.errores)[0];
          mostrarToast(primerMensaje || "Revisa los campos marcados antes de enviar.", "error");

          if (reporte.errores.nombreCliente && nombreEl) {
            nombreEl.focus();
            nombreEl.scrollIntoView({ behavior: "smooth", block: "center" });
          } else if (reporte.errores.fechaCita && fechaEl) {
            const wrap = document.getElementById("otraFechaWrap");
            if (wrap) wrap.classList.remove("hidden");
            fechaEl.focus();
            fechaEl.scrollIntoView({ behavior: "smooth", block: "center" });
          } else if (reporte.errores.disenoIdea && disenoEl) {
            const details = /** @type {HTMLDetailsElement | null} */ (
              document.getElementById("extrasDetails")
            );
            if (details) details.open = true;
            disenoEl.focus();
            disenoEl.scrollIntoView({ behavior: "smooth", block: "center" });
          }
          return false;
        }

        // Sincroniza datos sanitizados y total íntegro antes de enviarWhatsApp()
        if (nombreEl) nombreEl.value = reporte.datosLimpios.nombre;
        if (disenoEl) disenoEl.value = reporte.datosLimpios.diseno;
        if (totalEl) totalEl.textContent = reporte.datosLimpios.totalFormateado;

        // Feedback visual y háptico de confirmación al abrir WhatsApp
        vibrar([12, 24, 12]);
        mostrarToast(
          `✓ Cita verificada (${reporte.datosLimpios.totalFormateado}) · Abriendo WhatsApp...`,
          "ok"
        );

        if (submitBtn && submitBtn.dataset.enviando !== "true") {
          const textoOriginal = submitBtn.innerHTML;
          submitBtn.dataset.enviando = "true";
          submitBtn.textContent = "✓ Verificado · Abriendo WhatsApp...";
          setTimeout(() => {
            submitBtn.innerHTML = textoOriginal;
            submitBtn.dataset.enviando = "false";
          }, 1600);
        }

        return true;
      },
      true
    );

    // Inicialización de progreso tras renderWeekendPills()
    setTimeout(() => actualizarUIProgreso(false), 60);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initValidacionJeniNails);
    } else {
      initValidacionJeniNails();
    }
  }

  return Object.freeze({
    CATALOGO_SERVICIOS,
    TURNOS_PERMITIDOS,
    CATALOGO_EXTRAS,
    REGLAS,
    sanitizarTexto,
    validarServicio,
    validarFecha,
    validarTurno,
    validarNombre,
    validarDiseno,
    validarExtras,
    calcularProgresoCita,
    validarFormularioCita,
    initValidacionJeniNails,
  });
});
