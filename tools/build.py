#!/usr/bin/env python3
"""Build the MachXel site.

    python3 tools/build.py           write every page (*.html at the repo root), sitemap.xml and the CSP in .htaccess
    python3 tools/build.py --check   fail if the built files are out of date (used by CI)

Sources
    tools/site.json        settings: WhatsApp number, booking link, analytics ID, company number ...
    tools/content.py       shared data: services, FAQ
    src/pages/<name>.html  each page's <main>, with a JSON header (title, description, path ...)

Inside a page source you can use
    {{BOOK_HREF}} {{BOOK_ATTRS}}   booking link (falls back to the contact page) + target/rel when external
    {{WA_HREF}}                    WhatsApp link
    {{EMAIL}} {{LEGAL_NAME}}
    <!--if:whatsapp--> ... <!--else--> ... <!--endif-->      also if:booking, if:company_no
    <!--include:cta-->             closing call-to-action (four ways to get in touch)
    <!--include:faq:3,4,5-->       "Common questions" with those FAQ items
    <!--include:where-->           "Where we work" block
    <!--faq:all-->                 every published FAQ item (the FAQ page)
"""
import base64
import hashlib
import html
import json
import re
import sys
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).parent))
from content import FAQ, SERVICES  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src' / 'pages'
S = json.loads((Path(__file__).parent / 'site.json').read_text(encoding='utf-8'))
ESC = html.escape

ARROW = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" '
         'stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>')
CHAT = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
        'stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.4A8.5 8.5 0 1 1 21 11.5z"/>'
        '<path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/></svg>')
CAL = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
       'stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="2.5"/>'
       '<path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg>')
MAIL = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
        'stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg>')

BOOT = """
    /* apply the saved / system theme before first paint (no flash) */
    (function () {
      var t = null;
      try { t = localStorage.getItem('mx-theme'); } catch (e) {}
      if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', t);
      var m = document.querySelector('meta[name="theme-color"]');
      if (m) m.setAttribute('content', t === 'light' ? '#F4F2EE' : '#08080A');
    })();
  """
IMPORTMAP = """
  {
    "imports": {
      "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js"
    },
    "integrity": {
      "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js": "sha384-IDC7sAMAIMB/TZ6dgKKPPAKZ2bXXXP8+FBMBC8cU319eBhKITx+PaalhfDkDNH28"
    }
  }
  """
CDN = [
    ('https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js', 'sha384-pEQB1h4Zmn9xhS6jotzltHSIQq6N0Oh3BXkCNOH5LKI81R2NRbb9efarAJYw9gTY'),
    ('https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/ScrollTrigger.min.js', 'sha384-TgZ1GoXcDnrw/czNfaiSZSFV1zgIRv8aQOevBA8ppS4SkNONmzYfjARpXsDfdnUE'),
    ('https://cdn.jsdelivr.net/npm/lenis@1.1.20/dist/lenis.min.js', 'sha384-eD5ubmuCcvTdCADWuSchJYE7wcj2nzNr0itbrh6w/KJyBiltSZ8w3VFRBSWu5YQ8'),
]
NAV = [('home', './', 'Home'), ('services', 'services', 'Services'), ('industries', 'industries', 'Industries'),
       ('work', 'work', 'Work'), ('about', 'about', 'About'), ('contact', 'contact', 'Contact')]


def sha(code):
    return "'sha256-" + base64.b64encode(hashlib.sha256(code.encode()).digest()).decode() + "'"


def csp():
    script = ["'self'", 'https://cdn.jsdelivr.net', sha(BOOT), sha(IMPORTMAP)]
    connect = ["'self'"]
    img = ["'self'", 'data:']
    if S['ga_id']:
        script.append('https://www.googletagmanager.com')
        connect += ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com']
        img += ['https://*.google-analytics.com', 'https://*.googletagmanager.com']
    return ('default-src \'self\'; script-src ' + ' '.join(script) +
            "; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; "
            'img-src ' + ' '.join(img) + '; connect-src ' + ' '.join(connect) +
            "; object-src 'none'; base-uri 'self'; form-action 'self'; frame-src 'none'; worker-src 'none'; manifest-src 'self'")


# ---------------------------------------------------------------- links from settings
def book_href():
    return S['booking_url'] or 'contact'


def book_attrs():
    return ' target="_blank" rel="noopener noreferrer"' if S['booking_url'] else ''


def wa_href():
    return f"https://wa.me/{S['whatsapp_number']}?text={quote(S['whatsapp_message'])}" if S['whatsapp_number'] else ''


