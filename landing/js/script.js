/* AgriMitra landing page interactions (vanilla JavaScript) */
(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = window.matchMedia('(min-width: 960px)');

  const root = document.documentElement;
  const navbar = $('#navbar');
  const hamburger = $('#hamburger');
  const menu = $('#nav-menu');
  const toTop = $('#to-top');
  const heroBg = $('#hero-bg');
  const navLinks = $$('.nav-links a');

  /* ---------- Mobile navigation drawer ---------- */
  const setMenu = (open) => {
    root.classList.toggle('menu-open', open);
    hamburger.setAttribute('aria-expanded', String(open));
    hamburger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    // Keep keyboard and screen-reader focus inside the open drawer
    $('#main').inert = open;
    $('#contact').inert = open;
  };
  const menuIsOpen = () => root.classList.contains('menu-open');

  hamburger.addEventListener('click', () => setMenu(!menuIsOpen()));
  $('#backdrop').addEventListener('click', () => setMenu(false));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuIsOpen()) { setMenu(false); hamburger.focus(); }
  });
  desktop.addEventListener('change', () => setMenu(false));

  /* ---------- Scroll effects: navbar, back-to-top, parallax, active link ---------- */
  const sections = navLinks.map((link) => $(link.getAttribute('href')));
  let ticking = false;

  const onScroll = () => {
    const y = window.scrollY;
    navbar.classList.toggle('scrolled', y > 30);
    toTop.classList.toggle('show', y > 600);

    if (!reducedMotion.matches && y < window.innerHeight) {
      heroBg.style.transform = `translate3d(0, ${Math.min(y * 0.12, window.innerHeight * 0.05)}px, 0)`;
    }

    const atBottom = y + window.innerHeight >= root.scrollHeight - 4;
    let current = 0;
    sections.forEach((section, i) => {
      if (section.getBoundingClientRect().top <= window.innerHeight * 0.35) current = i;
    });
    if (atBottom) current = sections.length - 1;
    navLinks.forEach((link, i) => link.classList.toggle('active', i === current));
    ticking = false;
  };

  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  onScroll();

  toTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  });

  /* ---------- Scroll reveal and timeline drawing ---------- */
  const targets = $$('.reveal, #timeline');
  const show = (el) => el.classList.add(el.id === 'timeline' ? 'drawn' : 'visible');

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        show(entry.target);
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12 });
    targets.forEach((el) => observer.observe(el));
  } else {
    targets.forEach(show);
  }

  /* ---------- Floating leaves and glowing particles ---------- */
  const scatter = (container, className, count) => {
    for (let i = 0; i < count; i += 1) {
      const el = document.createElement('span');
      el.className = className;
      el.style.left = `${Math.random() * 100}%`;
      if (className === 'particle') el.style.top = `${30 + Math.random() * 65}%`;
      el.style.setProperty('--s', `${10 + Math.random() * 12}px`);
      el.style.setProperty('--t', `${className === 'leaf' ? 11 + Math.random() * 9 : 4 + Math.random() * 4}s`);
      el.style.setProperty('--delay', `${-Math.random() * 12}s`);
      container.appendChild(el);
    }
  };

  if (!reducedMotion.matches) {
    const small = window.matchMedia('(max-width: 699px)').matches;
    scatter($('#hero-fx'), 'leaf', small ? 4 : 10);
    scatter($('#hero-fx'), 'particle', small ? 8 : 22);
    scatter($('#cta-fx'), 'leaf', small ? 4 : 9);

    // Pause decorative animation while it is off screen
    if ('IntersectionObserver' in window) {
      const pauser = new IntersectionObserver((entries) => {
        entries.forEach((e) => e.target.classList.toggle('paused', !e.isIntersecting));
      });
      $$('.fx').forEach((fx) => pauser.observe(fx));
    }
  }

  $('#year').textContent = new Date().getFullYear();
})();
