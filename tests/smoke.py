#!/usr/bin/env python3
"""Browser smoke test for the MachXel site (Playwright + Chromium).

Usage:  python3 tests/smoke.py http://localhost:8088
The site must be served by Apache with the repo's .htaccess (clean URLs, 404 page, PHP).

Optional env:
  MX_CHROME     path to a Chrome/Chromium binary (default: Playwright's Chromium)
  MX_LOCAL_CDN  folder with node_modules/{gsap,lenis,three}, to serve the CDN files offline
"""
import asyncio
import os
import re
import sys
from pathlib import Path

from playwright.async_api import async_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8088').rstrip('/')
PAGES = ['/', '/product', '/services', '/industries', '/faq', '/erp-integration', '/ai-cctv-site-monitoring', '/cv-screening',
         '/white-label-ai', '/work', '/about', '/careers', '/contact']
PHONE_WIDTHS = [360, 414]  # extra widths from the change pack: only checked for sideways scrolling
LOCAL_CDN = os.environ.get('MX_LOCAL_CDN')
failures = []


def check(ok, msg):
    print(('PASS  ' if ok else 'FAIL  ') + msg)
    if not ok:
        failures.append(msg)


async def route(r):
    url = r.request.url
    if 'fonts.googleapis.com' in url or 'fonts.gstatic.com' in url:
        return await r.abort() if LOCAL_CDN else await r.continue_()
    m = re.match(r'https://cdn\.jsdelivr\.net/npm/(gsap|lenis|three)@[^/]+/(.*)', url)
    if LOCAL_CDN and m:
        f = Path(LOCAL_CDN) / 'node_modules' / m.group(1) / m.group(2)
        return await r.fulfill(path=str(f), content_type='application/javascript',
                               headers={'Access-Control-Allow-Origin': '*'})
    return await r.continue_()


