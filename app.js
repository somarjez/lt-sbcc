const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const peso = n => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
const weekOf = d => Math.ceil(+d.slice(8) / 7);
const monthName = m => new Date(m + '-15').toLocaleDateString('en-PH', { month: 'short', year: 'numeric' });
const total = a => a.reduce((t, x) => t + Math.round((x.total ?? x.amount) * 100), 0) / 100;
let page = 1, q = '', data, admin = false, tx = [], logs = [], tab = 'Dashboard', month = today().slice(0, 7), person = '';

function toast(text) { $('#toast').textContent = text; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 5000); }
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
function table(head, body, cls = '') {
  if (!body.length) return `<p class="empty">${q ? 'No names match your search.' : 'Nothing recorded yet.'}</p>`;
  const pages = Math.ceil(body.length / 10); page = Math.min(page, pages);
  return `<div class="scroll"><table class="${cls}"><tr>${head.map(h => `<th scope="col">${h}</th>`).join('')}</tr>${body.slice((page - 1) * 10, page * 10).map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>
  <div class="pager"><span>${(page - 1) * 10 + 1}–${Math.min(page * 10, body.length)} of ${body.length}</span><button data-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>Previous</button><span>Page ${page} of ${pages}</span><button data-page="${page + 1}" ${page === pages ? 'disabled' : ''}>Next</button></div>`;
}
const chart = points => points.length ? `<div class="chart">${points.map(([m, v, label]) => `<div>${label}<i style="height:${v / Math.max(1, ...points.map(p => p[1])) * 80}%"></i>${monthName(m)}</div>`).join('')}</div>` : '<p class="empty">The graph appears after the first gift is recorded.</p>';
const match = name => name.toLowerCase().includes(q.toLowerCase());
const search = () => `<label>Search name<input id="q" type="search" value="${esc(q)}" placeholder="Type, then press Enter"></label>`;
const del = x => `<button data-del="${x.id}">Delete</button>`;

