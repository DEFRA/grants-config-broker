#!/bin/sh
# Seed the broker with a handful of feature controls for local development, so
# the config-browser has something to show. Runs as a one-shot compose service.
#
# Covers every scope namespace (grant/service/feature) and both the expired and
# withdrawn statuses. Idempotent: re-POSTing an existing control returns 204 and
# re-expiring an already-expired control returns 422; both are logged and ignored.
set -eu

BROKER="${BROKER_URL:-http://grants-config-broker:3001}"
SEED_USER="local-seed"

echo "Waiting for broker at ${BROKER}/health ..."
until curl -fsS "${BROKER}/health" >/dev/null 2>&1; do
  sleep 2
done
echo "Broker is up. Seeding feature controls."

# add NAME JSON-BODY
add() {
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST \
    -H 'Content-Type: application/json' \
    "${BROKER}/api/feature-control" -d "$2")
  echo "POST $1 -> ${code}"
}

# set_status NAME STATUS
set_status() {
  code=$(curl -s -o /dev/null -w '%{http_code}' -X PUT \
    -H 'Content-Type: application/json' \
    "${BROKER}/api/feature-control/status" \
    -d "{\"name\":\"$1\",\"status\":\"$2\",\"user\":\"${SEED_USER}\",\"note\":\"seeded $2 for local dev\"}")
  echo "PUT $1 status=$2 -> ${code}"
}

add SEED_GRANT_ROLLOUT '{
  "name": "SEED_GRANT_ROLLOUT",
  "displayName": "Seed: grant rollout toggle",
  "type": "boolean",
  "initialValue": { "default": false },
  "scopes": ["grant.example-grants"],
  "description": "Grant-scoped boolean toggle, seeded for local development.",
  "owner": "Grants Framework",
  "expiryDate": "2050-01-01",
  "createdBy": "local-seed"
}'

add SEED_SERVICE_BANNER '{
  "name": "SEED_SERVICE_BANNER",
  "displayName": "Seed: service banner text",
  "type": "string",
  "initialValue": { "default": "Hello from local dev" },
  "scopes": ["service.config-browser"],
  "description": "Service-scoped string value, seeded for local development.",
  "owner": "Grants Framework",
  "expiryDate": "2050-01-01",
  "createdBy": "local-seed"
}'

add SEED_FEATURE_MAX_ITEMS '{
  "name": "SEED_FEATURE_MAX_ITEMS",
  "displayName": "Seed: feature max items",
  "type": "number",
  "initialValue": { "default": 25 },
  "scopes": ["feature.applications"],
  "description": "Feature-scoped number value, seeded for local development.",
  "owner": "Grants Framework",
  "expiryDate": "2050-01-01",
  "createdBy": "local-seed"
}'

add SEED_EXPIRED_NOTICE '{
  "name": "SEED_EXPIRED_NOTICE",
  "displayName": "Seed: expired notice",
  "type": "string",
  "initialValue": { "default": "this one is expired" },
  "scopes": ["service.config-management"],
  "description": "Seeded then expired, to show an expired control locally.",
  "owner": "Grants Framework",
  "expiryDate": "2050-01-01",
  "createdBy": "local-seed"
}'

add SEED_WITHDRAWN_TOGGLE '{
  "name": "SEED_WITHDRAWN_TOGGLE",
  "displayName": "Seed: withdrawn toggle",
  "type": "boolean",
  "initialValue": { "default": true },
  "scopes": ["feature.payments"],
  "description": "Seeded then withdrawn, to show a withdrawn control locally.",
  "owner": "Grants Framework",
  "expiryDate": "2050-01-01",
  "createdBy": "local-seed"
}'

# Feature controls used by grants-config-playground. DOES_NOT_EXIST is left
# unseeded on purpose: the playground reads it to exercise the missing-flag
# default-value fallback.
add EXAMPLE_NUMBER_LIST '{
  "name": "EXAMPLE_NUMBER_LIST",
  "displayName": "Example Number List",
  "type": "list-number",
  "initialValue": { "default": [1, 2, 3] },
  "scopes": ["grant.playground"],
  "description": "Used by grants-config-playground.",
  "owner": "Grants Framework",
  "expiryDate": "2050-01-01",
  "createdBy": "local-seed"
}'

add EXAMPLE_NUMBER '{
  "name": "EXAMPLE_NUMBER",
  "displayName": "Example Number",
  "type": "number",
  "initialValue": { "default": { "default": 42, "grant.playground": 99 } },
  "scopes": ["grant.playground"],
  "description": "Used by grants-config-playground; per-scope value map (default 42, grant.playground 99).",
  "owner": "Grants Framework",
  "expiryDate": "2050-01-01",
  "createdBy": "local-seed"
}'

add EXAMPLE_TOGGLE '{
  "name": "EXAMPLE_TOGGLE",
  "displayName": "Example Toggle",
  "type": "boolean",
  "initialValue": { "default": true },
  "scopes": ["grant.playground"],
  "description": "Used by grants-config-playground.",
  "owner": "Grants Framework",
  "expiryDate": "2050-01-01",
  "createdBy": "local-seed"
}'

# A control is created active; move the two that need a non-active status.
set_status SEED_EXPIRED_NOTICE expired
set_status SEED_WITHDRAWN_TOGGLE withdrawn

echo "Feature control seeding complete."
