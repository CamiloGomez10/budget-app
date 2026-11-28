// Sparande & buffertar – sparmål som fylls på av kopplade transaktioner.
// Sparat = startbelopp + transaktioner kopplade till målet (direkt eller via kategori).
(() => {
  const { fmt, calc, ui, charts, esc, uid, iso, today, sum } = App;
  const GOAL_COLORS = ['var(--dark)', 'var(--caramel)', 'var(--rose)', 'var(--table-head)'];

  const accountOptions = (s, selected) =>
    `<option value="">Inget kopplat konto</option>${s.accounts.filter(a => !a.archived || a.id === selected).map(a => `<option value="${a.id}" ${a.id === selected ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}`;

  // Kategorier som kan fylla på ett mål: sparande/framtid, plus de som redan är kopplade
  function savingCategories(s) {
    const linked = new Set(s.goals.flatMap(g => g.categories || []));
    return s.categories.filter(c => calc.isSaving(c.name) || linked.has(c.name));
  }

  function goalFields(s, g = {}) {
    const cats = savingCategories(s);
    const mine = g.categories || [];
    const taken = name => s.goals.find(x => x.id !== g.id && (x.categories || []).includes(name));
    return `
      ${ui.field('Namn', `<input name="name" required value="${esc(g.name ?? '')}" placeholder="t.ex. Buffert">`)}
      <div class="form-grid">
        ${ui.field('Målbelopp', ui.moneyInput(`name="target" min="0" value="${g.target ?? 0}"`))}
        ${ui.field('Redan sparat när du började', ui.moneyInput(`name="startAmount" step="any" value="${g.startAmount ?? 0}"`))}
      </div>
      ${ui.field('Måldatum', `<input type="date" name="date" value="${g.date || ''}">`)}
      ${ui.field('Kopplat konto', `<select name="accountId">${accountOptions(s, g.accountId)}</select>`)}
      ${cats.length ? `<div class="field"><span class="field-label">Fylls på av kategori</span>
        <div class="acc-checks">${cats.map(c => {
          const other = taken(c.name);
          return `<label class="check"><input type="checkbox" name="categories" value="${esc(c.name)}" ${mine.includes(c.name) ? 'checked' : ''}> ${esc(c.name)}${other ? ` <span class="muted">(nu: ${esc(other.name)})</span>` : ''}</label>`;
        }).join('')}</div>
        <span class="muted">Alla utgifter i kategorin räknas automatiskt till målet. Du kan också koppla enstaka transaktioner till målet.</span></div>` : ''}
      ${ui.field('Anteckningar', `<textarea name="notes">${esc(g.notes || '')}</textarea>`)}
      <div class="field"><span class="field-label">Bild (valfritt)</span>
        <input type="file" name="image" accept="image/*" class="file-input">
        ${g.image ? '<label class="check"><input type="checkbox" name="removeImage"> Ta bort nuvarande bild</label>' : ''}
      </div>`;
  }
  // Bilden skalas ner och sparas som JPEG i datan (så att den följer med till molnet)
  function imageFrom(file) {
    return new Promise(resolve => {
      if (!file || !file.size || !/^image\//.test(file.type)) return resolve(null);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 720 / img.width);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => resolve(null);
      img.src = URL.createObjectURL(file);
    });
  }
  // Bakgrund för mål utan bild: en lugn ton som är unik för målets namn
  const coverStyle = g => {
    if (g.image) return `background-image:url(${g.image})`;
    let h = 0; for (const ch of String(g.name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
    const hue = 16 + (h % 22); // varma bruna toner
    return `background-image:linear-gradient(140deg, hsl(${hue} 22% 24%), hsl(${hue} 18% 11%))`;
  };
  const readGoal = f => ({
    name: String(f.get('name')).trim() || 'Mål',
    target: Math.abs(Number(f.get('target')) || 0),
    startAmount: Number(f.get('startAmount')) || 0,
    categories: f.getAll('categories').map(String),
    date: f.get('date') || '',
    accountId: f.get('accountId') || '',
    notes: String(f.get('notes') || '').trim(),
  });
  // En kategori kan bara fylla på ett mål åt gången
  const claim = (st, id, cats) => st.goals.forEach(g => { if (g.id !== id) g.categories = (g.categories || []).filter(c => !cats.includes(c)); });

  // Nytt mål i en ruta (formuläret syns bara då)
  function openNewGoal() {
    App.formDialog({
      overline: 'Mål', title: 'Nytt mål', submit: 'Skapa mål', body: goalFields(App.state),
      onSubmit(f) {
        const g = readGoal(f);
        imageFrom(f.get('image')).then(image => App.update(st => {
          const id = uid(); claim(st, id, g.categories); st.goals.push({ id, ...g, ...(image ? { image } : {}) });
        }));
      },
    });
  }

  App.page({
    id: 'sparande',
    group: 'mal',
    tab: 'Sparmål',
    title: 'Sparande & buffertar',
    subtitle: 'Sparmål och skulder – följ din progress.',
    action: { label: 'Nytt mål', run: () => openNewGoal() }, // formuläret visas bara i rutan
    icon: 'piggy',

    render(s) {
      const goals = calc.goals();
      const saved = sum(goals.map(g => g.current));
      const target = sum(goals.map(g => g.target));

      const total = s.goals.length ? ui.card({
        body: `<div class="goal-total-row"><div id="goalRing"></div>
          <div><p class="overline">Totalt framsteg</p><p class="goal-total-sum">${fmt.money0(saved)} <span class="muted">av ${fmt.money0(target)}</span></p>
          <p class="muted">${s.goals.length} ${s.goals.length === 1 ? 'mål' : 'mål'} · ${fmt.money0(Math.max(0, target - saved))} kvar totalt</p></div></div>`,
      }) : '';

      const list = goals.length ? `<div class="goal-cards">${goals.map(g => {
          const share = g.target > 0 ? g.current / g.target : 0;
          const history = calc.goalTx(g.id);
          const source = [(g.categories || []).length ? `Fylls på av ${g.categories.join(', ')}` : '', g.accountId ? calc.accountName(g.accountId) : ''].filter(Boolean).map(esc).join(' · ');
          return `<article class="goal-card">
            <div class="goal-cover ${g.image ? 'has-image' : ''}" style="${coverStyle(g)}"></div>
            <div class="goal-card-body">
              <div class="goal-card-head">
                <h3 class="goal-card-name">${esc(g.name)}</h3>
                <button class="icon-btn" data-edit="${g.id}" aria-label="Redigera ${esc(g.name)}">${ui.icon('cog', 15)}</button>
              </div>
              <div class="goal-card-line"><span class="goal-card-target">${fmt.money0(g.target)}</span><span class="goal-card-pct">${fmt.pct(share)}</span></div>
              ${ui.progress(share, 'var(--accent)')}
              <p class="muted goal-card-sub">${fmt.money0(g.current)} / ${fmt.money0(g.target)} · ${fmt.money0(Math.max(0, g.target - g.current))} kvar${g.date ? ` · ${fmt.date(g.date)}` : ''}</p>
              ${source ? `<p class="muted goal-card-src">${source}</p>` : ''}
              <div class="goal-actions">
                <button class="btn btn-small btn-primary" data-add="${g.id}">Sätt in</button>
                <button class="btn btn-small" data-edit="${g.id}">Redigera</button>
                <button class="icon-btn" data-delete="${g.id}" aria-label="Ta bort ${esc(g.name)}">${ui.icon('x', 14)}</button>
              </div>
              <details class="goal-history">
                <summary>Insättningar och uttag${history.length ? ` (${history.length})` : ''}</summary>
                ${Number(g.startAmount) ? `<p class="muted">Startbelopp: ${fmt.money(g.startAmount)}</p>` : ''}
                ${history.length
                  ? `<ul class="rows">${history.map(h => `<li class="tx-row" data-tx="${h.id}"><span class="muted">${fmt.date(h.date)}</span><span style="flex:1">${esc(h.title || h.category)}</span><b class="${h.amount < 0 ? 'neg' : 'pos'}">${h.amount < 0 ? '−' : '+'}${fmt.money(Math.abs(h.amount))}</b></li>`).join('')}</ul>`
                  : '<p class="muted">Inga transaktioner kopplade ännu.</p>'}
              </details>
            </div>
          </article>`;
        }).join('')}</div>` : ui.card({ body: ui.empty('Inga mål ännu', 'Skapa ditt första mål i formuläret nedan.') });

      return `${total}${list}`;
    },

    mount(root) {
      const goals = calc.goals();
      const saved = sum(goals.map(g => g.current));
      const target = sum(goals.map(g => g.target));
      const share = target > 0 ? saved / target : 0;
      charts.ring(root.querySelector('#goalRing'), { share, size: 96, stroke: 12, color: 'var(--accent)', center: { value: fmt.pct(share) } });

      root.addEventListener('click', async e => {
        const row = e.target.closest('[data-tx]');
        if (row) { const t = App.state.transactions.find(x => x.id === row.dataset.tx); if (t) App.openTransactionDialog({ ...t }); return; }
        const btn = e.target.closest('button');
        if (!btn) return;
        const goal = id => App.state.goals.find(g => g.id === id);
        if (btn.dataset.add) {
          // Insättningen blir en vanlig transaktion, så att konton och budget följer med
          const g = goal(btn.dataset.add);
          const cat = (g.categories || [])[0] || savingCategories(App.state)[0]?.name || App.state.categories[0]?.name;
          App.openTransactionDialog({ type: 'expense', category: cat, goalId: g.id, title: `Till ${g.name}` });
        } else if (btn.dataset.edit) {
          const g = goal(btn.dataset.edit);
          App.formDialog({
            overline: 'Mål', title: 'Redigera mål', body: goalFields(App.state, g),
            onSubmit(f) {
              const next = readGoal(f);
              const file = f.get('image'), remove = f.get('removeImage') === 'on';
              imageFrom(file).then(image => App.update(st => {
                const x = st.goals.find(y => y.id === g.id);
                claim(st, g.id, next.categories);
                Object.assign(x, next);
                if (image) x.image = image; else if (remove) delete x.image;
              }));
            },
          });
        } else if (btn.dataset.delete) {
          const g = goal(btn.dataset.delete);
          if (await App.confirm(`Ta bort målet "${g.name}"?`)) App.update(st => { st.goals = st.goals.filter(x => x.id !== g.id); });
        }
      });

    },
  });
})();