FLAGS = {'whatsapp': bool(S['whatsapp_number']), 'booking': bool(S['booking_url']), 'company_no': bool(S['company_no'])}


def conditionals(text):
    pat = re.compile(r'<!--if:(\w+)-->(.*?)(?:<!--else-->(.*?))?<!--endif-->', re.S)
    while pat.search(text):
        text = pat.sub(lambda m: m.group(2) if FLAGS[m.group(1)] else (m.group(3) or ''), text)
    return text


def tokens(text):
    for k, v in {'BOOK_HREF': ESC(book_href()), 'BOOK_ATTRS': book_attrs(), 'WA_HREF': ESC(wa_href()),
                 'EMAIL': S['email'], 'LEGAL_NAME': S['legal_name'], 'LINKEDIN': S['linkedin'],
                 'COMPANY_NO': ESC(S['company_no'])}.items():
        text = text.replace('{{' + k + '}}', v)
    return text


# ---------------------------------------------------------------- shared blocks
def cta_block(img='office.jpg', hue='rose'):
    return f'''    <section class="sec cta-sec" data-hue="{hue}" data-scene="cta" aria-label="Get in touch">
      <div class="container">
        <div class="has-bg cta-band glare reveal">
          <div class="card-bg" aria-hidden="true"><img src="assets/img/{img}" alt="" loading="lazy" width="1200" height="800"></div>
          <span class="kicker">Get in touch</span>
          <h2 data-split>Tell us the problem. <em class="serif-it">We'll suggest the simplest fix.</em></h2>
          <p>The first call is free and takes 20 minutes. A senior engineer replies within one business day.</p>
          <div class="row-cta">
            <a href="{{{{BOOK_HREF}}}}"{{{{BOOK_ATTRS}}}} class="btn btn--white btn--lg magnetic">Book a 20-minute call {ARROW}</a>
            <!--if:whatsapp--><a href="{{{{WA_HREF}}}}" target="_blank" rel="noopener noreferrer" class="btn btn--dark btn--lg">WhatsApp us</a><!--endif-->
            <a href="mailto:{{{{EMAIL}}}}" class="btn btn--dark btn--lg">Email us</a>
            <a href="contact#contactForm" class="btn btn--dark btn--lg">Start a project</a>
          </div>
        </div>
      </div>
    </section>'''


def faq_items(numbers=None, heading_level=3):
    items = []
    for q in FAQ:
        if numbers and q['n'] not in numbers:
            continue
        if q.get('needs') == 'pricing' and not S['show_pricing_faq']:
            continue
        items.append(f'''          <details class="faq-item reveal">
            <summary><h{heading_level}>{ESC(q["q"])}</h{heading_level}><span class="faq-icon" aria-hidden="true"></span></summary>
            <div class="faq-a"><p>{q["a_html"]}</p></div>
          </details>''')
    return '\n'.join(items)


def faq_block(numbers):
    return f'''    <section class="sec faq-sec" data-hue="teal" data-scene="center" aria-label="Common questions">
      <div class="container faq-wrap">
        <div class="section-head center">
          <span class="kicker reveal">FAQ</span>
          <h2 data-split>Common questions</h2>
        </div>
        <div class="faq-list">
{faq_items(numbers)}
        </div>
        <p class="faq-more reveal"><a href="faq" class="link-arrow">All questions {ARROW}</a></p>
      </div>
    </section>'''


WHERE = '''    <section class="sec where-sec" data-hue="cyan" data-scene="edgeL" aria-label="Where we work">
      <div class="container">
        <div class="where reveal">
          <span class="kicker">Where we work</span>
          <h2>Remote-first, <em class="serif-it accent">with real overlap.</em></h2>
          <p>{{LEGAL_NAME}} is registered in Pakistan, with team members in Pakistan, California (USA) and Oman. We work with clients remotely, with at least four hours of working-time overlap with your team every day.</p>
        </div>
      </div>
    </section>'''


def includes(text, meta):
    text = text.replace('<!--include:cta-->', cta_block(meta.get('cta_img', 'office.jpg'), meta.get('cta_hue', 'rose')))
    text = text.replace('<!--include:where-->', WHERE)
    text = text.replace('<!--faq:all-->', faq_items(None, heading_level=2))
    return re.sub(r'<!--include:faq:([\d,]+)-->', lambda m: faq_block({int(n) for n in m.group(1).split(',')}), text)


