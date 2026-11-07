#!/bin/bash
# ==============================================================================
# Actual Budget Statement Importer - macOS Quick Action / CLI Helper
# Converts given PDF statement(s) into OFX 1.02 format and sends a notification.
# ==============================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Ensure Node/npm (nvm, Homebrew, standard paths) are loaded in GUI non-login shells (Automator/Shortcuts)
export NVM_DIR="$HOME/.nvm"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # Load nvm
  \. "$NVM_DIR/nvm.sh"
fi

if ! command -v npm &>/dev/null; then
  LATEST_NVM_NODE="$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)"
  if [ -n "$LATEST_NVM_NODE" ]; then
    export PATH="$HOME/.nvm/versions/node/$LATEST_NVM_NODE/bin:$PATH"
  fi
fi

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

if ! command -v npm &>/dev/null; then
  osascript -e 'display alert "Hata: npm bulunamadı" message "Lütfen Node.js ve npm kurulu olduğundan emin olun."'
  exit 1
fi

if ! command -v pdftotext &>/dev/null; then
  osascript -e 'display alert "Hata: pdftotext bulunamadı" message "Lütfen poppler paketinin kurulu olduğundan emin olun."'
  exit 1
fi

if [ $# -eq 0 ]; then
  echo "Kullanım: $0 <ekstre_dosyasi.pdf> ..."
  exit 1
fi

SUCCESS_COUNT=0
FAIL_COUNT=0

for FILE in "$@"; do
  if [ ! -f "$FILE" ]; then
    echo "Dosya bulunamadı: $FILE"
    FAIL_COUNT=$((FAIL_COUNT + 1))
    continue
  fi

  BASE_NAME="$(basename "$FILE")"
  echo "Dönüştürülüyor: $BASE_NAME"

  # Run actual-importer producing OFX
  npm --prefix "$PROJECT_DIR" start -- "$FILE" --format ofx

  if [ $? -eq 0 ]; then
    SUCCESS_COUNT=$((SUCCESS_COUNT + 1))
    # Send macOS native notification banner
    osascript -e "display notification \"OFX başarıyla oluşturuldu: $BASE_NAME\" with title \"Actual Budget Importer\" sound name \"Glass\""
  else
    FAIL_COUNT=$((FAIL_COUNT + 1))
    osascript -e "display alert \"Hata: Ekstre dönüştürülemedi.\" message \"$BASE_NAME işlenirken bir sorun oluştu.\""
  fi
done

exit $FAIL_COUNT
