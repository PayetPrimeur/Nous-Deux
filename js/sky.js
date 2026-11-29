// Ciel de nuit en fond : petits cœurs qui montent doucement et étoiles qui scintillent.

const HEART = new Path2D('M12 21s-6.7-4.3-9.3-8.1C.9 10.3 1.6 6.4 4.9 5.2c2.3-.8 4.6.2 5.9 2.1l1.2 1.6 1.2-1.6c1.3-1.9 3.6-2.9 5.9-2.1 3.3 1.2 4 5.1 2.2 7.7C18.7 16.7 12 21 12 21z');

export function startSky(canvas) {
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, h, dpr, hearts, stars, raf;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round((w * h) / 26000);
    hearts = Array.from({ length: count }, () => newHeart(true));
    stars = Array.from({ length: count * 3 }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.1 + .2,
      t: Math.random() * Math.PI * 2, s: .4 + Math.random() * 1.2,
    }));
  }

  function newHeart(anywhere) {
    return {
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 20,
      size: 5 + Math.random() * 11,
      speed: 6 + Math.random() * 12,          // pixels par seconde
      sway: 8 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
      alpha: .07 + Math.random() * .22,
      gold: Math.random() < .3,
    };
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, .05);
    last = now;
    ctx.clearRect(0, 0, w, h);

    for (const s of stars) {
      s.t += dt * s.s;
      ctx.globalAlpha = .15 + (Math.sin(s.t) + 1) * .2;
      ctx.fillStyle = '#F6E9EE';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < hearts.length; i++) {
      const p = hearts[i];
      p.y -= p.speed * dt;
      p.phase += dt * .6;
      if (p.y < -30) hearts[i] = newHeart(false);
      const x = p.x + Math.sin(p.phase) * p.sway;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(x, p.y);
      ctx.rotate(Math.sin(p.phase) * .25);
      ctx.scale(p.size / 24, p.size / 24);
      ctx.translate(-12, -12);
      ctx.fillStyle = p.gold ? '#E8C88E' : '#FF8FA8';
      ctx.fill(HEART);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (!reduce) raf = requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener('resize', () => { resize(); if (reduce) frame(performance.now()); });
  document.addEventListener('visibilitychange', () => {
    if (reduce) return;
    if (document.hidden) cancelAnimationFrame(raf);
    else { last = performance.now(); raf = requestAnimationFrame(frame); }
  });
  raf = requestAnimationFrame(frame);
}
