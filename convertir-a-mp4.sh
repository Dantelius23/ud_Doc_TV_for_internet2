#!/usr/bin/env bash
# =============================================================================
# convertir-a-mp4.sh
# Convierte a MP4 (H.264 + AAC) todos los .mkv y .webm de la carpeta de videos,
# que es el formato que SÍ reproducen todos los navegadores y dispositivos.
#
# Requisito: ffmpeg instalado.
#   - Windows:  winget install Gyan.FFmpeg   (o descárgalo de ffmpeg.org)
#   - Linux:    sudo apt install ffmpeg
#   - macOS:    brew install ffmpeg
#
# Uso:
#   1. Copia este script a la carpeta que contiene tus subcarpetas de videos
#      (la que en tu inventario es "Z:\Videos Parrilla").
#   2. Dale permiso de ejecución (Linux/macOS):  chmod +x convertir-a-mp4.sh
#   3. Ejecútalo:  ./convertir-a-mp4.sh  [carpeta_opcional]
#      En Windows usa Git Bash o WSL para correr este .sh.
#
# Qué hace:
#   - Recorre recursivamente la carpeta buscando .mkv y .webm
#   - Genera un .mp4 junto al original (NO borra el original)
#   - Si el .mp4 ya existe, lo omite (puedes reanudar sin repetir trabajo)
# =============================================================================

set -u
CARPETA="${1:-.}"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "ERROR: ffmpeg no está instalado o no está en el PATH."
  echo "Instálalo y vuelve a ejecutar este script."
  exit 1
fi

echo "Buscando .mkv y .webm en: $CARPETA"
echo

total=0
convertidos=0
omitidos=0

# -print0 / read -d '' maneja nombres con espacios y caracteres especiales
while IFS= read -r -d '' origen; do
  total=$((total+1))
  destino="${origen%.*}.mp4"

  if [ -f "$destino" ]; then
    echo "OMITIDO (ya existe): $destino"
    omitidos=$((omitidos+1))
    continue
  fi

  echo "CONVIRTIENDO: $origen"
  # -c:v libx264: video H.264 | -crf 20: calidad alta | -preset medium: balance
  # -c:a aac -b:a 160k: audio AAC | -movflags +faststart: arranque rápido en web
  if ffmpeg -nostdin -hide_banner -loglevel error -y \
      -i "$origen" \
      -c:v libx264 -crf 20 -preset medium \
      -c:a aac -b:a 160k \
      -movflags +faststart \
      "$destino"; then
    echo "  OK -> $destino"
    convertidos=$((convertidos+1))
  else
    echo "  FALLÓ: $origen (revisa el archivo)"
    rm -f "$destino" 2>/dev/null
  fi
  echo
done < <(find "$CARPETA" -type f \( -iname '*.mkv' -o -iname '*.webm' \) -print0)

echo "============================================"
echo "Archivos .mkv/.webm encontrados: $total"
echo "Convertidos ahora:               $convertidos"
echo "Omitidos (ya existían):          $omitidos"
echo "============================================"
echo "Los originales NO se borraron. Cuando verifiques que los .mp4"
echo "se reproducen bien, puedes borrar los .mkv/.webm a mano."
