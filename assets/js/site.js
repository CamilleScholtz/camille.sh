import { Plate, plates, press, still, works } from './press.js';

/* Runs the press. Left alone it prints 12 times a second, which is as often as
   the grain changes; under a pointer or in a fast scroll, twice that. */
const IDLE = 75, BUSY = 32;

let lastY = scrollY, due = 0, late = 0;
function tick(now) {
  /* A machine that can't keep up gets a coarser print. */
  late = now - due > 60 && now - due < 1000 ? late + 1 : Math.max(0, late - .25);
  if (late > 14 && press.detail > 1) { late = 0; press.detail = Math.max(1, Math.min(press.detail, devicePixelRatio) - .5); for (const p of plates) p.prepare(); }

  /* A fast scroll knocks the plates out of register for a moment. */
  if (!still) press.kick = press.kick * .78 + Math.max(-1, Math.min(1, (scrollY - lastY) / 160)) * .22;
  lastY = scrollY;

  let busy = Math.abs(press.kick) > .01;
  for (const p of plates) { const b = p.busy(now); if (!still || b) p.print(now); busy ||= b; }
  const wait = busy ? BUSY : IDLE; due = now + wait;
  setTimeout(requestAnimationFrame, wait, tick);
}

/* The type has to be in before it can be set. */
if (works) Promise.allSettled([...document.fonts].map((f) => f.load())).then(() => {
  for (const cv of document.querySelectorAll('.press > canvas')) plates.push(new Plate(cv));
  requestAnimationFrame(tick);
});
