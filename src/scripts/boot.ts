import { applyLayout, coverPose, cssMatrix, measure, move, viewProjection } from './camera';

const root = document.documentElement;
const skip = document.getElementById('skip')!;

skip.addEventListener('click', () => {
  const goingStatic = root.classList.contains('is-3d');
  try { goingStatic ? localStorage.setItem('aiq-static', '1') : localStorage.removeItem('aiq-static'); } catch {}
  history.replaceState(null, '', '#' + (document.body.dataset.at || 'home'));
  location.reload();
});

// Close the phone index after choosing a section.
const menu = document.querySelector<HTMLDetailsElement>('.bar-menu')!;
menu.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) menu.open = false; });
document.addEventListener('click', (e) => { if (!menu.contains(e.target as Node)) menu.open = false; });

// The form's code loads on first use. Without JavaScript the form posts normally.
document.getElementById('letter')!.addEventListener('submit', (e) => { e.preventDefault(); import('./mail').then((m) => m.send()); });

if (root.classList.contains('is-3d')) {
  // Pose the cover straight away; the scroll engine and the canvas follow.
  const stage = document.getElementById('stage')!;
  const L = measure(stage);
  applyLayout(L);
  const vp = viewProjection(L, coverPose(L), { x: 0, y: 0 });
  document.querySelector<HTMLElement>('.cover')!.style.transform = cssMatrix(L, vp, move(0, 0, 0), 0, L.h / 2, 0);
  document.querySelectorAll('.page:not(.cover), .sub').forEach((p) => p.classList.add('off'));
  import('./stage').then((m) => m.start(stage));
}
