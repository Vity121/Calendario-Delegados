import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app-check.js";

// =========================================================================
// 1. CONFIGURACIÓN DE FIREBASE
// =========================================================================
const firebaseConfig = {
  apiKey: "AIzaSyCtv4v_ffVAoOnEbcm8YBms8Mul8Rai7Ro",
  authDomain: "calendario-delegados.firebaseapp.com",
  projectId: "calendario-delegados",
  storageBucket: "calendario-delegados.firebasestorage.app",
  messagingSenderId: "972993682186",
  appId: "1:972993682186:web:6c8067fef40b45799378f3"
};

// =========================================================================
// 2. CONFIGURACIÓN DE EMAILJS (AVISOS POR CORREO)
// =========================================================================
const EMAILJS_SERVICE_ID = "service_qkwtxrn";
const EMAILJS_TEMPLATE_ID = "template_vuzb68n";
const EMAILJS_PUBLIC_KEY = "21qbfF-c3NkXud3nM";

const app = initializeApp(firebaseConfig);
const appCheck = initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider('6LcpvkwuAAAAAMj5WyUnMC89_wfbjmJMCC4tI8gz'),
  isTokenAutoRefreshEnabled: true
});
const db = getFirestore(app);
const auth = getAuth(app);

let uidActual = null;
let nombreUsuarioActual = "";
let modoSoloLectura = false;
let fechaVisualizada = new Date();
let eventoEditandoId = null;
let fechaDetalleActual = "";

let datos = {
  asignaturas: [],
  eventos: [],
  semanasExamenes: [],
  listaCorreos: [],
  comunidad: "madrid",
  etapa: "eso_bach",
  municipio: ""
};

let calendarioEscolar = {
  etapas: {},
  festivosComunes: [],
  vacaciones: [],
  municipios: {}
};

// Iconos SVG para Sol y Luna
const ICONO_SOL = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path></svg>`;

const ICONO_LUNA = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path></svg>`;

// --- SISTEMA DE NOTIFICACIONES (TOASTS) Y CONFIRMACIÓN ---
function mostrarNotificacion(mensaje, tipo = "info", duracion = 3800) {
  const contenedor = document.getElementById("toast-container");
  if (!contenedor) return;

  const toast = document.createElement("div");
  toast.className = `toast ${tipo}`;

  const texto = document.createElement("span");
  texto.textContent = mensaje;

  const btnCerrar = document.createElement("button");
  btnCerrar.className = "toast-cerrar";
  btnCerrar.textContent = "✕";
  btnCerrar.title = "Cerrar";
  btnCerrar.setAttribute("aria-label", "Cerrar notificación");

  const eliminarToast = () => {
    toast.classList.add("saliendo");
    setTimeout(() => toast.remove(), 250);
  };

  btnCerrar.onclick = eliminarToast;
  toast.appendChild(texto);
  toast.appendChild(btnCerrar);
  contenedor.appendChild(toast);

  setTimeout(eliminarToast, duracion);
}

function pedirConfirmacion(mensaje, textoBoton = "Eliminar", claseBoton = "btn-peligro") {
  return new Promise((resolve) => {
    const modal = document.getElementById("modal-confirm");
    const btnAceptar = document.getElementById("btn-confirm-aceptar");

    document.getElementById("confirm-mensaje").textContent = mensaje;
    btnAceptar.textContent = textoBoton;
    btnAceptar.className = claseBoton;
    modal.classList.remove("oculto");

    const cerrar = (resultado) => {
      modal.classList.add("oculto");
      resolve(resultado);
    };

    btnAceptar.onclick = () => cerrar(true);
    document.getElementById("btn-confirm-cancelar").onclick = () => cerrar(false);
    modal.onclick = (e) => {
      if (e.target === modal) cerrar(false);
    };
  });
}

function esPantallaMovil() {
  return window.innerWidth <= 600;
}

// --- GESTIÓN DEL TEMA SEGÚN SISTEMA ---
function inicializarTema() {
  const prefiereOscuro = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  aplicarTema(prefiereOscuro);

  if (window.matchMedia) {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
      aplicarTema(e.matches);
    });
  }
}

function aplicarTema(esOscuro) {
  const btnTema = document.getElementById("btn-tema");
  const logoTiza = document.getElementById("logo-tiza");

  if (esOscuro) {
    document.body.classList.add("dark-mode");
    btnTema.innerHTML = ICONO_LUNA;
    btnTema.title = "Modo oscuro activo (clic para cambiar a claro)";
    if (logoTiza) logoTiza.src = "media/logo-tiza-oscuro.png";
  } else {
    document.body.classList.remove("dark-mode");
    btnTema.innerHTML = ICONO_SOL;
    btnTema.title = "Modo claro activo (clic para cambiar a oscuro)";
    if (logoTiza) logoTiza.src = "media/logo-tiza-claro.png";
  }
}

// --- UTILIDADES DE COLOR ---
function obtenerColorTextoContraste(hexColor) {
  if (!hexColor) return "#ffffff";
  const hex = hexColor.replace("#", "");
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  const luminosidad = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminosidad > 0.6 ? "#0f172a" : "#ffffff";
}

function obtenerEmojiColorCercano(hexColor) {
  const paletaEmojis = [
    { emoji: "🔴", r: 239, g: 68, b: 68 },
    { emoji: "🟠", r: 249, g: 115, b: 22 },
    { emoji: "🟡", r: 234, g: 179, b: 8 },
    { emoji: "🟢", r: 34, g: 197, b: 94 },
    { emoji: "🔵", r: 59, g: 130, b: 246 },
    { emoji: "🟣", r: 168, g: 85, b: 247 },
    { emoji: "🟤", r: 146, g: 64, b: 14 },
    { emoji: "⚫", r: 30, g: 41, b: 59 },
    { emoji: "⚪", r: 241, g: 245, b: 249 }
  ];

  if (!hexColor) return "⚪";
  const hex = hexColor.replace("#", "");
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);

  let mejorEmoji = "⚪";
  let menorDistancia = Infinity;

  paletaEmojis.forEach(item => {
    const distancia = Math.pow(r - item.r, 2) + Math.pow(g - item.g, 2) + Math.pow(b - item.b, 2);
    if (distancia < menorDistancia) {
      menorDistancia = distancia;
      mejorEmoji = item.emoji;
    }
  });

  return mejorEmoji;
}

// --- INICIALIZACIÓN ---
document.addEventListener("DOMContentLoaded", async () => {
  inicializarTema();
  configurarEventosUI();

  window.addEventListener("resize", () => {
    renderizarCalendario();
  });

  const params = new URLSearchParams(window.location.search);
  const claseCompartidaUID = params.get("clase");

  if (claseCompartidaUID) {
    activarModoSoloLectura(claseCompartidaUID);
  } else {
    await cargarCalendarioComunidad(datos.comunidad);
    renderizarTodo();
  }
});

