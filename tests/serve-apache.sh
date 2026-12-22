#!/usr/bin/env bash
# Serve the site with Apache + PHP on http://localhost:8088, using the repo's .htaccess
# (clean URLs, 404 page, security headers) exactly as on cPanel hosting.
# Usage (from the repo root):  sudo bash tests/serve-apache.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DOCROOT=/var/www/mx
PORT=8088

# Copy only what is deployed (same file list as the deploy job: no tests, CI or git files)
rm -rf "$DOCROOT" && mkdir -p "$DOCROOT"
(cd "$ROOT" && git ls-files -co --exclude-standard \
  | grep -Ev '^(\.github/|tests/|src/|tools/|\.gitignore$)' \
  | tar -cf - -T - | tar -xf - -C "$DOCROOT")

cat > /etc/apache2/sites-available/mx.conf <<EOF
Listen $PORT
<VirtualHost *:$PORT>
  DocumentRoot $DOCROOT
  <Directory $DOCROOT>
    AllowOverride All
    Require all granted
  </Directory>
</VirtualHost>
EOF
a2enmod -q rewrite headers expires deflate >/dev/null
a2ensite -q mx >/dev/null
apache2ctl configtest
apache2ctl -k restart 2>/dev/null || apache2ctl start

for _ in $(seq 1 20); do
  curl -fs -o /dev/null "http://localhost:$PORT/" && { echo "Serving $DOCROOT on http://localhost:$PORT"; exit 0; }
  sleep 0.5
done
echo "Apache did not start" >&2
exit 1
