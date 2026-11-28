// Räkna i beloppsfält (kr) som i Excel: skriv t.ex. =100-25 eller 1200/2 och få svaret
// när du trycker Enter, Tab eller lämnar fältet. Decimaler skrivs med punkt (12.50); ett komma byts mot punkt.
(() => {
  const SEL = '.input-money input';
  const PLAIN = /^-?\d+(\.\d+)?$/;

  // Liten räknare utan eval: + − * / ( ) och decimaltal
  function evaluate(text) {
    const src = String(text).trim().replace(/^=/, '').replace(/\s+/g, '').replace(/,/g, '.').replace(/[×x]/gi, '*').replace(/÷/g, '/').replace(/−/g, '-');
    if (src === '') return '';
    if (!/^[\d.+\-*/()]+$/.test(src)) return null;
    let i = 0;
    const peek = () => src[i];
    const num = () => {
      const m = /^\d*\.?\d+|^\d+\.?/.exec(src.slice(i));
      if (!m) throw 0;
      i += m[0].length;
      return parseFloat(m[0]);
    };
    const factor = () => {
      if (peek() === '-') { i++; return -factor(); }
      if (peek() === '+') { i++; return factor(); }
      if (peek() === '(') { i++; const v = expr(); if (peek() !== ')') throw 0; i++; return v; }
      return num();
    };
    const term = () => {
      let v = factor();
      while (peek() === '*' || peek() === '/') {
        const op = src[i++];
        const r = factor();
        v = op === '*' ? v * r : v / r;
      }
      return v;
    };
    const expr = () => {
      let v = term();
      while (peek() === '+' || peek() === '-') {
        const op = src[i++];
        const r = term();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    };
    try {
      const v = expr();
      if (i !== src.length || !Number.isFinite(v)) return null;
      return String(Math.round(v * 100) / 100);
    } catch (e) { return null; }
  }

  // Beloppsfälten är textfält med sifferknappsats (inte type="number"): då visas alltid
  // punkt som decimaltecken (Chrome på svenska visar annars komma) och = + − * / går att skriva.
  const isCalc = el => !!(el && el.matches && el.matches(SEL));

  // Räkna ut fältets innehåll. Returnerar false om uträkningen inte går att förstå.
  function finish(input, notify, commit) {
    const before = input.value;
    if (PLAIN.test(before.trim()) || before.trim() === '') { input.setCustomValidity(''); return true; }
    const result = evaluate(before);
    if (result === null) {
      input.setCustomValidity('Uträkningen gick inte att förstå. Skriv t.ex. =100-25');
      input.reportValidity();
      return false;
    }
    input.setCustomValidity('');
    input.value = result;
    // Berätta för sidan om det nya värdet (sidan har inte sett uträkningen medan den skrevs)
    if (notify) input.dispatchEvent(new Event('input', { bubbles: true }));
    // Vissa fält sparas först vid "change" (t.ex. budgeten): skicka den när svaret räknas ut med = eller Enter
    if (commit) input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // Medan man skriver en uträkning (t.ex. "=100-") ska sidan inte läsa fältet
  document.addEventListener('input', e => {
    const input = e.target;
    if (!isCalc(input)) return;
    input.setCustomValidity('');
    // Decimaler skrivs alltid med punkt: ett komma byts direkt mot punkt
    if (input.value.includes(',')) {
      const pos = input.selectionStart;
      input.value = input.value.replace(/,/g, '.');
      try { input.setSelectionRange(pos, pos); } catch (err) { /* ignorera */ }
    }
    if (!PLAIN.test(input.value.trim()) && input.value.trim() !== '') e.stopImmediatePropagation();
  }, true);

  // "change" kommer före "blur": räkna ut först så att sidan sparar svaret
  document.addEventListener('change', e => { if (isCalc(e.target)) finish(e.target, true); }, true);
  document.addEventListener('focusout', e => { if (isCalc(e.target)) finish(e.target, true); }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !isCalc(e.target)) return;
    if (!finish(e.target, true, true)) e.preventDefault();
  }, true);
  // Säkerhet: räkna ut alla fält innan ett formulär skickas
  document.addEventListener('submit', e => {
    for (const input of e.target.querySelectorAll(SEL)) {
      if (!finish(input, true)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    }
  }, true);

  // Mobil: sifferknappsatsen saknar + − × ÷, så en rad med räkneknappar visas under fältet
  const touch = window.matchMedia('(pointer: coarse)');
  const KEYS = [['+', '+'], ['−', '-'], ['×', '*'], ['÷', '/'], ['=', '=']];
  let bar = null;
  function showBar(input) {
    hideBar();
    if (!touch.matches) return;
    bar = document.createElement('div');
    bar.className = 'calc-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Räkna');
    bar.innerHTML = KEYS.map(([label, ch]) => `<button type="button" data-ch="${ch}" ${ch === '=' ? 'class="calc-eq" aria-label="Räkna ut"' : ''}>${label}</button>`).join('');
    // Knapparna får inte ta fokus från fältet (då skulle tangentbordet stängas)
    bar.addEventListener('pointerdown', e => e.preventDefault());
    bar.addEventListener('mousedown', e => e.preventDefault());
    bar.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.ch === '=') { if (finish(input, true, true)) input.blur(); return; }
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      input.setRangeText(b.dataset.ch, start, end, 'end');
      input.focus();
    });
    input.closest('.input-money').appendChild(bar);
    bar._input = input;
    placeBar();
  }
  // Raden ligger fast mot skärmen precis under fältet (så att den inte klipps av en tabell
  // som scrollar i sidled), högerställd mot fältet och alltid inom skärmen.
  function placeBar() {
    if (!bar) return;
    const r = bar._input.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const w = Math.min(vw - 16, Math.max(232, r.width));
    bar.style.width = `${w}px`;
    bar.style.top = `${r.bottom + 4}px`;
    bar.style.left = `${Math.max(8, Math.min(r.right - w, vw - 8 - w))}px`;
  }
  window.addEventListener('scroll', placeBar, true);
  window.addEventListener('resize', placeBar);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', placeBar);
  function hideBar() { if (bar) { bar.remove(); bar = null; } }
  document.addEventListener('focusin', e => { if (isCalc(e.target)) showBar(e.target); });
  document.addEventListener('focusout', e => { if (e.target.matches && e.target.matches(SEL)) hideBar(); });

  window.calcInput = { evaluate };
})();
