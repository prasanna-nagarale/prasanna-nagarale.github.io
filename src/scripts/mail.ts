// The contact form. The envelope only flies after Formspree has confirmed the message.
import gsap from 'gsap';
import { paint } from './painter';

const form = document.getElementById('letter') as HTMLFormElement;
const status = form.querySelector<HTMLElement>('.l-status')!;
const button = form.querySelector<HTMLButtonElement>('.send')!;

export async function send() {
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = '';
  let ok = false;
  try {
    ok = (await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } })).ok;
  } catch { /* offline or blocked: handled below */ }
  button.disabled = false;
  if (!ok) { status.textContent = form.dataset.failed!; return; } // the message stays in the form
  const flat = !document.documentElement.classList.contains('gl');
  if (!flat) await post().catch(() => {});
  form.reset();
  form.style.visibility = '';
  if (!flat) (await import('./stage')).retakeLetter();
  status.textContent = form.dataset.sent!;
  document.querySelector('.z-sent')!.textContent = form.dataset.sent!;
}

/** Folds the letter in three, slips it into an envelope, sends it off and closes the magazine. */
async function post() {
  const r = form.getBoundingClientRect(), w = r.width, h = r.height, third = h / 3;
  const { art } = paint(form, form.offsetWidth, form.offsetHeight, Math.min(devicePixelRatio, 1.5), { paper: '#FAF3E7' });
  const el = (cls: string, parent: HTMLElement, style = '') => { const d = document.createElement('div'); d.className = cls; d.style.cssText = style; parent.append(d); return d; };
  const scene = el('mail', document.body, `left:${r.left}px;top:${r.top}px;width:${w}px;height:${h}px`);
  scene.setAttribute('aria-hidden', 'true');
  const ew = w * 0.92, eh = third * 1.42, ex = (w - ew) / 2, ey = h - eh;
  const env = el('m-env', scene, `left:${ex}px;top:${ey}px;width:${ew}px;height:${eh}px`);
  el('m-back', env);
  const letter = el('m-letter', env, `left:${-ex}px;top:${-ey}px;width:${w}px;height:${h}px`);
  const part = (i: number) => {
    const d = el('m-part', letter, `top:${i * third}px;height:${third + 0.5}px;transform-origin:50% ${i === 0 ? 100 : 0}%`), c = document.createElement('canvas');
    c.width = art.width; c.height = Math.ceil(art.height / 3);
    c.getContext('2d')!.drawImage(art, 0, (-i * art.height) / 3);
    d.append(c); el('m-blank', d);
    return d;
  };
  const top = part(0), middle = part(1), bottom = part(2);
  el('m-pocket', env);
  const flap = el('m-flap', env);
  const { closeMagazine, retakeLetter } = await import('./stage');
  form.style.visibility = 'hidden';
  retakeLetter();
  await gsap.timeline()
    .set(env.querySelectorAll('.m-back, .m-pocket, .m-flap'), { yPercent: 160, opacity: 0 })
    .set(env.querySelector('.m-pocket'), { z: 5 }) // in front of the folded letter
    .set(flap, { rotationX: 180, z: 7 })
    .to(bottom, { rotationX: 179.9, duration: 0.55, ease: 'power2.inOut' })
    .to(top, { rotationX: -179.8, duration: 0.55, ease: 'power2.inOut' }, '-=.2')
    .to(env.querySelectorAll('.m-back, .m-pocket, .m-flap'), { yPercent: 0, opacity: 1, duration: 0.5, ease: 'power2.out' }, '-=.2')
    .to(letter, { y: ey + eh / 2 - h / 2, scale: 0.86, duration: 0.55, ease: 'power2.inOut' })
    .to(flap, { rotationX: 0, duration: 0.4, ease: 'power2.inOut' })
    .set([top, middle, bottom], { visibility: 'hidden' })
    .to(scene, { y: -h * 0.16, rotation: -5, duration: 0.35, ease: 'power2.out' })
    .add(() => closeMagazine())
    .to(scene, { x: innerWidth * 0.55, y: -innerHeight * 1.05, rotation: 16, scale: 0.42, duration: 0.95, ease: 'power2.in' });
  scene.remove();
}