const views = {
  Dashboard() {
    const months = [...data.months].sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
    const got = total(data.months), spent = total(data.expenses), carry = +data.carry;
    const stats = [['Current fund', carry + got - spent], ['Given by the tribe', got], ['Carried over', carry], ['Expenses', spent]];
    return `<div class="stats">${stats.map(([l, v]) => `<div class="card">${l}<b>${peso(v)}</b></div>`).join('')}</div><div class="split">`
      + card('Tribe total per month', chart(months.map(m => [m.month, +m.total, peso(m.total)])))
      + card('Members who joined', chart(months.map(m => { const n = new Set(data.checks.filter(c => c.month === m.month).map(c => c.member_id)).size; return [m.month, n, n]; }))) + '</div>';
  },
  Checklist() {
    const mine = data.checks.filter(c => c.month === month);
    const body = data.members.filter(p => (p.active || mine.some(c => c.member_id === p.id)) && match(p.name)).map(p => [esc(p.name), ...[1,2,3,4,5].map(w => mine.some(c => c.member_id === p.id && c.week === w) ? '<span class="yes" role="img" aria-label="Given">✓</span>' : '<span aria-label="Not recorded">·</span>')]);
    return card('', `<div class="bar"><label>Month<input type="month" id="month" value="${month}"></label>${search()}</div>` + table(['Name','Week 1','Week 2','Week 3','Week 4','Week 5'], body, 'check'), 'grow');
  },
  Expenses() {
    const list = [...(admin ? tx.filter(x => x.kind === 'expense') : data.expenses)].sort((a, b) => b.tx_date.localeCompare(a.tx_date));
    return card('', table(['Date','Item','Paid by','Amount', ...(admin ? ['Receipt','Action'] : [])], list.map(x => [x.tx_date, esc(x.item), x.method, peso(x.amount), ...(admin ? [esc(x.receipt), del(x)] : [])])), 'grow');
  },
  Records() {
    const list = tx.filter(x => x.kind === 'ipon' && match(who(x.member_id))).sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.id - a.id);
    return card('', `<div class="bar">${search()}<strong>Total ${peso(total(list))}</strong></div>` + table(['Date','Name','Week','Paid by','Amount','Action'], list.map(x => [x.tx_date, esc(who(x.member_id)), x.week, x.method, peso(x.amount), del(x)])), 'grow');
  },
  Members: () => card('', `<div class="bar">${search()}</div>` + table(['Name','Status','Actions'], data.members.filter(p => match(p.name)).map(p => [esc(p.name), p.active ? 'Active' : 'Inactive', `<button data-rename="${p.id}">Rename</button> <button data-toggle="${p.id}">${p.active ? 'Deactivate' : 'Activate'}</button>`])), 'grow'),
  Logs: () => card('', table(['When','Who','Action','Details'], logs.map(l => [new Date(l.at).toLocaleString('en-PH'), esc(l.actor), esc(l.action), `<span class="clip" title="${esc(l.detail)}">${esc(l.detail)}</span>`])), 'grow')
};
const info = { Dashboard: 'How the tribe’s fund is doing', Checklist: 'Who joined each week. Amounts stay private.', Expenses: 'Where the fund was used', Records: 'Individual gifts, visible to admins only', Members: 'People in the tribe', Logs: 'The latest 1,000 changes' };
const cta = { Expenses: ['expense', 'Add expense'], Members: ['member', 'Add member'], Logs: null };
function render() {
  if (!data) return;
  const tabs = ['Dashboard','Checklist','Expenses', ...(admin ? ['Records','Members','Logs'] : [])];
  if (!tabs.includes(tab)) tab = 'Dashboard';
  $('nav').innerHTML = tabs.map(t => `<button data-tab="${t}" ${t === tab ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  $('#auth').textContent = admin ? 'Sign out' : 'Admin sign in';
  $('h1').textContent = tab; $('#sub').textContent = info[tab];
  const action = admin && (tab in cta ? cta[tab] : ['ipon', 'Record gift']);
  $('#cta').hidden = !action;
  if (action) { $('#cta').dataset.add = action[0]; $('#cta').textContent = action[1]; }
  $('main').innerHTML = views[tab]();
}

const field = (label, html) => `<label>${label}${html}</label>`;
function modal(title, fields, action, onSubmit) {
  const d = $('#modal');
  d.innerHTML = `<form><h2 id="mt">${title}</h2>${fields}<p class="err" role="alert"></p><button class="primary">${action}</button><button type="button" data-close>Cancel</button></form>`;
  d.querySelector('form').onsubmit = async ev => {
    ev.preventDefault();
    const b = ev.target.querySelector('.primary'); b.disabled = true;
    const { error } = await onSubmit(Object.fromEntries(new FormData(ev.target)));
    if (error) { b.disabled = false; d.querySelector('.err').textContent = `That didn’t work: ${error.message}. Check the details and try again.`; return; }
    d.close(); await load(); toast('Done');
  };
  d.showModal();
}
function add(kind) {
  if (kind === 'member') return modal('Add member', field('Full name', '<input name="name" required>'), 'Add member', v => db.from('members').insert({ name: v.name.trim() }));
  const first = kind === 'ipon'
    ? field('Member', `<select name="member_id" required><option value="">Choose a member</option>${data.members.filter(m => m.active).map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>`)
    : field('What was bought', '<input name="item" required>') + field('Receipt or reference', '<input name="receipt">');
  modal(kind === 'ipon' ? 'Record gift' : 'Add expense', first + field('Amount (₱)', '<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required>') + field('Paid by', '<select name="method"><option>Cash</option><option>GCash</option></select>') + field('Date', `<input name="tx_date" type="date" value="${today()}" required>`),
    'Save', v => db.from('tx').insert({ ...v, kind, ...(kind === 'ipon' && { week: weekOf(v.tx_date) }) }));
}
document.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; page = 1; q = ''; render(); }
  if (d.page) { page = +d.page; render(); }
  if (d.add) add(d.add);
  if (d.retry !== undefined) load();
  if (d.close !== undefined) $('#modal').close();
  if (d.del) modal('Delete this record?', '<p>This can’t be undone. The deletion is logged.</p>', 'Delete record', () => db.from('tx').delete().eq('id', d.del));
  if (d.rename) modal('Rename member', field('Full name', `<input name="name" value="${esc(who(+d.rename))}" required>`), 'Save name', v => db.from('members').update({ name: v.name.trim() }).eq('id', d.rename));
  if (d.toggle) { const m = data.members.find(m => m.id === +d.toggle); modal(`${m.active ? 'Deactivate' : 'Activate'} ${esc(m.name)}?`, '<p>Past records are kept.</p>', 'Confirm', () => db.from('members').update({ active: !m.active }).eq('id', m.id)); }
  if (b.id === 'auth') {
    if (admin) { await db.auth.signOut(); load(); }
    else modal('Admin sign in', field('Email', '<input name="email" type="email" required>') + field('Password', '<input name="password" type="password" required>'), 'Sign in', v => db.auth.signInWithPassword(v));
  }
});
document.addEventListener('change', ev => {
  const { id, value } = ev.target;
  if (id === 'month' && value) { month = value; page = 1; render(); }
  if (id === 'q') { q = value; page = 1; render(); }
});
const net = () => $('#offline').hidden = navigator.onLine;
addEventListener('online', () => { net(); load(); });
addEventListener('offline', net);
net(); load();
