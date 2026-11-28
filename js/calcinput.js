// Beloppsfält (kr):
// - Bara siffror, ett decimalkomma och minus först går att skriva. Decimaler visas med komma
//   (12,50); en punkt blir komma. Appen läser ändå talet som vanligt (12.5).
// - Transaktionens belopp (data-calc): tryck = (Shift+0) så öppnas ett litet kort bredvid där
//   man kan räkna, t.ex. 100-25. Svaret blir beloppet och uträkningen sparas med transaktionen,
//   så kortet visas igen när man klickar på beloppet. Skriver man beloppet själv försvinner den.
(() => {
  const SEL = '.input-money input';
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const rawGet = i => proto.get.call(i);
  const rawSet = (i, v) => proto.set.call(i, v);
  const toComma = v => String(v ?? '').replace(/\./g, ',');
  const toDot = v => String(v ?? '').replace(/,/g, '.');
  const touch = window.matchMedia('(pointer: coarse)');

  // Liten räknare utan eval: + − * / ( ) och decimaltal (komma eller punkt)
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
  // En uträkning är något mer än ett tal (minst ett räknetecken efter första tecknet)
  const isFormula = s => /[+\-*/×÷−()]/.test(String(s).trim().replace(/^[-−]/, ''));

  // ---------- Fälten: visar komma, appen läser punkt ----------
  function enhance(input) {
    if (input._money) return;
    input._money = true;
    Object.defineProperty(input, 'value', {
      configurable: true,
      get() { return toDot(rawGet(this)); },
      set(v) { rawSet(this, toComma(v)); },
    });
    rawSet(input, toComma(rawGet(input)));
    // Mobil: sifferknappsatsen har inget =, så transaktionens belopp får en liten =-knapp
    if (input.hasAttribute('data-calc') && touch.matches) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'calc-open';
      b.textContent = '=';
      b.setAttribute('aria-label', 'Räkna ut beloppet');
      b.addEventListener('pointerdown', e => e.preventDefault());
      b.addEventListener('click', () => openCard(input));
      input.closest('.input-money').appendChild(b);
    }
  }
  const scan = root => root.querySelectorAll && root.querySelectorAll(SEL).forEach(enhance);
  scan(document);
  new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => {
    if (n.nodeType !== 1) return;
    if (n.matches(SEL)) enhance(n); else scan(n);
  }))).observe(document.documentElement, { childList: true, subtree: true });

  // Bara siffror, ett komma och minus först
  function clean(s) {
    let v = toComma(s).replace(/[^\d,-]/g, '').replace(/(?!^)-/g, '');
    const c = v.indexOf(',');
    if (c >= 0) v = v.slice(0, c + 1) + v.slice(c + 1).replace(/,/g, '');
    return v;
  }
  const isMoney = el => !!(el && el._money);
  const storeOf = input => input.form && input.form.querySelector('[name=calc]');

  document.addEventListener('keydown', e => {
    const input = e.target;
    if (!isMoney(input) || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    if (e.key === '=' && input.hasAttribute('data-calc')) { e.preventDefault(); openCard(input); return; }
    if (!/[\d,.-]/.test(e.key)) e.preventDefault();
  }, true);

  document.addEventListener('input', e => {
    const input = e.target;
    if (!isMoney(input) || input._fromCalc) return;
    const before = rawGet(input);
    // Ett = som kommer in utan tangenttryckning (t.ex. från mobilens tangentbord) öppnar också kortet
    if (before.includes('=') && input.hasAttribute('data-calc')) {
      rawSet(input, clean(before));
      openCard(input);
      return;
    }
    const after = clean(before);
    if (after !== before) {
      const pos = Math.max(0, (input.selectionStart ?? after.length) - (before.length - after.length));
      rawSet(input, after);
      try { input.setSelectionRange(pos, pos); } catch (err) { /* ignorera */ }
    }
    // Skriver man beloppet själv gäller inte uträkningen längre
    const store = storeOf(input);
    if (input.hasAttribute('data-calc') && store && store.value) { store.value = ''; closeCard(); }
  }, true);

  // Formulär läses med FormData: ge dem punkt under själva skickandet
  document.addEventListener('submit', e => {
    closeCard();
    const inputs = [...e.target.querySelectorAll(SEL)].filter(isMoney);
    inputs.forEach(i => rawSet(i, toDot(rawGet(i))));
    setTimeout(() => inputs.forEach(i => rawSet(i, toComma(rawGet(i)))));
  }, true);

  // Klick på ett belopp som kommer från en uträkning visar kortet igen
  document.addEventListener('click', e => {
    const input = e.target;
    if (isMoney(input) && input.hasAttribute('data-calc') && storeOf(input)?.value && !card) openCard(input);
  });

  // ---------- Kortet med uträkningen ----------
  let card = null;
  function openCard(input) {
    closeCard();
    const store = storeOf(input);
    card = document.createElement('div');
    card.className = 'calc-card';
    card.innerHTML = `
      <div class="calc-card-head"><span class="overline">Uträkning</span>
        <button type="button" class="calc-close" aria-label="Stäng uträkningen">×</button></div>
      <input type="text" class="calc-expr" inputmode="decimal" autocomplete="off" placeholder="t.ex. 100-25" aria-label="Uträkning">
      <div class="calc-ops">${[['+', 'Plus'], ['−', 'Minus'], ['×', 'Gånger'], ['÷', 'Delat med']].map(([o, l]) => `<button type="button" data-op="${o}" aria-label="${l}">${o}</button>`).join('')}</div>
      <p class="calc-result"></p>
      <p class="calc-hint">Svaret blir beloppet. Enter stänger.</p>`;
    card._input = input;
    (input.closest('dialog') || document.body).appendChild(card);
    const expr = card.querySelector('.calc-expr');
    const result = card.querySelector('.calc-result');
    rawSet(expr, toComma(store && store.value ? store.value : rawGet(input)));

    const update = () => {
      const text = rawGet(expr);
      const r = evaluate(text);
      if (r === '') { result.textContent = ''; if (store) store.value = ''; return; }
      if (r === null) { result.innerHTML = '<span class="calc-wait">…</span>'; return; }
      result.textContent = `= ${App.fmt.money(Number(r))}`;
      if (store) store.value = isFormula(text) ? toDot(text).replace(/\s+/g, '') : '';
      input._fromCalc = true;
      input.value = r;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input._fromCalc = false;
    };
    expr.addEventListener('input', () => {
      // Bara siffror, komma och räknetecken
      const before = rawGet(expr);
      const after = before.replace(/\./g, ',').replace(/[*xX]/g, '×').replace(/[/:]/g, '÷').replace(/[^\d,+\-×÷−()\s]/g, '');
      if (after !== before) rawSet(expr, after);
      update();
    });
    expr.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); closeCard(); input.focus(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCard(); input.focus(); }
    });
    card.querySelector('.calc-close').addEventListener('click', () => { closeCard(); input.focus(); });
    // Knapparna + − × ÷ (mobilens sifferknappsats saknar dem) skriver tecknet där markören står
    card.querySelectorAll('[data-op]').forEach(b => {
      b.addEventListener('pointerdown', e => e.preventDefault());
      b.addEventListener('click', () => {
        const start = expr.selectionStart ?? rawGet(expr).length;
        const end = expr.selectionEnd ?? start;
        expr.setRangeText(b.dataset.op, start, end, 'end');
        expr.focus();
        update();
      });
    });
    update();
    placeCard();
    setTimeout(() => { if (!card) return; expr.focus(); const n = rawGet(expr).length; expr.setSelectionRange(n, n); });
  }
  function closeCard() { if (card) { card.remove(); card = null; } }

  // Precis under beloppsfältet och lika bred (får täcka andra fält medan man räknar)
  function placeCard() {
    if (!card) return;
    const input = card._input;
    if (!input.isConnected) { closeCard(); return; }
    const r = input.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const width = Math.min(vw - 16, r.width); // lika bred som beloppsfältet
    card.style.width = `${width}px`;
    card.style.left = `${Math.max(8, Math.min(r.left, vw - 8 - width))}px`;
    card.style.top = `${r.bottom + 6}px`;
  }
  window.addEventListener('scroll', placeCard, true);
  window.addEventListener('resize', placeCard);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', placeCard);
  // Klick utanför kortet (och utanför beloppet) stänger det
  document.addEventListener('pointerdown', e => {
    if (card && !card.contains(e.target) && e.target !== card._input && !e.target.closest('.calc-open')) closeCard();
  }, true);
  // Escape i kortet ska inte stänga hela rutan
  document.addEventListener('cancel', e => { if (card) { e.preventDefault(); closeCard(); } }, true);
  // Stängs rutan försvinner kortet också
  document.addEventListener('close', () => closeCard(), true);

  window.calcInput = { evaluate };
})();
