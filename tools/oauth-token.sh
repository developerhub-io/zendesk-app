#!/usr/bin/env sh
#
# Mint a Zendesk OAuth access token for zcli, using the authorization code flow
# with PKCE.
#
# Why not an API token: Zendesk is retiring them (new accounts already cannot
# create them, creation stops 2026-10-27, all dead 2027-04-30), so `zcli login -i`
# is a dead end. zcli reads ZENDESK_OAUTH_TOKEN ahead of everything else and
# sends it as a bearer token, which is what this produces.
#
# Why PKCE: Zendesk removed the implicit and password grants for Support on
# 2025-02-17 and replaced them with authorization code + PKCE. A bare
# authorization code request is rejected with "invalid_request".
#
# One-time prerequisite, in Zendesk Admin Center:
#   Apps and integrations > APIs > OAuth clients > add a client
#     Redirect URLs: must contain EXACTLY the redirect passed here
#                    (default https://localhost)
#   Note the Unique identifier (client_id) and the Secret (shown once only).
#
# Usage:
#   tools/oauth-token.sh <subdomain> <client_id> <client_secret> [redirect_uri]
#
# Run it in a real terminal: it prompts for the authorization code.

set -eu

if [ $# -lt 3 ]; then
  echo "usage: $0 <subdomain> <client_id> <client_secret> [redirect_uri]" >&2
  exit 64
fi

SUBDOMAIN="$1"
CLIENT_ID="$2"
CLIENT_SECRET="$3"
REDIRECT_URI="${4:-https://localhost}"
SCOPE="read write"

command -v node >/dev/null 2>&1 || { echo "node is required" >&2; exit 69; }

# PKCE: a high-entropy verifier, and its S256 challenge, base64url with no padding.
VERIFIER=$(node -e 'process.stdout.write(require("crypto").randomBytes(48).toString("base64url"))')
CHALLENGE=$(printf '%s' "$VERIFIER" | node -e \
  'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
     process.stdout.write(require("crypto").createHash("sha256").update(s).digest("base64url"))})')

urlencode() {
  printf '%s' "$1" | node -e \
    'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(encodeURIComponent(s)))'
}

AUTH_URL="https://${SUBDOMAIN}.zendesk.com/oauth/authorizations/new\
?response_type=code\
&client_id=$(urlencode "$CLIENT_ID")\
&redirect_uri=$(urlencode "$REDIRECT_URI")\
&scope=$(urlencode "$SCOPE")\
&code_challenge=${CHALLENGE}\
&code_challenge_method=S256"

echo "1. Open this URL in a browser signed in to ${SUBDOMAIN}.zendesk.com as an admin:"
echo
echo "   ${AUTH_URL}"
echo
echo "2. Approve. The browser will fail to load ${REDIRECT_URI} - that is expected."
echo "   Copy the 'code' value out of the address bar."
echo
echo "   If you instead get 'Invalid Authorization Request', the OAuth client's"
echo "   registered Redirect URLs almost certainly do not contain exactly:"
echo "     ${REDIRECT_URI}"
echo "   Fix that in Admin Center and rerun, or pass the registered one as arg 4."
echo
printf "3. Paste the code here: "
read -r CODE

RESPONSE=$(curl -sS -X POST "https://${SUBDOMAIN}.zendesk.com/oauth/tokens" \
  -H "Content-Type: application/json" \
  -d "$(CODE="$CODE" CLIENT_ID="$CLIENT_ID" CLIENT_SECRET="$CLIENT_SECRET" \
        REDIRECT_URI="$REDIRECT_URI" SCOPE="$SCOPE" VERIFIER="$VERIFIER" node -e '
    const e = process.env;
    process.stdout.write(JSON.stringify({
      grant_type: "authorization_code",
      code: e.CODE,
      client_id: e.CLIENT_ID,
      client_secret: e.CLIENT_SECRET,
      redirect_uri: e.REDIRECT_URI,
      scope: e.SCOPE,
      code_verifier: e.VERIFIER
    }));')")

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