# ---------------------------------------------------------------- layout
def head(meta):
    url = S['domain'] + meta['path']
    title, desc = ESC(meta['title']), ESC(meta['description'])
    og_img = S['domain'] + '/assets/img/og-machxel.jpg'
    robots = '\n  <meta name="robots" content="noindex">' if meta.get('noindex') else ''
    canonical = '' if meta.get('noindex') else f'\n  <link rel="canonical" href="{url}">'
    ld = ''
    if meta.get('jsonld') == 'organization':
        org = {'@context': 'https://schema.org', '@type': 'Organization', 'name': 'MachXel Technologies',
               'legalName': S['legal_name'], 'url': S['domain'] + '/',
               'logo': S['domain'] + '/assets/img/logo-light@3x.png', 'email': S['email'], 'sameAs': [S['linkedin']]}
        if S['whatsapp_number']:
            org['telephone'] = '+' + S['whatsapp_number']
        ld = '\n  <script type="application/ld+json">\n' + json.dumps(org, indent=2, ensure_ascii=False) + '\n  </script>'
    elif meta.get('jsonld') == 'faq':
        qs = [q for q in FAQ if not (q.get('needs') == 'pricing' and not S['show_pricing_faq'])]
        data = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': q['q'], 'acceptedAnswer': {'@type': 'Answer',
             'text': q['a_text'] if FLAGS['whatsapp'] else q.get('a_text_nowa', q['a_text'])}} for q in qs]}
        ld = '\n  <script type="application/ld+json">\n' + json.dumps(data, indent=2, ensure_ascii=False) + '\n  </script>'
    ga = ''
    if S['ga_id']:
        ga = (f'\n  <script async src="https://www.googletagmanager.com/gtag/js?id={ESC(S["ga_id"])}"></script>'
              f'\n  <script src="js/analytics.js" data-ga="{ESC(S["ga_id"])}" defer></script>')
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="{csp()}">
  <meta name="referrer" content="strict-origin-when-cross-origin">{ga}
  <title>{title}</title>
  <meta name="description" content="{desc}">{robots}{canonical}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="MachXel Technologies">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{og_img}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{title}">
  <meta name="twitter:description" content="{desc}">
  <meta name="twitter:image" content="{og_img}">
  <meta name="theme-color" content="#08080A">
  <script>{BOOT}</script>
  <link rel="icon" href="favicon.ico" sizes="32x32">
  <link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="assets/apple-touch-icon.png">

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Instrument+Serif:ital@1&display=swap" rel="stylesheet">

  <!-- Three.js import map (the 3D background loads only on large screens) -->
  <script type="importmap">{IMPORTMAP}</script>

  <link rel="stylesheet" href="css/mx.css">{ld}
