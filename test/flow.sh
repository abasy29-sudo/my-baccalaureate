#!/usr/bin/env bash
# End-to-end check of the lecture/unit/term exam engine against a running dev server.
#   LEX_TEST_HOOKS=1 node dev-server.js &
#   bash test/flow.sh
set -u
BASE="${BASE:-http://localhost:8099/lecture-exams}"
DATA="${DATA_DIR:-$(dirname "$0")/../data}"
JAR="$(mktemp)"
EXAM="ar-1AUBTSYFgl8"
EXAM2="ar-WjIbHbcpYho"
PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); printf '  PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL+1)); printf '  FAIL  %s\n' "$1"; }
check(){ if eval "$2"; then ok "$1"; else bad "$1"; fi; }
say() { printf '\n== %s\n' "$1"; }

say "hub"
HUB=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/")
check "hub renders" 'echo "$HUB" | grep -q "امتحانات المحاضرات والامتحانات الشاملة"'
check "hub lists a real bank exam" 'echo "$HUB" | grep -q "التقنية وصناعة الرأي العام"'
check "hub has a lectures section" 'echo "$HUB" | grep -q "امتحانات المحاضرات"'
check "hub has a comprehensive section" 'echo "$HUB" | grep -q "امتحانات شاملة"'
check "card labelled as lecture exam" 'echo "$HUB" | grep -q "امتحان محاضرة"'
check "hub offers 90 and 120 minutes" 'echo "$HUB" | grep -q "ساعة ونص" && echo "$HUB" | grep -q "ساعتان"'

say "landing"
LAND=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/e/$EXAM")
check "landing shows 40 questions" 'echo "$LAND" | grep -q "40</b> سؤال"'
check "landing shows the 40/40 marks split" 'echo "$LAND" | grep -q "40</b> اختياري + <b>40"'
check "landing shows the passage images" 'echo "$LAND" | grep -q "lx-passage__img"'
check "landing says the answer file is locked" 'echo "$LAND" | grep -q "مقفول"'
check "landing lists the sources" 'echo "$LAND" | grep -q "مصادر الأسئلة"'

say "passage assets"
check "passage image is served" '[ "$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/exam-assets/$EXAM/passages/p1.png")" = "200" ]'
check "asset traversal is refused" '[ "$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/exam-assets/$EXAM/../../index.json")" != "200" ]'

