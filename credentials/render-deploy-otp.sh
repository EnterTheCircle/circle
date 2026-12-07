#!/usr/bin/env bash
# One-command Render prep/deploy for Twilio OTP on circle-api.
#
# Dry-run (default — safe):
#   ./credentials/render-deploy-otp.sh
#
# Real deploy (only when Surya confirms):
#   CIRCLE_CONFIRM_RENDER_DEPLOY=1 ./credentials/render-deploy-otp.sh
#
# Required:
#   RENDER_API_KEY          — https://dashboard.render.com/u/settings#api-keys
#   TWILIO_ACCOUNT_SID
#   TWILIO_AUTH_TOKEN
#   TWILIO_FROM_NUMBER      — E.164, e.g. +17372583478
#                           (TWILIO_PHONE_NUMBER accepted as alias)
#
# Optional:
#   RENDER_SERVICE_ID       — skip name lookup
#   RENDER_SERVICE_NAME     — default circle-api
#   Env file: server/.env.local (loaded if present; never commit it)

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

load_kv_file() {
  local file="$1"
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    case "$line" in
      ''|\#*) continue ;;
    esac
    if [[ "$line" != TWILIO_*=* && "$line" != RENDER_*=* ]]; then
      continue
    fi
    local key="${line%%=*}"
    local val="${line#*=}"
    val="${val%\"}"
    val="${val#\"}"
    val="${val%\'}"
    val="${val#\'}"
    export "$key=$val"
  done < "$file"
}

load_kv_file "server/.env.local"

SID="${TWILIO_ACCOUNT_SID:-}"
TOKEN="${TWILIO_AUTH_TOKEN:-}"
FROM="${TWILIO_FROM_NUMBER:-${TWILIO_PHONE_NUMBER:-}}"
API_KEY="${RENDER_API_KEY:-}"
SERVICE_NAME="${RENDER_SERVICE_NAME:-circle-api}"
SERVICE_ID="${RENDER_SERVICE_ID:-}"
API_BASE="https://api.render.com/v1"
CONFIRM="${CIRCLE_CONFIRM_RENDER_DEPLOY:-}"

normalize_from() {
  local n="$1"
  n="${n// /}"
  if [[ "$n" =~ ^[0-9]{11}$ ]]; then
    echo "+${n}"
  elif [[ "$n" =~ ^[0-9]{10}$ ]]; then
    echo "+1${n}"
  elif [[ "$n" == +* ]]; then
    echo "$n"
  else
    echo "+${n}"
  fi
}

if [[ -n "$FROM" ]]; then
  FROM="$(normalize_from "$FROM")"
fi

echo "=== Circle OTP → Render (circle-api) ==="
echo "Service name: $SERVICE_NAME"
if [[ -n "$SID" ]]; then echo "TWILIO_ACCOUNT_SID: set (${#SID} chars)"; else echo "TWILIO_ACCOUNT_SID: MISSING"; fi
if [[ -n "$TOKEN" ]]; then echo "TWILIO_AUTH_TOKEN:  set (${#TOKEN} chars)"; else echo "TWILIO_AUTH_TOKEN:  MISSING"; fi
echo "TWILIO_FROM_NUMBER: ${FROM:-MISSING}"
if [[ -n "$API_KEY" ]]; then echo "RENDER_API_KEY:     set"; else echo "RENDER_API_KEY:     MISSING"; fi
echo "Confirm deploy:     ${CONFIRM:-no (dry-run)}"
echo

missing=0
[[ -n "$SID" ]] || { echo "Missing TWILIO_ACCOUNT_SID"; missing=1; }
[[ -n "$TOKEN" ]] || { echo "Missing TWILIO_AUTH_TOKEN"; missing=1; }
[[ -n "$FROM" ]] || { echo "Missing TWILIO_FROM_NUMBER (or TWILIO_PHONE_NUMBER)"; missing=1; }
if [[ "$CONFIRM" == "1" && -z "$API_KEY" ]]; then
  echo "Missing RENDER_API_KEY (required to deploy)"
  missing=1
elif [[ -z "$API_KEY" ]]; then
  echo "Note: RENDER_API_KEY not set yet (ok for dry-run)"
fi
if [[ "$missing" -ne 0 ]]; then
  echo
  echo "Fill server/.env.local or export the vars, then re-run."
  echo "Docs: credentials/OTP_TWILIO_SETUP.md"
  exit 1
fi

cat <<EOF
Plan:
  1. Resolve Render service id for "$SERVICE_NAME"
  2. PUT env vars:
       TWILIO_ACCOUNT_SID
       TWILIO_AUTH_TOKEN
       TWILIO_FROM_NUMBER=$FROM
       TWILIO_PHONE_NUMBER=$FROM   (alias)
       delete TWILIO_TRIAL_TEMPLATES (production custom OTP body)
  3. Trigger deploy of the latest commit
  4. Smoke: curl \$SERVICE_URL/auth/otp/status  → expect mode twilio_sms