</head>'''


def header(active):
    nav = '\n'.join(f'        <a href="{href}"' + (' class="is-active" aria-current="page"' if key == active else '') + f'>{label}</a>'
                    for key, href, label in NAV)
    mob = '\n'.join(f'    <a href="{href}"' + (' aria-current="page"' if key == active else '') + f'>{label} <small>{i:02d}</small></a>'
                    for i, (key, href, label) in enumerate(NAV, 1))
    return f'''<body>

  <a class="skip-link" href="#main">Skip to content</a>

  <!-- Fixed WebGL stage -->
  <canvas id="webgl" aria-hidden="true"></canvas>

  <!-- Scroll progress -->
  <div class="progress" aria-hidden="true"><i id="progressBar"></i></div>

  <!-- ================= HEADER ================= -->
  <header class="header" id="siteHeader">
    <div class="container header-inner">
      <a href="./" class="brand" aria-label="MachXel Technologies home">
        <img src="assets/img/logo-light.png" srcset="assets/img/logo-light@2x.png 2x, assets/img/logo-light@3x.png 3x" alt="MachXel Technologies" class="brand-logo brand-logo--light" width="144" height="56">
        <img src="assets/img/logo-dark.png" srcset="assets/img/logo-dark@2x.png 2x, assets/img/logo-dark@3x.png 3x" alt="MachXel Technologies" class="brand-logo brand-logo--dark" width="144" height="56">
      </a>

      <nav class="nav" aria-label="Primary">
{nav}
      </nav>

      <div class="header-actions">
        <button class="theme-toggle" id="themeToggle" type="button" aria-label="Switch to light theme" aria-pressed="false" title="Toggle light / dark">
          <svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>
          <svg class="i-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z"/></svg>
        </button>
        <a href="{{{{BOOK_HREF}}}}"{{{{BOOK_ATTRS}}}} class="btn btn--ghost btn--sm header-book">Book a 20-minute call</a>
        <a href="contact#contactForm" class="btn btn--primary btn--sm magnetic">Start a project
          {ARROW}
        </a>
        <button class="menu-btn" id="menuBtn" aria-label="Open menu" aria-expanded="false" aria-controls="mobileMenu"><i></i></button>
      </div>
    </div>
  </header>

  <!-- Mobile menu -->
  <nav class="mobile-menu" id="mobileMenu" aria-label="Mobile">
{mob}
    <div class="mobile-menu-actions">
      <a href="{{{{BOOK_HREF}}}}"{{{{BOOK_ATTRS}}}} class="btn btn--primary">Book a 20-minute call</a>
      <!--if:whatsapp--><a href="{{{{WA_HREF}}}}" target="_blank" rel="noopener noreferrer" class="btn btn--ghost">WhatsApp us</a><!--endif-->
    </div>
  </nav>

  <div class="page">'''


def footer():
    services = '\n'.join(f'            <li><a href="{s["slug"]}">{s["short"]}</a></li>' for s in SERVICES)
    return f'''  <footer class="footer" aria-label="Footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <a href="./" class="brand brand--footer" aria-label="MachXel Technologies home">
            <img src="assets/img/logo-light.png" srcset="assets/img/logo-light@2x.png 2x, assets/img/logo-light@3x.png 3x" alt="MachXel Technologies" class="brand-logo brand-logo--light" width="144" height="56" loading="lazy">
            <img src="assets/img/logo-dark.png" srcset="assets/img/logo-dark@2x.png 2x, assets/img/logo-dark@3x.png 3x" alt="MachXel Technologies" class="brand-logo brand-logo--dark" width="144" height="56" loading="lazy">
          </a>
          <p>An IT &amp; AI software company building enterprise systems, agentic AI, and modern products for ambitious businesses worldwide.</p>
          <ul class="tag-line" aria-label="Technologies">
            <li>SAP</li><li>Oracle</li><li>Agentic AI</li><li>LLM / RAG</li><li>K8s</li><li>React</li>
          </ul>
        </div>
        <div>
          <h2 class="footer-h">Company</h2>
          <ul>
            <li><a href="about">About us</a></li>
            <li><a href="industries">Industries</a></li>
            <li><a href="work">Example builds</a></li>
            <li><a href="./#process">Our process</a></li>
            <li><a href="careers">Careers</a></li>
            <li><a href="faq">FAQ</a></li>
            <li><a href="contact">Contact</a></li>
          </ul>
        </div>
        <div>
          <h2 class="footer-h">Services</h2>
          <ul>
{services}
          </ul>
        </div>
        <div>
          <h2 class="footer-h">Connect</h2>
          <ul>
            <!--if:whatsapp--><li><a href="{{{{WA_HREF}}}}" target="_blank" rel="noopener noreferrer">WhatsApp us</a></li><!--endif-->
            <li><a href="{{{{BOOK_HREF}}}}"{{{{BOOK_ATTRS}}}}>Book a free 20-minute call</a></li>
            <li><a href="mailto:{{{{EMAIL}}}}">{{{{EMAIL}}}}</a></li>
            <li><a href="{{{{LINKEDIN}}}}" target="_blank" rel="noopener noreferrer" aria-label="MachXel Technologies on LinkedIn (opens in a new tab)">LinkedIn</a></li>
          </ul>
        </div>
      </div>

      <p class="footer-legal">{{{{LEGAL_NAME}}}} · Registered in Pakistan<!--if:company_no--> · Company no. {{{{COMPANY_NO}}}}<!--endif--> · <a href="mailto:{{{{EMAIL}}}}">{{{{EMAIL}}}}</a> · <a href="{{{{LINKEDIN}}}}" target="_blank" rel="noopener noreferrer">LinkedIn</a></p>

      <div class="footer-bottom">
        <span>&copy; <span data-year>2026</span> {{{{LEGAL_NAME}}}}. All rights reserved.</span>
        <span class="time" data-clock aria-label="Local time in Pakistan">PKT (GMT+5)</span>
        <button class="to-top magnetic" id="toTop">Back to top
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
        </button>
      </div>
    </div>
  </footer>
  </div><!-- /.page -->
  <!--if:whatsapp-->
  <a class="wa-float" href="{{{{WA_HREF}}}}" target="_blank" rel="noopener noreferrer" aria-label="Chat with MachXel on WhatsApp">{CHAT}<span>WhatsApp us</span></a>
  <!--endif-->

  <!-- Libraries (order matters: GSAP → ScrollTrigger → Lenis → site scripts) -->
