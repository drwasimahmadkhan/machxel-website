#!/usr/bin/env bash
# Server-level checks against the running site (Apache + .htaccess + PHP).
# Usage:  bash tests/http_checks.sh http://localhost:8088
# Never sends a real email: every contact-form request below is rejected before delivery
# (or is the honeypot, which pretends success and sends nothing).
set -uo pipefail
BASE="${1:-http://localhost:8088}"
FORM="$BASE/php/contact.php"
fails=0

expect() { # expect <description> <expected> <actual>
  if [[ "$3" == "$2" ]]; then echo "PASS  $1"; else echo "FAIL  $1 (expected $2, got $3)"; fails=$((fails + 1)); fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
redirect() { curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$@"; }
header() { curl -s -o /dev/null -D - "$BASE/" | tr -d '\r' | grep -i "^$1:" | head -1 | cut -d' ' -f2-; }
J=(-H 'Accept: application/json')

# ---- clean URLs, redirects, 404 ----
for p in / /services /industries /faq /erp-integration /white-label-ai /work /about /careers /contact; do expect "page $p" 200 "$(code "$BASE$p")"; done
expect "/services.html -> /services"   "301 $BASE/services"         "$(redirect "$BASE/services.html")"
expect "/index.html -> /"              "301 $BASE/"                 "$(redirect "$BASE/index.html")"
expect "/services/ -> /services"       "301 $BASE/services"         "$(redirect "$BASE/services/")"
expect "query string kept on redirect" "301 $BASE/contact?sent=1"   "$(redirect "$BASE/contact.html?sent=1")"
expect "missing page returns 404"      404 "$(code "$BASE/no/such/page")"
expect "/404 is not a page of its own" 404 "$(code "$BASE/404")"
curl -s "$BASE/no/such/page" | grep -q 'Error 404' && echo "PASS  404 page content shown" || { echo "FAIL  404 page content"; fails=$((fails + 1)); }

# ---- public files ----
for p in /robots.txt /sitemap.xml /favicon.ico /assets/apple-touch-icon.png; do expect "file $p" 200 "$(code "$BASE$p")"; done

# ---- private files stay private ----
for p in /README.md /.htaccess /.gitignore /php/.htaccess /php/mail-config.php /tests/check_site.py /src/pages/index.html /tools/site.json; do
  c="$(code "$BASE$p")"; [[ "$c" == 403 || "$c" == 404 ]] && echo "PASS  blocked $p ($c)" || { echo "FAIL  $p is reachable ($c)"; fails=$((fails + 1)); }
done

# ---- security headers ----
expect "X-Content-Type-Options" "nosniff" "$(header X-Content-Type-Options)"
expect "X-Frame-Options"        "DENY"    "$(header X-Frame-Options)"
[[ "$(header Content-Security-Policy)" == *"frame-ancestors 'none'"* ]] && echo "PASS  Content-Security-Policy" || { echo "FAIL  Content-Security-Policy"; fails=$((fails + 1)); }

# ---- contact form protections ----
expect "form: GET refused (JSON)"         405 "$(code "${J[@]}" "$FORM")"
expect "form: GET redirects to page"      "302 $BASE/contact?error=send" "$(redirect "$FORM")"
expect "form: other website blocked"      403 "$(code "${J[@]}" -H 'Origin: https://evil.example' --data-urlencode name=Test --data-urlencode email=a@b.co --data-urlencode 'message=hello there friend' "$FORM")"
expect "form: JSON body refused"          415 "$(code "${J[@]}" -H 'Content-Type: application/json' -d '{"name":"x"}' "$FORM")"
expect "form: array field refused"        422 "$(code "${J[@]}" -d 'name[]=x' -d email=a@b.co -d 'message=hello there friend' "$FORM")"
expect "form: invalid fields refused"     422 "$(code "${J[@]}" -d name=A -d email=not-an-email -d message=short "$FORM")"
expect "form: oversize request refused"   413 "$(code "${J[@]}" --data-urlencode "message=$(head -c 30000 /dev/zero | tr '\0' a)" -d name=Test -d email=a@b.co "$FORM")"
expect "form: bot honeypot fake-accepted" 200 "$(code "${J[@]}" -d website=spam -d name=Bot -d email=a@b.co -d 'message=buy cheap stuff now' "$FORM")"

echo
if ((fails)); then echo "FAILED: $fails"; exit 1; fi
echo "ALL PASSED"
