# MachXel Technologies website

Static website (HTML, CSS, JavaScript) with one PHP script for the contact form.
No build step and no frameworks. Pages use clean URLs (`/services`, not `/services.html`).

## Files

```
index.html  services.html  work.html  about.html  careers.html  contact.html
404.html             page shown for missing URLs (set up in .htaccess)
robots.txt           search-engine rules + sitemap location
sitemap.xml          list of pages for search engines (update the domain if it changes)
favicon.ico          browser tab icon (assets/favicon.svg is the source)
.htaccess            clean URLs, HTTPS redirect, security headers, 404 page, blocks private files (Apache)
css/mx.css           all styles, dark + light themes (colour tokens at the top)
js/mx-ui.js          theme toggle, smooth scrolling, animations, sliders, contact form
js/mx-scene.js       animated colour-glow background (three.js)
php/contact.php      contact form handler (emails info@machxel.com)
php/.htaccess        only contact.php can be reached from the web
assets/              images, logos (light + dark theme), icons
tests/               automated checks used by the CI/CD pipeline (never uploaded)
.github/workflows/   the CI/CD pipeline
```

Libraries (GSAP, ScrollTrigger, Lenis, three.js) and fonts load from CDNs, so the
site needs an internet connection. The CDN scripts are pinned to exact versions
and checked with integrity hashes.

## Run locally

Clean URLs and the 404 page come from `.htaccess`, so run the site with Apache:

- **Windows / Mac:** copy the folder into XAMPP's `htdocs` (or Laragon's `www`) and open
  http://localhost/your-folder-name/ … for clean URLs at the root, point a virtual host at the folder.
- **Linux:** `sudo bash tests/serve-apache.sh`, then open http://localhost:8088

Opening the HTML files directly (double-click) or `php -S` will not follow the clean links.

## Tests

```bash
python3 tests/check_site.py                    # links, images, CSP, SRI, sitemap
npm ci --prefix tests && npm run lint --prefix tests   # JavaScript lint
sudo bash tests/serve-apache.sh                # start the site on :8088
bash tests/http_checks.sh http://localhost:8088        # redirects, 404, headers, form security
pip install -r tests/requirements.txt && python -m playwright install chromium
python3 tests/smoke.py http://localhost:8088   # every page, both themes, desktop + mobile
```

## CI/CD

`.github/workflows/ci-cd.yml` runs on every push and pull request:

1. **Code checks:** links, images, CSP/SRI, sitemap, PHP syntax, JavaScript lint.
2. **Server and browser tests:** Apache + PHP with the real `.htaccess`, then Playwright.
3. **Deploy** (pushes to `main` only, after the tests pass): uploads the changed files to
   the hosting over FTPS, then checks the live site.

To switch on deployment, add these in GitHub under
**Settings → Secrets and variables → Actions**:

| Name | Type | Example |
|---|---|---|
| `FTP_SERVER` | secret | `ftp.machxel.com` |
| `FTP_USERNAME` | secret | the cPanel FTP account |
| `FTP_PASSWORD` | secret | its password |
| `FTP_SERVER_DIR` | variable (optional) | `./` (default): the folder the FTP account opens in. Use `public_html/` only if your FTP login opens one level above the website |
| `SITE_URL` | variable (optional) | `https://machxel.com`, for the after-deploy check |

Until the secrets exist the deploy step is skipped and the tests still run.
The mail password file is never uploaded or overwritten by the pipeline.

## Contact form setup

Enquiries go to **info@machxel.com**. For reliable delivery, send through the
mailbox with SMTP. Keep the password out of the public folder: create
`machxel-mail-config.php` one level ABOVE `public_html`
(for example `/home/youraccount/machxel-mail-config.php`):

```php
<?php
return [
    'smtp_enabled' => true,
    'smtp_host'    => 'mail.machxel.com',
    'smtp_port'    => 465,
    'smtp_secure'  => 'ssl',
    'smtp_user'    => 'info@machxel.com',
    'smtp_pass'    => 'YOUR-MAILBOX-PASSWORD',
];
```

Without this file the form uses PHP `mail()`, which many hosts deliver to spam.

## Going live

1. Install the free SSL certificate in cPanel (AutoSSL / Let's Encrypt).
   `.htaccess` then forces HTTPS.
2. Upload `.htaccess` and `php/.htaccess`. They are hidden files: turn on
   "Show hidden files" in cPanel File Manager.
3. Add SPF and DKIM records for machxel.com so emails are not marked as spam.
4. Send a test message through the contact form after every update.
