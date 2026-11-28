// Transaktioner – logga inkomster, utgifter, sparande och överföringar. Klicka på en rad för att ändra.
// Sparande är en utgift i en sparkategori: pengarna flyttas undan och räknas inte som förbrukade.
(() => {
  const { fmt, calc, ui, esc, ym, today } = App;
  let query = '';
  let typeFilter = 'all';
  let accountFilter = 'all';
  let range = null;          // datumfilter { from, to } (ISO); null = alla datum
  let catFilter = 'all';     // kategorinamn ("Överföring" för överföringar)
  const PAGE_SIZE = 50;
  let limit = PAGE_SIZE;

  // 'income' | 'expense' | 'saving' | 'transfer'
  // Kort datum med år: "26 nov 2026"
  const shortDate = iso => { const d = App.parseISO(iso); return `${d.getDate()} ${fmt.monthShort(d.getMonth())} ${d.getFullYear()}`; };
  const TYPES = [['all', 'Alla'], ['income', 'Inkomster'], ['expense', 'Utgifter'], ['saving', 'Sparande'], ['transfer', 'Överföringar']];
  const kindOf = t => (t.type === 'expense' && calc.isSaving(t.category) ? 'saving' : t.type);

  // Sortering på kolumnrubrikerna: klick 1 = först till sist, klick 2 = sist till först, klick 3 = standard
  // (standard = senaste datum först). sort = { key, dir: 1 | -1 } eller null.
  let sort = null;
  const COLS = [['date', 'Datum'], ['title', 'Beskrivning'], ['category', 'Kategori'], ['account', 'Konto'], ['amount', 'Belopp']];
  const catOf = t => (t.type === 'transfer' ? 'Överföring' : t.category);
  const titleOf = t => t.title || (t.type === 'transfer' ? 'Överföring' : t.category);
  const accountOf = t => calc.accountName(t.accountId) || calc.defaultAccount()?.name || '';
  // Belopp som det visas: inkomster plus, utgifter minus, sparande och överföringar utan tecken
  const signed = t => (t.type === 'income' || t.type === 'transfer' || kindOf(t) === 'saving' ? Math.abs(t.amount) * (t.type === 'income' && t.amount < 0 ? -1 : 1) : -t.amount);
  const SORTERS = {
    date: (a, b) => a.date.localeCompare(b.date),
    title: (a, b) => titleOf(a).localeCompare(titleOf(b), 'sv'),
    category: (a, b) => (a.type === 'transfer' ? 'Överföring' : a.category).localeCompare(b.type === 'transfer' ? 'Överföring' : b.category, 'sv'),
    account: (a, b) => accountOf(a).localeCompare(accountOf(b), 'sv'),
    amount: (a, b) => signed(a) - signed(b),
  };
  const nextSort = key => (!sort || sort.key !== key ? { key, dir: 1 } : sort.dir === 1 ? { key, dir: -1 } : null);

  function filtered(s) {
    const q = query.trim().toLowerCase();
    return s.transactions
      .filter(t => typeFilter === 'all' || kindOf(t) === typeFilter)
      .filter(t => accountFilter === 'all' || calc.txMoves(t).some(m => m.accountId === accountFilter))
      .filter(t => !range || (t.date >= range.from && t.date <= range.to))
      .filter(t => catFilter === 'all' || catOf(t) === catFilter)
      .filter(t => !q || [t.title, t.category, calc.accountName(t.accountId), calc.goalOf(t)?.name, calc.debtOf(t)?.name, t.date, String(t.amount)].some(v => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => (sort ? sort.dir * SORTERS[sort.key](a, b) || b.date.localeCompare(a.date) : b.date.localeCompare(a.date)));
  }

  function listHTML(s) {
    const list = filtered(s);
    if (!list.length) {
      return s.transactions.length
        ? ui.empty('Inga träffar', 'Prova en annan sökning eller ett annat filter.')
        : ui.empty('Inga transaktioner ännu', 'Lägg till din första inkomst eller utgift.');
    }
    const shown = list.slice(0, limit);
    const def = calc.defaultAccount();
    const catColor = name => (s.categories.find(c => c.name === name) || {}).color || '#8a8a8a';
    return `<div class="tx-table" role="table" aria-label="Transaktioner">
      <div class="tx-head" role="row">${COLS.map(([key, label]) => {
        const on = sort && sort.key === key;
        return `<button type="button" class="tx-sort ${key === 'amount' ? 'tx-h-amount' : ''} ${on ? 'is-on' : ''}" data-sort="${key}" role="columnheader" aria-sort="${on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}" title="Sortera">${label}<span class="tx-sort-ico" aria-hidden="true">${on ? (sort.dir === 1 ? '↑' : '↓') : '↕'}</span></button>`;
      }).join('')}<span></span></div>
      <ul class="rows tx-rows">${shown.map(t => {
      const income = t.type === 'income';
      const transfer = t.type === 'transfer';
      const saving = kindOf(t) === 'saving';
      const target = saving ? calc.savingTarget(t) : null;
      const title = t.title || (transfer ? 'Överföring' : t.category);
      const from = calc.accountName(t.accountId) || (def ? def.name : '');
      const acc = transfer ? `${from} → ${calc.accountName(t.toAccountId)}`
        : target && target.name !== from ? (t.amount < 0 ? `${target.name} → ${from}` : `${from} → ${target.name}`) : from;
      const plus = income || (!transfer && t.amount < 0);
      const cat = transfer ? 'Överföring' : t.category;
      return `<li class="tx-row" data-edit="${esc(t.id)}" tabindex="0" role="button" aria-label="Redigera ${esc(title)}">
        <span class="tx-date">${shortDate(t.date)}</span>
        <div class="tx-main">
          <span class="tx-icon ${transfer ? 'tx-icon-move' : saving ? 'tx-icon-save' : income ? 'tx-icon-in' : 'tx-icon-out'}" aria-hidden="true">${ui.icon(transfer ? 'swap' : saving ? 'trend' : income ? 'up' : 'down', 14)}</span>
          <div class="tx-main-text">
            <div class="tx-title"><b>${esc(title)}</b></div>
            <p class="muted tx-sub">${esc([fmt.date(t.date), cat, acc].filter(Boolean).join(' · '))}${t.total != null ? ` · totalt ${fmt.money0(t.total)}, ${esc(calc.partnerName())} ${fmt.money0(t.total - t.amount)}` : ''}</p>
          </div>
        </div>
        <span class="tx-cat"><span class="cat-badge" style="--c:${transfer ? '#8a8a8a' : income ? '#D6C1A5' : catColor(cat)}">${esc(cat)}</span></span>
        <span class="tx-acc">${esc(acc)}</span>
        <span class="tx-amount ${saving ? 'save' : plus ? 'pos' : 'neg-amt'}">${transfer || saving ? '' : plus ? '+' : '−'}${fmt.money(Math.abs(t.amount))}</span>
        <button class="icon-btn tx-del" data-id="${esc(t.id)}" aria-label="Ta bort ${esc(title)}">${ui.icon('x', 14)}</button>
      </li>`;
    }).join('')}</ul></div>
    ${list.length > shown.length ? `<div class="tx-more"><button class="btn btn-secondary" id="txMore">Visa fler (${fmt.num(list.length - shown.length)} till)</button></div>` : ''}`;
  }

  function countLabel(s) {
    const n = filtered(s).length;
    return `${fmt.num(n)} ${n === 1 ? 'post' : 'poster'}`;
  }

  // ---------- Datumfiltret: kalender med start- och slutdatum ----------
  // Första klicket = startdatum, andra klicket = slutdatum (kan inte vara före startdatum).
  // Öppnas den utan filter väljs nuvarande månad direkt.
  const shortD = iso => { const d = App.parseISO(iso); return `${d.getDate()} ${fmt.monthShort(d.getMonth())}`; };
  const monthLabel = () => {
    if (!range) return '';
    const k = App.period.keyOf(range.from), pr = App.period.range(k);
    return pr.start === range.from && pr.end === range.to ? fmt.cap(fmt.month(k)) : `${shortD(range.from)} – ${shortD(range.to)}`;
  };
  const WD = ['M', 'T', 'O', 'T', 'F', 'L', 'S'];
  let pop = null;
  let pick = null;      // { from } medan slutdatum väljs
  function closeMonthPop() {
    if (!pop) return;
    pop.remove(); pop = null; pick = null;
    document.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('resize', placePop);
    const b = document.getElementById('txMonthBtn'); if (b) b.setAttribute('aria-expanded', 'false');
  }
  function outside(e) { if (pop && !pop.contains(e.target) && !e.target.closest('#txMonthBtn')) closeMonthPop(); }
  function applyRange() { limit = PAGE_SIZE; App.render(); }
  // Hela rutan ska alltid synas: under knappen om det får plats, annars ovanför, annars så högt det går
  function placePop() {
    const b = document.getElementById('txMonthBtn');
    if (!pop || !b) return;
    const vh = window.innerHeight;
    let r = b.getBoundingClientRect();
    // Krymp månadslistan (minst 200 px) så att rutan får plats under knappen om det går
    const sc = pop.querySelector('.rc-scroll');
    if (sc) {
      sc.style.maxHeight = '';
      const extra = pop.offsetHeight - sc.offsetHeight;
      const room = vh - r.bottom - 16 - extra;
      if (pop.offsetHeight > vh - r.bottom - 16 && room >= 200) sc.style.maxHeight = `${room}px`;
    }
    const h = pop.offsetHeight, w = pop.offsetWidth;
    let top = r.bottom + 8;
    if (top + h > vh - 8) top = r.top - 8 - h >= 8 ? r.top - 8 - h : Math.max(8, vh - 8 - h);
    pop.style.top = `${top}px`;
    pop.style.left = `${Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8))}px`;
  }
  // Månadsblock för ett år bakåt (eller från första transaktionen) till tre månader framåt, att scrolla i
  function monthKeys() {
    const cur = App.iso(today()).slice(0, 7);
    const firstTx = App.state.transactions.reduce((m, t) => (t.date < m ? t.date : m), cur + '-01').slice(0, 7);
    let start = App.addMonths(cur, -12);
    if (firstTx < start) start = firstTx;
    if (range && range.from.slice(0, 7) < start) start = range.from.slice(0, 7);
    const keys = [];
    for (let k = start; k <= App.addMonths(cur, 3); k = App.addMonths(k, 1)) keys.push(k);
    return keys;
  }
  function monthHTML(key, from, to, todayIso) {
    const [y, m] = key.split('-').map(Number);
    const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
    const offset = (first.getDay() + 6) % 7;
    let cells = '';
    for (let i = 0; i < offset; i++) cells += '<span class="rc-day is-empty"></span>';
    for (let d = 1; d <= days; d++) {
      const iso = `${key}-${App.pad2(d)}`;
      const blocked = pick && iso < pick.from;
      const cls = [iso === from && 'is-start', iso === to && 'is-end', from && to && iso > from && iso < to && 'is-in', iso === todayIso && 'is-today'].filter(Boolean).join(' ');
      cells += `<button type="button" class="rc-day ${cls}" data-d="${iso}" ${blocked ? 'disabled aria-disabled="true"' : ''} aria-label="${fmt.date(iso)}">${d}</button>`;
    }
    return `<section class="rc-month" data-month="${key}"><p class="rc-month-name">${fmt.cap(fmt.monthName(m - 1))} ${y}</p><div class="rc-grid">${cells}</div></section>`;
  }
  // Ritar om kalendern. scrollTo: månad att scrolla fram till (annars behålls läget)
  function drawPop(scrollTo) {
    const todayIso = App.iso(today());
    const from = pick ? pick.from : range?.from, to = pick ? null : range?.to;
    const prev = pop.querySelector('.rc-scroll')?.scrollTop;
    pop.innerHTML = `
      <p class="rc-hint">${pick ? `Välj slutdatum (från ${shortD(pick.from)}). <button type="button" class="link-btn" data-act="restart">Nytt startdatum</button>` : 'Tryck på startdatum och sedan slutdatum.'}</p>
      <div class="rc-wds">${WD.map(w => `<span class="rc-wd">${w}</span>`).join('')}</div>
      <div class="rc-scroll">${monthKeys().map(k => monthHTML(k, from, to, todayIso)).join('')}</div>
      <div class="mp-foot tx-mpop-foot">
        <button type="button" class="mp-today" data-act="all">Alla datum</button>
        <button type="button" class="mp-today" data-act="now">Denna månad</button>
      </div>`;
    const sc = pop.querySelector('.rc-scroll');
    const target = scrollTo && sc.querySelector(`[data-month="${scrollTo}"]`);
    if (target) sc.scrollTop = target.offsetTop - sc.offsetTop;
    else if (prev != null) sc.scrollTop = prev;
    placePop();
  }
  function openMonthPop() {
    if (pop) { closeMonthPop(); return; }
    const cur = App.period.current();
    if (!range) { const pr = App.period.range(cur); range = { from: pr.start, to: pr.end }; applyRange(); }
    pop = document.createElement('div');
    pop.className = 'mp-pop tx-mpop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Välj datum');
    document.body.appendChild(pop);
    // Ligger knappen för långt ner scrollas sidan så att hela kalendern får plats under den
    const br = document.getElementById('txMonthBtn').getBoundingClientRect();
    if (window.innerHeight - br.bottom < 470) window.scrollBy(0, Math.max(0, br.top - 86));
    drawPop(range.from.slice(0, 7));
    document.getElementById('txMonthBtn').setAttribute('aria-expanded', 'true');
    pop.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.d) {
        if (!pick) { pick = { from: b.dataset.d }; drawPop(); return; }   // första klicket: startdatum
        range = { from: pick.from, to: b.dataset.d };                     // andra klicket: slutdatum
        closeMonthPop(); applyRange(); return;
      }
      if (b.dataset.act === 'restart') { pick = null; drawPop(); return; }
      if (b.dataset.act === 'all') { range = null; closeMonthPop(); applyRange(); return; }
      if (b.dataset.act === 'now') { const pr = App.period.range(cur); range = { from: pr.start, to: pr.end }; closeMonthPop(); applyRange(); }
    });
    window.addEventListener('resize', placePop);
    setTimeout(() => document.addEventListener('pointerdown', outside, true));
  }
  window.addEventListener('hashchange', () => closeMonthPop());

  App.page({
    id: 'transaktioner',
    title: 'Transaktioner',
    overline: 'Transaktioner',
    heading: 'Transaktioner',
    subtitle: 'Hantera och följ dina inkomster och utgifter.',
    icon: 'swap',

    render(s) {
      const t = calc.monthTotals(App.period.current());
      return `
        <div class="grid-4">
          ${ui.stat({ label: 'Inkomster', icon: 'arrowUp', value: fmt.money0(t.income), hint: 'Denna period' })}
          ${ui.stat({ label: 'Utgifter', icon: 'arrowDown', value: fmt.money0(t.expense), hint: 'Denna period' })}
          ${ui.stat({ label: 'Sparat', icon: 'trend', value: fmt.money0(t.saving), hint: 'Denna period' })}
          ${ui.stat({ label: 'Kvar', icon: 'wallet', value: fmt.money0(t.net), hint: 'Inkomster − utgifter − sparande' })}
        </div>
        ${ui.card({
          overline: 'Huvudbok',
          title: `Transaktioner <span class="tx-count muted" id="txCount">${countLabel(s)}</span>`,
          right: `<button class="btn btn-primary" id="txNew">${ui.icon('plus', 14)} Ny</button>`,
          body: `
            <div class="tx-tools">
              <div class="filter-pills" role="tablist" aria-label="Typ">${TYPES.map(([v, l]) => `<button type="button" class="filter-pill" data-type="${v}" aria-pressed="${typeFilter === v}">${l}</button>`).join('')}</div>
              <span class="tx-filter tx-filter-first"><span class="csel csel-iconic ${range ? 'is-filtered' : ''}">
                <button type="button" class="csel-btn" id="txMonthBtn" aria-haspopup="dialog" aria-expanded="false" title="Datum">${ui.icon('calendar', 15)}${monthLabel() ? `<span class="csel-text">${esc(monthLabel())}</span>` : ''}</button>
              </span></span>
              <label class="tx-filter"><span class="sr-only">Kategori</span>
                <select id="txCat" data-icon="bars">
                  <option value="all">Alla kategorier</option>
                  ${(() => {
                    const used = new Set(s.transactions.map(catOf));
                    const names = [...s.incomeCategories.map(c => c.name), ...s.categories.map(c => c.name), 'Överföring'].filter(n => used.has(n) || n === catFilter);
                    used.forEach(n => { if (!names.includes(n)) names.push(n); });
                    return names.map(n => `<option ${catFilter === n ? 'selected' : ''}>${esc(n)}</option>`).join('');
                  })()}
                </select>
              </label>
              ${s.accounts.length ? `<label class="tx-filter"><span class="sr-only">Konto</span>
                <select id="txAccount" data-icon="wallet">
                  <option value="all">Alla konton</option>
                  ${s.accounts.map(a => `<option value="${a.id}" ${accountFilter === a.id ? 'selected' : ''}>${esc(a.name)}${a.archived ? ' (arkiverat)' : ''}</option>`).join('')}
                </select>
              </label>` : ''}
            </div>
            <div id="txList">${listHTML(s)}</div>`,
        })}`;
    },

    mount(root, s) {
      const refresh = () => {
        root.querySelector('#txList').innerHTML = listHTML(App.state);
        root.querySelector('#txCount').textContent = countLabel(App.state);
      };
      root.querySelectorAll('.filter-pill').forEach(b => b.addEventListener('click', () => {
        typeFilter = b.dataset.type; limit = PAGE_SIZE;
        root.querySelectorAll('.filter-pill').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        refresh();
      }));
      const accSel = root.querySelector('#txAccount');
      if (accSel) accSel.addEventListener('change', e => { accountFilter = e.target.value; limit = PAGE_SIZE; refresh(); });
      root.querySelector('#txMonthBtn').addEventListener('click', e => { e.stopPropagation(); openMonthPop(); });
      root.querySelector('#txCat').addEventListener('change', e => { catFilter = e.target.value; limit = PAGE_SIZE; refresh(); });
      const openEdit = row => { const tx = App.state.transactions.find(t => t.id === row.dataset.edit); if (tx) App.openTransactionDialog({ ...tx }); };
      root.querySelector('#txList').addEventListener('keydown', e => {
        const row = e.target.closest('[data-edit]');
        if (row && (e.key === 'Enter' || e.key === ' ') && e.target === row) { e.preventDefault(); openEdit(row); }
      });
      root.querySelector('#txNew').addEventListener('click', () => App.openTransactionDialog());
      root.querySelector('#txList').addEventListener('click', async e => {
        const sb = e.target.closest('[data-sort]');
        if (sb) { sort = nextSort(sb.dataset.sort); limit = PAGE_SIZE; refresh(); return; }
        if (e.target.closest('#txMore')) { limit += PAGE_SIZE; refresh(); return; }
        const btn = e.target.closest('.tx-del');
        if (!btn) { const row = e.target.closest('[data-edit]'); if (row) openEdit(row); return; }
        const tx = App.state.transactions.find(t => t.id === btn.dataset.id);
        if (!tx) return;
        if (!await App.confirm(`Ta bort ”${tx.title || tx.category}” (${fmt.money(tx.amount)})?`)) return;
        App.update(st => { st.transactions = st.transactions.filter(t => t.id !== tx.id); });
      });
    },
  });
})();
