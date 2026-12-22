#!/bin/sh
# Controllo da superare PRIMA di inviare un commit di rilascio: gli stessi passi che fermano la CI, più gli scenari in
# modalità lenta (LENTO), che imita il computer Windows della CI. Nato dalla 1.0.8: sul Mac era tutto verde, su Windows no.
# Uso: sh scripts/prima-del-rilascio.sh [cartella-uscita]     (CORSIE=n scenari insieme, predefinito 3; LENTO=ms, predefinito 400)
# Durante gli scenari non usare la tastiera (i tasti possono finire nella finestra di prova) e non chiudere il portatile: in stop
# gli scenari si fermano e risultano falliti. SCENARI="smoke-104 smoke-107" ne ripete solo alcuni.
cd "$(dirname "$0")/.."
OUT="${1:-${TMPDIR:-/tmp}/tio-prima-del-rilascio}"; mkdir -p "$OUT"
RITARDO="${LENTO:-400}"; unset LENTO
ERRORI=0
passo() { # $1 nome  $2… comando
  NOME="$1"; shift
  if "$@" > "$OUT/$NOME.log" 2>&1; then echo "OK  $NOME"; else ERRORI=$((ERRORI+1)); echo "KO  $NOME  (vedi $OUT/$NOME.log)"; tail -5 "$OUT/$NOME.log"; fi
}
command -v caffeinate >/dev/null 2>&1 && { caffeinate -d -w $$ & }

passo dipendenze node scripts/controlla-audit.js
passo pubblicazione node scripts/check-publication.js
passo prove-automatiche node scripts/run-tests.js
passo interfaccia npx vite build

# l'elenco degli scenari è uno solo: quello di run-all-smoke.sh
SCENARI="${SCENARI:-$(sed -n 's/^SCENARI="${SCENARI:-\(.*\)}"$/\1/p' scripts/run-all-smoke.sh)}"
[ -n "$SCENARI" ] || { echo "KO  elenco degli scenari non trovato in run-all-smoke.sh"; exit 1; }
giro() { # $1 nome del giro  $2 ritardo in ms (vuoto = velocità normale). Qui uno scenario instabile conta come fallito, come in CI
  mkdir -p "$OUT/$1"; : > "$OUT/$1/falliti"
  export SKIP_BUILD=1
  # shellcheck disable=SC2016
  echo "$SCENARI" | tr ' ' '\n' | GIRO="$OUT/$1" LENTO="$2" xargs -P "${CORSIE:-3}" -n 1 sh -c '
    sh scripts/run-smoke.sh "$GIRO/$0" "$0" > "$GIRO/$0.log" 2>&1; CODICE=$?
    RIS=$(grep "^RISULTATO" "$GIRO/$0.log" | tail -1)
    if [ "$CODICE" -eq 0 ] && [ -n "$RIS" ] && ! grep -q "^FAIL" "$GIRO/$0.log"; then echo "OK  $0  $RIS"
    else echo "$0" >> "$GIRO/falliti"; echo "KO  $0  ${RIS:-nessun risultato}"; grep -E "^FAIL|^ERRORE" "$GIRO/$0.log" | head -3; fi'
  if [ -s "$OUT/$1/falliti" ]; then ERRORI=$((ERRORI+1)); echo "KO  scenari ($1): $(tr '\n' ' ' < "$OUT/$1/falliti")"; else echo "OK  scenari ($1)"; fi
}
giro normale ""
giro lento "$RITARDO"

if [ "$ERRORI" -ne 0 ]; then echo "NON pronto: $ERRORI controlli falliti"; exit 1; fi
echo "Pronto per il push. Il tag si crea solo quando «Verifica e installer» è verde su Windows e macOS per questo stesso commit."