''' + '\n'.join(f'  <script src="{u}" integrity="{h}" crossorigin="anonymous" referrerpolicy="no-referrer" defer></script>' for u, h in CDN) + '''
  <script src="js/mx-ui.js" defer></script>
</body>
</html>
'''


IMG_DIR = ROOT / 'assets' / 'img'


def responsive_images(page):
    """<img src="assets/img/x.jpg"> -> WebP set (480/960/1400 w) with sizes, real width/height and lazy loading.
    Mark the one image that must load first with fetchpriority="high" in the page source."""
    from PIL import Image

    def swap(m):
        tag, name = m.group(0), m.group(1)
        files = sorted(IMG_DIR.glob(f'{name}-*.webp'), key=lambda f: int(f.stem.rsplit('-', 1)[1]))
        if not files:
            sys.exit(f'no WebP for {name}.jpg: run python3 tools/images.py')
        mid = files[min(1, len(files) - 1)]
        w, h = Image.open(mid).size
        srcset = ', '.join(f'assets/img/{f.name} {f.stem.rsplit("-", 1)[1]}w' for f in files)
        tag = re.sub(r'\s(width|height|loading|decoding)="[^"]*"', '', tag)
        extra = f' srcset="{srcset}" sizes="(max-width: 700px) 100vw, 50vw" width="{w}" height="{h}"'
        extra += ' decoding="async"' if 'fetchpriority="high"' in tag else ' loading="lazy" decoding="async"'
        return tag.replace(f'assets/img/{name}.jpg"', f'assets/img/{mid.name}"{extra}', 1)

    return re.sub(r'<img src="assets/img/([\w-]+)\.jpg"[^>]*>', swap, page)


def root_paths(page):
    """404.html is served at any URL depth, so every local link and asset must start at the site root."""
    page = re.sub(r'\b(href|src|srcset)="(?!https?:|mailto:|#|/|data:)', r'\1="/', page)
    page = page.replace('href="/./', 'href="/')
    return re.sub(r', (assets/)', r', /\1', page)


def read_source(path):
    text = path.read_text(encoding='utf-8')
    m = re.match(r'\s*<!--\s*(\{.*?\})\s*-->\s*', text, re.S)
    if not m:
        sys.exit(f'{path}: missing JSON header')
    return json.loads(m.group(1)), text[m.end():]


def build():
    out = {}
    pages = []
    for src in sorted(SRC.glob('*.html')):
        meta, main = read_source(src)
        name = src.stem
        body = includes(main.rstrip() + '\n', meta)
        page = head(meta) + '\n' + header(meta.get('nav', '')) + '\n  ' + body.strip() + '\n\n' + footer()
        page = responsive_images(tokens(conditionals(page)))
        if name == '404':
            page = root_paths(page)
        out[f'{name}.html'] = page
        pages.append(meta)

    # sitemap
    urls = [m for m in pages if m.get('sitemap', True)]
    urls.sort(key=lambda m: (-float(m.get('priority', '0.5')), m['path']))
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for m in urls:
        sm += ['  <url>', f'    <loc>{S["domain"]}{m["path"]}</loc>',
               f'    <changefreq>{m.get("changefreq", "monthly")}</changefreq>', f'    <priority>{m.get("priority", "0.5")}</priority>', '  </url>']
    out['sitemap.xml'] = '\n'.join(sm + ['</urlset>']) + '\n'

    # .htaccess carries the same CSP plus frame-ancestors
    ht = (ROOT / '.htaccess').read_text(encoding='utf-8')
    out['.htaccess'] = re.sub(r'(Header always set Content-Security-Policy ")[^"]*(")',
                              lambda m: m.group(1) + csp() + "; frame-ancestors 'none'" + m.group(2), ht)
    return out


def main():
    check = '--check' in sys.argv
    stale = []
    for name, content in build().items():
        f = ROOT / name
        if not f.exists() or f.read_text(encoding='utf-8') != content:
            stale.append(name)
            if not check:
                f.write_text(content, encoding='utf-8')
    # pages whose source was deleted
    sources = {p.stem for p in SRC.glob('*.html')}
    orphans = [p.name for p in ROOT.glob('*.html') if p.stem not in sources]
    if check:
        if stale or orphans:
            print('Out of date (run python3 tools/build.py and commit):', ', '.join(stale + orphans))
            sys.exit(1)
        print('Build is up to date')
    else:
        for o in orphans:
            (ROOT / o).unlink()
        print(f'Built {len(sources)} pages' + (f'; updated: {", ".join(stale)}' if stale else '; nothing changed')
              + (f'; removed: {", ".join(orphans)}' if orphans else ''))


if __name__ == '__main__':
    main()