// --- MODO SOLO LECTURA PARA COMPAÑEROS DE CLASE ---
async function activarModoSoloLectura(uidClase) {
  modoSoloLectura = true;
  document.getElementById("auth-box").classList.add("oculto");
  document.getElementById("user-logged-box").classList.add("oculto");
  document.getElementById("readonly-box").classList.remove("oculto");
  document.getElementById("tab-config-btn").classList.add("oculto");
  document.getElementById("acciones-delegado").classList.add("oculto");
  document.getElementById("btn-copiar-wa").classList.add("oculto");
  document.getElementById("btn-copiar-email").classList.add("oculto");
  document.getElementById("texto-ayuda-clic").textContent = "👀 Haz clic en un día para ver los detalles";

  const docSnap = await getDoc(doc(db, "calendarios", uidClase));
  if (docSnap.exists()) {
    datos = { asignaturas: [], eventos: [], semanasExamenes: [], listaCorreos: [], comunidad: "madrid", etapa: "eso_bach", municipio: "", ...docSnap.data() };
    await cargarCalendarioComunidad(datos.comunidad);
    renderizarTodo();
  } else {
    mostrarNotificacion("El enlace de clase no existe o ha sido eliminado.", "error");
  }
}

// --- CARGAR JSON DE LA COMUNIDAD AUTÓNOMA ---
async function cargarCalendarioComunidad(comunidad) {
  try {
    const res = await fetch(`calendarios/${comunidad}.json`);
    if (!res.ok) return;
    calendarioEscolar = await res.json();

    const selectMun = document.getElementById("select-municipio");
    selectMun.innerHTML = `<option value="">Solo festivos generales de la Comunidad</option>`;
    Object.keys(calendarioEscolar.municipios || {}).forEach(mun => {
      const opt = document.createElement("option");
      opt.value = mun;
      opt.textContent = mun;
      selectMun.appendChild(opt);
    });
    selectMun.value = datos.municipio || "";
  } catch (e) {
    console.log("Calendario regional pendiente de cargar.");
  }
}

// --- AUTENTICACIÓN DELEGADOS ---
function formatearEmailFicticio(usuario) {
  const limpio = usuario.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  return `${limpio}@delegados.app`;
}

onAuthStateChanged(auth, async (user) => {
  if (modoSoloLectura) return;

  const authBox = document.getElementById("auth-box");
  const loggedBox = document.getElementById("user-logged-box");
  const tabConfigBtn = document.getElementById("tab-config-btn");

  if (user) {
    uidActual = user.uid;
    nombreUsuarioActual = user.email.split("@")[0];
    authBox.classList.add("oculto");
    loggedBox.classList.remove("oculto");
    tabConfigBtn.classList.remove("oculto");
    document.getElementById("usuario-actual").textContent = `${nombreUsuarioActual}`;

    const docSnap = await getDoc(doc(db, "calendarios", uidActual));
    if (docSnap.exists()) {
      datos = { asignaturas: [], eventos: [], semanasExamenes: [], listaCorreos: [], comunidad: "madrid", etapa: "eso_bach", municipio: "", ...docSnap.data() };
    } else {
      datos = { asignaturas: [], eventos: [], semanasExamenes: [], listaCorreos: [], comunidad: "madrid", etapa: "eso_bach", municipio: "" };
      await guardarEnNube();
    }

    document.getElementById("select-comunidad").value = datos.comunidad;
    document.getElementById("select-etapa").value = datos.etapa;
    await cargarCalendarioComunidad(datos.comunidad);
    renderizarTodo();
  } else {
    uidActual = null;
    nombreUsuarioActual = "";
    authBox.classList.remove("oculto");
    loggedBox.classList.add("oculto");
    tabConfigBtn.classList.add("oculto");

    document.querySelectorAll(".tab-btn").forEach(b => {
      b.classList.remove("active");
      b.removeAttribute("aria-current");
    });
    document.querySelectorAll(".vista").forEach(v => v.classList.remove("active"));
    const tabCal = document.querySelector('.tab-btn[data-tab="calendario"]');
    tabCal.classList.add("active");
    tabCal.setAttribute("aria-current", "page");
    document.getElementById("vista-calendario").classList.add("active");

    datos = { asignaturas: [], eventos: [], semanasExamenes: [], listaCorreos: [], comunidad: "madrid", etapa: "eso_bach", municipio: "" };
    renderizarTodo();
  }
});

async function registrarUsuario() {
  const user = document.getElementById("input-usuario").value;
  const pass = document.getElementById("input-password").value;
  if (user.trim().length < 3) return mostrarNotificacion("El nombre de clase debe tener al menos 3 caracteres.", "aviso");
  if (pass.length < 6) return mostrarNotificacion("La contraseña debe tener al menos 6 caracteres.", "aviso");

  try {
    await createUserWithEmailAndPassword(auth, formatearEmailFicticio(user), pass);
    mostrarNotificacion("¡Clase creada y sesión iniciada!", "exito");
  } catch (error) {
    mostrarNotificacion(error.code === "auth/email-already-in-use" ? "Ese nombre de clase ya está cogido." : "Error: " + error.message, "error");
  }
}

async function iniciarSesion() {
  const user = document.getElementById("input-usuario").value;
  const pass = document.getElementById("input-password").value;
  if (!user || !pass) return mostrarNotificacion("Introduce usuario y contraseña.", "aviso");

  try {
    await signInWithEmailAndPassword(auth, formatearEmailFicticio(user), pass);
  } catch (error) {
    mostrarNotificacion("Usuario o contraseña incorrectos.", "error");
  }
}

async function guardarEnNube() {
  if (modoSoloLectura || !uidActual) {
    if (!modoSoloLectura) mostrarNotificacion("Inicia sesión o crea una clase arriba para guardar cambios.", "aviso");
    return;
  }
  await setDoc(doc(db, "calendarios", uidActual), datos);
}

// --- RENDERIZADO DEL CALENDARIO ---
function obtenerInfoFestivoDia(fechaISO) {
  const festivosMun = (datos.municipio && calendarioEscolar.municipios?.[datos.municipio]) || [];
  const todosFestivos = [...(calendarioEscolar.festivosComunes || []), ...festivosMun];
  const festivo = todosFestivos.find(f => f.fecha === fechaISO);
  if (festivo) return festivo.motivo;

  const vacacion = (calendarioEscolar.vacaciones || []).find(r => fechaISO >= r.inicio && fechaISO <= r.fin);
  if (vacacion) return vacacion.motivo;

  return null;
}

function renderizarTodo() {
  renderizarCalendario();
  renderizarProximos7Dias();
  renderizarLeyendaYConfig();
}

