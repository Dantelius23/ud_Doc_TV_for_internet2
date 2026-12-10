// ===== Parrilla de Conferencias — lógica de la interfaz =====
// Lee data/eventos.json, dibuja la programación, resalta lo que está "al aire"
// y reproduce el contenido (video grabado .mp4 o stream en vivo .m3u8/HLS).

const RECARGA_DATOS_MS = 60000; // vuelve a leer el JSON cada 60 s
const REFRESCO_ESTADO_MS = 15000; // recalcula "al aire" cada 15 s

let eventos = [];
let hlsActivo = null;

const $ = (sel) => document.querySelector(sel);

// ---- Reloj ----
function actualizarReloj() {
  const ahora = new Date();
  $("#hora").textContent = ahora.toLocaleTimeString("es-MX", { hour12: false });
  $("#fecha").textContent = ahora.toLocaleDateString("es-MX", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

// ---- Utilidades de tiempo ----
function esAlAire(ev, ahora) {
  const inicio = new Date(ev.inicio);
  const fin = new Date(ev.fin);
  return ahora >= inicio && ahora <= fin;
}
function yaTermino(ev, ahora) {
  return ahora > new Date(ev.fin);
}
function soloHora(iso) {
  return new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
}

// ---- Carga de datos ----
async function cargarEventos() {
  try {
    const resp = await fetch("data/eventos.json", { cache: "no-store" });
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    const data = await resp.json();

    $("#titulo").textContent = data.titulo || "Parrilla de Conferencias";
    $("#subtitulo").textContent = data.subtitulo || "";
    $("#estado-actualizado").textContent =
      "Programación actualizada: " + (data.actualizado || "—");

    let lista = (data.eventos || []).slice();

    // Modo DEMO: las horas (horaInicio/horaFin) se anclan al día de HOY,
    // así la demo siempre muestra eventos del día y uno "al aire ahora".
    if (data.demo) {
      lista = prepararDemo(lista);
    }

    eventos = lista.sort((a, b) => new Date(a.inicio) - new Date(b.inicio));
    render();
  } catch (err) {
    $("#lista-eventos").innerHTML =
      '<p class="cargando">No se pudo cargar la programación (' +
      err.message + "). Verifica que el servidor esté activo.</p>";
  }
}

// ---- Preparación del modo DEMO ----
// Convierte "horaInicio"/"horaFin" (HH:MM) en fechas ISO del día de hoy, y
// desplaza los eventos para que uno quede "al aire ahora" al abrir la demo.
function prepararDemo(lista) {
  const hoy = new Date();
  const aISO = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate(), h, m, 0);
    return d;
  };

  const base = lista.map((ev) => ({
    ...ev,
    _ini: aISO(ev.horaInicio),
    _fin: aISO(ev.horaFin),
  }));

  // Desplaza todo para que el 2º evento esté ocurriendo ahora (demo siempre viva)
  const ancla = base[1] || base[0];
  if (ancla) {
    const medio = new Date((ancla._ini.getTime() + ancla._fin.getTime()) / 2);
    const desfase = Date.now() - medio.getTime();
    for (const ev of base) {
      ev._ini = new Date(ev._ini.getTime() + desfase);
      ev._fin = new Date(ev._fin.getTime() + desfase);
    }
  }

  return base.map((ev) => ({
    ...ev,
    inicio: ev._ini.toISOString(),
    fin: ev._fin.toISOString(),
  }));
}

// ---- Render ----
function render() {
  const ahora = new Date();
  const lista = $("#lista-eventos");
  lista.innerHTML = "";

  const alAire = eventos.find((ev) => esAlAire(ev, ahora));
  renderPanelAhora(alAire);

  if (eventos.length === 0) {
    lista.innerHTML = '<p class="cargando">No hay eventos programados.</p>';
    return;
  }

  for (const ev of eventos) {
    const enVivo = esAlAire(ev, ahora);
    const term = yaTermino(ev, ahora);

    const card = document.createElement("div");
    card.className = "tarjeta" + (enVivo ? " al-aire" : "") + (term ? " terminado" : "");
    card.tabIndex = 0;
    card.setAttribute("role", "button");

    const insigniaClase = ev.tipo === "vivo" ? "vivo" : "grabado";
    const insigniaTexto = ev.tipo === "vivo" ? "En vivo" : "Grabado";

    card.innerHTML =
      '<div class="tarjeta-cabecera">' +
        '<span class="tarjeta-hora">' + soloHora(ev.inicio) + " – " + soloHora(ev.fin) + "</span>" +
        '<span class="insignia ' + insigniaClase + '">' + insigniaTexto + "</span>" +
      "</div>" +
      "<h3>" + escapar(ev.titulo) + "</h3>" +
      '<p class="meta">' + escapar(ev.ponente || "") +
        (ev.sala ? " · " + escapar(ev.sala) : "") + "</p>" +
      '<p class="meta">' + escapar(ev.descripcion || "") + "</p>";

    const abrir = () => reproducir(ev);
    card.addEventListener("click", abrir);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(); }
    });

    lista.appendChild(card);
  }
}

function renderPanelAhora(ev) {
  const panel = $("#panel-ahora");
  if (!ev) { panel.classList.add("oculto"); return; }
  panel.classList.remove("oculto");
  $("#ahora-titulo").textContent = ev.titulo;
  $("#ahora-info").textContent =
    (ev.ponente ? ev.ponente + " · " : "") +
    soloHora(ev.inicio) + " – " + soloHora(ev.fin) +
    (ev.sala ? " · " + ev.sala : "");
  $("#btn-ver-ahora").onclick = () => reproducir(ev);
}

// ---- Reproducción ----
function reproducir(ev) {
  const video = $("#video");
  const fuente = ev.fuente;
  $("#reproductor-titulo").textContent = ev.titulo;

  detenerHls();

  const esHls = /\.m3u8(\?.*)?$/i.test(fuente);
  if (esHls && window.Hls && window.Hls.isSupported()) {
    hlsActivo = new window.Hls();
    hlsActivo.loadSource(fuente);
    hlsActivo.attachMedia(video);
  } else {
    // .mp4 directo, o navegador con soporte HLS nativo (Safari)
    video.src = fuente;
  }

  $("#reproductor").classList.remove("oculto");
  video.play().catch(() => { /* algunos TV requieren interacción; el botón ya la provee */ });
}

function cerrarReproductor() {
  const video = $("#video");
  video.pause();
  detenerHls();
  video.removeAttribute("src");
  video.load();
  $("#reproductor").classList.add("oculto");
}

function detenerHls() {
  if (hlsActivo) { hlsActivo.destroy(); hlsActivo = null; }
}

// ---- Seguridad básica al inyectar texto ----
function escapar(txt) {
  return String(txt)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// ---- Arranque ----
$("#btn-cerrar").addEventListener("click", cerrarReproductor);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#reproductor").classList.contains("oculto")) {
    cerrarReproductor();
  }
});

actualizarReloj();
setInterval(actualizarReloj, 1000);
cargarEventos();
setInterval(cargarEventos, RECARGA_DATOS_MS);
setInterval(render, REFRESCO_ESTADO_MS);
