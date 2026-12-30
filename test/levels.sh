#!/usr/bin/env bash
# Checks the three exam levels (lecture / unit / term) against synthetic fixtures.
#   EXAMS_DIR=test/fixtures/exams DATA_DIR=/tmp/lex-fix PORT=8100 LEX_TEST_HOOKS=1 node dev-server.js &
#   BASE=http://localhost:8100/lecture-exams DATA_DIR=/tmp/lex-fix bash test/levels.sh
set -u
BASE="${BASE:-http://localhost:8100/lecture-exams}"
DATA="${DATA_DIR:-/tmp/lex-fix}"
JAR="$(mktemp)"
PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); printf '  PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL+1)); printf '  FAIL  %s\n' "$1"; }
check(){ if eval "$2"; then ok "$1"; else bad "$1"; fi; }
say() { printf '\n== %s\n' "$1"; }

say "hub shows all three levels"
HUB=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/")
check "unit card is labelled" 'echo "$HUB" | grep -q "امتحان وحدة"'
check "term card is labelled" 'echo "$HUB" | grep -q "امتحان ترم"'
check "unit name is shown" 'echo "$HUB" | grep -q "الوحدة الأولى — تجريبي"'
check "term name is shown" 'echo "$HUB" | grep -q "الترم الأول كامل — تجريبي"'

say "unit exam (50 questions, 10 essay, 100 marks)"
UL=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/e/fixture-unit-ar")
check "unit landing says 50 questions" 'echo "$UL" | grep -q "50</b> سؤال"'
check "unit landing says 40 mcq + 10 essay" 'echo "$UL" | grep -q "40</b> اختياري + <b>10"'
check "unit landing offers 120 and 180 minutes" 'echo "$UL" | grep -q "ساعتان" && echo "$UL" | grep -q "٣ ساعات"'
ULOC=$(curl -sS -c "$JAR" -b "$JAR" -o /dev/null -D - -X POST -d 'minutes=120' "$BASE/e/fixture-unit-ar/start" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')
UATT=$(basename "$ULOC")
UPAPER=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/a/$UATT")
check "unit paper has 50 question cards" '[ "$(echo "$UPAPER" | grep -o "class=\"card lx-q" | wc -l)" -eq 50 ]'
check "unit paper has 10 essay boxes" '[ "$(echo "$UPAPER" | grep -o "lx-essay" | wc -l)" -ge 10 ]'
check "unit paper shows its passage inline" 'echo "$UPAPER" | grep -q "lx-passage__img"'
check "unit paper shows only one passage block" '[ "$(echo "$UPAPER" | grep -o "class=\"card lx-passage-card" | wc -l)" -eq 1 ]'
check "unit answer key is locked" '[ "$(curl -sS -o /dev/null -w "%{http_code}" -c "$JAR" -b "$JAR" "$BASE/a/$UATT/answers")" = "403" ]'

# answer all 40 mcq with the correct key (ب) + one essay covering both marking points
ARGS=()
for i in $(seq 1 40); do ARGS+=(--data-urlencode "q_q$i=ب"); done
ARGS+=(--data-urlencode "q_q41=أذكر الفكرة الأولى بوضوح، وأذكر مثال يدعم الفكرة في النص.")
curl -sS -o /dev/null -c "$JAR" -b "$JAR" -X POST "${ARGS[@]}" "$BASE/a/$UATT/submit"
URES=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/a/$UATT/result")
check "unit mcq section scores full 50" 'echo "$URES" | grep -q "<b>50 / 50</b>"'
check "unit essay auto-mark follows the marking points" 'echo "$URES" | grep -q "<b>5 / 50</b>"'
check "unit result shows essay marking points" 'echo "$URES" | grep -q "نقاط توزيع الدرجة"'
check "unit answer key unlocks" '[ "$(curl -sS -o /dev/null -w "%{http_code}" -c "$JAR" -b "$JAR" "$BASE/a/$UATT/answers")" = "200" ]'

say "term exam (100 questions, 20 essay, 200 marks)"
TL=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/e/fixture-term-ar")
check "term landing says 100 questions" 'echo "$TL" | grep -q "100</b> سؤال"'
check "term landing says 80 mcq + 20 essay" 'echo "$TL" | grep -q "80</b> اختياري + <b>20"'
check "term landing offers 180 and 240 minutes" 'echo "$TL" | grep -q "٣ ساعات" && echo "$TL" | grep -q "240 دقيقة"'
TLOC=$(curl -sS -c "$JAR" -b "$JAR" -o /dev/null -D - -X POST -d 'minutes=180' "$BASE/e/fixture-term-ar/start" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')
TATT=$(basename "$TLOC")
TPAPER=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/a/$TATT")
check "term paper has 100 question cards" '[ "$(echo "$TPAPER" | grep -o "class=\"card lx-q" | wc -l)" -eq 100 ]'
check "term paper has 20 essay boxes" '[ "$(echo "$TPAPER" | grep -o "lx-essay" | wc -l)" -ge 20 ]'
check "term timer starts at 3 hours" 'echo "$TPAPER" | grep -q "data-server-remaining=\"10800\"\|3:00:00"'

rm -f "$JAR"
printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