function renderizarCalendario() {
  const grid = document.getElementById("grid-calendario");
  grid.innerHTML = "";

  const movil = esPantallaMovil();
  const year = fechaVisualizada.getFullYear();
  const month = fechaVisualizada.getMonth();
  const hoyISO = new Date().toISOString().split("T")[0];

  const nombresMeses = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const nombresDiasSemana = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  document.getElementById("mes-titulo").textContent = `${nombresMeses[month]} ${year}`;

  let diaSemanaInicio = new Date(year, month, 1).getDay() - 1;
  if (diaSemanaInicio === -1) diaSemanaInicio = 6;

  const diasEnMes = new Date(year, month + 1, 0).getDate();

  for (let i = 0; i < diaSemanaInicio; i++) {
    const celdaVacia = document.createElement("div");
    celdaVacia.className = "celda-dia otro-mes";
    celdaVacia.setAttribute("aria-hidden", "true");
    grid.appendChild(celdaVacia);
  }

  const infoEtapa = calendarioEscolar.etapas?.[datos.etapa] || {};

  for (let dia = 1; dia <= diasEnMes; dia++) {
    const fechaISO = `${year}-${String(month + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    const celda = document.createElement("div");
    celda.className = "celda-dia";

    const diaSemana = new Date(year, month, dia).getDay(); // 0 = Domingo, 6 = Sábado
    const esFinDeSemana = diaSemana === 0 || diaSemana === 6;

    if (fechaISO === hoyISO) celda.classList.add("dia-hoy");
    if (!esFinDeSemana && datos.semanasExamenes.some(s => fechaISO >= s.inicio && fechaISO <= s.fin)) {
      celda.classList.add("semana-examen");
    }

    celda.innerHTML = `<span class="num-dia">${dia}</span>`;

    // Hitos de inicio / fin de curso según etapa
    let textoHito = null;
    if (fechaISO === infoEtapa.inicioCurso) {
      textoHito = "Inicio de curso";
      celda.innerHTML += `<span class="etiqueta-hito" aria-label="Inicio de curso">${movil ? "INI" : "Inicio de curso"}</span>`;
    } else if (fechaISO === infoEtapa.finCurso) {
      textoHito = "Fin de curso";
      celda.innerHTML += `<span class="etiqueta-hito" aria-label="Fin de curso">${movil ? "FIN" : "Fin de curso"}</span>`;
    }

    // Festivos y vacaciones: en móvil muestra "FES", el lector dice "Festivo: ..."
    const motivoFestivo = obtenerInfoFestivoDia(fechaISO);
    if (motivoFestivo) {
      celda.classList.add("dia-festivo");
      celda.innerHTML += `<span class="etiqueta-festivo" title="${motivoFestivo}" aria-label="Festivo: ${motivoFestivo}">${movil ? "FES" : motivoFestivo}</span>`;
    }

    // Tareas y exámenes: agrupados si hay más de 3 eventos en el mismo día
    const eventosDia = datos.eventos.filter(e => e.fecha === fechaISO);

    if (eventosDia.length > 3) {
      const entregasDia = eventosDia.filter(e => e.tipo !== "examen");
      const examenesDia = eventosDia.filter(e => e.tipo === "examen");

      const crearBadgeGrupo = (lista, etiquetaPC, etiquetaMovil) => {
        if (lista.length === 0) return;

        const coloresUnicos = [...new Set(lista.map(ev => {
          const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
          return asig ? asig.color : "#64748b";
        }))];

        const badge = document.createElement("div");
        badge.className = "etiqueta-evento etiqueta-evento-grupo";
        badge.setAttribute("aria-label", `${etiquetaPC}: ${lista.length}`);
        badge.title = lista.map(ev => {
          const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
          return `${asig ? asig.nombre : "General"} - ${ev.titulo}`;
        }).join("\n");

        const texto = document.createElement("span");
        texto.className = "grupo-texto";
        texto.setAttribute("aria-hidden", "true");
        texto.textContent = movil
          ? `${etiquetaMovil} (${lista.length})`
          : `${etiquetaPC} (${lista.length})`;

        const puntos = document.createElement("div");
        puntos.className = "grupo-puntos";
        puntos.setAttribute("aria-hidden", "true");
        coloresUnicos.forEach(color => {
          const punto = document.createElement("span");
          punto.className = "grupo-punto";
          punto.style.backgroundColor = color;
          puntos.appendChild(punto);
        });

        badge.appendChild(texto);
        badge.appendChild(puntos);
        celda.appendChild(badge);
      };

      crearBadgeGrupo(entregasDia, "Entregas", "EN");
      crearBadgeGrupo(examenesDia, "Exámenes", "EX");
    } else {
      eventosDia.forEach(ev => {
        const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
        const colorFondo = asig ? asig.color : "#64748b";
        const nombreCompleto = ev.tipo === "examen" ? "Examen" : "Entrega";
        const badge = document.createElement("div");
        badge.className = "etiqueta-evento";
        badge.style.backgroundColor = colorFondo;
        badge.style.color = obtenerColorTextoContraste(colorFondo);
        badge.setAttribute("aria-label", `${nombreCompleto}: ${ev.titulo}`);
        badge.textContent = movil ? (ev.tipo === "examen" ? "EX" : "EN") : nombreCompleto;
        badge.title = `${asig ? asig.nombre : "General"} - ${ev.titulo}`;

        celda.appendChild(badge);
      });
    }

    // Accesibilidad: etiqueta descriptiva completa para el lector de pantalla
    const partesLabel = [`${nombresDiasSemana[diaSemana]} ${dia} de ${nombresMeses[month]}`];
    if (fechaISO === hoyISO) partesLabel.push("Hoy");
    if (textoHito) partesLabel.push(textoHito);
    if (motivoFestivo) partesLabel.push(`Festivo: ${motivoFestivo}`);
    if (eventosDia.length > 0) {
      const resumenEventos = eventosDia.map(ev => {
        const tipoPalabra = ev.tipo === "examen" ? "Examen" : "Entrega";
        return `${tipoPalabra} ${ev.titulo}`;
      }).join(", ");
      partesLabel.push(resumenEventos);
    }
    celda.setAttribute("aria-label", partesLabel.join(", "));

    const esInteractiva = !(modoSoloLectura && eventosDia.length === 0 && !motivoFestivo);
    const abrirCelda = () => {
      if (eventosDia.length > 0 || (modoSoloLectura && motivoFestivo)) {
        abrirDetalleDia(fechaISO);
      } else if (!modoSoloLectura) {
        abrirModal("", fechaISO);
      }
    };

    if (esInteractiva) {
      celda.setAttribute("role", "button");
      celda.setAttribute("tabindex", "0");
      celda.onclick = abrirCelda;
      celda.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          abrirCelda();
        }
      };
    } else {
      celda.style.cursor = "default";
    }

    grid.appendChild(celda);
  }
}

// --- PRÓXIMOS 7 DÍAS, WHATSAPP Y CORREO ---
function obtenerEventosProximos() {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const limite = new Date(hoy);
  limite.setDate(hoy.getDate() + 7);

  return datos.eventos
    .filter(ev => {
      const fechaEv = new Date(ev.fecha + "T00:00:00");
      return fechaEv >= hoy && fechaEv <= limite;
    })
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

function renderizarProximos7Dias() {
  const lista = document.getElementById("lista-proximos");
  lista.innerHTML = "";
  const proximos = obtenerEventosProximos();

  if (proximos.length === 0) {
    lista.innerHTML = "<li style='color:var(--text-muted)'>Sin entregas ni exámenes en los próximos 7 días.</li>";
    return;
  }

  proximos.forEach(ev => {
    const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
    const [y, m, d] = ev.fecha.split("-");
    const colorReal = asig ? asig.color : "#64748b";
    const nombreAsig = asig ? asig.nombre : "General";

    const tieneEnlace = ev.enlace && ev.enlace.trim() !== "";
    const htmlEnlace = tieneEnlace
      ? ` <a href="${ev.enlace.trim()}" target="_blank" rel="noopener noreferrer" class="enlace-proximo" title="${ev.enlace.trim()}">Enlace ↗</a>`
      : "";

    const li = document.createElement("li");
    li.innerHTML = `<strong>${d}/${m}</strong> - [<span class="mini-dot" style="background:${colorReal}" aria-hidden="true"></span>${nombreAsig}] ${ev.titulo} <em>(${ev.tipo})</em>${htmlEnlace}`;
    lista.appendChild(li);
  });
}

function copiarParaWhatsApp() {
  const proximos = obtenerEventosProximos();
  if (proximos.length === 0) return mostrarNotificacion("No hay eventos en los próximos 7 días para copiar.", "aviso");

  let texto = `*📅 Próximos 7 días (${nombreUsuarioActual || "Clase"}):*\n`;
  proximos.forEach(ev => {
    const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
    const [y, m, d] = ev.fecha.split("-");
    const icono = ev.tipo === "examen" ? "📝" : "📄";
    const circuloColor = asig ? obtenerEmojiColorCercano(asig.color) : "⚪";
    const nombreAsig = asig ? asig.nombre : "General";

    const marcaEnlace = (ev.enlace && ev.enlace.trim() !== "") ? " 🔗" : "";
    texto += `• *${d}/${m}* - [${circuloColor}${nombreAsig}] ${icono} ${ev.titulo} _(${ev.tipo})_${marcaEnlace}\n`;
  });

  if (uidActual) {
    const urlBase = window.location.origin + window.location.pathname;
    texto += `\n📌 *Ver enlaces y detalles:* ${urlBase}?clase=${uidActual}`;
  }

  navigator.clipboard.writeText(texto).then(() => {
    mostrarNotificacion("¡Copiado con formato WhatsApp!", "exito");
  });
}

async function copiarParaEmail(proximos, mostrarAvisoListaVacia = false) {
  const tituloClase = nombreUsuarioActual || "Clase";
  const urlBase = window.location.origin + window.location.pathname;
  const urlCalendario = uidActual ? `${urlBase}?clase=${uidActual}` : "";

  let textoPlano = `Próximos 7 días — ${tituloClase}\n`;
  textoPlano += "=".repeat(32) + "\n\n";

  let html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1e293b; max-width: 560px; line-height: 1.5;">
      <h2 style="margin: 0 0 12px 0; font-size: 18px; color: #19352d; border-bottom: 2px solid #244a3f; padding-bottom: 6px;">
        Próximos 7 días — ${tituloClase}
      </h2>
      <ul style="list-style: none; padding: 0; margin: 0;">
  `;

  proximos.forEach(ev => {
    const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
    const [, m, d] = ev.fecha.split("-");
    const nombreAsig = asig ? asig.nombre : "General";
    const colorAsig = asig ? asig.color : "#64748b";
    const tipoLabel = ev.tipo === "examen" ? "EXAMEN" : "ENTREGA";
    const tipoBg = ev.tipo === "examen" ? "#fee2e2" : "#e2e8f0";
    const tipoColor = ev.tipo === "examen" ? "#b91c1c" : "#334155";
    const tieneEnlace = ev.enlace && ev.enlace.trim() !== "";

    textoPlano += `${d}/${m}  •  [${nombreAsig}] ${ev.titulo} (${ev.tipo})${tieneEnlace ? `\n        Enlace: ${ev.enlace.trim()}` : ""}\n`;

    const htmlEnlace = tieneEnlace
      ? ` &nbsp;<a href="${ev.enlace.trim()}" target="_blank" style="color: #2563eb; text-decoration: none; font-weight: 600; font-size: 13px;">Abrir Aula Virtual ↗</a>`
      : "";

    html += `
      <li style="padding: 10px 12px; margin-bottom: 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid ${colorAsig}; border-radius: 6px;">
        <div>
          <strong style="color: #0f172a; font-size: 14px;">${d}/${m}</strong>&nbsp;&nbsp;
          <strong style="color: ${colorAsig}; font-size: 13px; text-transform: uppercase;">${nombreAsig}</strong>&nbsp;&nbsp;
          <span style="background: ${tipoBg}; color: ${tipoColor}; font-size: 11px; font-weight: 700; padding: 2px 6px; border-radius: 4px;">${tipoLabel}</span>
        </div>
        <div style="margin-top: 4px; font-size: 14px; color: #1e293b;">
          ${ev.titulo}${htmlEnlace}
        </div>
      </li>
    `;
  });

  html += `</ul>`;

  if (urlCalendario) {
    textoPlano += `\nVer calendario completo y detalles:\n${urlCalendario}`;
    html += `
      <p style="margin-top: 14px; font-size: 13px; color: #475569;">
        <a href="${urlCalendario}" target="_blank" style="display: inline-block; background: #244a3f; color: #ffffff; text-decoration: none; padding: 8px 14px; border-radius: 6px; font-weight: 600;">
          Ver calendario completo ↗
        </a>
      </p>
    `;
  }

  html += `</div>`;

  try {
    if (navigator.clipboard && window.ClipboardItem) {
      const item = new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([textoPlano], { type: "text/plain" })
      });
      await navigator.clipboard.write([item]);
    } else {
      await navigator.clipboard.writeText(textoPlano);
    }
    const msg = mostrarAvisoListaVacia
      ? "¡Copiado para correo! Añade correos en Configuración para enviarlo automáticamente."
      : "¡Copiado con formato visual para correo!";
    mostrarNotificacion(msg, "exito", 4800);
  } catch (err) {
    await navigator.clipboard.writeText(textoPlano);
    mostrarNotificacion("¡Copiado con formato de correo!", "exito");
  }
}

