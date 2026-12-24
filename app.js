const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const peso = n => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
const weekOf = d => Math.ceil(+d.slice(8) / 7);
const monthName = m => new Date(m + '-15').toLocaleDateString('en-PH', { month: 'short', year: 'numeric' });
const total = a => a.reduce((t, x) => t + Math.round((x.total ?? x.amount) * 100), 0) / 100;
let data, admin = false, tx = [], logs = [], tab = 'Dashboard', month = today().slice(0, 7), person = '';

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
  } catch (e) { $('main').textContent = 'Could not load data: ' + e.message; }
}
const who = id => data.members.find(m => m.id === id)?.name ?? '';
const table = (head, body, cls = '') => body.length ? `<div class="scroll"><table class="${cls}"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${body.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p>Nothing recorded yet.</p>';
const card = (title, html) => `<section class="card">${title ? `<h2>${title}</h2>` : ''}${html}</section>`;
const chart = (points, fmt) => points.length ? `<div class="chart">${points.map(([m, v]) => `<div>${fmt(v)}<i style="height:${v / Math.max(1, ...points.map(p => p[1])) * 75}%"></i>${monthName(m)}</div>`).join('')}</div>` : '<p>Nothing recorded yet.</p>';
const field = (label, html) => `<label>${label}${html}</label>`;
const memberSelect = () => `<select name="member_id" required><option value="">Choose a member</option>${data.members.filter(m => m.active).map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>`;
const common = () => field('Amount (₱)', '<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required>') + field('Paid by', '<select name="method"><option>Cash</option><option>GCash</option></select>') + field('Date', `<input name="tx_date" type="date" value="${today()}" required>`);

const views = {
  Dashboard() {
    const months = data.months.sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
    const got = total(data.months), spent = total(data.expenses), carry = +data.carry;
    const givers = months.map(m => [m.month, new Set(data.checks.filter(c => c.month === m.month).map(c => c.member_id)).size]);
    return `<section class="card hero">Current fund<b>${peso(carry + got - spent)}</b></section><div class="stats">${[['Given by the tribe', got], ['Carried over', carry], ['Expenses', spent]].map(([l, v]) => `<div class="card">${l}<b>${peso(v)}</b></div>`).join('')}</div>`
      + card('Tribe total per month', chart(months.map(m => [m.month, +m.total]), peso))
      + card('Members who joined in each month', chart(givers, v => v));
  },
  Checklist() {
    const mine = data.checks.filter(c => c.month === month);
    const body = data.members.filter(p => p.active || mine.some(c => c.member_id === p.id)).map(p => [esc(p.name), ...[1,2,3,4,5].map(w => mine.some(c => c.member_id === p.id && c.week === w) ? `<span class="yes" role="img" aria-label="Given">✓</span>` : '')]);
    return card('Weekly checklist', `<div class="bar"><label>Month<input type="month" id="month" value="${month}"></label></div>` + table(['Name','W1','W2','W3','W4','W5'], body, 'check'));
  },
  Expenses() {
    const form = admin ? card('Add an expense', `<form data-kind="expense">${field('What was bought', '<input name="item" required>')}${common()}${field('Receipt or reference', '<input name="receipt">')}<button class="primary">Save expense</button></form>`) : '';
    const list = admin ? tx.filter(x => x.kind === 'expense') : data.expenses;
    return form + card('Expenses', table(['Date','Item','Paid by','Amount', ...(admin ? ['Receipt',''] : [])], [...list].sort((a, b) => b.tx_date.localeCompare(a.tx_date)).map(x => [x.tx_date, esc(x.item), x.method, peso(x.amount), ...(admin ? [esc(x.receipt), `<button data-del="${x.id}">Delete</button>`] : [])])));
  },
  Record() {
    const list = tx.filter(x => x.kind === 'ipon' && (!person || x.member_id === +person)).sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.id - a.id);
    return card('Record a gift', `<form data-kind="ipon">${field('Member', memberSelect())}${common()}<button class="primary">Save</button></form>`)
      + card('Individual records (admins only)', `<div class="bar"><select id="person"><option value="">All members</option>${data.members.map(m => `<option value="${m.id}" ${+person === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select><span>Total ${peso(total(list))}</span></div>`
      + table(['Date','Name','Week','Paid by','Amount',''], list.slice(0, 100).map(x => [x.tx_date, esc(who(x.member_id)), x.week, x.method, peso(x.amount), `<button data-del="${x.id}">Delete</button>`])) + (list.length > 100 ? '<p>Showing the latest 100. Choose a member to see more of theirs.</p>' : ''));
  },
  Members: () => card('Add a member', `<form data-member>${field('Full name', '<input name="name" required>')}<button class="primary">Add member</button></form>`)
    + card('Members', table(['Name','',''], data.members.map(p => [esc(p.name) + (p.active ? '' : ' (inactive)'), `<button data-rename="${p.id}">Rename</button>`, `<button data-toggle="${p.id}">${p.active ? 'Deactivate' : 'Activate'}</button>`]))),
  Logs: () => card('Latest changes', table(['When','Who','Action','Details'], logs.slice(0, 200).map(l => [new Date(l.at).toLocaleString('en-PH'), esc(l.actor), esc(l.action), esc(l.detail)])))
};
function render() {
  const tabs = ['Dashboard','Checklist','Expenses', ...(admin ? ['Record','Members','Logs'] : [])];
  if (!tabs.includes(tab)) tab = 'Dashboard';
  $('nav').innerHTML = tabs.map(t => `<button data-tab="${t}" ${t === tab ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  $('#auth').textContent = admin ? 'Sign out' : 'Admin sign in';
  $('main').innerHTML = views[tab]();
}
async function save(query, done = 'Saved') {
  const { error } = await query;
  await load();
  toast(error ? 'Not saved: ' + error.message : done);
}
document.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; render(); }
  if (d.del && confirm('Delete this record?')) save(db.from('tx').delete().eq('id', d.del), 'Deleted');
  if (d.rename) { const n = prompt('New name', who(+d.rename))?.trim(); if (n) save(db.from('members').update({ name: n }).eq('id', d.rename)); }
  if (d.toggle) save(db.from('members').update({ active: !data.members.find(m => m.id === +d.toggle).active }).eq('id', d.toggle));
  if (b.id === 'cancel') $('dialog').close();
  if (b.id === 'auth') { if (admin) { await db.auth.signOut(); load(); } else $('dialog').showModal(); }
});
document.addEventListener('change', ev => {
  const { id, value } = ev.target;
  if (id === 'month' && value) { month = value; render(); }
  if (id === 'person') { person = value; render(); }
});
document.addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = ev.target, v = Object.fromEntries(new FormData(f)), button = f.querySelector('button');
  button.disabled = true;
  if (f.id === 'login') {
    const { error } = await db.auth.signInWithPassword(v);
    button.disabled = false;
    if (error) return alert(error.message);
    f.reset(); $('dialog').close(); return load();
  }
  const kind = f.dataset.kind;
  if (kind === 'ipon') v.week = weekOf(v.tx_date);
  await save(kind ? db.from('tx').insert({ ...v, kind }) : db.from('members').insert({ name: v.name.trim() }));
});
load();
