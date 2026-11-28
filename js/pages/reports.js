// Rapporter & insikter – trender och fördelning över en period.
(() => {
  const { fmt, calc, ui, charts, esc, sum, ym, today, addMonths, COLORS } = App;
  const SAVE = '#80A98B'; // sparandets färg (samma som i transaktionslistan)
  let period = 'year'; // 'year' | '12m'

  function monthKeys() {
    const now = today();
    if (period === '12m') {
      const cur = App.period.current();
      return Array.from({ length: 12 }, (_, i) => addMonths(cur, i - 11));
    }
    return Array.from({ length: 12 }, (_, i) => `${App.period.current().slice(0, 4)}-${App.pad2(i + 1)}`);
  }
  const label = key => fmt.monthShort(Number(key.slice(5)) - 1);
  const longLabel = key => fmt.cap(fmt.month(key));

  function data(s) {
    const keys = monthKeys();
    const months = keys.map(k => { const t = calc.monthTotals(k); return { key: k, ...t, savings: t.saving }; });
    const from = App.period.range(keys[0]).start, to = App.period.range(keys[11]).end;
    const tx = s.transactions.filter(t => t.date >= from && t.date <= to);
    // Sparande är inte en utgift: bara riktiga utgifter i "Vart pengarna tog vägen"
    const byCat = Object.fromEntries(Object.entries(calc.byCategory(tx)).filter(([n]) => !calc.isSaving(n)));
    const catItems = s.categories.filter(c => !calc.isSaving(c.name)).map(c => ({ name: c.name, color: c.color, value: byCat[c.name] || 0 }))
      .concat(Object.keys(byCat).filter(n => !s.categories.some(c => c.name === n)).map(n => ({ name: n, color: '#8b8178', value: byCat[n] })));
    let running = 0;
    const savingsCum = months.map(m => (running += m.savings));

    // Skuldbetalningar per månad (transaktioner kopplade till skulder)
    const payments = s.transactions.filter(t => t.date >= from && t.date <= to && calc.debtOf(t)).map(t => ({ date: t.date, amount: t.amount, debt: calc.debtOf(t).name }));
    const payByMonth = keys.map(k => sum(payments.filter(p => p.date && App.period.keyOf(p.date) === k).map(p => p.amount)));

    const hist = new Set(calc.historyKeys(24));
    const nw = calc.netWorthSeries(keys.filter(k => hist.has(k)));
    const nwLabels = nw.map(x => label(x.key));
    const nwValues = nw.map(x => x.value);

    return { keys, months, tx, catItems, totalSpent: sum(Object.values(byCat)), savingsCum, payments, payByMonth, nwLabels, nwValues };
  }

  App.page({
    id: 'rapporter',
    group: 'oversikt',
    tab: 'Trender',
    title: 'Trender',
    heading: 'Trender',
    subtitle: () => (period === 'year' ? `Hittills i år` : 'Senaste 12 månaderna'),
    hero: true,
    icon: 'report',

    render(s) {
      const d = data(s);
      const hasTx = d.tx.length > 0;
      const periodLabel = period === 'year' ? 'I år' : 'Senaste 12 månaderna';
      const principal = sum(d.payments.map(p => p.amount));

      // Samma upplägg som Denna period: nyckeltal med minigraf överst, periodval bredvid diagrammen
      const tot = k => sum(d.months.map(m => m[k]));
      const half = Math.floor(d.months.length / 2);
      const halves = k => [sum(d.months.slice(0, half).map(m => m[k])), sum(d.months.slice(half).map(m => m[k]))];
      const chg = ([a, b]) => (a > 0 ? (b - a) / a : null);
      const nwFirst = d.nwValues[0], nwLast = d.nwValues[d.nwValues.length - 1];
      const select = `<div class="range-pills" role="tablist" aria-label="Period">${[['year', 'I år'], ['12m', '12 mån']].map(([v, l]) => `<button type="button" class="range-pill" data-period="${v}" aria-pressed="${period === v}">${l}</button>`).join('')}</div>`;
      const kpis = `<div class="grid-4">
          ${ui.stat({ label: 'Inkomster', icon: 'arrowUp', value: fmt.money0(tot('income')), trend: { change: chg(halves('income')) }, spark: d.months.map(m => m.income), hint: periodLabel })}
          ${ui.stat({ label: 'Utgifter', icon: 'arrowDown', value: fmt.money0(tot('expense')), trend: { change: chg(halves('expense')), good: false }, spark: d.months.map(m => m.expense), hint: periodLabel })}
          ${ui.stat({ label: 'Sparat', icon: 'trend', value: fmt.money0(tot('saving')), trend: { change: chg(halves('saving')) }, spark: d.savingsCum, hint: periodLabel })}
          ${ui.stat({ label: 'Nettoförmögenhet', icon: 'chart', value: fmt.money0(calc.netWorth()), trend: { change: nwFirst > 0 ? (nwLast - nwFirst) / nwFirst : null }, spark: d.nwValues.length > 1 ? d.nwValues : null })}
        </div>`;

      const spending = ui.card({
        title: '<span class="card-title-sans">Utgifter per månad</span>', right: select,
        body: hasTx
          ? `<div class="chart" id="repSpending"></div>${ui.tableView(['Månad', 'Utgifter'], d.months.map(m => [longLabel(m.key), fmt.money0(m.expense)]))}`
          : ui.empty('Ditt diagram visas här när du har lagt in data.', 'Lägg till en transaktion för att börja.'),
      });

      const where = ui.card({
        overline: 'Kategorier', title: 'Vart pengarna tog vägen',
        body: d.totalSpent > 0
          ? `<div class="donut-wrap"><div id="repDonut"></div>${charts.donutLegend(d.catItems)}</div>`
          : ui.empty('Inga utgifter under perioden'),
      });

      const cashflow = ui.card({
        overline: 'Kassaflöde', title: 'Inkomster, utgifter och sparande',
        right: ui.legend([{ name: 'Inkomster', color: COLORS.income }, { name: 'Utgifter', color: COLORS.expense }, { name: 'Sparande', color: SAVE }]),
        body: hasTx
          ? `<div class="chart" id="repCashflow"></div>${ui.tableView(['Månad', 'Inkomster', 'Utgifter', 'Sparande'], d.months.map(m => [longLabel(m.key), fmt.money0(m.income), fmt.money0(m.expense), fmt.money0(m.saving)]))}`
          : ui.empty('Inget kassaflöde ännu'),
      });

      const savings = ui.card({
        overline: 'Sparande', title: 'Sparandets utveckling',
        right: `<span class="amount rep-head-amount">${fmt.money(calc.totalSaved())}</span>`,
        body: d.savingsCum[d.savingsCum.length - 1] > 0
          ? `<div class="chart" id="repSavings"></div><p class="muted" style="margin-top:8px">Ackumulerade insättningar i dina sparkategorier under perioden.</p>`
          : ui.empty('Inget sparande registrerat', 'Utgifter i dina sparkategorier visas här.'),
      });

      const position = ui.card({
        overline: 'Skulder & nettoförmögenhet', title: 'Position över tid',
        body: `
          <p class="overline rep-sub">Skuldminskning</p>
          ${d.payments.length ? '' : `<p class="muted">Skuldhistoriken visas när du har registrerat betalningar på dina skulder.</p>`}
          <div class="rep-mini">
            ${ui.stat({ label: 'Betalt på skulder', value: fmt.money(principal) })}
          </div>
          <p class="overline rep-sub">Nettoförmögenhet</p>
          ${d.nwValues.length ? '<div class="chart" id="repNetWorth"></div>' : ui.empty('Ingen historik ännu', 'Historiken räknas fram från dina konton och skulder.')}`,
      });

      const monthly = ui.card({
        overline: 'Betalningshistorik', title: 'Total månadsbetalning',
        body: sum(d.payByMonth) > 0
          ? `<div class="chart" id="repPayments"></div>`
          : ui.empty('Ditt diagram visas här när du har lagt in data.', 'Registrera en betalning under Mål › Skulder för att börja.'),
      });

      return `${kpis}${spending}<div class="grid-2">${where}${cashflow}</div><div class="grid-2">${savings}${position}</div>${monthly}`;
    },

    mount(root, s) {
      const d = data(s);
      root.querySelectorAll('[data-period]').forEach(b => b.addEventListener('click', () => { period = b.dataset.period; App.render(); }));
      const labels = d.keys.map(label);
      const tips = d.keys.map(longLabel);
      charts.bars(root.querySelector('#repSpending'), {
        label: 'Utgifter per månad', labels, tooltipLabels: tips, wide: true,
        series: [{ name: 'Utgifter', color: COLORS.expense, values: d.months.map(m => m.expense) }],
      });
      charts.donut(root.querySelector('#repDonut'), {
        items: d.catItems, center: { label: 'Totalt', value: fmt.money0(d.totalSpent) }, size: 180, label: 'Utgifter per kategori',
      });
      charts.bars(root.querySelector('#repCashflow'), {
        label: 'Inkomster, utgifter och sparande', labels, tooltipLabels: tips, height: 220,
        series: [
          { name: 'Inkomster', color: COLORS.income, values: d.months.map(m => m.income) },
          { name: 'Utgifter', color: COLORS.expense, values: d.months.map(m => m.expense) },
          { name: 'Sparande', color: SAVE, values: d.months.map(m => m.saving) },
        ],
      });
      charts.bars(root.querySelector('#repSavings'), {
        label: 'Ackumulerat sparande', labels, tooltipLabels: tips, wide: true, height: 220,
        series: [{ name: 'Sparat', color: COLORS.dark, values: d.savingsCum }],
      });
      charts.bars(root.querySelector('#repNetWorth'), {
        label: 'Nettoförmögenhet', labels: d.nwLabels, wide: true, height: 160, plotBg: 'var(--plot-bg)',
        series: [{ name: 'Nettoförmögenhet', color: COLORS.dark, values: d.nwValues }],
      });
      charts.bars(root.querySelector('#repPayments'), {
        label: 'Skuldbetalningar per månad', labels, tooltipLabels: tips, wide: true,
        series: [{ name: 'Betalt', color: COLORS.dark, values: d.payByMonth }],
      });
    },
  });
})();