function generarResumenHTML(proximos) {
  const tituloClase = nombreUsuarioActual || "Clase";
  const urlBase = window.location.origin + window.location.pathname;
  const urlCalendario = uidActual ? `${urlBase}?clase=${uidActual}` : "";

  let html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1e293b; max-width: 560px; line-height: 1.5;">
      <h2 style="margin: 0 0 12px 0; font-size: 18px; color: #19352d; border-bottom: 2px solid #244a3f; padding-bottom: 6px;">
        Próximos 7 días — ${tituloClase}
      </h2>
      <ul style="list-style: none; padding: 0; margin: 0;">
  `;

  proximos.forEach(ev => {
    const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
    const [, m, d] = ev.fecha.split("-");
    const nombreAsig = asig ? asig.nombre : "General";
    const colorAsig = asig ? asig.color : "#64748b";
    const tipoLabel = ev.tipo === "examen" ? "EXAMEN" : "ENTREGA";
    const tipoBg = ev.tipo === "examen" ? "#fee2e2" : "#e2e8f0";
    const tipoColor = ev.tipo === "examen" ? "#b91c1c" : "#334155";
    const tieneEnlace = ev.enlace && ev.enlace.trim() !== "";
    const htmlEnlace = tieneEnlace
      ? ` &nbsp;<a href="${ev.enlace.trim()}" target="_blank" style="color: #2563eb; text-decoration: none; font-weight: 600; font-size: 13px;">Abrir Aula Virtual ↗</a>`
      : "";

    html += `
      <li style="padding: 10px 12px; margin-bottom: 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid ${colorAsig}; border-radius: 6px;">
        <div>
          <strong style="color: #0f172a; font-size: 14px;">${d}/${m}</strong>&nbsp;&nbsp;
          <strong style="color: ${colorAsig}; font-size: 13px; text-transform: uppercase;">${nombreAsig}</strong>&nbsp;&nbsp;
          <span style="background: ${tipoBg}; color: ${tipoColor}; font-size: 11px; font-weight: 700; padding: 2px 6px; border-radius: 4px;">${tipoLabel}</span>
        </div>
        <div style="margin-top: 4px; font-size: 14px; color: #1e293b;">
          ${ev.titulo}${htmlEnlace}
        </div>
      </li>
    `;
  });

  html += `</ul>`;

  if (urlCalendario) {
    html += `
      <p style="margin-top: 14px; font-size: 13px; color: #475569;">
        <a href="${urlCalendario}" target="_blank" style="display: inline-block; background: #244a3f; color: #ffffff; text-decoration: none; padding: 8px 14px; border-radius: 6px; font-weight: 600;">
          Ver calendario completo ↗
        </a>
      </p>
    `;
  }

  html += `</div>`;
  return html;
}

async function manejarBotonCorreoInteligente() {
  const proximos = obtenerEventosProximos();
  if (proximos.length === 0) {
    return mostrarNotificacion("No hay eventos en los próximos 7 días para enviar o copiar.", "aviso");
  }

  const listaCorreos = datos.listaCorreos || [];
  if (listaCorreos.length === 0) {
    return copiarParaEmail(proximos, true);
  }

  const confirmado = await pedirConfirmacion(
    `¿Enviar el resumen de los próximos 7 días a ${listaCorreos.length} correo(s) en copia oculta (CCO)?`,
    "Confirmar y enviar",
    "btn-primario"
  );
  if (!confirmado) return;

  const btnEmail = document.getElementById("btn-copiar-email");
  btnEmail.disabled = true;
  btnEmail.style.opacity = "0.6";

  try {
    const respuesta = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service_id: EMAILJS_SERVICE_ID,
        template_id: EMAILJS_TEMPLATE_ID,
        user_id: EMAILJS_PUBLIC_KEY,
        template_params: {
          subject: `Próximos 7 días — ${nombreUsuarioActual || "Calendario de Clase"}`,
          bcc_email: listaCorreos.join(","),
          message_html: generarResumenHTML(proximos)
        }
      })
    });

    if (respuesta.ok) {
      mostrarNotificacion("¡Resumen enviado correctamente a todos los correos!", "exito");
    } else {
      const errorTxt = await respuesta.text();
      mostrarNotificacion("Error al enviar con EmailJS: " + errorTxt, "error");
    }
  } catch (err) {
    mostrarNotificacion("Error de conexión al enviar los correos.", "error");
  } finally {
    btnEmail.disabled = false;
    btnEmail.style.opacity = "";
  }
}

// --- LEYENDA Y CONFIGURACIÓN ---
function renderizarLeyendaYConfig() {
  const leyenda = document.getElementById("lista-leyenda");
  const configAsig = document.getElementById("config-lista-asignaturas");
  const selectAsig = document.getElementById("evento-asignatura");
  const configSemanas = document.getElementById("config-lista-semanas");

  leyenda.innerHTML = "";
  configAsig.innerHTML = "";
  const textoOpcionVacia = datos.etapa === "fp" ? "Elige un módulo" : "Elige una materia";
  selectAsig.innerHTML = `<option value="" disabled selected>${textoOpcionVacia}</option>`;
  configSemanas.innerHTML = "";

  datos.asignaturas.forEach(asig => {
    leyenda.innerHTML += `<li class="item-leyenda"><span class="color-dot" style="background:${asig.color}" aria-hidden="true"></span>${asig.nombre}</li>`;

    const li = document.createElement("li");
    li.innerHTML = `<span class="color-dot" style="background:${asig.color}" aria-hidden="true"></span> ${asig.nombre} `;
    const btnDel = document.createElement("button");
    btnDel.textContent = "Eliminar";
    btnDel.setAttribute("aria-label", `Eliminar ${asig.nombre}`);
    btnDel.onclick = async () => {
      datos.asignaturas = datos.asignaturas.filter(a => a.id !== asig.id);
      await guardarEnNube();
      renderizarTodo();
    };
    li.appendChild(btnDel);
    configAsig.appendChild(li);

    selectAsig.innerHTML += `<option value="${asig.id}">${asig.nombre}</option>`;
  });

  datos.semanasExamenes.forEach((sem, index) => {
    const [, mIni, dIni] = sem.inicio.split("-");
    const [, mFin, dFin] = sem.fin.split("-");

    leyenda.innerHTML += `
      <li class="item-leyenda-examen">
        <span class="leyenda-izq">
          <span class="exam-dot" aria-hidden="true"></span>
          <span>Semana de exámenes</span>
        </span>
        <span class="leyenda-fechas">${dIni}/${mIni} - ${dFin}/${mFin}</span>
      </li>
    `;

    const li = document.createElement("li");
    li.textContent = `Del ${dIni}/${mIni} al ${dFin}/${mFin} `;
    const btnDel = document.createElement("button");
    btnDel.textContent = "Quitar";
    btnDel.setAttribute("aria-label", `Quitar semana de exámenes del ${dIni}/${mIni} al ${dFin}/${mFin}`);
    btnDel.onclick = async () => {
      datos.semanasExamenes.splice(index, 1);
      await guardarEnNube();
      renderizarTodo();
    };
    li.appendChild(btnDel);
    configSemanas.appendChild(li);
  });

  // Guía visual de abreviaturas en la leyenda (oculta al lector para evitar lecturas sueltas)
  leyenda.innerHTML += `
    <li class="leyenda-abreviaturas" aria-hidden="true">
      <span class="badge-abrev"><strong>EN</strong> Entrega</span>
      <span class="badge-abrev"><strong>EX</strong> Examen</span>
      <span class="badge-abrev fes"><strong>FES</strong> Festivo</span>
    </li>
  `;

  // Lista de correos para avisos
  const configCorreos = document.getElementById("config-lista-correos");
  if (configCorreos) {
    configCorreos.innerHTML = "";
    const listaCorreos = datos.listaCorreos || [];
    if (listaCorreos.length === 0) {
      configCorreos.innerHTML = `<li style="color:var(--text-muted); background:transparent; border:none; padding:2px 0;">Aún no hay correos guardados.</li>`;
    } else {
      listaCorreos.forEach((correo, index) => {
        const li = document.createElement("li");
        const span = document.createElement("span");
        span.textContent = correo;
        const btnDel = document.createElement("button");
        btnDel.textContent = "Quitar";
        btnDel.setAttribute("aria-label", `Quitar ${correo}`);
        btnDel.onclick = async () => {
          datos.listaCorreos.splice(index, 1);
          await guardarEnNube();
          renderizarTodo();
        };
        li.appendChild(span);
        li.appendChild(btnDel);
        configCorreos.appendChild(li);
      });
    }
  }
}

// --- MODALES (AÑADIR, EDITAR, ELIMINAR Y MENÚ DEL DÍA) ---
function abrirModal(tipo = "", fechaPreseleccionada = "") {
  if (datos.asignaturas.length === 0) {
    mostrarNotificacion("Primero añade al menos una asignatura o módulo en 'Configuración'.", "aviso");
    return;
  }
  eventoEditandoId = null;
  document.getElementById("form-evento").reset();
  document.getElementById("evento-tipo").value = tipo;
  document.getElementById("evento-asignatura").value = "";
  document.getElementById("evento-fecha").value = fechaPreseleccionada;

  if (tipo === "entrega") {
    document.getElementById("modal-titulo").textContent = "Añadir Entrega";
  } else if (tipo === "examen") {
    document.getElementById("modal-titulo").textContent = "Añadir Examen";
  } else {
    document.getElementById("modal-titulo").textContent = "Añadir Evento";
  }

  document.getElementById("btn-eliminar-evento-modal").classList.add("oculto");
  document.getElementById("modal-evento").classList.remove("oculto");
}

function abrirModalEditar(id) {
  const ev = datos.eventos.find(e => e.id === id);
  if (!ev) return;

  eventoEditandoId = id;
  document.getElementById("modal-titulo").textContent = "Editar Evento";
  document.getElementById("evento-tipo").value = ev.tipo;
  document.getElementById("evento-titulo").value = ev.titulo;
  document.getElementById("evento-fecha").value = ev.fecha;
  document.getElementById("evento-asignatura").value = ev.asignaturaId;
  document.getElementById("evento-descripcion").value = ev.descripcion || "";
  document.getElementById("evento-enlace").value = ev.enlace || "";

  document.getElementById("btn-eliminar-evento-modal").classList.remove("oculto");
  document.getElementById("modal-evento").classList.remove("oculto");
}

function abrirDetalleDia(fechaISO) {
  const eventosDia = datos.eventos.filter(e => e.fecha === fechaISO);
  const motivoFestivo = obtenerInfoFestivoDia(fechaISO);

  if (eventosDia.length === 0 && !motivoFestivo) return;

  fechaDetalleActual = fechaISO;

  const [y, m, d] = fechaISO.split("-");
  const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  document.getElementById("detalle-fecha-titulo").textContent = `${Number(d)} de ${meses[Number(m) - 1]} de ${y}`;

  const btnAnadirDesdeDetalle = document.getElementById("btn-anadir-desde-detalle");
  if (!modoSoloLectura) {
    btnAnadirDesdeDetalle.classList.remove("oculto");
  } else {
    btnAnadirDesdeDetalle.classList.add("oculto");
  }

  const contenedor = document.getElementById("detalle-lista-eventos");
  contenedor.innerHTML = "";

  if (motivoFestivo) {
    contenedor.innerHTML += `<div class="aviso-festivo-modal">Día no lectivo / Festivo: ${motivoFestivo}</div>`;
  }

  eventosDia.forEach(ev => {
    const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
    const color = asig ? asig.color : "#64748b";
    const nombreAsig = asig ? asig.nombre : "General";
    const tipoTexto = ev.tipo === "examen" ? "Examen" : "Entrega / Tarea";

    const card = document.createElement("div");
    card.className = "tarjeta-detalle-evento";
    card.style.borderLeftColor = color;

    let htmlEnlace = "";
    if (ev.enlace && ev.enlace.trim() !== "") {
      htmlEnlace = `
        <a href="${ev.enlace}" target="_blank" rel="noopener noreferrer" class="btn-aula-virtual">🔗 Abrir Aula Virtual</a>
        <button type="button" class="btn-copiar-enlace" data-url="${ev.enlace}">Copiar enlace</button>
      `;
    }

    const urlGCal = generarUrlGoogleCalendar(ev);
    const htmlGCal = `<a href="${urlGCal}" target="_blank" rel="noopener noreferrer" class="btn-copiar-enlace" aria-label="Añadir a Google Calendar (se abre en una pestaña nueva)"><img src="media/icono-exportar.png" alt="" class="icono-tab"> Google Calendar</a>`;

    let htmlEditar = "";
    if (!modoSoloLectura) {
      htmlEditar = `<button type="button" class="btn-editar-evento" data-id="${ev.id}"><img src="media/icono-lapiz.png" alt="" class="icono-tab"> Editar</button>`;
    }

    card.innerHTML = `
      <div class="tarjeta-detalle-top">
        <span class="tarjeta-detalle-asig" style="color:${color}">${nombreAsig}</span>
        <span class="tarjeta-detalle-tipo">${tipoTexto}</span>
      </div>
      <div class="tarjeta-detalle-titulo">${ev.titulo}</div>
      ${ev.descripcion ? `<div class="tarjeta-detalle-desc">${ev.descripcion}</div>` : ""}
      <div class="tarjeta-detalle-acciones">${htmlEnlace}${htmlGCal}${htmlEditar}</div>
    `;

    contenedor.appendChild(card);
  });

  contenedor.querySelectorAll(".btn-copiar-enlace").forEach(btn => {
    btn.onclick = () => {
      if (!btn.dataset.url) return;
      navigator.clipboard.writeText(btn.dataset.url).then(() => {
        btn.textContent = "¡Copiado!";
        setTimeout(() => btn.textContent = "Copiar enlace", 1500);
      });
    };
  });

  contenedor.querySelectorAll(".btn-editar-evento").forEach(btn => {
    btn.onclick = () => {
      document.getElementById("modal-detalle-dia").classList.add("oculto");
      abrirModalEditar(Number(btn.dataset.id));
    };
  });

  document.getElementById("modal-detalle-dia").classList.remove("oculto");
}

// --- EXPORTAR A GOOGLE CALENDAR (Enlace directo y archivo .ics) ---
function generarUrlGoogleCalendar(ev) {
  const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
  const nombreAsig = asig ? asig.nombre : "General";
  const tipoTexto = ev.tipo === "examen" ? "Examen" : "Entrega";
  const titulo = `[${nombreAsig}] ${ev.titulo} (${tipoTexto})`;

  const fechaInicio = ev.fecha.replace(/-/g, "");
  const dtFin = new Date(ev.fecha + "T00:00:00");
  dtFin.setDate(dtFin.getDate() + 1);
  const fechaFin = dtFin.toISOString().split("T")[0].replace(/-/g, "");

  let detalles = "";
  if (ev.descripcion) detalles += `${ev.descripcion}\n\n`;
  if (ev.enlace && ev.enlace.trim() !== "") detalles += `Aula Virtual: ${ev.enlace.trim()}`;

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: titulo,
    dates: `${fechaInicio}/${fechaFin}`,
    details: detalles.trim()
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function exportarCalendarioICS() {
  if (!datos.eventos || datos.eventos.length === 0) {
    return mostrarNotificacion("No hay eventos en el calendario para exportar.", "aviso");
  }

  const escaparICS = (str = "") =>
    String(str)
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\n/g, "\\n");

  const ahoraUTC = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";

  let ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Calendario Tiza//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH"
  ];

  datos.eventos.forEach(ev => {
    const asig = datos.asignaturas.find(a => a.id === ev.asignaturaId);
    const nombreAsig = asig ? asig.nombre : "General";
    const tipoTexto = ev.tipo === "examen" ? "Examen" : "Entrega";
    const summary = `[${nombreAsig}] ${ev.titulo} (${tipoTexto})`;

    const fechaInicio = ev.fecha.replace(/-/g, "");
    const dtFin = new Date(ev.fecha + "T00:00:00");
    dtFin.setDate(dtFin.getDate() + 1);
    const fechaFin = dtFin.toISOString().split("T")[0].replace(/-/g, "");

    let desc = ev.descripcion ? ev.descripcion : "";
    if (ev.enlace && ev.enlace.trim() !== "") {
      desc += (desc ? "\n\n" : "") + `Aula Virtual: ${ev.enlace.trim()}`;
    }

    ics.push("BEGIN:VEVENT");
    ics.push(`UID:${ev.id}@calendariotiza.es`);
    ics.push(`DTSTAMP:${ahoraUTC}`);
    ics.push(`DTSTART;VALUE=DATE:${fechaInicio}`);
    ics.push(`DTEND;VALUE=DATE:${fechaFin}`);
    ics.push(`SUMMARY:${escaparICS(summary)}`);
    if (desc) ics.push(`DESCRIPTION:${escaparICS(desc)}`);
    ics.push("END:VEVENT");
  });

  ics.push("END:VCALENDAR");

  const blob = new Blob([ics.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `calendario-${nombreUsuarioActual || "clase"}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  const modalICS = document.getElementById("modal-exportar-ics");
  if (modalICS) {
    modalICS.classList.remove("oculto");
  } else {
    mostrarNotificacion("Archivo .ics descargado. Impórtalo en Google Calendar → Configuración → Importar.", "exito", 5000);
  }
}