EOF

if [[ "$CONFIRM" != "1" ]]; then
  echo
  echo "Dry-run only. When Surya confirms production SMS deploy:"
  echo "  export RENDER_API_KEY=rnd_…"
  echo "  CIRCLE_CONFIRM_RENDER_DEPLOY=1 ./credentials/render-deploy-otp.sh"
  exit 0
fi

auth_hdr=(-H "Authorization: Bearer ${API_KEY}" -H "Accept: application/json")

if [[ -z "$SERVICE_ID" ]]; then
  echo "Looking up service \"$SERVICE_NAME\"…"
  SERVICES_JSON="$(curl -fsS "${auth_hdr[@]}" "${API_BASE}/services?limit=50")"
  SERVICE_ID="$(
    RENDER_SERVICES_JSON="$SERVICES_JSON" RENDER_LOOKUP_NAME="$SERVICE_NAME" python3 - <<'PY'
import json, os, sys
data = json.loads(os.environ["RENDER_SERVICES_JSON"])
name = os.environ["RENDER_LOOKUP_NAME"]
items = data if isinstance(data, list) else data.get("items") or data.get("services") or []
for entry in items:
    svc = entry.get("service", entry) if isinstance(entry, dict) else {}
    if svc.get("name") == name:
        print(svc["id"])
        break
else:
    sys.stderr.write(f"service not found: {name}\n")
    sys.exit(1)
PY
  )"
fi

echo "Service id: $SERVICE_ID"

ENV_JSON="$(curl -fsS "${auth_hdr[@]}" "${API_BASE}/services/${SERVICE_ID}/env-vars")"

RENDER_ENV_JSON="$ENV_JSON" \
TWILIO_ACCOUNT_SID="$SID" \
TWILIO_AUTH_TOKEN="$TOKEN" \
TWILIO_FROM_NUMBER="$FROM" \
python3 - <<'PY' > /tmp/circle-render-env.json
import json, os
data = json.loads(os.environ["RENDER_ENV_JSON"])
items = data if isinstance(data, list) else data.get("envVars") or data.get("items") or []
env = {}
for entry in items:
    ev = entry.get("envVar", entry) if isinstance(entry, dict) else {}
    k = ev.get("key")
    if not k:
        continue
    env[k] = ev.get("value")

env["TWILIO_ACCOUNT_SID"] = os.environ["TWILIO_ACCOUNT_SID"]
env["TWILIO_AUTH_TOKEN"] = os.environ["TWILIO_AUTH_TOKEN"]
env["TWILIO_FROM_NUMBER"] = os.environ["TWILIO_FROM_NUMBER"]
env["TWILIO_PHONE_NUMBER"] = os.environ["TWILIO_FROM_NUMBER"]
env.pop("TWILIO_TRIAL_TEMPLATES", None)

out = [{"key": k, "value": v} for k, v in sorted(env.items()) if v is not None]
json.dump(out, open("/dev/stdout", "w"))
PY

echo "Updating env vars…"
curl -fsS -X PUT "${auth_hdr[@]}" \
  -H "Content-Type: application/json" \
  -d @"/tmp/circle-render-env.json" \
  "${API_BASE}/services/${SERVICE_ID}/env-vars" >/dev/null

rm -f /tmp/circle-render-env.json

echo "Triggering deploy…"
DEPLOY_JSON="$(curl -fsS -X POST "${auth_hdr[@]}" \
  -H "Content-Type: application/json" \
  -d '{"clearCache":"do_not_clear"}' \
  "${API_BASE}/services/${SERVICE_ID}/deploys")"

echo "$DEPLOY_JSON" | python3 -c 'import sys,json; d=json.load(sys.stdin); print("deploy id:", (d.get("id") or (d.get("deploy") or {}).get("id") or d))'

SERVICE_JSON="$(curl -fsS "${auth_hdr[@]}" "${API_BASE}/services/${SERVICE_ID}")"
URL="$(
  RENDER_SERVICE_JSON="$SERVICE_JSON" python3 - <<'PY'
import json, os
d = json.loads(os.environ["RENDER_SERVICE_JSON"])
svc = d.get("service", d)
print(svc.get("serviceDetails", {}).get("url") or svc.get("url") or "")
PY
)"

echo
echo "Deploy kicked off."
if [[ -n "$URL" ]]; then
  echo "When live: curl -s ${URL%/}/auth/otp/status"
else
  echo "When live: curl -s https://circle-api-uk0t.onrender.com/auth/otp/status"
fi
echo "Expect: \"mode\":\"twilio_sms\""
