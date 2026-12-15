// Smooth scrolling (Lenis), the bubble-blowing About sun, and the projects grid.
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// --- Smooth scroll. Lenis also handles the nav's #about / #projects / #contact links.
// Slightly heavier than the default so a big flick doesn't fly through whole sections.
const lenis = !reduceMotion.matches && 'Lenis' in window
  ? new Lenis({ autoRaf: true, anchors: true, lerp: 0.08, wheelMultiplier: 0.8, touchMultiplier: 1.2 })
  : null;
window.lenis = lenis; // project.js pauses it while a project panel is open

// In-page links that pass the bubble animation on the way down:
// - About (and the "Scroll" arrow) glide down but slow right down while the sun inflates, so the
//   animation plays at a watchable pace (~1.4 s) instead of flashing past.
// - Anything below About (Projects, Contact) skips it: jump straight to the point where it has
//   finished, then glide the short rest of the way.
// Lenis's own anchor handling still covers every other link.

// Easing for a glide that eases in and out and moves slowly between fractions a and b of the
// trip (at  times the speed). Built from a speed profile, integrated into a table of time
// against distance. Also returns the share of the time spent before a and inside [a, b].
function slowThrough(a, b, slow) {
  const STEPS = 400;
  const smoothstep = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
  const times = [0];
  for (let i = 1; i <= STEPS; i++) {
    const s = (i - 0.5) / STEPS;
    const ends = 0.15 + 0.85 * Math.sin(Math.PI * s) ** 0.6;
    const inside = smoothstep((s - a) / 0.06 + 1) * smoothstep((b - s) / 0.06 + 1);
    times.push(times[i - 1] + 1 / STEPS / (ends * (1 - (1 - slow) * inside)));
  }
  const total = times[STEPS];
  const at = (s) => times[Math.round(Math.min(1, Math.max(0, s)) * STEPS)] / total;
  const easing = (t) => { // invert the table: distance travelled at time t
    let lo = 0;
    let hi = STEPS;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] / total < t) lo = mid; else hi = mid; }
    const t0 = times[lo] / total;
    const t1 = times[hi] / total;
    return (lo + (t1 > t0 ? (t - t0) / (t1 - t0) : 0)) / STEPS;
  };
  return { easing, beforeShare: at(a), insideShare: at(b) - at(a) };
}

if (lenis) {
  const about = document.querySelector('.about');
  const aboutEnd = document.querySelector('#about'); // marks where the animation has finished
  const pageTop = (el) => el.getBoundingClientRect().top + scrollY;
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="#"]');
    const target = link && link.hash.length > 1 && document.querySelector(link.hash);
    if (!target) return;
    const endOfAnimation = pageTop(aboutEnd);
    const targetTop = pageTop(target);
    if (targetTop < endOfAnimation - 1 || scrollY >= endOfAnimation - 1) return; // let Lenis handle it
    e.preventDefault();
    e.stopPropagation(); // capture phase: Lenis's own anchor handling never sees this click
    history.replaceState(null, '', link.hash);

    if (targetTop > endOfAnimation + 1) { // below About: skip the animation
      lenis.scrollTo(endOfAnimation, { immediate: true, force: true });
      lenis.scrollTo(target, { duration: 0.9, easing: (t) => 1 - (1 - t) ** 3 });
      return;
    }
    // To About: the sun inflates between p = 0.3 and 0.75 (see updateAbout below)
    const from = scrollY;
    const trip = endOfAnimation - from;
    const scrollAtP = (p) => pageTop(about) - innerHeight + p * about.offsetHeight;
    const a = (scrollAtP(0.3) - from) / trip;
    const b = (scrollAtP(0.75) - from) / trip;
    // Inflating takes INFLATE_S. Slow down as little as possible, but enough that the lead-in
    // to it stays under ~0.6 s.
    const INFLATE_S = 1.4;
    let glide;
    for (const slow of [0.4, 0.35, 0.3, 0.25, 0.2, 0.15]) {
      glide = slowThrough(a, b, slow);
      if ((INFLATE_S / glide.insideShare) * glide.beforeShare <= 0.6) break;
    }
    const duration = Math.min(3.5, Math.max(1.2, INFLATE_S / Math.max(glide.insideShare, 0.01)));
    lenis.scrollTo(endOfAnimation, { duration, easing: glide.easing });
  }, true);
}