say "start attempt (90 min)"
LOC=$(curl -sS -c "$JAR" -b "$JAR" -o /dev/null -D - -X POST -d 'minutes=90' "$BASE/e/$EXAM/start" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')
ATTEMPT=$(basename "$LOC")
check "start redirects to an attempt" 'echo "$LOC" | grep -q "/a/a_"'
check "duration recorded as 90" 'grep -q "\"minutes\":90" "$DATA/lecture-exams.json"'

say "paper"
PAPER=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/a/$ATTEMPT")
check "paper renders the timer" 'echo "$PAPER" | grep -q "id=\"lx-timer\""'
check "paper renders 33 mcq options x4" '[ "$(echo "$PAPER" | grep -o "type=\"radio\"" | wc -l)" -eq 132 ]'
check "paper has 7 essay boxes" '[ "$(echo "$PAPER" | grep -o "lx-essay" | wc -l)" -ge 7 ]'
check "paper shows the passage images" 'echo "$PAPER" | grep -q "lx-passage__img"'
check "paper leaks no correct answer marker" '! echo "$PAPER" | grep -q "is-correct"'
check "paper leaks no explanation" '! echo "$PAPER" | grep -q "explanation_ar"'
check "paper leaks no model answer" '! echo "$PAPER" | grep -q "model_answer_ar"'

say "answer key locked before submission"
CODE=$(curl -sS -o /tmp/lex-locked.html -w '%{http_code}' -c "$JAR" -b "$JAR" "$BASE/a/$ATTEMPT/answers")
check "answers route returns 403" '[ "$CODE" = "403" ]'
check "locked page says مقفول" 'grep -q "مقفول" /tmp/lex-locked.html'
check "locked page carries no model answer text" '! grep -q "يُتوقّع من الطالب" /tmp/lex-locked.html'
check "locked page carries no answer key rows" '! grep -q "lx-key-wrap" /tmp/lex-locked.html'
PDF=$(curl -sS -o /tmp/lex-locked.pdf -w '%{http_code}' -c "$JAR" -b "$JAR" "$BASE/a/$ATTEMPT/answer-key.pdf")
check "answer-key pdf is locked too" '[ "$PDF" = "403" ]'
check "locked pdf is not a pdf body" '! head -c 4 /tmp/lex-locked.pdf | grep -q "%PDF"'

say "autosave"
AUTO=$(curl -sS -c "$JAR" -b "$JAR" -X POST -H 'content-type: application/json' \
  -d '{"answers":{"q_q1":"ب","q_q2":"أ","q_q34":"الكلمة الرقمية بقت أداة لتشكيل الوعي الجمعي وصناعة الاتجاهات، والخوارزميات وسيط غير مرئي، والتكرار بيوصل للتحيز التأكيدي وفقاعة التصفية"}}' \
  "$BASE/a/$ATTEMPT/autosave")
check "autosave accepted" 'echo "$AUTO" | grep -q "\"ok\":true"'
check "autosave stored the answers" 'grep -q "\"q34\"" "$DATA/lecture-exams.json"'

say "submit"
SLOC=$(curl -sS -c "$JAR" -b "$JAR" -o /dev/null -D - -X POST \
  --data-urlencode 'q_q1=ب' --data-urlencode 'q_q2=أ' --data-urlencode 'q_q3=ج' \
  --data-urlencode 'q_q34=الكلمة الرقمية بقت أداة لتشكيل الوعي الجمعي وصناعة الاتجاهات العامة، والخوارزميات وسيط غير مرئي بيرتب المحتوى، والتكرار بيوصل للتحيز التأكيدي وفقاعة التصفية، والترند بيدي قوة للموضوع، والانفعال بيسبق التحقق.' \
  "$BASE/a/$ATTEMPT/submit" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')
check "submit redirects to the result" 'echo "$SLOC" | grep -q "/result"'
check "attempt marked submitted" 'grep -q "\"submittedAt\":\"20" "$DATA/lecture-exams.json"'

say "result"
RES=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/a/$ATTEMPT/result")
check "result shows a score block" 'echo "$RES" | grep -q "exam-score__value"'
check "result shows the mcq/essay split" 'echo "$RES" | grep -q "lx-score-split"'
check "result shows the model answer" 'echo "$RES" | grep -q "الإجابة النموذجية"'
check "result shows marking points" 'echo "$RES" | grep -q "نقاط توزيع الدرجة"'
check "result links the answer file" 'echo "$RES" | grep -q "/answers"'

say "answer key after submission"
KCODE=$(curl -sS -o /tmp/lex-key.html -w '%{http_code}' -c "$JAR" -b "$JAR" "$BASE/a/$ATTEMPT/answers")
check "answers route returns 200" '[ "$KCODE" = "200" ]'
check "key contains model answers" 'grep -q "الإجابة النموذجية" /tmp/lex-key.html'
check "key contains mcq explanations" '[ "$(grep -o "lx-review__explain" /tmp/lex-key.html | wc -l)" -ge 33 ]'
check "key contains marking points" 'grep -q "نقاط توزيع الدرجة" /tmp/lex-key.html'
PCODE=$(curl -sS -o /tmp/lex-key.pdf -w '%{http_code}' -c "$JAR" -b "$JAR" "$BASE/a/$ATTEMPT/answer-key.pdf")
check "answer-key pdf unlocks after submission" '[ "$PCODE" = "200" ]'
check "unlocked pdf is a real pdf" 'head -c 4 /tmp/lex-key.pdf | grep -q "%PDF"'

say "essay mark adjustment"
curl -sS -o /dev/null -c "$JAR" -b "$JAR" -X POST -d 'qid=q34&mark=6' "$BASE/a/$ATTEMPT/essay"
check "adjusted mark stored" 'grep -q "\"q34\":6" "$DATA/lecture-exams.json"'

say "ownership"
check "another browser cannot open the attempt" '[ "$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/a/$ATTEMPT")" = "403" ]'
check "another browser cannot open the answer key" '[ "$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/a/$ATTEMPT/answers")" = "403" ]'

say "expiry auto-submit"
EXP_LOC=$(curl -sS -c "$JAR" -b "$JAR" -o /dev/null -D - -X POST -d 'minutes=120' "$BASE/e/$EXAM2/start" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')
EXP_ID=$(basename "$EXP_LOC")
check "second exam starts" 'echo "$EXP_ID" | grep -q "^a_"'
check "test hook expired the attempt" 'curl -sS -o /dev/null -X POST "$BASE/__test/expire/$EXP_ID" && grep -q "$EXP_ID" "$DATA/lecture-exams.json"'
EXP=$(curl -sS -c "$JAR" -b "$JAR" -o /dev/null -D - "$BASE/a/$EXP_ID" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')
check "expired attempt is finalised and redirected" 'echo "$EXP" | grep -q "/result"'
check "expired attempt marked autoSubmitted" 'grep -q "\"autoSubmitted\":true" "$DATA/lecture-exams.json"'

say "api"
API=$(curl -sS "$BASE/api/exams")
check "api lists both exams" 'echo "$API" | grep -q "$EXAM" && echo "$API" | grep -q "$EXAM2"'
check "api carries the lecture youtube id" 'echo "$API" | grep -q "1AUBTSYFgl8"'
check "api carries the kind" 'echo "$API" | grep -q "\"kind\":\"lecture\""'

say "delete an attempt"
check "another browser cannot delete it" '[ "$(curl -sS -o /dev/null -w "%{http_code}" -X POST "$BASE/a/$EXP_ID/delete")" = "403" ]'
check "attempt still there after the refused delete" 'grep -q "$EXP_ID" "$DATA/lecture-exams.json"'
DEL=$(curl -sS -c "$JAR" -b "$JAR" -o /dev/null -D - -X POST "$BASE/a/$EXP_ID/delete" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')
check "owner delete redirects back to the hub" 'echo "$DEL" | grep -q "deleted=1"'
check "attempt is gone from the store" '! grep -q "$EXP_ID" "$DATA/lecture-exams.json"'
check "deleted attempt is 404" '[ "$(curl -sS -o /dev/null -w "%{http_code}" -c "$JAR" -b "$JAR" "$BASE/a/$EXP_ID")" = "404" ]'
HUB2=$(curl -sS -c "$JAR" -b "$JAR" "$BASE/?deleted=1")
check "hub shows the deleted notice" 'echo "$HUB2" | grep -q "اتحذفت المحاولة"'

say "bank status"
BANK=$(curl -sS "$BASE/api/bank")
check "bank endpoint reports the exam count" 'echo "$BANK" | grep -q "\"exams\""'
check "bank endpoint reports kinds" 'echo "$BANK" | grep -q "\"lecture\""'
check "bank endpoint reports no load problems" 'echo "$BANK" | grep -q "\"problems\":\[\]"'

say "unknown exam"
check "unknown exam is 404" '[ "$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/e/nope")" = "404" ]'

rm -f "$JAR"
printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
