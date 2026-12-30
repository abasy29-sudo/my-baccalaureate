#!/usr/bin/env bash
# Pre-deploy gate for the exam bank. Run from the repo root after a batch lands:
#   bash scripts/check-bank.sh
# Exits non-zero if any exam file fails the bank's own validator, so a broken
# batch never reaches the site. Prints the counts the site should show.
set -u
ROOT="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
EXAMS="$ROOT/exams"
fail=0
n=0
for f in $(find "$EXAMS" -name "exam*.json" ! -name "exam.public*" ! -path "*/schema/*" | sort); do
  out=$(python3 "$EXAMS/validate.py" "$f" 2>&1 | tail -1)
  case "$out" in
    *"تم التحقق"*) n=$((n+1)) ;;
    *) echo "FAIL $f -> $out"; fail=$((fail+1)) ;;
  esac
done
echo "exam files checked: $n, failures: $fail"
python3 - "$EXAMS" <<'PY'
import json, os, sys
root = sys.argv[1]
idx = os.path.join(root, 'index.json')
if os.path.exists(idx):
    d = json.load(open(idx, encoding='utf-8'))
    scopes = {}
    for e in d.get('exams', []):
        scopes[e.get('scope', '?')] = scopes.get(e.get('scope', '?'), 0) + 1
    print('index.json entries:', len(d.get('exams', [])), scopes)
else:
    print('index.json missing')
PY
echo "models: $(python3 -c "import json,os;p=os.path.join('$ROOT','models','index.json');print(len(json.load(open(p,encoding='utf-8')).get('models',[])) if os.path.exists(p) else 0)")"
[ "$fail" -eq 0 ]
