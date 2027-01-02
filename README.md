# MachXel Technologies website

Static website (HTML, CSS, JavaScript) with one PHP script for the contact form.
Pages use clean URLs (`/services`, not `/services.html`).

## Editing the site

The `*.html` files in the root are **generated**. Do not edit them by hand: edit the
source and run the build (Python 3 + Pillow):

```bash
python3 tools/build.py        # rebuilds every page, sitemap.xml and the CSP in .htaccess
```

| To change | Edit |
|---|---|
| A page's content, title or description | `src/pages/<page>.html` (JSON header at the top) |
| Header, footer, closing call-to-action, meta tags | `tools/build.py` |
| WhatsApp number, booking link, Google Analytics ID, company number | `tools/site.json` |
| Service names/descriptions, FAQ questions | `tools/content.py` |
| Photos | put the original JPG in `src/img/`, run `python3 tools/images.py`, then build |

`tools/site.json` controls what shows: leave a value empty and everything that depends
on it stays hidden (no WhatsApp buttons without a number, "Book a call" opens the contact
page until there is a booking link, no analytics without an ID).

The pipeline fails if the root pages are out of date with their sources.

## Files

```
*.html               built pages (home, product, services hub, 11 service pages, industries, work, about,
                     careers, contact, faq, 404)
src/pages/           page sources          src/img/   original photos (not uploaded)
tools/               build script, settings, shared content (not uploaded)
robots.txt           search-engine rules + sitemap location
sitemap.xml          built list of pages for search engines
favicon.ico          browser tab icon (assets/favicon.svg is the source)
.htaccess            clean URLs, HTTPS redirect, security headers, 404 page, compression, blocks private files
css/mx.css           all styles, dark + light themes (colour tokens at the top)
js/mx-ui.js          theme toggle, smooth scrolling, animations, sliders, contact form
js/mx-scene.js       3D colour-glow background (three.js), loaded on large screens only
js/analytics.js      Google Analytics 4 + lead events, included only when site.json has a ga_id
php/contact.php      contact form handler
php/.htaccess        only contact.php can be reached from the web
assets/              WebP photos (3 sizes each), logos, icons, link-preview image
tests/               automated checks used by the CI/CD pipeline (not uploaded)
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
python3 tools/build.py --check                 # built pages match their sources
python3 tests/check_site.py                    # links, images, CSP, SRI, sitemap, banned wording
npm ci --prefix tests && npm run lint --prefix tests   # JavaScript lint
sudo bash tests/serve-apache.sh                # start the site on :8088
bash tests/http_checks.sh http://localhost:8088        # redirects, 404, headers, form security
pip install -r tests/requirements.txt && python -m playwright install chromium
python3 tests/smoke.py http://localhost:8088   # every page, both themes, desktop + mobile
```

## CI/CD

`.github/workflows/ci-cd.yml` runs on every push and pull request:

1. **Code checks:** pages built from source, links, images, CSP/SRI, sitemap, PHP syntax, JavaScript lint.
2. **Server and browser tests:** Apache + PHP with the real `.htaccess`, then Playwright on every
   page (both themes, desktop and phones), then Lighthouse scores (report downloadable from the run).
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
