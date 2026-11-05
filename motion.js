/* ============================================================
   QuickDoc tools — landing motion and the mascot
   Scroll-reveal, parallax and pointer tilt for the landing page,
   plus Pip's idle behaviour. Everything is skipped when the
   visitor prefers reduced motion.
   ============================================================ */
'use strict';

var Motion = (() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let observer = null;
  let frame = 0;
  let parallax = [];
  let tipTimer = 0;
  let bound = false;
  let lastActive = Date.now();
  let mood = 'calm';
  let moodStep = 0;
  let eyeFrame = 0;
  let eyePoint = null;

  const isHome = () => document.body.dataset.view === 'home';

  function pets() {
    return Array.from(document.querySelectorAll('[data-pet]')).filter((pet) => pet.offsetParent !== null || pet.closest('#railPet'));
  }

  function sayTo(pet, text) {
    const say = pet.querySelector('.pet-say');
    if (say) say.textContent = text;
  }

  function setMood(next) {
    mood = next;
    pets().forEach((pet) => {
      pet.dataset.mood = next;
      pet.classList.toggle('is-sleepy', next === 'sleepy');
    });
  }

  function pickTip(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  /* Pip gets sleepy when the page is left alone and perks up on input.
     This is the tamagotchi bit: a small mood loop that never blocks work. */
  function idleTick() {
    if (document.hidden || reduced.matches) return;
    const idleFor = Date.now() - lastActive;
    let next;
    if (idleFor > 65000) next = 'sleepy';
    else if (idleFor > 25000) next = mood === 'sleepy' ? 'sleepy' : 'curious';
    else {
      const cycle = ['calm', 'curious', 'focused', 'happy', 'calm', 'focused'];
      moodStep = (moodStep + 1) % cycle.length;
      next = cycle[moodStep];
    }
    if (next !== mood) setMood(next);
    const list = PET_MOODS[next] || PET_MOODS.calm;
    const tip = pickTip(list);
    pets().forEach((pet) => sayTo(pet, tip));
  }

  function wake() {
    lastActive = Date.now();
    if (mood === 'sleepy') setMood('curious');
  }

  /* pupils drift toward the pointer without touching the blink/bob
     animations — the eyes live in their own translated group */
  function lookAt(x, y) {
    eyeFrame = 0;
    if (reduced.matches || !eyePoint) return;
    pets().forEach((pet) => {
      const r = pet.getBoundingClientRect();
      if (!r.width) return;
      const dx = x - (r.left + r.width / 2);
      const dy = y - (r.top + r.height * 0.44);
      const dist = Math.hypot(dx, dy) || 1;
      const max = Math.max(1.2, Math.min(2.8, r.width * 0.055));
      const reach = Math.min(1, dist / 220);
      pet.style.setProperty('--eye-x', ((dx / dist) * max * reach).toFixed(2) + 'px');
      pet.style.setProperty('--eye-y', ((dy / dist) * max * reach).toFixed(2) + 'px');
    });
  }

  function queueEyes(e) {
    eyePoint = { x: e.clientX, y: e.clientY };
    if (!eyeFrame) eyeFrame = requestAnimationFrame(() => { if (eyePoint) lookAt(eyePoint.x, eyePoint.y); });
  }

  function restEyes() {
    eyePoint = null;
    if (eyeFrame) { cancelAnimationFrame(eyeFrame); eyeFrame = 0; }
    pets().forEach((pet) => {
      pet.style.setProperty('--eye-x', '0px');
      pet.style.setProperty('--eye-y', '0px');
    });
  }

  function progress() {
    const bar = document.getElementById('scrollProgress');
    if (!bar) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const p = max > 8 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.setProperty('--p', p.toFixed(4));
    bar.classList.toggle('is-on', isHome() && p > 0.003 && p < 0.999);
  }

  function paint() {
    frame = 0;
    progress();
    if (!isHome()) return;
    const mid = window.innerHeight / 2;
    parallax.forEach((el) => {
      const speed = Number(el.dataset.parallax) || 0;
      const r = el.getBoundingClientRect();
      if (r.bottom < -300 || r.top > window.innerHeight + 300) return;
      const delta = (r.top + r.height / 2 - mid) * -speed;
      el.style.setProperty('--parallax-y', delta.toFixed(1) + 'px');
    });
  }

  function queue() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function revealAll() {
    document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('in'));
  }

  function watchReveals() {
    if (observer) observer.disconnect();
    const items = Array.from(document.querySelectorAll('[data-reveal]'));
    if (!items.length) return;
    if (reduced.matches || !('IntersectionObserver' in window)) { revealAll(); return; }
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    items.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.92) el.classList.add('in');
      else observer.observe(el);
    });
  }

  function bindTilt() {
    document.querySelectorAll('[data-tilt]').forEach((card) => {
      if (card.dataset.tiltBound) return;
      card.dataset.tiltBound = '1';
      card.addEventListener('pointermove', (e) => {
        if (reduced.matches) return;
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        card.style.setProperty('--tilt-y', (px * 7).toFixed(2) + 'deg');
        card.style.setProperty('--tilt-x', (py * -7).toFixed(2) + 'deg');
      });
      card.addEventListener('pointerleave', () => {
        card.style.removeProperty('--tilt-x');
        card.style.removeProperty('--tilt-y');
      });
    });
  }

  function sync(view) {
    if (!bound) {
      window.addEventListener('scroll', queue, { passive: true });
      window.addEventListener('resize', queue);
      ['pointerdown', 'keydown', 'input', 'touchstart'].forEach((ev) => {
        document.addEventListener(ev, wake, { passive: true });
      });
      document.addEventListener('visibilitychange', wake);
      document.addEventListener('pointermove', queueEyes, { passive: true });
      document.addEventListener('mouseleave', restEyes);
      window.addEventListener('blur', restEyes);
      reduced.addEventListener('change', () => { if (reduced.matches) restEyes(); });
      bound = true;
      tipTimer = window.setInterval(idleTick, 9000);
    }
    queue();
    if (view !== 'home') {
      if (observer) { observer.disconnect(); observer = null; }
      parallax = [];
      return;
    }
    watchReveals();
    parallax = Array.from(document.querySelectorAll('[data-parallax]'));
    bindTilt();
    queue();
  }

  function rotateTip() {
    idleTick();
  }

  /* click / tap the mascot */
  document.addEventListener('click', (e) => {
    const pet = e.target.closest && e.target.closest('[data-pet]');
    if (!pet) return;
    wake();
    pet.classList.remove('is-happy');
    void pet.offsetWidth;
    pet.classList.add('is-happy');
    setMood('happy');
    window.setTimeout(() => pet.classList.remove('is-happy'), 1600);
    sayTo(pet, pickTip((typeof PET_MOODS !== 'undefined' && PET_MOODS.happy) || PET_TIPS));
  });

  return {
    sync,
    progress,
    refresh: () => queue(),
    wake,
    reduced: () => reduced.matches,
  };
})();
