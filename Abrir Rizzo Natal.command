#!/bin/bash
# Dê dois cliques neste arquivo para abrir o app do ensaio de Natal.
ALVO="$0"; while [ -L "$ALVO" ]; do ALVO="$(readlink "$ALVO")"; done
cd "$(dirname "$ALVO")/operador" 2>/dev/null || cd "$HOME/Rizzo Natal App/operador" || exit 1
export PATH="$(cd .. && pwd)/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  osascript -e 'display alert "Falta instalar o Node.js" message "Vou abrir o site. Baixe a versão LTS, instale e depois abra este arquivo de novo."'
  open "https://nodejs.org/pt"
  exit 1
fi
if [ ! -d node_modules ]; then echo "Instalando (só na primeira vez)..."; npm install --silent || exit 1; fi
node server.js
