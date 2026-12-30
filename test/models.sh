#!/usr/bin/env bash
# Checks the «النماذج الاسترشادية» section against the fixtures.
#   MODELS_DIR=test/fixtures/models LEX_TEST_HOOKS=1 node dev-server.js &
#   bash test/models.sh
set -u
BASE="${BASE:-http://localhost:8099/lecture-exams}"
PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); printf '  PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL+1)); printf '  FAIL  %s\n' "$1"; }
check(){ if eval "$2"; then ok "$1"; else bad "$1"; fi; }
say() { printf '\n== %s\n' "$1"; }

say "models hub"
HUB=$(curl -sS "$BASE/models")
check "hub renders" 'echo "$HUB" | grep -q "النماذج الاسترشادية"'
check "hub lists the arabic model" 'echo "$HUB" | grep -q "النموذج الاسترشادي الأول — اللغة العربية"'
check "hub lists the physics model" 'echo "$HUB" | grep -q "النموذج الاسترشادي الأول — الفيزياء"'
check "hub has subject chips" 'echo "$HUB" | grep -q "كل المواد" && echo "$HUB" | grep -q "الفيزياء"'
check "hub skips the model with a missing file" '! echo "$HUB" | grep -q "نموذج ملفه مش موجود"'
check "hub shows pages and duration" 'echo "$HUB" | grep -q "12 صفحة" && echo "$HUB" | grep -q "٣ ساعات"'

say "subject filter"
AR=$(curl -sS "$BASE/models?subject=arabic")
check "filter keeps arabic" 'echo "$AR" | grep -q "اللغة العربية"'
check "filter drops the physics model card" '! echo "$AR" | grep -q "النموذج الاسترشادي الأول — الفيزياء"'

say "model page"
PAGE=$(curl -sS "$BASE/models/f/ar-model-01")
check "pdf model opens in a viewer" 'echo "$PAGE" | grep -q "lx-model__frame"'
check "model page links the answers file" 'echo "$PAGE" | grep -q "/answers"'
IMG=$(curl -sS "$BASE/models/f/ph-model-01")
check "image model renders as an image" 'echo "$IMG" | grep -q "lx-model__img"'

say "files"
CODE=$(curl -sS -o /tmp/model.pdf -w '%{http_code}' "$BASE/models/file/ar-model-01/paper")
check "pdf file served" '[ "$CODE" = "200" ]'
check "pdf content-type" '[ "$(curl -sS -o /dev/null -D - "$BASE/models/file/ar-model-01/paper" | tr -d "\r" | awk -F": " "tolower(\$1)==\"content-type\"{print \$2}")" = "application/pdf" ]'
check "pdf bytes are a pdf" 'head -c 4 /tmp/model.pdf | grep -q "%PDF"'
check "image file served" '[ "$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/models/file/ph-model-01/paper")" = "200" ]'
check "answers file served" '[ "$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/models/file/ar-model-01/answers")" = "200" ]'
check "unknown model is 404" '[ "$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/models/f/nope")" = "404" ]'
check "path traversal is refused" '[ "$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/models/file/ar-model-01/../../index.json")" != "200" ]'

say "nav"
check "sidebar carries the models item" 'echo "$HUB" | grep -q "النماذج الاسترشادية"'
check "models item is marked active on its page" 'echo "$HUB" | grep -q "nav__item is-active\" href=\"/lecture-exams/models\""'

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