// --- EVENTOS UI ---
function configurarEventosUI() {
  document.getElementById("btn-tema").onclick = () => {
    const seraOscuro = !document.body.classList.contains("dark-mode");
    aplicarTema(seraOscuro);
  };

  // Menú hamburguesa en móvil
  const btnMenuMovil = document.getElementById("btn-menu-movil");
  const topbar = document.querySelector(".topbar");
  if (btnMenuMovil && topbar) {
    btnMenuMovil.onclick = () => {
      const abierto = topbar.classList.toggle("menu-abierto");
      btnMenuMovil.setAttribute("aria-expanded", String(abierto));
      btnMenuMovil.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
    };
  }

  document.getElementById("btn-login").onclick = iniciarSesion;
  document.getElementById("btn-registro").onclick = registrarUsuario;
  document.getElementById("btn-logout").onclick = () => signOut(auth);

  const manejarEnterLogin = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      iniciarSesion();
    }
  };
  document.getElementById("input-usuario").addEventListener("keydown", manejarEnterLogin);
  document.getElementById("input-password").addEventListener("keydown", manejarEnterLogin);

  document.getElementById("btn-compartir-clase").onclick = () => {
    if (!uidActual) return;
    const urlBase = window.location.origin + window.location.pathname;
    const enlace = `${urlBase}?clase=${uidActual}`;
    navigator.clipboard.writeText(enlace).then(() => {
      mostrarNotificacion("¡Enlace de solo lectura copiado! Pásalo por el grupo de WhatsApp para que tus compañeros vean el calendario sin poder editarlo.", "exito", 5000);
    });
  };

  document.getElementById("btn-salir-lectura").onclick = () => {
    window.location.href = window.location.origin + window.location.pathname;
  };

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll(".tab-btn").forEach(b => {
        b.classList.remove("active");
        b.removeAttribute("aria-current");
      });
      document.querySelectorAll(".vista").forEach(v => v.classList.remove("active"));
      btn.classList.add("active");
      btn.setAttribute("aria-current", "page");
      document.getElementById(`vista-${btn.dataset.tab}`).classList.add("active");

      // Cerrar menú hamburguesa al cambiar de pestaña en móvil
      if (topbar && btnMenuMovil) {
        topbar.classList.remove("menu-abierto");
        btnMenuMovil.setAttribute("aria-expanded", "false");
        btnMenuMovil.setAttribute("aria-label", "Abrir menú");
      }
    };
  });

  document.getElementById("mes-anterior").onclick = () => { fechaVisualizada.setMonth(fechaVisualizada.getMonth() - 1); renderizarCalendario(); };
  document.getElementById("mes-siguiente").onclick = () => { fechaVisualizada.setMonth(fechaVisualizada.getMonth() + 1); renderizarCalendario(); };
  document.getElementById("btn-hoy").onclick = () => { fechaVisualizada = new Date(); renderizarCalendario(); };

  document.getElementById("btn-copiar-wa").onclick = copiarParaWhatsApp;
  document.getElementById("btn-copiar-email").onclick = manejarBotonCorreoInteligente;

  const btnExportarICS = document.getElementById("btn-exportar-ics");
  if (btnExportarICS) btnExportarICS.onclick = exportarCalendarioICS;

  document.getElementById("btn-abrir-entrega").onclick = () => abrirModal("entrega");
  document.getElementById("btn-abrir-examen").onclick = () => abrirModal("examen");
  document.getElementById("btn-abrir-evento").onclick = () => abrirModal("");
  document.getElementById("btn-cerrar-modal").onclick = () => document.getElementById("modal-evento").classList.add("oculto");
  document.getElementById("btn-cerrar-detalle").onclick = () => document.getElementById("modal-detalle-dia").classList.add("oculto");
  document.getElementById("btn-cerrar-detalle-footer").onclick = () => document.getElementById("modal-detalle-dia").classList.add("oculto");

  document.getElementById("btn-anadir-desde-detalle").onclick = () => {
    document.getElementById("modal-detalle-dia").classList.add("oculto");
    abrirModal("", fechaDetalleActual);
  };

  document.getElementById("btn-eliminar-evento-modal").onclick = async () => {
    if (!eventoEditandoId) return;
    if (!(await pedirConfirmacion("¿Seguro que quieres eliminar este evento?"))) return;

    datos.eventos = datos.eventos.filter(e => e.id !== eventoEditandoId);
    eventoEditandoId = null;
    await guardarEnNube();
    document.getElementById("modal-evento").classList.add("oculto");
    renderizarTodo();
    mostrarNotificacion("Evento eliminado correctamente.", "exito");
  };

  document.getElementById("form-evento").onsubmit = async (e) => {
    e.preventDefault();
    const tipo = document.getElementById("evento-tipo").value;
    const asignaturaValor = document.getElementById("evento-asignatura").value;

    if (!tipo) {
      mostrarNotificacion("Elige un tipo de evento antes de guardar.", "aviso");
      return;
    }
    if (!asignaturaValor) {
      mostrarNotificacion(datos.etapa === "fp" ? "Elige un módulo antes de guardar." : "Elige una materia antes de guardar.", "aviso");
      return;
    }

    const datosFormulario = {
      tipo: tipo,
      titulo: document.getElementById("evento-titulo").value,
      fecha: document.getElementById("evento-fecha").value,
      asignaturaId: Number(asignaturaValor),
      descripcion: document.getElementById("evento-descripcion").value.trim(),
      enlace: document.getElementById("evento-enlace").value.trim()
    };

    const eraEdicion = Boolean(eventoEditandoId);

    if (eventoEditandoId) {
      const index = datos.eventos.findIndex(ev => ev.id === eventoEditandoId);
      if (index !== -1) {
        datos.eventos[index] = { id: eventoEditandoId, ...datosFormulario };
      }
      eventoEditandoId = null;
    } else {
      datos.eventos.push({ id: Date.now(), ...datosFormulario });
    }

    await guardarEnNube();
    e.target.reset();
    document.getElementById("modal-evento").classList.add("oculto");
    renderizarTodo();
    mostrarNotificacion(eraEdicion ? "Evento actualizado." : "Evento añadido al calendario.", "exito");
  };

  document.getElementById("form-asignatura").onsubmit = async (e) => {
    e.preventDefault();
    datos.asignaturas.push({
      id: Date.now(),
      nombre: document.getElementById("nombre-asignatura").value,
      color: document.getElementById("color-asignatura").value
    });
    await guardarEnNube();
    e.target.reset();
    renderizarTodo();
    mostrarNotificacion("Asignatura añadida.", "exito");
  };

  document.getElementById("form-semana-examen").onsubmit = async (e) => {
    e.preventDefault();
    datos.semanasExamenes.push({
      inicio: document.getElementById("examen-inicio").value,
      fin: document.getElementById("examen-fin").value
    });
    await guardarEnNube();
    e.target.reset();
    renderizarTodo();
    mostrarNotificacion("Semana de exámenes marcada.", "exito");
  };

  document.getElementById("select-comunidad").onchange = async (e) => {
    datos.comunidad = e.target.value;
    datos.municipio = "";
    await cargarCalendarioComunidad(datos.comunidad);
    await guardarEnNube();
    renderizarCalendario();
  };

  document.getElementById("select-etapa").onchange = async (e) => {
    datos.etapa = e.target.value;
    await guardarEnNube();
    renderizarTodo();
  };

  document.getElementById("select-municipio").onchange = async (e) => {
    datos.municipio = e.target.value;
    await guardarEnNube();
    renderizarCalendario();
  };

  // --- MODAL FEEDBACK / CONTACTO (WEB3FORMS) ---
  const modalFeedback = document.getElementById("modal-feedback");
  const cerrarModalFeedback = () => modalFeedback.classList.add("oculto");

  document.getElementById("link-abrir-feedback").onclick = (e) => {
    e.preventDefault();
    document.getElementById("form-feedback").reset();
    modalFeedback.classList.remove("oculto");
  };

  document.getElementById("btn-cerrar-feedback").onclick = cerrarModalFeedback;
  document.getElementById("btn-cancelar-feedback").onclick = cerrarModalFeedback;

  document.getElementById("form-feedback").onsubmit = async (e) => {
    e.preventDefault();
    const btnEnviar = document.getElementById("btn-enviar-feedback");
    const email = document.getElementById("feedback-email").value.trim();
    const asunto = document.getElementById("feedback-asunto").value.trim();
    const descripcion = document.getElementById("feedback-descripcion").value.trim();

    btnEnviar.disabled = true;
    btnEnviar.textContent = "Enviando...";

    try {
      const respuesta = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          access_key: "b8080ae9-4ffd-48c6-8f68-9014c72d529d",
          subject: `[Calendario Clase] ${asunto}`,
          from_name: "Calendario de Clase",
          email: email,
          mensaje: descripcion
        })
      });

      const resultado = await respuesta.json();

      if (resultado.success) {
        mostrarNotificacion("¡Mensaje enviado correctamente! Gracias por tu feedback.", "exito");
        e.target.reset();
        cerrarModalFeedback();
      } else {
        mostrarNotificacion("No se pudo enviar el mensaje: " + (resultado.message || "Revisa la clave de Web3Forms."), "error");
      }
    } catch (error) {
      mostrarNotificacion("Error de conexión al enviar el formulario.", "error");
    } finally {
      btnEnviar.disabled = false;
      btnEnviar.textContent = "Enviar";
    }
  };

  // --- MODAL GUÍA DE ACCESO ---
  const modalGuiaLogin = document.getElementById("modal-guia-login");
  const cerrarModalGuia = () => modalGuiaLogin.classList.add("oculto");

  document.getElementById("link-guia-login").onclick = (e) => {
    e.preventDefault();
    modalGuiaLogin.classList.remove("oculto");
  };

  document.getElementById("btn-cerrar-guia").onclick = cerrarModalGuia;
  document.getElementById("btn-entendido-guia").onclick = cerrarModalGuia;
  modalGuiaLogin.onclick = (e) => {
    if (e.target === modalGuiaLogin) cerrarModalGuia();
  };

  // --- MODAL EXPORTAR .ICS ---
  const modalExportarICS = document.getElementById("modal-exportar-ics");
  if (modalExportarICS) {
    const cerrarModalICS = () => {
      modalExportarICS.classList.add("oculto");
      const btnOrigen = document.getElementById("btn-exportar-ics");
      if (btnOrigen) btnOrigen.focus();
    };
    document.getElementById("btn-cerrar-ics").onclick = cerrarModalICS;
    document.getElementById("btn-entendido-ics").onclick = cerrarModalICS;
    modalExportarICS.onclick = (e) => {
      if (e.target === modalExportarICS) cerrarModalICS();
    };
  }

  // --- AVISOS POR CORREO (EMAILJS) ---
  const formCorreoAviso = document.getElementById("form-correo-aviso");
  if (formCorreoAviso) {
    formCorreoAviso.onsubmit = async (e) => {
      e.preventDefault();
      const input = document.getElementById("input-correo-aviso");
      const correo = input.value.trim().toLowerCase();
      if (!correo) return;

      if (!datos.listaCorreos) datos.listaCorreos = [];
      if (datos.listaCorreos.includes(correo)) {
        return mostrarNotificacion("Ese correo ya está en la lista.", "aviso");
      }

      datos.listaCorreos.push(correo);
      await guardarEnNube();
      e.target.reset();
      renderizarTodo();
      mostrarNotificacion("Correo añadido a la lista.", "exito");
    };
  }

  // Cerrar cualquier modal abierto con la tecla Escape
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    document.querySelectorAll(".modal:not(.oculto)").forEach(modal => {
      modal.classList.add("oculto");
    });
  });
}