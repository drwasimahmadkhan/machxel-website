# MachXel Technologies website

Static website (HTML, CSS, JavaScript) with one PHP script for the contact form.
No build step and no frameworks.

## Files

```
index.html  services.html  work.html  about.html  careers.html  contact.html
404.html             page shown for missing URLs (set up in .htaccess)
robots.txt           search-engine rules + sitemap location
sitemap.xml          list of pages for search engines (update the domain if it changes)
favicon.ico          browser tab icon (assets/favicon.svg is the source)
.htaccess            security headers, HTTPS redirect, 404 page, blocks private files (Apache)
css/mx.css           all styles, dark + light themes (colour tokens at the top)
js/mx-ui.js          theme toggle, smooth scrolling, animations, sliders, contact form
js/mx-scene.js       animated colour-glow background (three.js)
php/contact.php      contact form handler (emails info@machxel.com)
php/.htaccess        only contact.php can be reached from the web
assets/              images, logos (light + dark theme), icons
```

Libraries (GSAP, ScrollTrigger, Lenis, three.js) and fonts load from CDNs, so the
site needs an internet connection. The CDN scripts are pinned to exact versions
and checked with integrity hashes.

## Run locally

```bash
php -S localhost:8000
```

Then open http://localhost:8000. XAMPP, Laragon or WAMP also work.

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
