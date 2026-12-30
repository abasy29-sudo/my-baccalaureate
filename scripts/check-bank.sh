#!/usr/bin/env bash
# Pre-deploy gate for the exam bank. Run from the repo root after a batch lands:
#   bash scripts/check-bank.sh            # whole exams/ folder
#   bash scripts/check-bank.sh exams/physics/01-speed-vectors/exam.mkGyk0QTQS0.json
#
# It is self-contained: it does NOT need exams/validate.py from the bank.
# Exits non-zero on any problem, so a broken batch never reaches the site.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="${1:-$ROOT/exams}"
python3 "$ROOT/scripts/validate_bank.py" "$TARGET"
rc=$?

python3 - "$ROOT" <<'PY'
import json, os, sys
root = sys.argv[1]
idx = os.path.join(root, 'exams', 'index.json')
if os.path.exists(idx):
    d = json.load(open(idx, encoding='utf-8'))
    scopes = {}
    for e in d.get('exams', []):
        scopes[e.get('scope', '?')] = scopes.get(e.get('scope', '?'), 0) + 1
    print('index.json entries:', len(d.get('exams', [])), scopes)
else:
    print('index.json missing (the engine still finds exams by walking the folders)')
mp = os.path.join(root, 'models', 'index.json')
if os.path.exists(mp):
    print('models:', len(json.load(open(mp, encoding='utf-8')).get('models', [])))
PY
exit $rc
