// Översikt › Denna period – det viktigaste just nu: vad som finns kvar, vad som
// behöver ses över, kommande räkningar och hur målen går. Trender finns i fliken bredvid.
(() => {
  const { fmt, calc, ui, charts, esc, today, period } = App;
  const RANGES = [{ id: '1m', label: '1M', months: 1 }, { id: '3m', label: '3M', months: 3 }, { id: '6m', label: '6M', months: 6 }, { id: '1y', label: '1Å', months: 12 }];
  let devRange = '1m';
  let devAcc = null; // valt konto i Utveckling (standard: lönekontot)
  const devAccount = s => s.accounts.find(a => a.id === devAcc && !a.archived) || calc.defaultAccount();
  // Punkter för Utveckling: dagar i perioden (1M), annars veckor (3–6M) eller halvmånader (1Å)
  function devPoints(key, months) {
    const end = App.parseISO(App.iso(today()));
    const start = App.parseISO(period.range(App.addMonths(key, 1 - months)).start);
    const stepDays = months === 1 ? 1 : months <= 6 ? 7 : 14;
    const pts = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + stepDays)) pts.push(App.iso(d));
    if (pts[pts.length - 1] !== App.iso(end)) pts.push(App.iso(end));
    return pts;
  }

  App.page({
    id: 'oversikt',
    group: 'oversikt',
    tab: 'Denna period',
    title: 'Översikt',
    // Rubriken är månaden det gäller, under står hur många dagar som är kvar
    heading: () => fmt.cap(fmt.monthName(Number(period.current().slice(5)) - 1)),
    subtitle: () => { const d = period.daysLeft(period.current()); return `${d} ${d === 1 ? 'dag' : 'dagar'} kvar`; },
    hero: true,
    icon: 'home',

    render(s) {
      const now = today();
      const key = period.current();
      const monthIndex = Number(key.slice(5)) - 1;
      const monthName = fmt.monthName(monthIndex);
      const range = period.range(key);
      const rangeLabel = period.rangeLabel(key);
      const t = calc.monthTotals(key);
      const plannedTotal = calc.plannedTotal(key);
      const remainingShare = t.income > 0 ? t.net / t.income : 0;
      const daysLeft = period.daysLeft(key);
      const avgExp = calc.avgMonthlyExpense();
      const runway = avgExp > 0 ? calc.liquid() / avgExp : null;
      const periodBills = calc.billsInRange(range.start, range.end);
      const onTrack = t.net >= 0 && (plannedTotal === 0 || t.expense <= plannedTotal);

      // Nyckeltal med förändring mot förra perioden och en liten linje för de senaste sex perioderna
      const keys6 = Array.from({ length: 6 }, (_, i) => App.addMonths(key, i - 5));
      const hist = keys6.map(k => calc.monthTotals(k));
      const prev = hist[4];
      const change = (cur, before) => (before > 0 ? (cur - before) / before : null);
      const nwSeries = calc.netWorthSeries(keys6).map(x => x.value);
      const nwNow = calc.netWorth();
      const nwPrev = nwSeries[4];
      // Kvar att spendera följer kontosaldot men tar hänsyn till månadens obetalda räkningar
      const sp = calc.spendable(key);
      const r0 = App.parseISO(range.start), r1 = App.parseISO(range.end);
      const totalDays = Math.round((r1 - r0) / 864e5) + 1;
      const elapsed = Math.min(1, Math.max(0, (totalDays - daysLeft + 1) / totalDays));
      const stats = `
        <div class="grid-4">
          ${ui.stat({ label: 'Inkomst', icon: 'arrowUp', value: fmt.money0(t.income), trend: { change: change(t.income, prev.income) }, spark: hist.map(h => h.income), hint: rangeLabel ? '' : `I ${monthName}` })}
          ${ui.stat({ label: 'Utgifter', icon: 'arrowDown', value: fmt.money0(t.expense), trend: { change: change(t.expense, prev.expense), good: false }, spark: hist.map(h => h.expense), hint: t.saving ? `+ sparat ${fmt.money0(t.saving)}` : '' })}
          ${ui.stat({ label: 'Kvar att spendera', icon: 'wallet', value: sp ? fmt.money0(sp.left) : '–', hint: sp ? `${fmt.pct(elapsed)} av perioden` : 'Lägg till ett lönekonto', bar: sp ? elapsed : null })}
          ${ui.stat({ label: 'Nettoförmögenhet', icon: 'chart', value: fmt.money0(nwNow), trend: { change: change(nwNow, nwPrev) }, spark: [...nwSeries.slice(0, 5), nwNow] })}
        </div>`;

      // Utveckling: saldot på lönekontot över tid (1M = perioden dag för dag, annars per vecka/månad)
      const devCard = ui.card({
        title: '<span class="card-title-sans">Utveckling</span>',
        right: `<div class="dev-controls">${s.accounts.filter(a => !a.archived).length > 1 ? `<span class="select-pill dev-acc"><select id="devAcc" aria-label="Konto">${s.accounts.filter(a => !a.archived).map(a => `<option value="${a.id}" ${a.id === devAccount(s)?.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></span>` : ''}
          <div class="range-pills" role="tablist" aria-label="Tidsperiod">${RANGES.map(r => `<button type="button" class="range-pill" data-range="${r.id}" aria-pressed="${devRange === r.id}">${r.label}</button>`).join('')}</div></div>`,
        body: devAccount(s)
          ? `<div class="chart" id="dashDev"></div><p class="muted dev-sub">Saldo på <span id="devAccName">${esc(devAccount(s).name)}</span></p>`
          : ui.empty('Inget konto ännu', 'Lägg till ett lönekonto under Förmögenhet.'),
      });

      // Mål: det första sparmålet som en ring, med belopp och vad som är kvar
      const gl = calc.goals();
      const g0 = gl.find(g => g.target > 0 && g.current < g.target) || gl[0];
      const goalCard = ui.card({
        title: '<span class="card-title-sans">Mål</span>',
        right: '<a class="link" href="#/sparande">Se alla →</a>',
        body: g0 ? `<div class="goal-hero">
            <div id="dashGoalRing"></div>
            <div class="goal-hero-text">
              <p class="goal-hero-name">${esc(g0.name)}</p>
              <p class="goal-hero-sum">Spara ${fmt.money0(g0.target)}</p>
              <p class="muted">${fmt.money0(Math.max(0, g0.target - g0.current))} kvar</p>
              ${ui.progress(g0.target > 0 ? g0.current / g0.target : 0, 'var(--accent)')}
            </div>
          </div>` : ui.empty('Inga mål ännu', 'Skapa ett sparmål under Mål.'),
      });

      // Saker att se över: räkningar som passerat, kategorier över budget, konton på minus
      const todayISO = App.iso(now);
      const plan = calc.planned(key);
      const spent = calc.byCategory(calc.txInMonth(key));
      const alerts = [
        ...periodBills.filter(b => !b.isPaid && b.date < todayISO).map(b => `<b>${esc(b.name)}</b> skulle betalas ${fmt.date(b.date)} (${fmt.money0(b.amount)}). <a class="link" href="#/rakningar">Till räkningar</a>`),
        ...s.categories.filter(c => !calc.isSaving(c.name) && (Number(plan[c.name]) || 0) > 0 && (spent[c.name] || 0) > Number(plan[c.name]))
          .map(c => `<b>${esc(c.name)}</b> är ${fmt.money0(spent[c.name] - Number(plan[c.name]))} över budget.`),
        ...calc.accounts().filter(a => a.balance < 0).map(a => `<b>${esc(a.name)}</b> är på minus (${fmt.money0(a.balance)}).`),
      ];
      const alertCard = alerts.length ? ui.card({
        overline: 'Att se över', title: alerts.length === 1 ? '1 sak' : `${alerts.length} saker`,
        body: `<ul class="dash-alerts">${alerts.map(a => `<li><span>${a}</span></li>`).join('')}</ul>`,
      }) : '';

      // Sparkvot: det du sparat (utgifter i sparkategorier) plus det som är kvar, delat med inkomsten.
      // En överföring till sparandet höjer alltså kvoten i stället för att sänka den.
      const saved = t.saving;
      const saveRate = t.income > 0 ? (saved + t.net) / t.income : 0;
      const strip = ui.strip([
        { label: 'Sparkvot', value: t.income > 0 ? fmt.pct(saveRate, 1) : '–', hint: t.income > 0 ? `Sparat ${fmt.money0(saved)} + kvar ${fmt.money0(Math.max(0, t.net))}` : '' },
        { label: 'Utrymme per dag', value: fmt.money(Math.max(0, t.net) / daysLeft), hint: `${daysLeft} dagar kvar` },
        { label: 'Buffert räcker', value: runway == null ? '–' : `${fmt.num(runway, 1)} mån` },
        { label: 'Månadens hälsa', value: `<span class="${onTrack ? 'health-ok' : 'health-warn'}">${onTrack ? 'I fas' : 'Se över'}</span>`, hint: t.income > 0 ? `${fmt.pct(Math.max(0, remainingShare))} av inkomsten kvar` : '' },
      ]);

      const byCat = calc.byCategory(calc.txInMonth(key));
      const catItems = s.categories.filter(c => !calc.isSaving(c.name)).map(c => ({ name: c.name, color: c.color, value: byCat[c.name] || 0 }))
        .concat(Object.keys(byCat).filter(n => !s.categories.some(c => c.name === n)).map(n => ({ name: n, color: '#8b8178', value: byCat[n] })));

      const spending = `
        <div class="grid-2-1">
          ${ui.card({
            overline: rangeLabel ? `Utgifter ${rangeLabel}` : 'Utgifter', title: 'Per kategori',
            body: t.expense > 0
              ? `<div class="donut-wrap"><div id="dashDonut"></div>${charts.donutLegend(catItems)}</div>`
              : ui.empty('Inga utgifter ännu', `Utgifter i ${monthName} visas här.`),
          })}
          ${ui.card({
            overline: 'Budget', title: 'Använd budget',
            body: plannedTotal > 0 ? '<div id="dashBudget" class="center"></div>' : ui.empty('Ingen budget satt', 'Planera månaden under Budget.'),
          })}
        </div>`;

      // Sparmål fylls på, skulder betalas av: båda visas som framsteg mot målet
      const progressRows = [
        ...calc.goals().map(g => ({ name: g.name, share: g.target > 0 ? g.current / g.target : 0, text: `${fmt.money(g.current)} av ${fmt.money(g.target)}`, color: 'var(--dark)' })),
        ...calc.debts().filter(d => d.balance > 0).map(d => {
          const start = Math.max(0, (Number(d.original) || 0) + (Number(d.adjust) || 0));
          return { name: calc.debtLabel(d), share: start > 0 ? d.paid / start : 0, text: `${fmt.money(d.balance)} kvar att betala`, color: 'var(--caramel)' };
        }),
      ];
      const goals = ui.card({
        overline: 'Mål', title: 'Sparmål och skulder',
        right: '<a class="link" href="#/sparande">Alla mål</a>',
        body: progressRows.length
          ? `<ul class="rows goal-rows">${progressRows.map(g => `<li><div style="flex:1;min-width:0">
                  <div class="goal-line"><b>${esc(g.name)}</b><span class="pct">${fmt.pct(g.share)}</span></div>
                  ${ui.progress(g.share, g.color)}
                  <p class="muted">${g.text}</p>
                </div></li>`).join('')}</ul>`
          : ui.empty('Inga mål ännu', 'Skapa ett sparmål eller lägg in en skuld under Mål.'),
      });

      const upcoming = ui.card({
        overline: 'Härnäst', title: 'Kommande räkningar',
        right: '<a class="link" href="#/rakningar">Kalender</a>',
        body: periodBills.length
          ? `<ul class="rows">${periodBills.map(b => {
              const d = App.parseISO(b.date);
              return `<li>
                <span class="date-badge ${b.debtId ? 'date-badge-dark' : ''}"><b>${d.getDate()}</b><small>${fmt.monthShort(d.getMonth())}</small></span>
                <div style="flex:1;min-width:0"><b>${esc(b.name)}</b><p class="muted">${b.debtId ? (b.recurrence === 'once' ? 'Skuld att betala' : 'Månatlig avbetalning') : recurrenceLabel(b.recurrence)}${b.isPaid ? ' · Betald' : ''}</p></div>
                <span class="amount" style="font-size:17px">${fmt.money0(b.amount)}</span>
              </li>`;
            }).join('')}</ul>`
          : ui.empty('Inga räkningar denna period', 'Lägg till räkningar under Räkningar.'),
      });

      return `${stats}<div class="grid-2-1">${devCard}${goalCard}</div>${strip}${alertCard}${spending}<div class="grid-2">${upcoming}${goals}</div>`;
    },

    mount(root, s) {
      const drawDev = () => {
        const acc = devAccount(App.state);
        const el = root.querySelector('#dashDev');
        if (!el || !acc) return;
        const r = RANGES.find(x => x.id === devRange);
        const pts = devPoints(period.current(), r.months);
        const values = pts.map(d => calc.balances(d)[acc.id] || 0);
        const lbl = d => { const x = App.parseISO(d); return `${x.getDate()} ${fmt.monthShort(x.getMonth())}`; };
        charts.line(el, { labels: pts.map(lbl), tooltipLabels: pts.map(d => fmt.date(d)), values, height: 210, name: acc.name, label: `Saldo på ${acc.name}` });
      };
      drawDev();
      root.querySelector('#devAcc')?.addEventListener('change', e => {
        devAcc = e.target.value;
        const n = root.querySelector('#devAccName'); if (n) n.textContent = devAccount(App.state).name;
        drawDev();
      });
      root.querySelectorAll('.range-pill').forEach(b => b.addEventListener('click', () => {
        devRange = b.dataset.range;
        root.querySelectorAll('.range-pill').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        drawDev();
      }));
      const gl = calc.goals();
      const g0 = gl.find(g => g.target > 0 && g.current < g.target) || gl[0];
      if (g0) charts.ring(root.querySelector('#dashGoalRing'), { share: g0.target > 0 ? g0.current / g0.target : 0, size: 128, stroke: 12, color: 'var(--accent)', center: { value: fmt.pct(g0.target > 0 ? g0.current / g0.target : 0) } });

      const key = period.current();
      const byCat = calc.byCategory(calc.txInMonth(key));
      const items = s.categories.filter(c => !calc.isSaving(c.name)).map(c => ({ name: c.name, color: c.color, value: byCat[c.name] || 0 }))
        .concat(Object.keys(byCat).filter(n => !s.categories.some(c => c.name === n)).map(n => ({ name: n, color: '#8b8178', value: byCat[n] })));
      const t = calc.monthTotals(key);
      charts.donut(root.querySelector('#dashDonut'), { items, center: { label: 'Totalt', value: fmt.money0(t.expense) }, size: 190, label: 'Utgifter per kategori' });

      const planned = calc.plannedTotal(key);
      const share = planned > 0 ? t.expense / planned : 0;
      charts.ring(root.querySelector('#dashBudget'), {
        share, size: 180, color: share > 1 ? 'var(--rose)' : 'var(--dark)',
        center: { value: fmt.pct(share), label: 'Använt', sub: share <= 1 ? `Kvar ${fmt.money0(planned - t.expense)}` : `Över ${fmt.money0(t.expense - planned)}` },
      });    },
  });

  function recurrenceLabel(r) {
    return { monthly: 'Varje månad', yearly: 'Varje år', once: 'En gång' }[r] || '';
  }
})();
