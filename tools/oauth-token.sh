#!/usr/bin/env sh
#
# Mint a Zendesk OAuth access token for zcli.
#
# Zendesk is retiring API tokens (no new tokens after 2026-10-27, all dead by
# 2027-04-30, and brand new accounts cannot create them at all), so
# `zcli login -i` is a dead end. zcli reads ZENDESK_OAUTH_TOKEN in preference to
# everything else and sends it as a bearer token, which is what this produces.
#
# One-time prerequisite, in Zendesk Admin Center:
#   Apps and integrations > APIs > OAuth clients > add a client
#     Redirect URL: https://localhost
#   Note the Identifier (client_id) and Secret (shown once only).
#
# Usage:
#   tools/oauth-token.sh <subdomain> <client_id> <client_secret>
#
# Run it in a real terminal: it needs to prompt you for the authorization code.

set -eu

if [ $# -lt 3 ]; then
  echo "usage: $0 <subdomain> <client_id> <client_secret>" >&2
  exit 64
fi

SUBDOMAIN="$1"
CLIENT_ID="$2"
CLIENT_SECRET="$3"
REDIRECT_URI="${4:-https://localhost}"
SCOPE="read write"

AUTH_URL="https://${SUBDOMAIN}.zendesk.com/oauth/authorizations/new?response_type=code&client_id=${CLIENT_ID}&redirect_uri=${REDIRECT_URI}&scope=read%20write"

echo "1. Open this URL in a browser where you are signed in to Zendesk:"
echo
echo "   ${AUTH_URL}"
echo
echo "2. Approve the request. The browser will fail to load https://localhost -"
echo "   that is expected. Copy the 'code' parameter out of the address bar."
echo
printf "3. Paste the code here: "
read -r CODE

RESPONSE=$(curl -sS -X POST "https://${SUBDOMAIN}.zendesk.com/oauth/tokens" \
  -H "Content-Type: application/json" \
  -d "$(cat <<EOF
{
  "grant_type": "authorization_code",
  "code": "${CODE}",
  "client_id": "${CLIENT_ID}",
  "client_secret": "${CLIENT_SECRET}",
  "redirect_uri": "${REDIRECT_URI}",
  "scope": "${SCOPE}"
}
EOF
)")

TOKEN=$(printf '%s' "$RESPONSE" | node -e \
  'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).access_token||"")}catch(e){}})')

if [ -z "$TOKEN" ]; then
  echo >&2
  echo "Failed to obtain a token. Zendesk said:" >&2
  echo "$RESPONSE" >&2
  exit 1
fi

echo
echo "Done. Export these in the shell you run zcli from:"
echo
echo "  export ZENDESK_SUBDOMAIN=${SUBDOMAIN}"
echo "  export ZENDESK_OAUTH_TOKEN=${TOKEN}"
echo
echo "Treat the token like a password: it is not stored anywhere by this script."