// --- Cover: as you scroll away, the tiles and circles float up faster than the page and
// turn slightly, each at its own speed (styles.css reads --scroll, --speed and --spin).
const cover = document.querySelector('.page');
cover.querySelectorAll('.piece').forEach((piece, i) => {
  piece.style.setProperty('--speed', (0.25 + ((i * 7) % 5) * 0.12).toFixed(2));            // 0.25–0.73
  piece.style.setProperty('--spin', ((i % 2 ? 1 : -1) * (0.012 + ((i * 3) % 4) * 0.006)).toFixed(3)); // ±0.012–0.03°/px
});

function updateCover() {
  if (reduceMotion.matches) return;
  cover.style.setProperty('--scroll', Math.min(scrollY, cover.offsetHeight * 1.5).toFixed(1));
}
addEventListener('scroll', updateCover, { passive: true });
updateCover();

// --- About: --p goes 0 → 1 from when the section enters the screen to when its pinned stage
// is released. The sun inflates like a bubble: it starts as a small orange dot in the middle
// of the screen, swells past full size, wobbles (squash and stretch) and settles.
const about = document.querySelector('.about');
const sunCanvas = about.querySelector('.sun-canvas');
const SUN_CENTRE_Y = 879; // design units: the sun's centre when fully grown

function updateAbout() {
  let p = 1;
  if (!reduceMotion.matches) {
    const { top, height } = about.getBoundingClientRect();
    p = Math.min(1, Math.max(0, (innerHeight - top) / height));
  }
  about.style.setProperty('--p', p.toFixed(4));

  // Inflate while the stage is pinned (p ≈ 0.3 → 0.75)
  const t = Math.min(1, Math.max(0, (p - 0.3) / 0.45));
  const c1 = 1.9;                                              // overshoot (ease-out-back)
  const grow = 1 + (c1 + 1) * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  const size = 0.03 + 0.97 * grow;
  const wobble = Math.sin(t * Math.PI * 4) * (1 - t) * 0.09;   // dies away as it settles

  // Start centred on the screen, drift down to its final spot as it grows
  const a = sunCanvas.offsetWidth / 1280;
  const startY = (sunCanvas.offsetHeight - innerHeight / 2) / a;
  const rise = 1 - (1 - t) ** 3;
  about.style.setProperty('--ty', ((1 - rise) * (startY - SUN_CENTRE_Y)).toFixed(1));
  about.style.setProperty('--sx', (size * (1 + wobble)).toFixed(4));
  about.style.setProperty('--sy', (size * (1 - wobble)).toFixed(4));
}

addEventListener('scroll', updateAbout, { passive: true });
addEventListener('resize', updateAbout);
updateAbout();

// --- Project grid -------------------------------------------------------------------
// The arrow button opens the project (project.js handles [data-open]; PDF cards are links).
// With a mouse, a click anywhere on the card does the same. On touch screens there's no hover,
// so the first tap darkens the card and shows the description, and a second tap opens it.
const canHover = matchMedia('(hover: hover)');
const cards = [...document.querySelectorAll('.cards > .card')];

cards.forEach((card) => {
  const open = card.querySelector('.card-open');
  card.addEventListener('click', (e) => {
    if (e.target.closest('.card-open')) return;
    if (!canHover.matches && !card.classList.contains('is-revealed')) {
      cards.forEach((c) => c.classList.toggle('is-revealed', c === card));
      return;
    }
    open.click();
  });
});
// Tapping outside the cards hides the description again
document.addEventListener('click', (e) => {
  if (!e.target.closest('.cards > .card')) cards.forEach((c) => c.classList.remove('is-revealed'));
});

// PDF project cards: tell Analytics (project.js) when the report is opened
document.querySelectorAll('.cards > .card[data-pdf] a.card-open').forEach((link) => {
  link.addEventListener('click', () => {
    const name = link.closest('.card').querySelector('.card-title').textContent.trim();
    window.trackProject?.(name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, link.href);
  });
});

// --- Contact: clicking the email copies it and the label above it says "Copied!". If the
// browser won't allow copying, the link opens the email app as usual.
const emailLink = document.querySelector('.cl-email a');
if (emailLink && navigator.clipboard) {
  let copiedTimer;
  emailLink.addEventListener('click', (e) => {
    e.preventDefault();
    const address = emailLink.href.replace(/^mailto:/, '');
    navigator.clipboard.writeText(address).then(() => {
      emailLink.classList.add('is-copied');
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => emailLink.classList.remove('is-copied'), 1800);
    }, () => { location.href = emailLink.href; });
  });
}
