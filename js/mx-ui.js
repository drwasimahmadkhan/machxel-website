/* MachXel — shared UI, theme and scroll choreography (all pages)
   Requires (loaded before this file): GSAP, ScrollTrigger, Lenis. Degrades gracefully without them. */
(() => {
  'use strict';
  const html = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const hasGSAP = !!(window.gsap && window.ScrollTrigger);
  html.classList.add('js');
  if (reduce) html.classList.add('reduce');
  if (hasGSAP) gsap.registerPlugin(ScrollTrigger);

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const on = (el, ev, fn, opt) => el && el.addEventListener(ev, fn, opt);
  // Safe lookup for "#id" from the URL: never passes user-controlled text to querySelector
  const byHash = (hash) => {
    if (!hash || hash.length < 2) return null;
    try {
      return document.getElementById(decodeURIComponent(hash.slice(1)));
    } catch {
      return null;
    }
  };

  /* ---------- Year + PKT clock ---------- */
  const yearEl = $('#year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();
  const clockEl = $('#footerClock');
  const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });
  const tickClock = () => {
    if (clockEl) clockEl.textContent = fmt.format(new Date()) + ' PKT';
  };
  tickClock();
  setInterval(tickClock, 15000);

  /* ---------- Theme toggle ---------- */
  const themeBtn = $('#themeToggle');
  const metaTheme = $('meta[name="theme-color"]');
  const currentTheme = () => (html.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  const syncThemeUI = (t) => {
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', String(t === 'light'));
      themeBtn.setAttribute('aria-label', t === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
    }
    if (metaTheme) metaTheme.setAttribute('content', t === 'light' ? '#F4F2EE' : '#08080A');
  };
  const setTheme = (t, persist = true) => {
    const apply = () => {
      html.setAttribute('data-theme', t);
      syncThemeUI(t);
      window.dispatchEvent(new CustomEvent('themechange', { detail: t }));
    };
    if (persist) {
      try {
        localStorage.setItem('mx-theme', t);
      } catch {
        /* storage blocked: theme still applies for this visit */
      }
    }
    if (document.startViewTransition && !reduce) {
      document.startViewTransition(apply);
    } else if (!reduce) {
      html.classList.add('theme-anim');
      apply();
      setTimeout(() => html.classList.remove('theme-anim'), 700);
    } else apply();
  };
  syncThemeUI(currentTheme());
  on(themeBtn, 'click', () => setTheme(currentTheme() === 'light' ? 'dark' : 'light'));
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', (e) => {
    let saved = null;
    try {
      saved = localStorage.getItem('mx-theme');
    } catch {
      /* storage blocked */
    }
    if (!saved) setTheme(e.matches ? 'light' : 'dark', false);
  });

  /* ---------- Lenis smooth scroll ---------- */
  let lenis = null;
  if (window.Lenis && !reduce) {
    lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.5,
    });
    window.__lenis = lenis;
    if (hasGSAP) {
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((time) => lenis.raf(time * 1000));
      gsap.ticker.lagSmoothing(0);
    } else {
      const raf = (t) => {
        lenis.raf(t);
        requestAnimationFrame(raf);
      };
      requestAnimationFrame(raf);
    }
  }
  const getScroll = () => (lenis ? lenis.scroll : window.scrollY);
  const onScroll = (fn) =>
    lenis
      ? lenis.on('scroll', () => fn(lenis.scroll))
      : addEventListener('scroll', () => fn(scrollY), { passive: true });
  const smoothTo = (target, opts = {}) => {
    if (lenis) return lenis.scrollTo(target, { duration: 1.5, ...opts });
    const y = typeof target === 'number' ? target : target.getBoundingClientRect().top + scrollY + (opts.offset || 0);
    window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
  };

  /* ---------- Header ---------- */
  const header = $('#siteHeader');
  let lastY = 0,
    menuOpen = false;
  onScroll((y) => {
    if (!header) return;
    header.classList.toggle('is-scrolled', y > 40);
    if (!menuOpen) {
      if (y > lastY + 4 && y > 320) header.classList.add('hide');
      else if (y < lastY - 4) header.classList.remove('hide');
    }
    lastY = y;
  });

  /* ---------- Mobile menu ---------- */
  const menuBtn = $('#menuBtn'),
    menu = $('#mobileMenu');
  const setMenu = (open) => {
    if (!menu || !menuBtn) return;
    menuOpen = open;
    menu.classList.toggle('open', open);
    menuBtn.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (header) header.classList.remove('hide');
    if (lenis) open ? lenis.stop() : lenis.start();
    if (open && hasGSAP && !reduce) {
      gsap.fromTo(
        $$('a', menu),
        { yPercent: 60, opacity: 0 },
        { yPercent: 0, opacity: 1, duration: 0.9, ease: 'expo.out', stagger: 0.06, delay: 0.15 },
      );
    }
  };
  on(menuBtn, 'click', () => setMenu(!menuOpen));
  if (menu) $$('a', menu).forEach((a) => a.addEventListener('click', () => setMenu(false)));
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuOpen) setMenu(false);
  });

  /* ---------- In-page anchors via Lenis ---------- */
  // '/services', '/services.html' and '/services/' are the same page; '/', '/index' and '/index.html' are home
  const norm = (p) => p.replace(/\.html$/, '').replace(/\/index$/, '/').replace(/\/$/, '');
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a) return;
    const raw = a.getAttribute('href');
    if (raw === '#') {
      e.preventDefault();
      return;
    }
    if (!raw.includes('#')) return;
    const url = new URL(a.href, location.href);
    if (norm(url.pathname) !== norm(location.pathname) || !url.hash) return;
    const target = byHash(url.hash);
    if (!target) return;
    e.preventDefault();
    if (menuOpen) setMenu(false);
    smoothTo(target, { offset: -90 });
    history.pushState(null, '', url.hash);
  });
  on($('#toTop'), 'click', () => smoothTo(0, { duration: 1.8 }));
  // arriving from another page with a hash (e.g. services#cloud): land under the header
  if (byHash(location.hash)) {
    addEventListener('load', () =>
      setTimeout(() => {
        const t = byHash(location.hash);
        if (t) smoothTo(t, { offset: -90, immediate: true });
      }, 60),
    );
  }

  /* ---------- Hero slider (home) ---------- */
  const slides = $$('.hero-slide');
  let heroInView = true,
    hovering = false;
  let updatePause = () => {},
    restartHero = () => {},
    heroIntro = () => {};
  if (slides.length) {
    const dots = $$('.hero-dot'),
      panels = $$('.hero-vpanel');
    const photos = $$('.hero-photo'),
      thumbs = $$('.hero-thumb'),
      heroEl = $('.hero');
    const nowEl = $('#heroNow'),
      autoEl = $('#heroAuto'),
      progEl = $('#heroProgress');
    const DUR = 7;
    let cur = 0,
      progTween = null,
      fallbackTimer = null;
    const slideParts = (s) => ({
      lines: $$('.hero-title .line > span', s),
      rest: [$('.hero-pill', s), $('.hero-sub', s), $('.hero-cta-row', s), ...$$('.t-item', s)].filter(Boolean),
    });
    const animIn = (s, delay = 0) => {
      if (!hasGSAP || reduce) return;
      const { lines, rest } = slideParts(s);
      gsap.fromTo(
        lines,
        { yPercent: 115 },
        { yPercent: 0, duration: 1.25, ease: 'expo.out', stagger: 0.09, delay, overwrite: true },
      );
      gsap.fromTo(
        rest,
        { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: 1, ease: 'expo.out', stagger: 0.06, delay: delay + 0.18, overwrite: true },
      );
    };
    const animOut = (s, done) => {
      if (!hasGSAP || reduce) {
        done();
        return;
      }
      const { lines, rest } = slideParts(s);
      gsap.to(rest, { y: -10, opacity: 0, duration: 0.4, ease: 'power2.in', stagger: 0.02, overwrite: true });
      gsap.to(lines, {
        yPercent: -115,
        duration: 0.55,
        ease: 'power3.in',
        stagger: 0.05,
        overwrite: true,
        onComplete: done,
      });
    };
    updatePause = () => {
      const paused = reduce || hovering || !heroInView || document.hidden;
      if (autoEl) autoEl.classList.toggle('paused', paused);
      if (progTween) paused ? progTween.pause() : progTween.resume();
    };
    restartHero = () => {
      if (reduce) return;
      if (hasGSAP) {
        if (progTween) progTween.kill();
        progTween = gsap.fromTo(
          progEl,
          { scaleX: 0 },
          { scaleX: 1, duration: DUR, ease: 'none', onComplete: () => go(cur + 1) },
        );
        updatePause();
      } else {
        clearTimeout(fallbackTimer);
        fallbackTimer = setTimeout(() => go(cur + 1), DUR * 1000);
      }
    };
    function go(n) {
      n = (n + slides.length) % slides.length;
      if (n === cur) return;
      const prev = slides[cur],
        next = slides[n];
      cur = n;
      animOut(prev, () => {
        if (slides[cur] !== prev) prev.classList.remove('is-active');
      });
      next.classList.add('is-active');
      animIn(next, 0.38);
      dots.forEach((d, i) => {
        d.classList.toggle('is-active', i === n);
        d.setAttribute('aria-selected', String(i === n));
      });
      panels.forEach((p, i) => p.classList.toggle('is-on', i === n));
      photos.forEach((p, i) => p.classList.toggle('is-on', i === n));
      thumbs.forEach((p, i) => p.classList.toggle('is-on', i === n));
      if (heroEl && next.dataset.hue) heroEl.dataset.hue = next.dataset.hue;
      if (nowEl) nowEl.textContent = String(n + 1).padStart(2, '0');
      window.dispatchEvent(new CustomEvent('heroslide', { detail: n }));
      restartHero();
    }
    dots.forEach((d, i) => d.addEventListener('click', () => go(i)));
    on($('#heroPrev'), 'click', () => go(cur - 1));
    on($('#heroNext'), 'click', () => go(cur + 1));
    const heroGrid = $('.hero-grid');
    on(heroGrid, 'pointerenter', (e) => {
      if (e.pointerType === 'mouse') {
        hovering = true;
        updatePause();
      }
    });
    on(heroGrid, 'pointerleave', () => {
      hovering = false;
      updatePause();
    });
    document.addEventListener('visibilitychange', updatePause);
    heroIntro = () => animIn(slides[0], 0.25);
    // swipe left / right on touch screens
    let tx = 0,
      ty = 0;
    on(
      heroGrid,
      'touchstart',
      (e) => {
        tx = e.touches[0].clientX;
        ty = e.touches[0].clientY;
      },
      { passive: true },
    );
    on(
      heroGrid,
      'touchend',
      (e) => {
        const dx = e.changedTouches[0].clientX - tx,
          dy = e.changedTouches[0].clientY - ty;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) go(cur + (dx < 0 ? 1 : -1));
      },
      { passive: true },
    );
    // keyboard arrows when focus is inside the hero
    on($('.hero'), 'keydown', (e) => {
      if (e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowRight') go(cur + 1);
      if (e.key === 'ArrowLeft') go(cur - 1);
    });

    const steps = $$('.vc-step');
    let stepI = 0;
    if (!reduce && steps.length)
      setInterval(() => {
        if (cur !== 2) return;
        stepI = (stepI + 1) % steps.length;
        steps.forEach((s, i) => s.classList.toggle('is-on', i === stepI));
      }, 1300);
  }

  /* ---------- Services: stacked cards (home) ---------- */
  const rows = $$('.svc-row'),
    indexItems = $$('#svcIndex li'),
    stack = $('#svcStack');
  let measureStick = () => {};
  if (rows.length && stack) {
    rows.forEach((r, i) => r.style.setProperty('--i', i));
    let stickTops = [];
    measureStick = () => {
      stickTops = rows.map((r) => parseFloat(getComputedStyle(r).top) || 0);
    };
    let activeSvc = -1;
    const stackUpdate = () => {
      const vh = innerHeight;
      let covered = 0;
      for (let i = 0; i < rows.length - 1; i++) {
        const top = rows[i + 1].getBoundingClientRect().top;
        const p = clamp((vh - top) / Math.max(1, vh - stickTops[i + 1]), 0, 1);
        rows[i].style.setProperty('--cover', p.toFixed(3));
        if (p > 0.5) covered++;
      }
      if (covered !== activeSvc) {
        activeSvc = covered;
        indexItems.forEach((li, i) => li.classList.toggle('on', i === covered));
      }
    };
    measureStick();
    stackUpdate();
    onScroll(stackUpdate);
    addEventListener('resize', () => {
      measureStick();
      stackUpdate();
    });
    indexItems.forEach((li, i) =>
      li.addEventListener('click', () => {
        const stackTop = stack.getBoundingClientRect().top + getScroll();
        const gap = parseFloat(getComputedStyle(stack).rowGap) || 0;
        let natural = 0;
        for (let k = 0; k < i; k++) natural += rows[k].offsetHeight + gap;
        smoothTo(stackTop + natural - stickTops[i] + 2);
      }),
    );
  }

  /* ---------- Cursor spotlight on glass panels ---------- */
  if (fine)
    $$('.svc-row').forEach((r) =>
      r.addEventListener('pointermove', (e) => {
        const b = r.getBoundingClientRect();
        r.style.setProperty('--mx', e.clientX - b.left + 'px');
        r.style.setProperty('--my', e.clientY - b.top + 'px');
      }),
    );

  /* ---------- Marquee (velocity-reactive, home) ---------- */
  const track = $('#marqueeTrack');
  let mqTick = () => {};
  if (track) {
    let mqX = 0,
      mqDir = 1,
      mqHalf = 0,
      mqVisible = true;
    const measureMq = () => {
      mqHalf = track.firstElementChild.offsetWidth;
    };
    measureMq();
    addEventListener('resize', measureMq);
    new IntersectionObserver(([e]) => {
      mqVisible = e.isIntersecting;
    }).observe(track);
    mqTick = (dt) => {
      if (!mqVisible || reduce || !mqHalf) return;
      const v = lenis ? lenis.velocity : 0;
      if (v > 0.2) mqDir = 1;
      else if (v < -0.2) mqDir = -1;
      mqX -= (0.05 + Math.min(Math.abs(v) * 0.03, 0.9)) * dt * mqDir;
      if (mqX <= -mqHalf) mqX += mqHalf;
      if (mqX > 0) mqX -= mqHalf;
      track.style.transform = `translate3d(${mqX.toFixed(2)}px,0,0)`;
    };
    if (hasGSAP) gsap.ticker.add((t, dt) => mqTick(Math.min(dt, 50)));
    else {
      let last = performance.now();
      const loop = (now) => {
        mqTick(Math.min(now - last, 50));
        last = now;
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
  }

  /* ---------- 3D ring carousel (home + work): drag, swipe, trackpad, arrows, keys, autoplay ---------- */
  const ringStage = $('#ring');
  const railBar = $('#railBar');
  let ringApi = null;
  if (ringStage) {
    const ringEl = $('.ring', ringStage);
    const nowEl = $('#ringNow'),
      totalEl = $('#ringTotal');
    const btns = $$('.rail-btn');
    const pad2 = (n) => String(n).padStart(2, '0');
    let items = [],
      n = 0,
      step = 60,
      R = 500;
    let angle = 0,
      target = 0,
      dragging = false,
      inView = false,
      hover = false,
      lastUser = 0,
      front = -1;
    const layout = () => {
      items = $$('.case', ringEl).filter((c) => !c.hidden);
      n = items.length;
      step = 360 / Math.max(n, 1);
      const cw = items[0] ? items[0].offsetWidth : 300;
      const gap = innerWidth < 700 ? 16 : 34;
      R = Math.round((cw + gap) / (2 * Math.tan(Math.PI / Math.max(n, 3))));
      const ch = Math.max(300, ...items.map((c) => c.offsetHeight));
      ringStage.style.setProperty('--ch', ch + 'px');
      ringStage.style.setProperty('--ring-r', R + 'px');
      items.forEach((c, i) => {
        c.dataset.t = (i * step).toFixed(3);
      });
      if (totalEl) totalEl.textContent = pad2(n);
      target = Math.round(target / step) * step;
      angle = target;
      paint(true);
    };
    const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
    const paint = (force) => {
      ringEl.style.transform = `translateZ(${-R}px) rotateX(-7deg) rotateY(${-angle}deg)`;
      let best = 0,
        bestD = 999;
      items.forEach((c, i) => {
        const rel = wrapDeg(+c.dataset.t - angle);
        const f = Math.cos((rel * Math.PI) / 180);
        c.style.transform = `rotateY(${c.dataset.t}deg) translateZ(${R}px)`;
        c.style.opacity = (0.18 + 0.82 * Math.pow(Math.max(0, f), 1.6)).toFixed(3);
        if (Math.abs(rel) < bestD) {
          bestD = Math.abs(rel);
          best = i;
        }
      });
      if (best !== front || force) {
        front = best;
        items.forEach((c, i) => c.classList.toggle('is-front', i === front));
        if (nowEl) nowEl.textContent = pad2(front + 1);
        if (railBar) railBar.style.transform = `scaleX(${n ? (front + 1) / n : 0})`;
        const cat = items[front] && getComputedStyle(items[front]).getPropertyValue('--cat');
        if (cat) ringStage.style.setProperty('--hue', cat.trim());
      }
    };
    const goTo = (i) => {
      target = angle + wrapDeg(i * step - angle);
      lastUser = performance.now();
    };
    let lastT = performance.now();
    const tick = () => {
      const now = performance.now(),
        dt = Math.min(now - lastT, 1000);
      lastT = now;
      if (!dragging) {
        const d = target - angle;
        // time-based easing: same speed on 30, 60 or 120 Hz screens and on slow devices
        const k = reduce ? 1 : 1 - Math.pow(1 - 0.085, dt / 16.67);
        if (Math.abs(d) > 0.01) {
          angle += d * k;
          paint();
        }
      }
      // autoplay: gently advance while visible and idle
      if (
        !reduce &&
        inView &&
        !hover &&
        !dragging &&
        !document.hidden &&
        performance.now() - lastUser > 4200 &&
        Math.abs(target - angle) < 0.5
      ) {
        target += step;
        lastUser = performance.now();
      }
      requestAnimationFrame(tick);
    };
    new IntersectionObserver(
      ([e]) => {
        inView = e.isIntersecting;
      },
      { threshold: 0.35 },
    ).observe(ringStage);
    ringStage.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') hover = true;
    });
    ringStage.addEventListener('pointerleave', () => {
      hover = false;
    });
    btns.forEach((b) =>
      b.addEventListener('click', () => {
        target = Math.round(target / step) * step + +b.dataset.dir * step;
        lastUser = performance.now();
      }),
    );
    ringStage.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        target += step;
        lastUser = performance.now();
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        target -= step;
        lastUser = performance.now();
      }
    });
    // drag / swipe (vertical page scrolling still works on touch: touch-action: pan-y)
    let down = false,
      sx = 0,
      sa = 0,
      moved = false,
      vel = 0,
      lx = 0,
      lt = 0,
      pid = null;
    ringStage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      down = true;
      moved = false;
      sx = lx = e.clientX;
      sa = angle;
      lt = performance.now();
      vel = 0;
      pid = e.pointerId;
    });
    addEventListener('pointermove', (e) => {
      if (!down || e.pointerId !== pid) return;
      const dx = e.clientX - sx;
      if (!moved && Math.abs(dx) > 6) {
        moved = true;
        dragging = true;
        ringStage.classList.add('dragging');
        try {
          ringStage.setPointerCapture(pid);
        } catch {
          /* pointer already released */
        }
      }
      if (!moved) return;
      const now = performance.now();
      vel = (e.clientX - lx) / Math.max(1, now - lt);
      lx = e.clientX;
      lt = now;
      const degPerPx = (360 / (2 * Math.PI * Math.max(R, 200))) * 1.15;
      angle = sa - dx * degPerPx;
      target = angle;
      paint();
    });
    const release = () => {
      if (!down) return;
      down = false;
      if (moved) {
        const degPerPx = (360 / (2 * Math.PI * Math.max(R, 200))) * 1.15;
        target = Math.round((angle - vel * 220 * degPerPx) / step) * step;
        lastUser = performance.now();
        setTimeout(() => {
          dragging = false;
          ringStage.classList.remove('dragging');
        }, 0);
      }
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
    // click a side card to bring it to the front
    ringEl.addEventListener('click', (e) => {
      if (moved) {
        e.preventDefault();
        return;
      }
      const c = e.target.closest('.case');
      if (!c) return;
      const i = items.indexOf(c);
      if (i > -1 && i !== front) goTo(i);
    });
    // horizontal trackpad / shift+wheel spins the ring
    let wheelT = 0;
    ringStage.addEventListener(
      'wheel',
      (e) => {
        if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
        e.preventDefault();
        angle += e.deltaX * 0.12;
        target = angle;
        paint();
        lastUser = performance.now();
        clearTimeout(wheelT);
        wheelT = setTimeout(() => {
          target = Math.round(angle / step) * step;
        }, 140);
      },
      { passive: false },
    );
    addEventListener('resize', () => {
      clearTimeout(ringStage._rz);
      ringStage._rz = setTimeout(layout, 120);
    });
    addEventListener('load', layout);
    layout();
    requestAnimationFrame(tick);
    ringApi = {
      layout,
      reset: () => {
        target = angle = 0;
        layout();
      },
    };
  }

  /* ---------- Work filters ---------- */
  const filterWrap = $('#workFilters');
  if (filterWrap && ringStage) {
    filterWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-filter]');
      if (!btn || btn.classList.contains('is-active')) return;
      $$('button', filterWrap).forEach((b) => {
        b.classList.toggle('is-active', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
      const f = btn.getAttribute('data-filter');
      const cards = $$('.case', ringStage);
      const apply = () => {
        cards.forEach((c) => {
          c.hidden = !(f === 'all' || c.dataset.cat === f);
        });
        ringApi && ringApi.reset();
        if (hasGSAP && !reduce)
          gsap.fromTo('.ring', { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.9, ease: 'expo.out' });
      };
      if (hasGSAP && !reduce)
        gsap.to('.ring', { opacity: 0, scale: 0.92, duration: 0.35, ease: 'power2.in', onComplete: apply });
      else apply();
    });
  }

  /* ---------- Values dial (about) ---------- */
  const vStage = $('[data-values]');
  if (vStage) {
    const nodes = $$('.dial-node', vStage),
      cards = $$('.value', vStage);
    const dial = $('.dial', vStage),
      numEl = $('.dial-num', vStage),
      prog = $('.dial-prog', vStage);
    let k = 0,
      timer = null,
      vIn = false,
      vHover = false;
    const DUR = 5000;
    const setV = (i) => {
      k = (i + nodes.length) % nodes.length;
      vStage.dataset.k = k;
      nodes.forEach((b, j) => {
        b.classList.toggle('is-on', j === k);
        b.setAttribute('aria-pressed', String(j === k));
      });
      cards.forEach((c, j) => c.classList.toggle('is-on', j === k));
      if (dial) dial.style.setProperty('--turn', `${-k * 60}deg`);
      if (numEl) numEl.textContent = String(k + 1).padStart(2, '0');
      if (prog && !reduce) {
        prog.classList.remove('run');
        void prog.getBoundingClientRect();
        prog.classList.add('run');
      }
    };
    const loop = () => {
      clearTimeout(timer);
      if (!reduce && vIn && !vHover)
        timer = setTimeout(() => {
          setV(k + 1);
          loop();
        }, DUR);
    };
    nodes.forEach((b, j) =>
      b.addEventListener('click', () => {
        setV(j);
        loop();
      }),
    );
    vStage.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') {
        vHover = true;
        clearTimeout(timer);
        if (prog) prog.style.animationPlayState = 'paused';
      }
    });
    vStage.addEventListener('pointerleave', () => {
      vHover = false;
      if (prog) prog.style.animationPlayState = '';
      setV(k);
      loop();
    });
    new IntersectionObserver(
      ([e]) => {
        vIn = e.isIntersecting;
        if (vIn) {
          setV(k);
          loop();
        } else clearTimeout(timer);
      },
      { threshold: 0.3 },
    ).observe(vStage);
    setV(0);
  }

  /* ---------- Gauges (about) ---------- */
  $$('.gauges').forEach((g) =>
    new IntersectionObserver(
      ([e], o) => {
        if (e.isIntersecting) {
          g.classList.add('is-drawn');
          o.disconnect();
        }
      },
      { threshold: 0.4 },
    ).observe(g),
  );

  /* ---------- Rotating dotted globe (contact) ---------- */
  const globeCanvas = $('canvas.globe');
  if (globeCanvas) {
    const g = globeCanvas.getContext('2d');
    const small = innerWidth < 700;
    const N = small ? 650 : 1100;
    const pts = [];
    for (let i = 0; i < N; i++) {
      // Fibonacci sphere
      const y = 1 - (i / (N - 1)) * 2,
        r = Math.sqrt(1 - y * y),
        th = i * 2.399963;
      pts.push([Math.cos(th) * r, y, Math.sin(th) * r]);
    }
    const ll = (lat, lon) => {
      const a = (lat * Math.PI) / 180,
        b = (lon * Math.PI) / 180;
      return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
    };
    // HQ (Virginia) + the markets named on the page
    const CITIES = [
      [38.6, -77.3],
      [51.5, -0.1],
      [25.2, 55.3],
      [52.5, 13.4],
      [43.7, -79.4],
      [-33.9, 151.2],
      [1.35, 103.8],
    ].map((c) => ll(c[0], c[1]));
    let cols = [],
      text = '#fff';
    const readCols = () => {
      const cs = getComputedStyle(html);
      cols = ['--c-rose', '--c-cyan', '--c-amber', '--c-teal', '--c-violet', '--c-coral', '--c-rose'].map((v) =>
        cs.getPropertyValue(v).trim(),
      );
      text = cs.getPropertyValue('--text').trim();
    };
    readCols();
    addEventListener('themechange', () => setTimeout(readCols, 50));
    let W = 0,
      H = 0,
      dpr = 1,
      rot = 0,
      gIn = false;
    const size = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = globeCanvas.clientWidth;
      H = globeCanvas.clientHeight;
      globeCanvas.width = W * dpr;
      globeCanvas.height = H * dpr;
    };
    size();
    addEventListener('resize', size);
    new IntersectionObserver(([e]) => {
      gIn = e.isIntersecting;
    }).observe(globeCanvas);
    const tiltX = 0.38,
      ct = Math.cos(tiltX),
      st = Math.sin(tiltX);
    const proj = (p, cr, sr) => {
      const x = p[0] * cr + p[2] * sr,
        z0 = -p[0] * sr + p[2] * cr; // rotate Y
      const y = p[1] * ct - z0 * st,
        z = p[1] * st + z0 * ct; // tilt X
      return [x, y, z];
    };
    const slerp = (a, b, t) => {
      const d = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])),
        s = Math.sin(d) || 1;
      const k1 = Math.sin((1 - t) * d) / s,
        k2 = Math.sin(t * d) / s;
      return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
    };
    let t0 = performance.now();
    const draw = (now) => {
      requestAnimationFrame(draw);
      if (!gIn || !W) return;
      const dt = Math.min(50, now - t0);
      t0 = now;
      if (!reduce) rot += dt * 0.00012;
      const cr = Math.cos(rot),
        sr = Math.sin(rot),
        Rg = Math.min(W, H) * 0.42,
        cx = W / 2,
        cy = H / 2;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      // atmosphere
      const halo = g.createRadialGradient(cx, cy, Rg * 0.7, cx, cy, Rg * 1.25);
      halo.addColorStop(0, 'transparent');
      halo.addColorStop(0.6, cols[1] + '22');
      halo.addColorStop(1, 'transparent');
      g.fillStyle = halo;
      g.beginPath();
      g.arc(cx, cy, Rg * 1.25, 0, 7);
      g.fill();
      // dots
      g.fillStyle = text;
      for (const p of pts) {
        const [x, y, z] = proj(p, cr, sr);
        if (z < -0.15) continue;
        g.globalAlpha = 0.14 + 0.7 * Math.max(0, z);
        const ds = 1.4 + 1.4 * Math.max(0, z);
        g.fillRect(cx + x * Rg - ds / 2, cy - y * Rg - ds / 2, ds, ds);
      }
      // arcs from HQ to each market
      const hq = CITIES[0];
      for (let c = 1; c < CITIES.length; c++) {
        g.strokeStyle = cols[c];
        g.lineWidth = 2.2;
        g.globalAlpha = 1;
        g.beginPath();
        let started = false;
        const phase = (now / 2600 + c * 0.17) % 1;
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          if (t > phase + 0.02 && phase < 0.98) break;
          const p = slerp(hq, CITIES[c], t),
            lift = 1 + 0.22 * Math.sin(Math.PI * t);
          const [x, y, z] = proj([p[0] * lift, p[1] * lift, p[2] * lift], cr, sr);
          if (z < 0) {
            started = false;
            continue;
          }
          const X = cx + x * Rg,
            Y = cy - y * Rg;
          started ? g.lineTo(X, Y) : (g.moveTo(X, Y), (started = true));
        }
        g.stroke();
      }
      // pulsing city markers
      CITIES.forEach((p, i) => {
        const [x, y, z] = proj(p, cr, sr);
        if (z < 0) return;
        const X = cx + x * Rg,
          Y = cy - y * Rg,
          pulse = (now / 1400 + i * 0.3) % 1;
        g.globalAlpha = 1 - pulse;
        g.strokeStyle = cols[i];
        g.lineWidth = 2;
        g.beginPath();
        g.arc(X, Y, 4 + pulse * 16, 0, 7);
        g.stroke();
        g.globalAlpha = 1;
        g.fillStyle = cols[i];
        g.beginPath();
        g.arc(X, Y, i ? 4 : 6, 0, 7);
        g.fill();
      });
      g.globalAlpha = 1;
    };
    requestAnimationFrame(draw);
  }

  /* ---------- Contact form ---------- */
  const form = $('#contactForm');
  if (form) {
    const msg = $('#formMsg');
    const say = (text, ok) => {
      if (!msg) return;
      msg.textContent = text;
      msg.className = 'form-msg ' + (ok ? 'ok' : 'bad');
    };
    const q = new URLSearchParams(location.search);
    if (q.get('sent') === '1')
      say('Thank you! Your message has been sent. We will reply within one business day.', true);
    else if (q.get('error')) {
      // only show our own wording: never echo text taken from the URL
      const ERR = {
        validation: 'Please check the highlighted fields and try again.',
        rate: 'You are sending messages too quickly. Please wait a few minutes and try again.',
        send: 'Sorry, we could not send your message right now. Please email us directly at info@machxel.com.',
      };
      say(ERR[q.get('error')] || ERR.send, false);
    }

    const check = (el) => {
      const v = el.value.trim();
      const bad =
        el.name === 'email'
          ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
          : el.name === 'message'
            ? v.length < 10
            : v.length < 2;
      el.closest('.field').classList.toggle('has-error', bad);
      return !bad;
    };
    $$('input[required], textarea[required]', form).forEach((el) => {
      el.addEventListener('blur', () => {
        if (el.value) check(el);
      });
      el.addEventListener('input', () => {
        if (el.closest('.field').classList.contains('has-error')) check(el);
      });
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fields = $$('input[required], textarea[required]', form);
      const ok = fields.map(check).every(Boolean);
      if (!ok) {
        say('Please check the highlighted fields and try again.', false);
        const first = $('.has-error input, .has-error textarea', form);
        if (first) first.focus();
        return;
      }
      const btn = $('.form-submit', form);
      form.classList.add('is-sending');
      if (btn) btn.disabled = true;
      say('Sending…', true);
      fetch(form.getAttribute('action') || 'php/contact.php', {
        method: 'POST',
        body: new FormData(form),
        headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
      })
        .then((res) => {
          const ct = res.headers.get('content-type') || '';
          return ct.includes('application/json')
            ? res.json()
            : res
                .text()
                .then(() => ({
                  success: res.ok,
                  message: res.ok
                    ? 'Thank you! Your message has been sent.'
                    : 'Sorry, we could not send your message right now.',
                }));
        })
        .then((data) => {
          if (data.success) {
            say(data.message, true);
            form.reset();
            const card = form.closest('.contact-form-card');
            if (card) {
              card.classList.remove('is-sent');
              void card.offsetWidth;
              card.classList.add('is-sent');
            }
          } else {
            say(data.message || 'Please check the highlighted fields and try again.', false);
            if (data.code === 'validation')
              (data.fields || []).forEach((n) => {
                const el = form.querySelector(`[name="${n}"]`);
                if (el) el.closest('.field').classList.add('has-error');
              });
          }
        })
        .catch(() => say('Something went wrong. Please email us directly at info@machxel.com.', false))
        .finally(() => {
          form.classList.remove('is-sending');
          if (btn) btn.disabled = false;
        });
    });
  }

  /* ---------- Background illustrations ---------- */
  const SHAPES = {
    blob: '',
    ring: '',
    donut: '',
    arc: '',
    pill: '',
    dots: '',
    half: '',
    squiggle:
      '<svg viewBox="0 0 120 40" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M4 20c10-14 20-14 28 0s18 14 28 0 18-14 28 0 18 14 28 0"/></svg>',
    star: '<svg viewBox="0 0 40 40" fill="currentColor"><path d="M20 0c1.6 10.4 9.6 18.4 20 20-10.4 1.6-18.4 9.6-20 20-1.6-10.4-9.6-18.4-20-20C10.4 18.4 18.4 10.4 20 0z"/></svg>',
    plus: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><path d="M20 6v28M6 20h28"/></svg>',
    tri: '<svg viewBox="0 0 40 36" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"><path d="M20 3l17 30H3z"/></svg>',
    zig: '<svg viewBox="0 0 80 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 20l12-16 12 16 12-16 12 16 12-16 12 16"/></svg>',
  };
  const SIZES = {
    blob: [180, 320],
    ring: [70, 150],
    donut: [60, 120],
    arc: [90, 170],
    pill: [90, 150],
    dots: [120, 200],
    half: [50, 90],
    squiggle: [90, 140],
    star: [22, 42],
    plus: [20, 34],
    tri: [30, 52],
    zig: [70, 110],
  };
  const COLS = [
    ['--hue', '--hue2'],
    ['--hue2', '--hue'],
    ['--c-amber', '--c-rose'],
    ['--c-teal', '--c-cyan'],
    ['--c-violet', '--c-rose'],
    ['--c-cyan', '--c-teal'],
    ['--c-coral', '--c-amber'],
  ];
  const ORDER = ['blob', 'ring', 'star', 'dots', 'squiggle', 'plus', 'donut', 'arc', 'tri', 'zig', 'pill', 'half'];
  const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  $$('main > section').forEach((sec, si) => {
    const r = rng(si * 977 + 131);
    const layer = document.createElement('div');
    layer.className = 'deco-layer';
    layer.setAttribute('aria-hidden', 'true');
    const isHero = sec.classList.contains('hero');
    const dense = !!document.querySelector('.hero'); // the home page gets a richer scatter
    const count = isHero ? (dense ? 8 : 5) : dense ? 11 : 7;
    for (let k = 0; k < count; k++) {
      let type = ORDER[(si * 5 + k * 3) % ORDER.length];
      if (k === 0) type = 'blob'; // every section gets one soft colour blob
      const [a, b] = SIZES[type];
      const sz = Math.round(a + r() * (b - a));
      const sideLeft = k % 2 === 0;
      const smallType = ['star', 'plus', 'tri', 'half'].includes(type);
      const x = smallType && k > 2 ? 22 + r() * 56 : sideLeft ? (isHero ? -8 + r() * 6 : -4 + r() * 9) : 95 + r() * 9;
      const y = 6 + r() * 88;
      const [c1, c2] = COLS[(si + k) % COLS.length];
      const d = document.createElement('div');
      d.className = `deco deco--${type}`;
      d.style.cssText = `left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--s:${sz}px;--col:var(${c1});--col2:var(${c2});--rot:${Math.round(r() * 360)}deg;--dur:${(7 + r() * 9).toFixed(1)}s`;
      d.dataset.speed = ((r() - 0.5) * (type === 'blob' ? 0.35 : 0.7)).toFixed(2);
      d.innerHTML = `<div class="deco-i" style="animation-delay:${(-r() * 8).toFixed(1)}s">${SHAPES[type] || ''}</div>`;
      layer.appendChild(d);
    }
    sec.prepend(layer);
  });

  /* ---------- Counters (about) ---------- */
  const counters = $$('.counter');
  const runCounter = (c) => {
    const target = parseInt(c.dataset.target, 10) || 0;
    if (!hasGSAP || reduce) {
      c.textContent = target;
      return;
    }
    const start = target > 1000 ? target - 40 : 0; // years tick up from a nearby value
    const o = { v: start };
    gsap.to(o, {
      v: target,
      duration: 2,
      ease: 'expo.out',
      onUpdate: () => {
        c.textContent = Math.round(o.v);
      },
    });
  };

  if (!hasGSAP) {
    html.classList.add('no-gsap');
    counters.forEach(runCounter);
    return;
  }

  /* =================== GSAP choreography =================== */
  gsap.to('#progressBar', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });

  if (!reduce) {
    gsap.from('.header-inner', { y: -30, opacity: 0, duration: 1.3, ease: 'expo.out', delay: 0.1 });
    if (slides.length) {
      gsap.from(['.hero-topbar', '.hero-meta', '.hero-progress'], {
        opacity: 0,
        y: 12,
        duration: 1.2,
        ease: 'expo.out',
        stagger: 0.08,
        delay: 0.5,
      });
      gsap.from('#heroVisual', { opacity: 0, y: 40, rotateX: 12, duration: 1.6, ease: 'expo.out', delay: 0.8 });
      gsap.from('.hero-photos', {
        clipPath: 'inset(100% 0% 0% 0% round 34px)',
        duration: 1.6,
        ease: 'expo.inOut',
        delay: 0.2,
      });
      gsap.from('.hero-thumbs', { scale: 0.4, opacity: 0, rotate: -20, duration: 1.4, ease: 'expo.out', delay: 0.9 });
      heroIntro();
    }
  }
  if (slides.length) {
    restartHero();
    ScrollTrigger.create({
      trigger: '.hero',
      start: 'top top',
      end: 'bottom 20%',
      onToggle: (s) => {
        heroInView = s.isActive;
        updatePause();
      },
    });
    if (!reduce) {
      gsap.to('.hero-slides', {
        yPercent: -18,
        opacity: 0.15,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 1.2 },
      });
      gsap.to('#heroVisual', {
        yPercent: -40,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 1.2 },
      });
      gsap.to('.hero-photos', {
        yPercent: -10,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 1.2 },
      });
      gsap.to('.hero-thumbs', {
        yPercent: -45,
        rotate: 14,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 1.2 },
      });
    }
  }
  // inner-page hero drifts away on scroll
  if (!reduce && $('.page-hero')) {
    gsap.to('.page-hero .container', {
      yPercent: -14,
      opacity: 0.2,
      ease: 'none',
      scrollTrigger: { trigger: '.page-hero', start: 'top top', end: 'bottom top', scrub: 1.2 },
    });
  }

  // Split-word masked heading reveals
  const splitWords = (el) => {
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) {
              frag.appendChild(document.createTextNode(' '));
              return;
            }
            const w = document.createElement('span');
            w.className = 'w';
            const i = document.createElement('span');
            i.className = 'wi';
            i.textContent = part;
            w.appendChild(i);
            frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(el);
  };
  $$('[data-split]').forEach((el) => {
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    splitWords(el);
    $$('.w', el).forEach((w) => w.setAttribute('aria-hidden', 'true'));
    if (reduce) return;
    gsap.from($$('.wi', el), {
      yPercent: 118,
      rotate: 3,
      duration: 1.25,
      ease: 'expo.out',
      stagger: 0.05,
      delay: el.closest('.page-hero') ? 0.25 : 0,
      scrollTrigger: { trigger: el, start: 'top 90%', once: true },
    });
  });

  // Generic staggered reveals
  if (!reduce) {
    gsap.set('.reveal', { opacity: 0, y: 44 });
    ScrollTrigger.batch('.reveal', {
      start: 'top 90%',
      once: true,
      onEnter: (b) =>
        gsap.to(b, { opacity: 1, y: 0, duration: 1.2, ease: 'expo.out', stagger: 0.1, overwrite: 'auto' }),
    });
  }

  // Counters fire when visible
  counters.forEach((c) =>
    new IntersectionObserver(
      ([e], o) => {
        if (e.isIntersecting) {
          runCounter(c);
          o.disconnect();
        }
      },
      { threshold: 0.3 },
    ).observe(c),
  );

  // Drawing rules (process steps, values)
  $$('.step-row').forEach((r) => {
    gsap.fromTo(
      r,
      { '--p': 0 },
      { '--p': 1, ease: 'none', scrollTrigger: { trigger: r, start: 'top 90%', end: 'top 50%', scrub: 1 } },
    );
  });

  // Depth parallax for illustrations and collage pieces
  if (!reduce)
    $$('[data-speed]').forEach((el) => {
      if (innerWidth < 900 && el.classList.contains('polaroid')) return; // keep the collage still on small screens
      const sp = parseFloat(el.dataset.speed) || 0;
      const host = el.closest('section') || el;
      gsap.fromTo(
        el,
        { y: -sp * 260 },
        {
          y: sp * 260,
          ease: 'none',
          scrollTrigger: { trigger: host, start: 'top bottom', end: 'bottom top', scrub: 1 },
        },
      );
    });

  // Image parallax inside masked frames
  if (!reduce)
    $$('[data-parallax] img').forEach((img) => {
      gsap.fromTo(
        img,
        { yPercent: -7 },
        {
          yPercent: 7,
          ease: 'none',
          scrollTrigger: {
            trigger: img.closest('[data-parallax]'),
            start: 'top bottom',
            end: 'bottom top',
            scrub: 1.2,
          },
        },
      );
    });

  /* ---------- 3D tilt + glare ---------- */
  const tilt = (el, max = 8) => {
    if (!fine || reduce || !el) return;
    gsap.set(el, { transformPerspective: 1100 });
    const rx = gsap.quickTo(el, 'rotationX', { duration: 0.7, ease: 'power3' });
    const ry = gsap.quickTo(el, 'rotationY', { duration: 0.7, ease: 'power3' });
    el.addEventListener('pointerenter', () => el.classList.add('is-hover'));
    el.addEventListener('pointermove', (e) => {
      const b = el.getBoundingClientRect();
      const px = (e.clientX - b.left) / b.width,
        py = (e.clientY - b.top) / b.height;
      ry((px - 0.5) * max);
      rx(-(py - 0.5) * max);
      el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
    });
    el.addEventListener('pointerleave', () => {
      rx(0);
      ry(0);
      el.classList.remove('is-hover');
    });
  };
  $$('.t-card, .team-card, .plan').forEach((c) => tilt(c, 7));
  $$('.cta-band').forEach((c) => tilt(c, 4));
  tilt($('#heroVisual'), 10);

  /* ---------- Magnetic buttons ---------- */
  if (fine && !reduce)
    $$('.magnetic, .go').forEach((el) => {
      const x = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'power3' });
      const y = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'power3' });
      el.addEventListener('pointermove', (e) => {
        const b = el.getBoundingClientRect();
        x((e.clientX - (b.left + b.width / 2)) * 0.28);
        y((e.clientY - (b.top + b.height / 2)) * 0.35);
      });
      el.addEventListener('pointerleave', () => {
        x(0);
        y(0);
      });
    });

  /* ---------- Refresh after fonts / images settle ---------- */
  const refresh = () => {
    measureStick();
    ScrollTrigger.refresh();
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
  addEventListener('load', refresh);
})();
