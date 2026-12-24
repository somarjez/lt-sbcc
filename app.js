const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const peso = n => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
const weekOf = d => Math.ceil(+d.slice(8) / 7);
const monthName = m => new Date(m + '-15').toLocaleDateString('en-PH', { month: 'short', year: 'numeric' });
const total = a => a.reduce((t, x) => t + Math.round((x.total ?? x.amount) * 100), 0) / 100;
let filter = 'all', page = 1, q = '', data, admin = false, tx = [], logs = [], tab = 'Dashboard', month = today().slice(0, 7), person = '', size = 10, sort = null;
const icon = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const icons = { 'My Record': 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21c0-8 14-8 14 0M16 11l2 2 4-4', Monthly: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4', Dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z', Checklist: 'M9 6h11M9 12h11M9 18h11M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2', Expenses: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', Records: 'M5 4h14v16H5zM9 9h6M9 13h6', Distribution: 'M12 3v9h9A9 9 0 1 1 12 3M16 3.5A9 9 0 0 1 20.5 8H16z', Members: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21c0-8 14-8 14 0M17 4a4 4 0 0 1 0 7M18 15c3 1 4 3 4 6', Logs: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18' };

function toast(text) { $('#toast').innerHTML = `<span>${String(text).replace(/</g, '&lt;')}</span><button data-hide aria-label="Close notification">×</button>`; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').innerHTML = '', 8000); }
const blank = () => ({ month: '', week: '', from: '', to: '', status: '' });
let f = blank();
const hit = x => (!f.month || x.tx_date.startsWith(f.month)) && (!f.week || x.week === +f.week) && (!f.from || x.tx_date >= f.from) && (!f.to || x.tx_date <= f.to);
const pick = (key, label, list) => `<label>${label}<select data-f="${key}">${list.map(([v, l]) => `<option value="${v}" ${f[key] === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
const when = () => `<label>Month<input type="month" data-f="month" value="${f.month}"></label>` + pick('week', 'Week', [['', 'All weeks'], ...[1,2,3,4,5].map(w => [w, 'Week ' + w])]);
const clear = '<button data-clear>Clear filters</button>';
async function rows(table) { // Supabase caps each request at 1000 rows
  let out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await db.from(table).select('*').order('id', { ascending: false }).range(i, i + 999);
    if (error) throw error;
    out = out.concat(data);
    if (data.length < 1000 || table === 'logs') return out;
  }
}
async function load() {
  try {
    const { data: { session } } = await db.auth.getSession();
    admin = !!session && (await db.rpc('is_admin')).data === true;
    if (session && !admin) { await db.auth.signOut(); toast('That account is not an admin.'); }
    const res = await db.rpc('public_data');
    if (res.error) throw res.error;
    data = res.data;
    data.members.sort((a, b) => a.name.localeCompare(b.name));
    tx = admin ? await rows('tx') : [];
    logs = admin ? await rows('logs') : [];
    render();
  } catch (e) { $('main').innerHTML = `<section class="card grow" role="alert"><h2>Records didn’t load</h2><p>${navigator.onLine ? 'Something went wrong: ' + String(e.message).replace(/</g, '&lt;') : 'You’re offline. Reconnect, then try again.'}</p><p><button class="primary" data-retry>Try again</button></p></section>`; }
}
const who = id => data.members.find(m => m.id === id)?.name ?? '';
const card = (title, html, cls = '') => `<section class="card ${cls}">${title ? `<h2>${title}</h2>` : ''}${html}</section>`;
function table(head, body, cls = '', foot = []) {
  if (!body.length) return `<p class="empty">${q ? 'No names match your search.' : 'Nothing to show. Try clearing the filters.'}</p>`;
  const val = h => String(h).replace(/<[^>]*>|[₱,%]/g, '');
  if (sort && sort.c < head.length) body = [...body].sort((x, y) => sort.d * val(x[sort.c]).localeCompare(val(y[sort.c]), 'en', { numeric: true }));
  const pages = Math.ceil(body.length / size); page = Math.min(page, pages);
  const nums = [...Array(pages)].map((_, i) => i + 1).filter(n => n === 1 || n === pages || Math.abs(n - page) < 2);
  const th = (h, i) => h.startsWith('Action') ? `<th scope="col">${h}</th>` : `<th scope="col" aria-sort="${sort?.c === i ? (sort.d > 0 ? 'ascending' : 'descending') : 'none'}"><button data-sort="${i}">${h}<span>${sort?.c === i ? (sort.d > 0 ? '▲' : '▼') : '↕'}</span></button></th>`;
  const cell = (c, i) => `<td data-label="${head[i]}"><div>${c}</div></td>`;
  return `<div class="scroll"><table class="data ${cls}"><tr class="head">${head.map(th).join('')}</tr>${body.slice((page - 1) * size, page * size).map(r => `<tr>${r.map(cell).join('')}</tr>`).join('')}${foot.length ? `<tr class="foot">${foot.map(cell).join('')}</tr>` : ''}</table></div>
  <div class="pager"><span>${(page - 1) * size + 1}–${Math.min(page * size, body.length)} of ${body.length}</span><select data-size aria-label="Rows per page">${[10, 25, 50].map(n => `<option value="${n}" ${n === size ? 'selected' : ''}>${n} rows</option>`).join('')}</select><button data-page="${page - 1}" aria-label="Previous page" ${page === 1 ? 'disabled' : ''}>‹</button>${nums.map((n, i) => `${n - (nums[i - 1] || 0) > 1 ? '<span>…</span>' : ''}<button data-page="${n}" ${n === page ? 'aria-current="page"' : ''}>${n}</button>`).join('')}<button data-page="${page + 1}" aria-label="Next page" ${page === pages ? 'disabled' : ''}>›</button></div>`;
}
const chart = points => points.length ? `<div class="chart">${points.map(([m, v, label]) => `<div>${label}<i style="height:${v / Math.max(1, ...points.map(p => p[1])) * 80}%"></i>${monthName(m)}</div>`).join('')}</div>` : '<p class="empty">The graph appears after the first gift is recorded.</p>';
const match = name => name.toLowerCase().includes(q.toLowerCase());
const search = () => `<label>Search name<input id="q" type="search" value="${esc(q)}" placeholder="Start typing a name"></label>`;
const del = x => `<button data-edit="${x.id}">Edit</button> <button data-del="${x.id}">Delete</button>`;

function describe(l) {
  try {
    const [verb, t] = l.action.split(' ');
    const [a, b] = l.detail.split(/(?<=\}) -> (?=\{)/).map(j => JSON.parse(j));
    const r = b || a;
    const noun = t === 'members' ? 'member' : { ipon: 'contribution', expense: 'expense', carryover: 'carried-over amount' }[r.kind] || 'record';
    const name = t === 'members' ? r.name : r.item || who(r.member_id) || '';
    const show = { name: v => v, active: v => v ? 'active' : 'inactive', item: v => v, amount: peso, method: v => v, tx_date: v => v, week: v => 'week ' + v, receipt: v => v || 'none', member_id: who };
    const extra = b ? Object.keys(show).filter(k => a[k] !== b[k]).map(k => `${show[k](a[k])} → ${show[k](b[k])}`).join(', ')
      : t === 'tx' ? [peso(r.amount), r.week && 'week ' + r.week, r.method, r.tx_date].filter(Boolean).join(', ') : '';
    return `<strong>${{ INSERT: 'Added', UPDATE: 'Edited', DELETE: 'Deleted' }[verb]} ${noun}</strong> ${esc(name)}<br><small>${esc(extra)}</small>`;
  } catch { return esc(l.action); }
}
const views = {
  Dashboard() {
    const months = [...data.months].sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
    const got = total(data.months), spent = total(data.expenses), carry = +data.carry, fund = carry + got - spent;
    const givers = (m, w) => new Set(data.checks.filter(c => c.month === m && (!w || c.week === w)).map(c => c.member_id)).size;
    const active = data.members.filter(m => m.active).length, now = today().slice(0, 7);
    const joined = data.members.filter(m => m.active && data.checks.some(c => c.month === now && c.member_id === m.id)).length;
    const ring = (pct, label, color) => `<div class="ring" style="--p:${pct};--c:${color}" role="img" aria-label="${label}"><b>${Math.round(pct)}%</b></div><p>${label}</p>`;
    const max = Math.max(1, ...months.map(m => +m.total));
    return `<div class="bento">`
      + card('', `<span>Current fund</span><b class="big">${peso(fund)}</b><div class="meter" role="img" aria-label="Share of the fund still available"><i style="width:${carry + got ? Math.max(0, fund) / (carry + got) * 100 : 0}%"></i></div><small>${carry + got ? Math.round(Math.max(0, fund) / (carry + got) * 100) : 0}% of all money collected is still available</small><div class="tiles"><div><b>${peso(got)}</b>Contributed</div>${admin ? `<button data-carry title="Edit carried over"><b>${peso(carry)}</b>Carried over ✎</button>` : `<div><b>${peso(carry)}</b>Carried over</div>`}<button data-tab="Expenses"><b>${peso(spent)}</b>Expenses ›</button></div>`, 'dark s5')
      + card('Tribe total per month', `<p class="hint">Select a month to open its checklist.</p><div class="chart">${months.map(m => `<button data-month="${m.month}" title="Open ${monthName(m.month)} checklist"><span>${peso(m.total)}</span><i style="height:${m.total / max * 75}%"></i>${monthName(m.month)}</button>`).join('')}</div>`, 's7')
      + card(`Joined in ${monthName(now)}`, ring(active ? joined / active * 100 : 0, `${joined} of ${active} members`, '#0a0a0a') + `<button data-month="${now}">View checklist</button>`, 's3 center')
      + card('Members joining each week', `<div class="scroll"><table class="heat"><tr><th></th>${[1,2,3,4,5].map(w => `<th>W${w}</th>`).join('')}</tr>${months.slice(-6).map(m => `<tr><th>${monthName(m.month)}</th>${[1,2,3,4,5].map(w => { const n = givers(m.month, w); return `<td style="background:rgb(31 122 77/${n / Math.max(1, active)});color:${n > active / 2 ? '#fff' : '#000'}">${n}</td>`; }).join('')}</tr>`).join('')}</table></div>`, 's5')
      + card('Latest expenses', [...data.expenses].sort((a, b) => b.tx_date.localeCompare(a.tx_date)).slice(0, 4).map(e => `<p class="row"><span>${esc(e.item)}</span><b>${peso(e.amount)}</b></p>`).join('') || '<p class="empty">No expenses yet.</p>', 's4') + '</div>';
  },
  Checklist() {
    const mine = data.checks.filter(c => c.month === month), gave = p => mine.some(c => c.member_id === p.id);
    const all = data.members.filter(p => p.active || gave(p));
    const n = all.filter(gave).length;
    const list = all.filter(p => match(p.name) && (filter === 'all' || gave(p) === (filter === 'yes')));
    const chips = [['all', 'All', all.length], ['yes', 'Contributed', n], ['no', 'Not yet', all.length - n]].map(([k, l, c]) => `<button data-filter="${k}" aria-pressed="${filter === k}">${l} (${c})</button>`).join('');
    const body = list.map(p => [esc(p.name), gave(p) ? '<span class="pill ok">✓ Contributed</span>' : '<span class="pill wait">Not yet</span>', ...[1,2,3,4,5].map(w => mine.some(c => c.member_id === p.id && c.week === w) ? '<span class="yes" role="img" aria-label="Contributed">✓</span>' : '<span aria-label="Not recorded">·</span>')]);
    return card('', `<div class="bar"><div class="step"><button data-step="-1" aria-label="Previous month">‹</button><label>Month<input type="month" id="month" value="${month}"></label><button data-step="1" aria-label="Next month">›</button></div><div class="chips">${chips}</div>${search()}</div><div class="meter light" role="img" aria-label="${n} of ${all.length} contributed"><i style="width:${all.length ? n / all.length * 100 : 0}%"></i></div>` + table(['Name','This month','Week 1','Week 2','Week 3','Week 4','Week 5'], body, 'check status'), 'grow');
  },
  'My Record'() { // ticks only, never amounts
    const names = data.members.filter(p => p.active || data.checks.some(c => c.member_id === p.id));
    const mine = data.checks.filter(c => c.member_id === +person);
    const first = mine.map(c => c.month).sort()[0];
    const months = [...new Set(data.checks.map(c => c.month))].filter(m => first && m >= first).sort().reverse();
    const body = months.map(m => [`<span hidden>${m}</span>${monthName(m)}`, ...[1,2,3,4,5].map(w => mine.some(c => c.month === m && c.week === w) ? '<span class="yes" role="img" aria-label="Contributed">✓</span>' : '<span aria-label="Not recorded">·</span>')]);
    const select = `<label>Your name<select data-person><option value="">Choose your name</option>${names.map(p => `<option value="${p.id}" ${String(p.id) === person ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>`;
    const empty = `<p class="empty">${person ? 'No contributions recorded yet.' : 'Choose your name to see your weeks.'}</p>`;
    return card('', `<div class="bar">${select}</div>` + (body.length ? table(['Month','Week 1','Week 2','Week 3','Week 4','Week 5'], body, 'check') : empty), 'grow');
  },
  Monthly() {
    const cents = v => Math.round(v * 100);
    const months = [...new Set([...data.months.map(m => m.month), ...data.expenses.map(e => e.tx_date.slice(0, 7))])].sort();
    let balance = cents(data.carry);
    const body = months.map(m => {
      const got = cents(total(data.months.filter(x => x.month === m))), spent = cents(total(data.expenses.filter(e => e.tx_date.startsWith(m))));
      balance += got - spent;
      return [`<span hidden>${m}</span>${monthName(m)}`, peso(got / 100), peso(spent / 100), peso(balance / 100)];
    }).reverse();
    return card('', `<div class="bar"><strong>Carried over ${peso(data.carry)}</strong><strong>Current fund ${peso(balance / 100)}</strong></div>` + table(['Month','Collected','Expenses','Balance'], body, 'money'), 'grow');
  },
  'My Record'() { // ticks only, never amounts
    const names = data.members.filter(p => p.active || data.checks.some(c => c.member_id === p.id));
    const mine = data.checks.filter(c => c.member_id === +person);
    const first = mine.map(c => c.month).sort()[0];
    const months = [...new Set(data.checks.map(c => c.month))].filter(m => first && m >= first).sort().reverse();
    const body = months.map(m => [`<span hidden>${m}</span>${monthName(m)}`, ...[1,2,3,4,5].map(w => mine.some(c => c.month === m && c.week === w) ? '<span class="yes" role="img" aria-label="Contributed">✓</span>' : '<span aria-label="Not recorded">·</span>')]);
    const select = `<label>Your name<select data-person><option value="">Choose your name</option>${names.map(p => `<option value="${p.id}" ${String(p.id) === person ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>`;
    const empty = `<p class="empty">${person ? 'No contributions recorded yet.' : 'Choose your name to see your weeks.'}</p>`;
    return card('', `<div class="bar">${select}</div>` + (body.length ? table(['Month','Week 1','Week 2','Week 3','Week 4','Week 5'], body, 'check') : empty), 'grow');
  },
  Monthly() {
    const cents = v => Math.round(v * 100);
    const months = [...new Set([...data.months.map(m => m.month), ...data.expenses.map(e => e.tx_date.slice(0, 7))])].sort();
    let balance = cents(data.carry);
    const body = months.map(m => {
      const got = cents(total(data.months.filter(x => x.month === m))), spent = cents(total(data.expenses.filter(e => e.tx_date.startsWith(m))));
      balance += got - spent;
      return [`<span hidden>${m}</span>${monthName(m)}`, peso(got / 100), peso(spent / 100), peso(balance / 100)];
    }).reverse();
    return card('', `<div class="bar"><strong>Carried over ${peso(data.carry)}</strong><strong>Current fund ${peso(balance / 100)}</strong></div>` + table(['Month','Collected','Expenses','Balance'], body, 'money'), 'grow');
  },
  Expenses() {
    const list = (admin ? tx.filter(x => x.kind === 'expense') : data.expenses).filter(x => !f.month || x.tx_date.startsWith(f.month)).sort((a, b) => b.tx_date.localeCompare(a.tx_date));
    return card('', `<div class="bar"><label>Month<input type="month" data-f="month" value="${f.month}"></label>${clear}<strong>Total ${peso(total(list))}</strong></div>` + table(['Date','Item','Paid by','Amount', ...(admin ? ['Receipt','Action'] : [])], list.map(x => [x.tx_date, esc(x.item), x.method, peso(x.amount), ...(admin ? [esc(x.receipt), del(x)] : [])])), 'grow');
  },
  Records() {
    const list = tx.filter(x => x.kind === 'ipon' && match(who(x.member_id)) && hit(x)).sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.id - a.id);
    return card('', `<div class="bar">${search()}${when()}<label>From<input type="date" data-f="from" value="${f.from}"></label><label>To<input type="date" data-f="to" value="${f.to}"></label>${clear}<strong>Total ${peso(total(list))}</strong></div>` + table(['Date','Name','Week','Paid by','Amount','Action'], list.map(x => [x.tx_date, esc(who(x.member_id)), x.week, x.method, peso(x.amount), del(x)])), 'grow');
  },
  Members() {
    const timed = f.month || f.week, gave = p => tx.some(x => x.kind === 'ipon' && x.member_id === p.id && hit(x));
    const list = data.members.filter(p => match(p.name) && (!f.status || (f.status === 'active' ? p.active : f.status === 'inactive' ? !p.active : gave(p) === (f.status === 'yes'))));
    return card('', `<div class="bar">${search()}${when()}${pick('status', 'Show', [['', 'Everyone'], ['yes', 'Contributed'], ['no', 'Not yet'], ['active', 'Active'], ['inactive', 'Inactive']])}${clear}</div>` + table(['Name','Status', timed ? 'In selected period' : 'Ever contributed','Actions'], list.map(p => [esc(p.name), p.active ? 'Active' : 'Inactive', gave(p) ? '<span class="pill ok">✓ Contributed</span>' : '<span class="pill wait">Not yet</span>', `<button data-rename="${p.id}">Rename</button> <button data-toggle="${p.id}">${p.active ? 'Deactivate' : 'Activate'}</button>`])), 'grow');
  },
  Distribution() {
    const all = tx.filter(x => x.kind === 'ipon'), shown = all.filter(hit), grand = total(all);
    const share = v => grand ? (v / grand * 100).toFixed(1) + '%' : '0%';
    const weeks = [1,2,3,4,5].filter(w => !f.week || w === +f.week);
    const cells = list => [...weeks.map(w => { const v = total(list.filter(x => x.week === w)); return v ? peso(v) : ''; }), peso(total(list))];
    const body = data.members.filter(p => match(p.name)).map(p => { const mine = all.filter(x => x.member_id === p.id), t = total(mine); return [esc(p.name), ...cells(shown.filter(x => x.member_id === p.id)), peso(t), share(t)]; });
    const got = total(data.months), spent = total(data.expenses);
    const summary = [...data.months].sort((a, b) => a.month.localeCompare(b.month)).map(m => [monthName(m.month), m.total]).concat([['Contributed', got], ['Carried over', data.carry], ['Total', got + +data.carry], ['Expenses', spent], ['Current fund', got + +data.carry - spent]]);
    return card('Individual records', `<div class="bar">${search()}${when()}${clear}</div>` + table(['Name', ...weeks.map(w => 'W' + w), f.month ? monthName(f.month) : 'Selected', 'All time', 'Share'], body, '', q ? [] : ['<b>Total</b>', ...cells(shown), peso(grand), grand ? '100%' : '0%']), 'grow')
      + card('Collection summary', `<div class="sum">${summary.map(([l, v]) => `<p class="row"><span>${l}</span><b>${peso(v)}</b></p>`).join('')}</div>`);
  },
  Logs: () => card('', table(['When','Who','What happened','Action'], logs.map(l => [`<span hidden>${l.at}</span>` + new Date(l.at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }), esc(l.actor || 'Database'), describe(l), `<button data-dellog="${l.id}">Delete</button>`])), 'grow')
};
const info = { Dashboard: 'How the tribe’s fund is doing', Checklist: 'Who joined each week. Amounts stay private.', Expenses: 'Where the fund was used', 'My Record': 'The weeks you gave. No amounts are shown.', Monthly: 'Money in and out each month', Records: 'Individual contributions, visible to admins only', Distribution: 'Each member’s giving and share, admins only', Members: 'People in the tribe', Logs: 'The latest 1,000 changes' };
const cta = { Expenses: ['expense', 'Add expense'], Members: ['member', 'Add member'], Logs: ['logs', 'Delete by date'] };
function render() {
  if (!data) return;
  const tabs = ['Dashboard','Checklist','My Record','Monthly','Expenses', ...(admin ? ['Records','Distribution','Members','Logs'] : [])];
  if (!tabs.includes(tab)) tab = 'Dashboard';
  $('nav').innerHTML = tabs.map(t => `${t === 'Records' ? '<h3>Admin</h3>' : ''}<button data-tab="${t}" ${t === tab ? 'aria-current="page"' : ''}>${icon(icons[t])}<span>${t}</span></button>`).join('');
  $('#auth').textContent = admin ? 'Sign out' : 'Admin sign in';
  $('h1').textContent = tab; $('#sub').textContent = info[tab] + (data.updated ? ` · Updated as of ${new Date(data.updated).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' })}` : '');
  const action = admin && (tab in cta ? cta[tab] : ['ipon', 'Record Contribution']);
  $('#cta').hidden = !action;
  if (action) { $('#cta').dataset.add = action[0]; $('#cta').textContent = action[1]; }
  $('main').innerHTML = views[tab]();
  $('nav [aria-current]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

const field = (label, html) => `<label>${label}${html}</label>`;
function modal(title, fields, action, onSubmit) {
  const d = $('#modal');
  d.innerHTML = `<form><button type="button" class="x" data-close aria-label="Close">×</button><h2 id="mt">${title}</h2>${fields}<p class="err" role="alert"></p><button class="primary">${action}</button><button type="button" data-close>Cancel</button></form>`;
  d.querySelector('form').onsubmit = async ev => {
    ev.preventDefault();
    const b = ev.target.querySelector('.primary'); b.disabled = true; b.classList.add('busy'); b.setAttribute('aria-busy', 'true');
    const { error } = await onSubmit(Object.fromEntries(new FormData(ev.target)));
    if (error) { b.disabled = false; b.classList.remove('busy'); b.removeAttribute('aria-busy'); d.querySelector('.err').textContent = `That didn’t work: ${error.message}. Check the details and try again.`; return; }
    await load(); d.close(); if (title !== 'Admin sign in') toast('Changes saved');
  };
  d.showModal();
}
function add(kind, x = {}) {
  if (kind === 'member') return modal('Add member', field('Full name', '<input name="name" required>'), 'Add member', v => db.from('members').insert({ name: v.name.trim() }));
  if (kind === 'logs') return modal('Delete logs by date', '<p>Deleted logs can’t be recovered.</p>' + field('From', '<input name="from" type="datetime-local" required>') + field('To', '<input name="to" type="datetime-local" required>'), 'Delete logs',
    v => db.from('logs').delete().gte('at', new Date(v.from).toISOString()).lte('at', new Date(+new Date(v.to) + 59999).toISOString()));
  const date = x.tx_date || today();
  const options = (list, picked) => list.map(([v, l]) => `<option value="${v}" ${String(v) === String(picked) ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const first = kind === 'ipon'
    ? field('Member', `<select name="member_id" required><option value="">Choose a member</option>${options(data.members.filter(m => m.active || m.id === x.member_id).map(m => [m.id, m.name]), x.member_id)}</select>`) + field('Week', `<select name="week">${options([1,2,3,4,5].map(w => [w, 'Week ' + w]), x.week || weekOf(date))}</select>`)
    : field('What was bought', `<input name="item" value="${esc(x.item)}" required>`) + field('Receipt or reference', `<input name="receipt" value="${esc(x.receipt)}">`);
  const title = x.id ? (kind === 'ipon' ? 'Edit contribution' : 'Edit expense') : (kind === 'ipon' ? 'Record Contribution' : 'Add expense');
  modal(title, first + field('Amount (₱)', `<input name="amount" type="number" min="0.01" step="0.01" value="${x.amount ?? ''}" required>`) + field('Paid by', `<select name="method">${options(['Cash','GCash','Unspecified'].map(m => [m, m]), x.method || 'Cash')}</select>`) + field('Date', `<input name="tx_date" type="date" value="${date}" required>`),
    'Save', v => x.id ? db.from('tx').update(v).eq('id', x.id) : db.from('tx').insert({ ...v, kind }));
  if (kind === 'ipon') { const f = $('#modal form'); f.tx_date.onchange = () => f.week.value = weekOf(f.tx_date.value); }
}
function menu(open) { $('aside').classList.toggle('open', open); $('#burger').setAttribute('aria-expanded', open); }
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && $('aside').classList.contains('open')) { menu(false); $('#burger').focus(); } });
document.addEventListener('click', async ev => {
  if (!ev.target.closest('aside')) menu(false);
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (b.id === 'burger') return menu(!$('aside').classList.contains('open'));
  if (d.tab || b.id === 'auth') menu(false);
  if (d.tab) scrollTo(0, 0);
  if (d.sort) { const c = +d.sort; sort = sort?.c === c ? { c, d: -sort.d } : { c, d: 1 }; page = 1; render(); }
  if (d.step) { const t = new Date(month + '-15'); t.setMonth(t.getMonth() + +d.step); month = t.toISOString().slice(0, 7); page = 1; render(); }
  if (d.tab) { sort = null; tab = d.tab; page = 1; q = ''; f = blank(); if (tab === 'Distribution') f.month = today().slice(0, 7); render(); }
  if (d.hide !== undefined) $('#toast').innerHTML = '';
  if (d.clear !== undefined) { f = blank(); q = ''; page = 1; render(); }
  if (d.page) { page = +d.page; render(); }
  if (d.add) add(d.add);
  if (d.edit) { const x = tx.find(t => t.id === +d.edit); add(x.kind, x); }
  if (d.month) { sort = null; month = d.month; tab = 'Checklist'; page = 1; q = ''; filter = 'all'; render(); }
  if (d.filter) { filter = d.filter; page = 1; render(); }
  if (d.dellog) modal('Delete this log?', '<p>Deleted logs can’t be recovered.</p>', 'Delete log', () => db.from('logs').delete().eq('id', d.dellog));
  if (d.carry !== undefined) { const c = tx.find(t => t.kind === 'carryover'); modal('Carried-over amount', field('Amount (₱)', `<input name="amount" type="number" min="0.01" step="0.01" value="${c?.amount ?? ''}" required>`), 'Save', v => c ? db.from('tx').update(v).eq('id', c.id) : db.from('tx').insert({ ...v, kind: 'carryover', method: 'Unspecified', tx_date: today() })); }
  if (d.retry !== undefined) { b.disabled = true; b.classList.add('busy'); load(); }
  if (d.close !== undefined) $('#modal').close();
  if (d.del) modal('Delete this record?', '<p>This can’t be undone. The deletion is logged.</p>', 'Delete record', () => db.from('tx').delete().eq('id', d.del));
  if (d.rename) modal('Rename member', field('Full name', `<input name="name" value="${esc(who(+d.rename))}" required>`), 'Save name', v => db.from('members').update({ name: v.name.trim() }).eq('id', d.rename));
  if (d.toggle) { const m = data.members.find(m => m.id === +d.toggle); modal(`${m.active ? 'Deactivate' : 'Activate'} ${esc(m.name)}?`, '<p>Past records are kept.</p>', 'Confirm', () => db.from('members').update({ active: !m.active }).eq('id', m.id)); }
  if (b.id === 'auth') {
    if (admin) { b.classList.add('busy'); await db.auth.signOut(); await load(); b.classList.remove('busy'); }
    else modal('Admin sign in', field('Email', '<input name="email" type="email" required>') + field('Password', '<input name="password" type="password" required>'), 'Sign in', v => db.auth.signInWithPassword(v));
  }
});
document.addEventListener('change', ev => {
  const { id, value, dataset } = ev.target;
  if (dataset.size !== undefined) { size = +value; page = 1; render(); }
  if (dataset.person !== undefined) { person = value; page = 1; render(); }
  if (dataset.f) { f[dataset.f] = value; page = 1; render(); }
  if (id === 'month' && value) { month = value; page = 1; render(); }
});
document.addEventListener('input', ev => {
  if (ev.target.id !== 'q') return;
  const at = ev.target.selectionStart; q = ev.target.value; page = 1; render();
  const el = $('#q'); el.focus(); el.setSelectionRange(at, at);
});
const net = () => $('#offline').hidden = navigator.onLine;
addEventListener('online', () => { net(); load(); });
addEventListener('offline', net);
net(); load();
