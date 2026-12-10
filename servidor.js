// ===== Servidor local de la Parrilla de Conferencias =====
// Sirve, desde una sola IP de la red local, tres cosas:
//   1. La parrilla web (carpeta /public)          -> http://IP:8080/
//   2. Los datos de programación (/data)           -> http://IP:8080/data/eventos.json
//   3. El contenido de video descargado (/videos)  -> http://IP:8080/videos/archivo.mp4
//   4. (Opcional) streams en vivo retransmitidos    -> http://IP:8080/vivo/canalX.m3u8
//
// Node.js puro, sin dependencias. Soporta "Range requests" para que el video
// se pueda adelantar/retroceder y arranque rápido en los televisores.

const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const PUERTO = process.env.PUERTO || 8080;

// Carpetas públicas
const DIR_PUBLIC = path.join(__dirname, "public");
const DIR_DATA = path.join(__dirname, "data");
const DIR_VIDEOS = path.join(__dirname, "videos"); // deja aquí los .mp4 descargados
const DIR_VIVO = path.join(__dirname, "vivo");      // segmentos HLS de streams en vivo

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp4": "video/mp4",
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/mp2t",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

// Mapea el inicio de la URL a una carpeta del disco
function resolverRuta(urlPath) {
  const limpio = decodeURIComponent(urlPath.split("?")[0]);
  if (limpio === "/" || limpio === "") return path.join(DIR_PUBLIC, "index.html");
  if (limpio.startsWith("/data/")) return path.join(DIR_DATA, limpio.slice(6));
  if (limpio.startsWith("/videos/")) return path.join(DIR_VIDEOS, limpio.slice(8));
  if (limpio.startsWith("/vivo/")) return path.join(DIR_VIVO, limpio.slice(6));
  return path.join(DIR_PUBLIC, limpio);
}

// Evita salir de las carpetas permitidas (path traversal)
function esRutaSegura(rutaResuelta) {
  const permitidas = [DIR_PUBLIC, DIR_DATA, DIR_VIDEOS, DIR_VIVO];
  return permitidas.some((base) => rutaResuelta.startsWith(base));
}

function servirArchivo(req, res, ruta) {
  fs.stat(ruta, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("404 - No encontrado");
      return;
    }

    const ext = path.extname(ruta).toLowerCase();
    const tipo = TIPOS[ext] || "application/octet-stream";
    const total = stat.size;
    const rango = req.headers.range;

    // Range request: imprescindible para video (seek + arranque rápido)
    if (rango) {
      const partes = rango.replace(/bytes=/, "").split("-");
      const inicio = parseInt(partes[0], 10);
      const fin = partes[1] ? parseInt(partes[1], 10) : total - 1;
      if (isNaN(inicio) || inicio >= total) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        res.end();
        return;
      }
      const trozo = fin - inicio + 1;
      res.writeHead(206, {
        "Content-Range": `bytes ${inicio}-${fin}/${total}`,
        "Accept-Ranges": "bytes",
        "Content-Length": trozo,
        "Content-Type": tipo,
      });
      fs.createReadStream(ruta, { start: inicio, end: fin }).pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Length": total,
        "Content-Type": tipo,
        "Accept-Ranges": "bytes",
        // La parrilla cambia seguido; no la cacheamos agresivamente
        "Cache-Control": ext === ".json" ? "no-cache" : "public, max-age=60",
      });
      fs.createReadStream(ruta).pipe(res);
    }
  });
}

const servidor = http.createServer((req, res) => {
  // CORS abierto: todo es red local, y simplifica el reproductor
  res.setHeader("Access-Control-Allow-Origin", "*");

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain" });
    res.end("405 - Método no permitido");
    return;
  }

  const ruta = resolverRuta(req.url);
  if (!esRutaSegura(path.normalize(ruta))) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("403 - Prohibido");
    return;
  }
  servirArchivo(req, res, ruta);
});

// Crea las carpetas de contenido si no existen
for (const d of [DIR_VIDEOS, DIR_VIVO]) {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

servidor.listen(PUERTO, "0.0.0.0", () => {
  console.log("================================================");
  console.log("  Parrilla de Conferencias - servidor activo");
  console.log("================================================");
  console.log("  Abre la parrilla desde cada televisor en:");
  for (const ip of ipsLocales()) {
    console.log(`    http://${ip}:${PUERTO}/`);
  }
  console.log("");
  console.log("  Carpetas:");
  console.log(`    Videos descargados -> ${DIR_VIDEOS}`);
  console.log(`    Streams en vivo    -> ${DIR_VIVO}`);
  console.log("  Ctrl+C para detener.");
  console.log("================================================");
});

function ipsLocales() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const nombre of Object.keys(ifaces)) {
    for (const i of ifaces[nombre]) {
      if (i.family === "IPv4" && !i.internal) ips.push(i.address);
    }
  }
  return ips.length ? ips : ["<IP-de-este-servidor>"];
}
