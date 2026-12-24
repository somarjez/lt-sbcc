const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const peso = n => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
const weekOf = d => Math.ceil(+d.slice(8) / 7);
const monthName = m => new Date(m + '-15').toLocaleDateString('en-PH', { month: 'short', year: 'numeric' });
const total = a => a.reduce((t, x) => t + Math.round((x.total ?? x.amount) * 100), 0) / 100;
let filter = 'all', page = 1, q = '', data, admin = false, tx = [], logs = [], tab = 'Dashboard', month = today().slice(0, 7), person = '';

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
  const pages = Math.ceil(body.length / 10); page = Math.min(page, pages);
  return `<div class="scroll"><table class="${cls}"><tr>${head.map(h => `<th scope="col">${h}</th>`).join('')}</tr>${body.slice((page - 1) * 10, page * 10).map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}${foot.length ? `<tr class="foot">${foot.map(c => `<td>${c}</td>`).join('')}</tr>` : ''}</table></div>
  <div class="pager"><span>${(page - 1) * 10 + 1}–${Math.min(page * 10, body.length)} of ${body.length}</span><button data-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>Previous</button><span>Page ${page} of ${pages}</span><button data-page="${page + 1}" ${page === pages ? 'disabled' : ''}>Next</button></div>`;
}
const chart = points => points.length ? `<div class="chart">${points.map(([m, v, label]) => `<div>${label}<i style="height:${v / Math.max(1, ...points.map(p => p[1])) * 80}%"></i>${monthName(m)}</div>`).join('')}</div>` : '<p class="empty">The graph appears after the first gift is recorded.</p>';
const match = name => name.toLowerCase().includes(q.toLowerCase());
const search = () => `<label>Search name<input id="q" type="search" value="${esc(q)}" placeholder="Type, then press Enter"></label>`;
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
    let run = 0; const points = data.months.sort((a, b) => a.month.localeCompare(b.month)).map(m => run += +m.total);
    const line = points.map((v, i) => `${i / Math.max(1, points.length - 1) * 100},${38 - v / Math.max(1, run) * 36}`).join(' ');
    const ring = (pct, label, color) => `<div class="ring" style="--p:${pct};--c:${color}" role="img" aria-label="${label}"><b>${Math.round(pct)}%</b></div><p>${label}</p>`;
    const max = Math.max(1, ...months.map(m => +m.total));
    return `<div class="bento">`
      + card('', `<span>Current fund</span><b class="big">${peso(fund)}</b><svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-label="Total contributions over time"><polyline points="${line}"/></svg><small>Contributions adding up over time</small>`, 'dark s5')
      + card(`Joined in ${monthName(now)}`, ring(active ? joined / active * 100 : 0, `${joined} of ${active} members`, '#1f7a4d'), 's3 center')
      + card('Summary', `<dl><dt>Contributed</dt><dd>${peso(got)}</dd><dt>Carried over</dt><dd>${peso(carry)}</dd><dt>Expenses</dt><dd>${peso(spent)}</dd></dl>${admin ? '<button data-carry>Edit carried over</button>' : ''}`, 's4')
      + card('Tribe total per month', `<div class="chart">${months.map(m => `<button data-month="${m.month}" title="Open ${monthName(m.month)} checklist"><span>${peso(m.total)}</span><i style="height:${m.total / max * 75}%"></i>${monthName(m.month)}</button>`).join('')}</div>`, 's8')
      + card('Fund used', ring(carry + got ? spent / (carry + got) * 100 : 0, `${peso(spent)} spent, ${peso(fund)} left`, '#b88a2e'), 's4 center')
      + card('Members joining each week', `<div class="scroll"><table class="heat"><tr><th></th>${[1,2,3,4,5].map(w => `<th>W${w}</th>`).join('')}</tr>${months.slice(-6).map(m => `<tr><th>${monthName(m.month)}</th>${[1,2,3,4,5].map(w => { const n = givers(m.month, w); return `<td style="background:rgb(31 122 77/${n / Math.max(1, active)});color:${n > active / 2 ? '#fff' : '#000'}">${n}</td>`; }).join('')}</tr>`).join('')}</table></div>`, 's8')
      + card('Latest expenses', [...data.expenses].sort((a, b) => b.tx_date.localeCompare(a.tx_date)).slice(0, 4).map(e => `<p class="row"><span>${esc(e.item)}</span><b>${peso(e.amount)}</b></p>`).join('') || '<p class="empty">No expenses yet.</p>', 's4') + '</div>';
  },
  Checklist() {
    const mine = data.checks.filter(c => c.month === month), gave = p => mine.some(c => c.member_id === p.id);
    const all = data.members.filter(p => p.active || gave(p));
    const n = all.filter(gave).length;
    const list = all.filter(p => match(p.name) && (filter === 'all' || gave(p) === (filter === 'yes')));
    const chips = [['all', 'All', all.length], ['yes', 'Contributed', n], ['no', 'Not yet', all.length - n]].map(([k, l, c]) => `<button data-filter="${k}" aria-pressed="${filter === k}">${l} (${c})</button>`).join('');
    const body = list.map(p => [esc(p.name), gave(p) ? '<span class="pill ok">✓ Contributed</span>' : '<span class="pill wait">Not yet</span>', ...[1,2,3,4,5].map(w => mine.some(c => c.member_id === p.id && c.week === w) ? '<span class="yes" role="img" aria-label="Contributed">✓</span>' : '<span aria-label="Not recorded">·</span>')]);
    return card('', `<div class="bar"><label>Month<input type="month" id="month" value="${month}"></label><div class="chips">${chips}</div>${search()}</div>` + table(['Name','This month','Week 1','Week 2','Week 3','Week 4','Week 5'], body, 'check'), 'grow');
  },
  Expenses() {
    const list = [...(admin ? tx.filter(x => x.kind === 'expense') : data.expenses)].sort((a, b) => b.tx_date.localeCompare(a.tx_date));
    return card('', table(['Date','Item','Paid by','Amount', ...(admin ? ['Receipt','Action'] : [])], list.map(x => [x.tx_date, esc(x.item), x.method, peso(x.amount), ...(admin ? [esc(x.receipt), del(x)] : [])])), 'grow');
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
  Logs: () => card('', table(['When','Who','What happened','Action'], logs.map(l => [new Date(l.at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }), esc(l.actor || 'Database'), describe(l), `<button data-dellog="${l.id}">Delete</button>`])), 'grow')
};
const info = { Dashboard: 'How the tribe’s fund is doing', Checklist: 'Who joined each week. Amounts stay private.', Expenses: 'Where the fund was used', Records: 'Individual contributions, visible to admins only', Distribution: 'Each member’s giving and share, admins only', Members: 'People in the tribe', Logs: 'The latest 1,000 changes' };
const cta = { Expenses: ['expense', 'Add expense'], Members: ['member', 'Add member'], Logs: ['logs', 'Delete by date'] };
function render() {
  if (!data) return;
  const tabs = ['Dashboard','Checklist','Expenses', ...(admin ? ['Records','Distribution','Members','Logs'] : [])];
  if (!tabs.includes(tab)) tab = 'Dashboard';
  $('nav').innerHTML = tabs.map(t => `<button data-tab="${t}" ${t === tab ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  $('#auth').textContent = admin ? 'Sign out' : 'Admin sign in';
  $('h1').textContent = tab; $('#sub').textContent = info[tab];
  const action = admin && (tab in cta ? cta[tab] : ['ipon', 'Record Contribution']);
  $('#cta').hidden = !action;
  if (action) { $('#cta').dataset.add = action[0]; $('#cta').textContent = action[1]; }
  $('main').innerHTML = views[tab]();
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
document.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; page = 1; q = ''; f = blank(); if (tab === 'Distribution') f.month = today().slice(0, 7); render(); }
  if (d.hide !== undefined) $('#toast').innerHTML = '';
  if (d.clear !== undefined) { f = blank(); q = ''; page = 1; render(); }
  if (d.page) { page = +d.page; render(); }
  if (d.add) add(d.add);
  if (d.edit) { const x = tx.find(t => t.id === +d.edit); add(x.kind, x); }
  if (d.month) { month = d.month; tab = 'Checklist'; page = 1; q = ''; filter = 'all'; render(); }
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
  if (dataset.f) { f[dataset.f] = value; page = 1; render(); }
  if (id === 'month' && value) { month = value; page = 1; render(); }
  if (id === 'q') { q = value; page = 1; render(); }
});
const net = () => $('#offline').hidden = navigator.onLine;
addEventListener('online', () => { net(); load(); });
addEventListener('offline', net);
net(); load();
