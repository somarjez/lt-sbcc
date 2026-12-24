const db = supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const peso = n => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
let admin = false, members = [], tx = [], logs = [], tab = 'Monthly', month = today().slice(0, 7), person = '';

// Supabase returns at most 1000 rows per request, so page through them.
async function all(table, cols) {
  let rows = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await db.from(table).select(cols).order('id').range(i, i + 999);
    if (error) throw error;
    rows = rows.concat(data);
    if (data.length < 1000) return rows;
  }
}
async function load() {
  try {
    const { data: { session } } = await db.auth.getSession();
    admin = !!session && (await db.rpc('is_admin')).data === true;
    if (session && !admin) { await db.auth.signOut(); alert('This account is not an admin.'); }
    members = (await all('members', 'id,name,active')).sort((a, b) => a.name.localeCompare(b.name));
    tx = await all('tx', 'id,kind,member_id,amount,method,tx_date,week,item' + (admin ? ',receipt' : ''));
    logs = admin ? (await all('logs', '*')).reverse().slice(0, 300) : [];
    render();
  } catch (e) { $('main').textContent = 'Could not load data: ' + e.message + '. Check config.js.'; }
}
const sum = (f) => tx.filter(f).reduce((t, x) => t + Math.round(x.amount * 100), 0) / 100;
const kind = k => sum(x => x.kind === k);
const who = id => members.find(m => m.id === id)?.name ?? '';
const table = (head, rows) => rows.length ? `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p>No records yet.</p>';
const del = x => `<button data-del="${x.id}">Delete</button>`;

function entryForm(k) {
  if (!admin) return '';
  const pick = k === 'expense'
    ? '<input name="item" placeholder="Item" required><input name="receipt" placeholder="Receipt / reference">'
    : `<select name="member_id" required><option value="">Member</option>${members.filter(m => m.active).map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>`;
  const week = k === 'ipon' ? `<select name="week">${[1,2,3,4,5].map(w => `<option value="${w}">Week ${w}</option>`).join('')}</select>` : '';
  return `<form data-kind="${k}">${pick}<input name="amount" type="number" min="0.01" step="0.01" placeholder="Amount" required><select name="method"><option>Cash</option><option>GCash</option></select><input name="tx_date" type="date" value="${today()}" required>${week}<button>Add ${k}</button></form>`;
}
function list(k) {
  const rows = tx.filter(x => x.kind === k).sort((a, b) => b.tx_date.localeCompare(a.tx_date));
  return entryForm(k) + table(['Date', k === 'expense' ? 'Item' : 'Member', 'Method', 'Amount', ...(admin ? ['Receipt', ''] : [])],
    rows.map(x => [x.tx_date, esc(k === 'expense' ? x.item : who(x.member_id)), x.method, peso(x.amount), ...(admin ? [esc(x.receipt), del(x)] : [])]));
}
const views = {
  Monthly() {
    const m = tx.filter(x => x.kind === 'ipon' && x.tx_date.startsWith(month));
    const rows = members.filter(p => p.active || m.some(x => x.member_id === p.id)).map(p => {
      const mine = m.filter(x => x.member_id === p.id);
      const cells = [1,2,3,4,5].map(w => { const v = mine.filter(x => x.week === w).reduce((t, x) => t + +x.amount, 0); return v ? peso(v) : '–'; });
      return [esc(p.name), ...cells, peso(mine.reduce((t, x) => t + +x.amount, 0))];
    });
    const by = s => peso(sum(x => m.includes(x) && x.method === s));
    return `<input type="month" id="month" value="${month}"><p>Total ${peso(sum(x => m.includes(x)))}. Cash ${by('Cash')}, GCash ${by('GCash')}, unspecified ${by('Unspecified')}.</p>` + entryForm('ipon') + table(['Member','W1','W2','W3','W4','W5','Total'], rows);
  },
  Members() {
    const total = kind('ipon');
    const add = admin ? '<form data-member><input name="name" placeholder="Full name" required><button>Add member</button></form>' : '';
    const rows = members.map(p => {
      const s = sum(x => x.kind === 'ipon' && x.member_id === p.id), d = sum(x => x.kind === 'distribution' && x.member_id === p.id);
      return [`<button data-person="${p.id}">${esc(p.name)}</button>`, peso(s), peso(d), peso(s - d), total ? (s / total * 100).toFixed(1) + '%' : '0%',
        ...(admin ? [`<button data-rename="${p.id}">Rename</button> <button data-toggle="${p.id}">${p.active ? 'Deactivate' : 'Activate'}</button>`] : [])];
    });
    const mine = tx.filter(x => x.member_id === +person).sort((a, b) => b.tx_date.localeCompare(a.tx_date));
    const record = person ? `<h2>${esc(who(+person))}</h2>` + table(['Date','Type','Week','Method','Amount', ...(admin ? [''] : [])], mine.map(x => [x.tx_date, x.kind, x.week ?? '', x.method, peso(x.amount), ...(admin ? [del(x)] : [])])) : '';
    return add + table(['Member','Saved','Received','Balance','Share', ...(admin ? [''] : [])], rows) + record;
  },
  Distribution: () => list('distribution'),
  Expenses: () => list('expense'),
  Logs: () => table(['When','Who','Action','Record'], logs.map(l => [new Date(l.at).toLocaleString('en-PH'), esc(l.actor), esc(l.action), esc(l.detail)]))
};
function render() {
  const c = kind('carryover'), i = kind('ipon'), e = kind('expense'), d = kind('distribution');
  $('#summary').innerHTML = [['Current fund', c + i - e - d], ['Carried over', c], ['Collected', i], ['Expenses', e], ['Distributed', d]].map(([l, v]) => `<div>${l}<b>${peso(v)}</b></div>`).join('');
  if (tab === 'Logs' && !admin) tab = 'Monthly';
  $('nav').innerHTML = Object.keys(views).filter(t => t !== 'Logs' || admin).map(t => `<button data-tab="${t}" ${t === tab ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  $('#auth').textContent = admin ? 'Sign out' : 'Admin sign in';
  $('main').innerHTML = views[tab]();
}
async function save(query) {
  const { error } = await query;
  if (error) alert('Not saved: ' + error.message);
  await load();
}
document.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; render(); }
  if (d.person) { person = d.person; render(); }
  if (d.del && confirm('Delete this record?')) save(db.from('tx').delete().eq('id', d.del));
  if (d.rename) { const n = prompt('New name', who(+d.rename))?.trim(); if (n) save(db.from('members').update({ name: n }).eq('id', d.rename)); }
  if (d.toggle) save(db.from('members').update({ active: !members.find(m => m.id === +d.toggle).active }).eq('id', d.toggle));
  if (b.id === 'cancel') $('dialog').close();
  if (b.id === 'auth') { if (admin) { await db.auth.signOut(); load(); } else $('dialog').showModal(); }
});
document.addEventListener('change', ev => { if (ev.target.id === 'month' && ev.target.value) { month = ev.target.value; render(); } });
document.addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = ev.target, v = Object.fromEntries(new FormData(f));
  if (f.id === 'login') {
    const { error } = await db.auth.signInWithPassword(v);
    if (error) return alert(error.message);
    f.reset(); $('dialog').close(); return load();
  }
  const button = f.querySelector('button'); button.disabled = true; // no double entries
  await save(f.dataset.kind ? db.from('tx').insert({ ...v, kind: f.dataset.kind }) : db.from('members').insert({ name: v.name.trim() }));
});
load();
