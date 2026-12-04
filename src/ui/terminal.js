import { t } from '../i18n/index.js';
// Il comando parte da solo: 2,5 s alla prima visita, quasi subito per chi è già entrato.
const SEEN_KEY = 'iyokai:entered';
const seen = () => { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } };
const AUTO_MS = seen() ? 700 : 2500;
export function initTerminal({ onEnter }) {
  const $ = (id) => document.getElementById(id);
  const term = $('term'), form = $('cmd'), input = $('in'), err = $('err'), cd = $('cd'), cdt = $('cdt'), cdf = $('cdf');
  let done = false, auto = true, raf;
  const t0 = performance.now();
  const submit = (fromAuto) => {
    if (done) return;
    if (!/ミ|iyokai/i.test(input.value)) {
      err.textContent = t('term.err');
      input.value = '/iYokai ミ'; auto = false; cd.hidden = true;
      return;
    }
    done = true; cancelAnimationFrame(raf);
    try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* storage non disponibile */ }
    term.classList.add('is-leaving');
    onEnter({ rect: term.querySelector('.term__win').getBoundingClientRect(), auto: fromAuto });
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(false); }); // Invio, click e tap
  input.addEventListener('input', () => { auto = false; cd.hidden = true; err.textContent = ''; });
  const tick = (now) => {
    if (!auto || done) return;
    const left = Math.max(0, AUTO_MS - (now - t0));
    cdf.style.transform = `scaleX(${1 - left / AUTO_MS})`;
    cdt.textContent = t('term.auto', { s: Math.ceil(left / 1000) });
    if (left <= 0) return submit(true);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  return { hide() { term.hidden = true; } };
}
