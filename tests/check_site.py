#!/usr/bin/env python3
"""Static checks for the MachXel site. Run from the repository root:  python3 tests/check_site.py

Fails (exit 1) when any of these break:
  * every internal link points to a real page, file or #anchor (clean URLs: /services -> services.html)
  * no page links to a ".html" address (the site uses clean URLs)
  * every <img src/srcset> and local CSS/JS file exists
  * CDN scripts are pinned and carry an integrity (SRI) hash
  * the CSP in every page is identical, matches .htaccess, and allows each inline script by its sha256 hash
  * sitemap.xml lists only pages that exist, and every public page is in it
  * the private enquiry inbox never appears in public files
  * no sample client names, unfilled placeholders or "30-minute discovery call" (change pack 1)
"""
import base64
import hashlib
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = sorted(p.name for p in ROOT.glob('*.html'))
PUBLIC = [p for p in PAGES if p != '404.html']
PRIVATE_INBOX = re.compile(r'[\w.+-]+@gmail\.com', re.I)
# change pack: sample client names, placeholders and outdated wording must never reach a page
BANNED = re.compile(r'Northwind|Halcyon|Whitfield|Priya Raman|Jonas Keller|Northgate|Orbit Retail|Brightline|Meridian Bank|'
                    r'Arclight|Stark &amp; Vale|Fieldnote|\[WASIM|\{\{|<!--if:|<!--include:|30-minute discovery', re.I)
errors = []


def err(msg):
    errors.append(msg)


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.links, self.assets, self.scripts, self.inline = set(), [], [], [], []
        self.ldjson = 0
        self.csp = None
        self._in_script = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.add(a['id'])
        if tag == 'a' and 'href' in a:
            self.links.append(a['href'])
        if tag == 'img':
            self.assets.append(a.get('src', ''))
            for part in (a.get('srcset') or '').split(','):
                if part.strip():
                    self.assets.append(part.split()[0])
        if tag == 'link' and a.get('rel') in ('stylesheet', 'icon', 'apple-touch-icon'):
            self.assets.append(a.get('href', ''))
        if tag == 'meta' and a.get('http-equiv') == 'Content-Security-Policy':
            self.csp = a.get('content')
        if tag == 'script':
            if a.get('src'):
                self.scripts.append(a)
            elif a.get('type') == 'application/ld+json':
                self.ldjson += 1  # data for search engines, never executed, so not subject to script CSP
            else:
                self._in_script = True
                self.inline.append('')

    def handle_endtag(self, tag):
        if tag == 'script':
            self._in_script = False

    def handle_data(self, data):
        if self._in_script:
            self.inline[-1] += data


def page_for(path):
    """Map a site path such as '/services', 'services', './' or '/' to its HTML file (or None)."""
    path = path.lstrip('./').rstrip('/') if path not in ('/', './', '') else ''
    path = path.lstrip('/')
    if path in ('', 'index'):
        return 'index.html'
    return f'{path}.html' if (ROOT / f'{path}.html').is_file() else None


def local(ref):
    return ref and not re.match(r'^(https?:|mailto:|tel:|data:|#)', ref)


parsed = {}
for name in PAGES:
    p = Page()
    p.feed((ROOT / name).read_text(encoding='utf-8'))
    parsed[name] = p

for name, p in parsed.items():
    # links
    for href in p.links:
        if '.html' in href:
            err(f'{name}: link uses .html (use the clean URL): {href}')
        if href.startswith('#'):
            if len(href) > 1 and href[1:] not in p.ids:
                err(f'{name}: anchor {href} has no matching id on the page')
            continue
        if not local(href):
            continue
        target, _, frag = href.partition('#')
        if (ROOT / target.lstrip('/')).is_file():
            continue
        tpage = page_for(target)
        if not tpage:
            err(f'{name}: broken link {href}')
        elif frag and frag not in parsed[tpage].ids:
            err(f'{name}: link {href} points to a missing #{frag} on {tpage}')
    # images, stylesheets, icons, local scripts
    for ref in p.assets + [s['src'] for s in p.scripts]:
        if local(ref) and not (ROOT / ref.lstrip('/')).is_file():
            err(f'{name}: missing file {ref}')
    # CDN scripts must be pinned with SRI
    for s in p.scripts:
        if s['src'].startswith('http'):
            if not s.get('integrity'):
                err(f"{name}: CDN script without integrity hash: {s['src']}")
            if not re.search(r'@\d+\.\d+\.\d+', s['src']):
                err(f"{name}: CDN script not pinned to an exact version: {s['src']}")
    # CSP allows every inline script by hash
    if not p.csp:
        err(f'{name}: no Content-Security-Policy meta tag')
        continue
    for code in p.inline:
        h = "'sha256-" + base64.b64encode(hashlib.sha256(code.encode()).digest()).decode() + "'"
        if h not in p.csp:
            err(f'{name}: inline script not allowed by CSP (expected {h})')

csps = {p.csp for p in parsed.values()}
if len(csps) != 1:
    err('pages do not share one identical Content-Security-Policy')
htaccess = (ROOT / '.htaccess').read_text(encoding='utf-8')
m = re.search(r'Content-Security-Policy "([^"]*)"', htaccess)
if not m or (csps and m.group(1) != next(iter(csps)) + "; frame-ancestors 'none'"):
    err(".htaccess CSP must equal the pages' CSP plus \"; frame-ancestors 'none'\"")

# sitemap
sitemap = (ROOT / 'sitemap.xml').read_text(encoding='utf-8')
listed = set()
for loc in re.findall(r'<loc>https?://[^/]+(/[^<]*)</loc>', sitemap):
    pg = page_for(loc)
    if not pg:
        err(f'sitemap.xml lists a missing page: {loc}')
    listed.add(pg)
for pg in PUBLIC:
    if pg not in listed:
        err(f'sitemap.xml is missing {pg}')

# banned wording (see BANNED)
for name in PAGES:
    for m in BANNED.finditer((ROOT / name).read_text(encoding='utf-8')):
        err(f'{name}: must not contain "{m.group(0)}"')

# the private inbox stays in the PHP backend only
for f in [*PAGES, 'js/mx-ui.js', 'js/mx-scene.js', 'css/mx.css', 'sitemap.xml', 'robots.txt']:
    if PRIVATE_INBOX.search((ROOT / f).read_text(encoding='utf-8')):
        err(f'{f}: private email address must not appear in public files')

if errors:
    print('\n'.join('FAIL  ' + e for e in errors))
    sys.exit(1)
print(f'OK  {len(PAGES)} pages, {sum(len(p.links) for p in parsed.values())} links, CSP, SRI and sitemap checked')
