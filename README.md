# Parrilla de Conferencias — Internet2 / CUDI

Guía de televisión (cartelera de conferencias y charlas) para mostrar en los
televisores de las salas, con contenido servido desde un **servidor local** por
red cableada. Permite consumo **simultáneo** en ambas salas, tanto de contenido
**descargado** (.mp4) como de transmisiones **en vivo** (HLS).

## Qué resuelve

- Una **parrilla** en pantalla con la programación del día, que resalta lo que
  está "al aire ahora" y permite abrir cada charla con un clic/control remoto.
- Un **servidor local** (una sola IP, ej. `http://192.168.1.50:8080/`) que sirve
  la parrilla, los videos descargados y los streams en vivo.
- Las dos salas consumen **al mismo tiempo** desde ese servidor por cable.

## Arquitectura

```
 Internet2 (CUDI) ──▶ Servidor local ──▶ Switch Gigabit ──▶ Sala 1 (equipo HDMI ▶ TV Sony)
                       (parrilla +                      └──▶ Sala 2 (equipo HDMI ▶ TV Sony)
                        videos + relay)
```

> **Importante sobre los TV Sony KDL60R557A:** su navegador integrado es de 2013
> y no reproduce bien video moderno. Por eso NO se usa el navegador del TV.
> En cada TV se conecta por HDMI un **equipo con navegador actual** y **ese**
> abre la parrilla. El TV solo actúa como pantalla.
>
> Equipos válidos para conectar por HDMI (elige según lo disponible):
> - Una **laptop o mini-PC** por sala (lo más simple si ya los tienen).
> - Un **Fire TV Stick** o **Chromecast con Google TV** (opción económica).
> - Una Raspberry Pi (si más adelante se consiguen).

## Formatos de video (IMPORTANTE)

Los navegadores reproducen de forma fiable **.mp4 (H.264 + AAC)**. Otros formatos
dan problemas:

| Formato | ¿Reproduce en navegador/TV? |
|---------|------------------------------|
| `.mp4`  | Sí, en todos. ✅ |
| `.webm` | Solo en Chrome/Firefox; falla en Safari y varios TV. ⚠️ |
| `.mkv`  | No en la mayoría de navegadores. ❌ |

**Convierte tus .mkv y .webm a .mp4** antes de usarlos. El repositorio incluye un
script que lo hace por lotes:

```bash
# 1. Copia convertir-a-mp4.sh a la carpeta que contiene tus videos
# 2. Requiere ffmpeg instalado
# 3. Ejecuta (en Windows, usar Git Bash o WSL):
./convertir-a-mp4.sh "/ruta/a/Videos Parrilla"
```

Genera un `.mp4` junto a cada original (no borra los originales) y omite los que
ya estén convertidos. Si abres un video en un formato no soportado, la parrilla
muestra un aviso en pantalla indicando que debe convertirse (no se queda en
negro).

## Estructura del proyecto

```
parrilla/
├── servidor.js          Servidor local (Node.js, sin dependencias)
├── public/              La parrilla (lo que se ve en el TV)
│   ├── index.html
│   ├── estilos.css
│   └── app.js
├── data/
│   └── eventos.json     La programación: EDITA ESTE ARCHIVO para tu cartelera
├── videos/              Deja aquí los .mp4 descargados (se crea sola)
└── vivo/                Segmentos HLS de streams en vivo (se crea sola)
```

## Puesta en marcha (servidor)

1. Instala Node.js (v18 o superior) en la máquina que será el servidor.
2. Copia esta carpeta `parrilla/` al servidor.
3. Arranca:
   ```bash
   node servidor.js
   ```
   El servidor imprime la(s) URL(s) para abrir desde los televisores, por ejemplo
   `http://192.168.1.50:8080/`.

   Para cambiar el puerto: `PUERTO=9000 node servidor.js`

4. Para que arranque solo al encender el servidor, usa un servicio del sistema
   (systemd en Linux, o "Tareas programadas" en Windows). Ejemplo systemd en la
   sección final.

## Configurar los televisores (una vez por sala)

1. Conecta el dispositivo (Raspberry Pi / Fire TV / mini-PC) al TV por **HDMI**.
2. Conéctalo a la red por **cable Ethernet**.
3. Abre su navegador en modo pantalla completa (kiosco) apuntando a la IP del
   servidor, ej. `http://192.168.1.50:8080/`.
   - En Raspberry Pi con Chromium:
     ```bash
     chromium-browser --kiosk --noerrdialogs --disable-infobars http://192.168.1.50:8080/
     ```

## Editar la programación (la parrilla)

Abre `data/eventos.json` y edita la lista `eventos`. Cada evento:

```json
{
  "id": "ev-010",
  "titulo": "Nombre de la charla",
  "descripcion": "Descripción breve.",
  "ponente": "Nombre del ponente",
  "sala": "Auditorio Virtual 1",
  "inicio": "2026-12-11T09:00:00",
  "fin": "2026-12-11T10:30:00",
  "tipo": "vivo",                                   // "vivo" o "grabado"
  "fuente": "http://192.168.1.50:8080/vivo/canal1.m3u8",
  "categoria": "Redes"
}
```

- `tipo: "grabado"` → `fuente` apunta a un `.mp4` en `/videos/`.
  Ej.: `http://192.168.1.50:8080/videos/mi-charla.mp4`
- `tipo: "vivo"` → `fuente` apunta a un stream HLS (`.m3u8`) en `/vivo/`.

La parrilla recarga este archivo automáticamente cada 60 segundos; no hace falta
reiniciar nada al cambiar la programación.

## Contenido descargado

Coloca los archivos `.mp4` en la carpeta `videos/`. Quedan disponibles en
`http://IP:8080/videos/NOMBRE.mp4`. Pon esa URL en el campo `fuente` del evento.

## Transmisión en vivo desde Internet2 (relay)

El servidor recibe el stream **una sola vez** desde Internet2 y lo reparte a las
dos salas por la red local. La forma más compatible es convertir el stream de
entrada a **HLS** con `ffmpeg`, dejando los segmentos en `vivo/`:

```bash
# Ejemplo: tomar un stream de entrada y publicarlo como HLS local (canal1)
ffmpeg -i "URL_O_FUENTE_DE_INTERNET2" \
  -c:v libx264 -preset veryfast -c:a aac \
  -f hls -hls_time 4 -hls_list_size 6 -hls_flags delete_segments \
  vivo/canal1.m3u8
```

Luego en `eventos.json` usa `"fuente": "http://IP:8080/vivo/canal1.m3u8"`.

> La fuente de entrada (URL, multicast, o enlace de videoconferencia) depende de
> cómo tu institución expone los eventos de Internet2/CUDI. Ajusta `-i` a eso.

## Ejecutar como servicio (Linux, systemd)

Crea `/etc/systemd/system/parrilla.service`:

```ini
[Unit]
Description=Parrilla de Conferencias
After=network.target

[Service]
WorkingDirectory=/ruta/a/parrilla
ExecStart=/usr/bin/node servidor.js
Restart=always
Environment=PUERTO=8080

[Install]
WantedBy=multi-user.target
```

Luego:
```bash
sudo systemctl enable --now parrilla
```

## Notas

- El servidor es Node.js puro, **sin dependencias** que instalar.
- Soporta *Range requests*, por lo que el video arranca rápido y se puede
  adelantar/retroceder.
- Todo ocurre en la red local; no expongas este servidor a internet abierto.
```
