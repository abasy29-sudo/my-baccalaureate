#!/usr/bin/env bash
# يرفع فيديو محاضرة على فوليوم الموقع (مش الريبو) عبر الـendpoint المحمي بالتوكن.
# الاستخدام: BASE=https://my-baccalaureate-production.up.railway.app TOKEN=... ./scripts/upload-lecture-video.sh FILE NAME
set -euo pipefail
FILE="${1:?file}"; NAME="${2:?name.mp4}"
BASE="${BASE:-https://my-baccalaureate-production.up.railway.app}"
TOKEN="${TOKEN:?INQUIRY_FEED_TOKEN}"
curl -sS -X POST "$BASE/api/assistant/upload-video?token=$TOKEN&name=$NAME" \
  -H 'Content-Type: video/mp4' --data-binary "@$FILE" -w '\nHTTP %{http_code}\n'