async def main():
    async with async_playwright() as p:
        kw = {'args': ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']}
        if os.environ.get('MX_CHROME'):
            kw['executable_path'] = os.environ['MX_CHROME']
        browser = await p.chromium.launch(**kw)

        for width, height, mobile in [(1440, 900, False), (390, 844, True)]:
            for theme in ['light', 'dark']:
                ctx = await browser.new_context(viewport={'width': width, 'height': height},
                                                is_mobile=mobile, has_touch=mobile)
                await ctx.add_init_script(f"localStorage.setItem('mx-theme','{theme}')")
                page = await ctx.new_page()
                await page.route('**/*', route)
                errs = []
                page.on('pageerror', lambda e: errs.append(str(e)))
                page.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
                for path in PAGES:
                    errs.clear()
                    resp = await page.goto(BASE + path, wait_until='load')
                    await page.wait_for_timeout(1200)
                    st = await page.evaluate("""() => ({
                        theme: document.documentElement.dataset.theme,
                        libs: !!(window.gsap && window.ScrollTrigger && window.__lenis),
                        overflow: document.documentElement.scrollWidth - innerWidth,
                        active: (document.querySelector('.nav a.is-active') || {}).textContent || ''})""")
                    tag = f'{width}px {theme:5} {path:9}'
                    check(resp.status == 200, f'{tag} loads (HTTP {resp.status})')
                    check(st['libs'], f'{tag} animation libraries running')
                    check(st['theme'] == theme, f'{tag} theme is {theme}')
                    check(st['overflow'] <= 1, f'{tag} no sideways scrolling ({st["overflow"]}px)')
                    check(not errs, f'{tag} no JavaScript errors {errs[:2] if errs else ""}')
                await ctx.close()

        # narrow phones: no page may scroll sideways
        for width in PHONE_WIDTHS:
            ctx = await browser.new_context(viewport={'width': width, 'height': 780}, is_mobile=True, has_touch=True)
            page = await ctx.new_page()
            await page.route('**/*', route)
            for path in PAGES:
                await page.goto(BASE + path, wait_until='load')
                await page.wait_for_timeout(600)
                over = await page.evaluate('document.documentElement.scrollWidth - innerWidth')
                check(over <= 1, f'{width}px {path:9} no sideways scrolling ({over}px)')
            await ctx.close()

        ctx = await browser.new_context(viewport={'width': 1440, 'height': 900})
        page = await ctx.new_page()
        await page.route('**/*', route)

        # every service page and industry anchor linked from the site exists
        await page.goto(BASE + '/industries', wait_until='networkidle')
        await page.evaluate('document.fonts.ready')  # web fonts change line breaks, so wait like a visitor would
        await page.wait_for_timeout(800)
        ids = await page.eval_on_selector_all('.industry', 'e => e.map(x => x.id)')
        check(len(ids) == 20, f'industries page has 20 sectors ({len(ids)})')
        await page.click('.chips a[href="#construction"]')
        await page.wait_for_timeout(2500)
        top = await page.evaluate("document.getElementById('construction').getBoundingClientRect().top")
        check(0 <= top < 300, f'jump menu scrolls to the sector ({int(top)}px from top)')

        # FAQ opens and closes with the keyboard
        await page.goto(BASE + '/faq')
        await page.wait_for_timeout(800)
        await page.focus('.faq-item summary')
        await page.keyboard.press('Enter')
        check(await page.evaluate("document.querySelector('.faq-item').open"), 'FAQ answer opens with the keyboard')
        await page.keyboard.press('Enter')
        check(not await page.evaluate("document.querySelector('.faq-item').open"), 'FAQ answer closes with the keyboard')

        # footer clock shows the real Pakistan time
        clock = await page.text_content('[data-clock]')
        check(bool(re.match(r'^\d\d:\d\d PKT$', clock)), f'footer clock shows the time ({clock})')

        # clean URLs + redirects + 404
        for old, new in [('/services.html', '/services'), ('/index.html', '/'), ('/contact.html?sent=1', '/contact?sent=1')]:
            await page.goto(BASE + old)
            check(page.url == BASE + new, f'{old} redirects to {new} (got {page.url.replace(BASE, "")})')
        resp = await page.goto(BASE + '/no/such/page')
        check(resp.status == 404 and 'Error 404' in await page.content(), 'missing page shows the 404 page with status 404')
        hrefs = await page.eval_on_selector_all('a[href]', 'as => as.map(a => a.getAttribute("href"))')
        check(not [h for h in hrefs if '.html' in h], '404 page links use clean URLs')

        # home: slider bar sits below the hero image, arrows work
        await page.goto(BASE + '/')
        await page.wait_for_timeout(1500)
        pos = await page.evaluate("""() => {
            const bar = document.querySelector('.hero-topbar').getBoundingClientRect();
            const art = document.querySelector('.hero-art').getBoundingClientRect();
            return {bar: bar.top, art: art.bottom}; }""")
        check(pos['bar'] >= pos['art'] - 1, f'hero slider bar is below the hero image ({pos})')
        before = await page.text_content('#heroNow')
        await page.click('#heroNext')
        await page.wait_for_timeout(1500)
        check(await page.text_content('#heroNow') != before, 'hero next arrow changes the slide')

        # navigation by clean link keeps the active menu item right (fresh load: header visible at the top)
        await page.goto(BASE + '/')
        await page.wait_for_timeout(1000)
        await page.click('.nav a[href="services"]')
        await page.wait_for_load_state('load')
        check(page.url == BASE + '/services', f'menu link opens /services (got {page.url})')
        active = await page.text_content('.nav a.is-active')
        check(active.strip() == 'Services', 'Services is highlighted in the menu')

        # contact form: empty submit is blocked and fields are flagged (does not send email)
        await page.goto(BASE + '/contact')
        await page.wait_for_timeout(800)
        await page.click('form button[type="submit"]')
        await page.wait_for_timeout(500)
        flagged = await page.eval_on_selector_all('form :invalid, form .is-invalid, form [aria-invalid="true"]', 'e => e.length')
        check(flagged >= 3, f'empty contact form is blocked ({flagged} fields flagged)')

        # mobile menu
        mctx = await browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        mp = await mctx.new_page()
        await mp.route('**/*', route)
        await mp.goto(BASE + '/')
        await mp.wait_for_timeout(1000)
        await mp.click('#menuBtn')
        await mp.wait_for_timeout(600)
        check(await mp.get_attribute('#menuBtn', 'aria-expanded') == 'true', 'mobile menu opens')
        await browser.close()

    print(f'\n{"FAILED: " + str(len(failures)) if failures else "ALL PASSED"}')
    sys.exit(1 if failures else 0)


asyncio.run(main())
