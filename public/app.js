'use strict';

// ---------------- API ----------------
const api = {
  async req(method, url, body) {
    const opt = { method, headers: {}, credentials: 'same-origin' };
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    const r = await fetch('/api' + url, opt);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Request failed');
    return data;
  },
  get: (u) => api.req('GET', u),
  post: (u, b) => api.req('POST', u, b),
  patch: (u, b) => api.req('PATCH', u, b),
};

// ---------------- State ----------------
const state = { user: null, meta: null, route: 'dashboard' };
const $ = (id) => document.getElementById(id);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => d ? new Date(d.replace(' ', 'T')).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const titleCase = (s) => String(s || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const isManager = () => state.user && (state.user.role === 'admin' || state.user.role === 'manager');

function toast(msg, kind = 'ok') {
  const t = el(`<div class="toast ${kind}">${esc(msg)}</div>`);
  $('toast').appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

// ---------------- Boot ----------------
(async function boot() {
  try {
    const { user } = await api.get('/me');
    state.user = user;
    state.meta = await api.get('/meta');
    renderShell();
  } catch {
    renderAuth();
  }
})();

// ---------------- Auth screen ----------------
function renderAuth(mode = 'login') {
  $('app').innerHTML = '';
  const wrap = el(`
    <div class="auth-wrap"><div class="auth-card">
      <div class="auth-logo"><span class="e">EVamp</span> &amp; <span class="m">MobiLane</span></div>
      <div class="auth-sub">Lead Management System</div>
      <div class="auth-tabs">
        <button data-m="login" class="${mode === 'login' ? 'active' : ''}">Sign In</button>
        <button data-m="signup" class="${mode === 'signup' ? 'active' : ''}">Sign Up</button>
      </div>
      <div class="err" id="auth-err"></div>
      <form id="auth-form">
        ${mode === 'signup' ? `<div class="field"><label>Full Name</label><input name="name" required placeholder="Your name" /></div>` : ''}
        <div class="field"><label>Email</label><input name="email" type="email" required placeholder="you@evamp.in" /></div>
        <div class="field"><label>Password</label><input name="password" type="password" required minlength="6" placeholder="••••••" /></div>
        <button class="btn primary" style="width:100%" type="submit">${mode === 'signup' ? 'Create Account' : 'Sign In'}</button>
      </form>
      ${mode === 'signup' ? `<p class="auth-sub" style="margin-top:16px">Only pre-authorised team emails can register.</p>` : ''}
    </div></div>`);
  $('app').appendChild(wrap);
  wrap.querySelectorAll('.auth-tabs button').forEach((b) => b.onclick = () => renderAuth(b.dataset.m));
  $('auth-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    try {
      const path = mode === 'signup' ? '/auth/signup' : '/auth/login';
      const { user } = await api.post(path, fd);
      state.user = user;
      state.meta = await api.get('/meta');
      renderShell();
    } catch (err) { $('auth-err').textContent = err.message; }
  };
}

// ---------------- Shell ----------------
function renderShell() {
  const nav = [
    { key: 'dashboard', label: 'Overview', ic: '▤' },
    { key: 'leads', label: 'Leads', ic: '☰' },
  ];
  if (isManager()) {
    nav.push({ key: 'campaigns', label: 'Campaigns', ic: '◈' });
  }
  if (state.user.role === 'admin') nav.push({ key: 'team', label: 'Team', ic: '◉' });

  $('app').innerHTML = '';
  const shell = el(`
    <div class="shell">
      <aside class="sidebar">
        <div class="logo"><span class="e">EVamp</span> · MobiLane</div>
        <nav id="nav"></nav>
        <div class="side-user">
          <b>${esc(state.user.name)}</b>
          <span class="role">${esc(state.user.title || state.user.role)}</span>
          <button id="logout">Sign Out</button>
        </div>
      </aside>
      <main class="main" id="main"></main>
    </div>`);
  $('app').appendChild(shell);

  const navEl = $('nav');
  nav.forEach((n) => {
    const item = el(`<a class="nav-item ${state.route === n.key ? 'active' : ''}" data-k="${n.key}"><span class="ic">${n.ic}</span> ${n.label}</a>`);
    item.onclick = () => { state.route = n.key; renderShell(); };
    navEl.appendChild(item);
  });
  $('logout').onclick = async () => { await api.post('/auth/logout'); state.user = null; renderAuth(); };

  ({ dashboard: renderDashboard, leads: renderLeads, campaigns: renderCampaigns, team: renderTeam }[state.route] || renderDashboard)();
}

// ---------------- Dashboard ----------------
async function renderDashboard() {
  const main = $('main');
  main.innerHTML = `<div class="page-head"><div><h1>Overview</h1><div class="sub">${isManager() ? 'Platform-wide lead summary' : 'My lead summary'}</div></div>
    <button class="btn primary" id="add-lead">+ Add Lead</button></div><div id="dash">Loading…</div>`;
  $('add-lead').onclick = () => openLeadForm();

  const d = await api.get('/dashboard');
  const t = d.totals;
  const stat = (label, val, cls = '') => `<div class="card stat"><div class="label">${label}</div><div class="value ${cls}">${val || 0}</div></div>`;

  let html = `<div class="grid stat-grid" style="margin-bottom:20px">
    ${stat('Total Leads', t.total)}
    ${stat('New / Unassigned', t.new_leads, 'info')}
    ${stat('Follow-up Pending', t.followup_pending, 'warn')}
    ${stat('In Progress', t.in_progress)}
    ${stat('Won', t.won, 'ok')}
    ${stat('Lost', t.lost)}
  </div>`;

  // Per-person wall (managers only, but sales still see their own row)
  html += `<div class="two-col">`;
  html += `<div class="card pad"><div class="card-title">${d.isManager ? 'Team — Leads per Person' : 'My Leads'}</div><div class="person-bars">`;
  if (!d.byPerson.length) html += `<div class="empty">No sales users yet.</div>`;
  d.byPerson.forEach((p) => {
    const total = p.assigned || 0;
    const pct = (n) => total ? (n / total * 100).toFixed(1) : 0;
    html += `<div class="pbar">
      <div class="pbar-top"><span><b>${esc(p.name)}</b> <span class="t">${esc(p.title || '')}</span></span><span>${total} assigned</span></div>
      <div class="track">
        <div class="seg won" style="width:${pct(p.won)}%"></div>
        <div class="seg prog" style="width:${pct(p.in_progress)}%"></div>
        <div class="seg pend" style="width:${pct(p.followup_pending)}%"></div>
        <div class="seg lost" style="width:${pct(p.lost)}%"></div>
      </div>
      <div class="pbar-top" style="margin-top:5px"><span class="t">Pending follow-up: <b>${p.followup_pending || 0}</b></span><span class="t">Won ${p.won || 0} · Lost ${p.lost || 0}</span></div>
    </div>`;
  });
  html += `<div class="legend">
    <span><span class="dot" style="background:var(--ok)"></span>Won</span>
    <span><span class="dot" style="background:var(--warn)"></span>In progress</span>
    <span><span class="dot" style="background:var(--info)"></span>Pending follow-up</span>
    <span><span class="dot" style="background:var(--bad)"></span>Lost</span>
  </div></div></div>`;

  // Right column: source + disposition breakdown
  const srcLabel = (k) => (d.sources.find((s) => s.key === k) || {}).label || k;
  html += `<div class="grid" style="gap:16px">`;
  html += `<div class="card pad"><div class="card-title">Leads by Source</div><table><tbody>`;
  if (!d.bySource.length) html += `<tr><td class="empty">No leads yet</td></tr>`;
  d.bySource.forEach((s) => html += `<tr><td>${esc(srcLabel(s.source))}</td><td style="text-align:right"><b>${s.c}</b></td></tr>`);
  html += `</tbody></table></div>`;

  html += `<div class="card pad"><div class="card-title">Relevance / Disposition</div><table><tbody>`;
  d.byDisposition.forEach((s) => html += `<tr><td><span class="badge b-${s.d}">${titleCase(s.d)}</span></td><td style="text-align:right"><b>${s.c}</b></td></tr>`);
  html += `</tbody></table></div>`;
  html += `</div></div>`;

  $('dash').innerHTML = html;
}

// ---------------- Leads ----------------
async function renderLeads() {
  const main = $('main');
  const m = state.meta;
  const srcOpts = m.sources.map((s) => `<option value="${s.key}">${esc(s.label)}</option>`).join('');
  const userOpts = m.users.filter((u) => u.role === 'sales').map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('');
  const dispOpts = m.dispositions.map((d) => `<option value="${d}">${titleCase(d)}</option>`).join('');
  const statusOpts = m.statuses.map((s) => `<option value="${s}">${titleCase(s)}</option>`).join('');

  main.innerHTML = `<div class="page-head"><div><h1>Leads</h1><div class="sub">All captured leads &amp; their status</div></div>
    <button class="btn primary" id="add-lead">+ Add Lead</button></div>
    <div class="filters">
      <input id="f-q" placeholder="Search name, phone, email, city…" />
      <select id="f-source"><option value="">All sources</option>${srcOpts}</select>
      <select id="f-status"><option value="">All status</option>${statusOpts}</select>
      <select id="f-disp"><option value="">All relevance</option>${dispOpts}</select>
      ${isManager() ? `<select id="f-assigned"><option value="">All owners</option>${userOpts}</select>` : ''}
      <select id="f-brand"><option value="">All brands</option><option>EVamp</option><option>MobiLane</option></select>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Brand</th><th>Source</th><th>Contact</th><th>Owner</th><th>Next Follow-up</th><th>Relevance</th><th>Status</th></tr></thead>
      <tbody id="lead-rows"><tr><td colspan="8" class="empty">Loading…</td></tr></tbody>
    </table></div></div>`;
  $('add-lead').onclick = () => openLeadForm();

  const load = async () => {
    const p = new URLSearchParams();
    const q = $('f-q').value.trim(); if (q) p.set('q', q);
    if ($('f-source').value) p.set('source', $('f-source').value);
    if ($('f-status').value) p.set('status', $('f-status').value);
    if ($('f-disp').value) p.set('disposition', $('f-disp').value);
    if ($('f-brand').value) p.set('brand', $('f-brand').value);
    if ($('f-assigned')?.value) p.set('assigned_to', $('f-assigned').value);
    const leads = await api.get('/leads?' + p.toString());
    const rows = $('lead-rows');
    if (!leads.length) { rows.innerHTML = `<tr><td colspan="8" class="empty">No leads found.</td></tr>`; return; }
    rows.innerHTML = '';
    leads.forEach((l) => {
      const srcLabel = (m.sources.find((s) => s.key === l.source) || {}).label || l.source;
      const tr = el(`<tr>
        <td><span class="name">${esc(l.name)}</span><div class="chip-src">${esc(l.city || l.state || '')}</div></td>
        <td><span class="badge b-${l.brand}">${esc(l.brand)}</span></td>
        <td class="chip-src">${esc(srcLabel)}${l.campaign_name ? '<br>· ' + esc(l.campaign_name) : ''}</td>
        <td>${esc(l.phone || '')}<div class="chip-src">${esc(l.email || '')}</div></td>
        <td>${esc(l.assigned_name || '—')}</td>
        <td>${fmtDate(l.next_followup)}</td>
        <td>${l.disposition ? `<span class="badge b-${l.disposition}">${titleCase(l.disposition)}</span>` : '—'}</td>
        <td><span class="badge b-${l.status}">${titleCase(l.status)}</span></td>
      </tr>`);
      tr.onclick = () => openLeadDetail(l.id);
      rows.appendChild(tr);
    });
  };
  ['f-source', 'f-status', 'f-disp', 'f-brand', 'f-assigned'].forEach((id) => { if ($(id)) $(id).onchange = load; });
  let deb; $('f-q').oninput = () => { clearTimeout(deb); deb = setTimeout(load, 300); };
  load();
}

// ---------------- Lead form (add / edit) ----------------
function openLeadForm() {
  const m = state.meta;
  const srcOpts = m.sources.map((s) => `<option value="${s.key}" data-brand="${s.brand}">${esc(s.label)}</option>`).join('');
  const userOpts = m.users.filter((u) => u.role === 'sales').map((u) => `<option value="${u.id}">${esc(u.name)} — ${esc(u.title || '')}</option>`).join('');

  const modal = openModal('Add New Lead', `
    <div class="err" id="lf-err"></div>
    <form id="lead-form">
      <div class="row2">
        <div class="field"><label>Name *</label><input name="name" required /></div>
        <div class="field"><label>Phone</label><input name="phone" /></div>
      </div>
      <div class="row2">
        <div class="field"><label>Email</label><input name="email" type="email" /></div>
        <div class="field"><label>Brand *</label><select name="brand" required><option>EVamp</option><option>MobiLane</option></select></div>
      </div>
      <div class="field"><label>Source *</label><select name="source" id="lf-source" required><option value="">Select source…</option>${srcOpts}</select></div>
      <div class="field" id="lf-campaign-wrap" style="display:none"><label>Campaign</label><select name="campaign_id" id="lf-campaign"><option value="">Select campaign…</option></select></div>
      <div id="lf-dynamic"></div>
      <div class="row2">
        <div class="field"><label>City</label><input name="city" /></div>
        <div class="field"><label>State</label><input name="state" /></div>
      </div>
      <div class="field"><label>Occupation</label><input name="occupation" /></div>
      <div class="field"><label>Message / Enquiry</label><textarea name="message"></textarea></div>
      <div class="row2">
        <div class="field"><label>Assign To</label><select name="assigned_to"><option value="">Unassigned</option>${userOpts}</select></div>
        <div class="field"><label>Next Follow-up Date</label><input name="next_followup" type="date" /></div>
      </div>
      <div class="btn-row"><button type="button" class="btn ghost" id="lf-cancel">Cancel</button><button class="btn primary" type="submit">Save Lead</button></div>
    </form>`);

  const srcSel = modal.querySelector('#lf-source');
  const brandSel = modal.querySelector('[name=brand]');
  const campWrap = modal.querySelector('#lf-campaign-wrap');
  const campSel = modal.querySelector('#lf-campaign');
  const dyn = modal.querySelector('#lf-dynamic');

  srcSel.onchange = () => {
    const opt = srcSel.selectedOptions[0];
    if (opt?.dataset.brand && opt.dataset.brand !== 'Both') brandSel.value = opt.dataset.brand;
    // Ads source -> show campaign picker with dynamic fields
    if (srcSel.value === 'ads') {
      campWrap.style.display = '';
      campSel.innerHTML = `<option value="">Select campaign…</option>` +
        m.campaigns.map((c) => `<option value="${c.id}">${esc(c.name)} (${esc(c.brand)})</option>`).join('');
    } else {
      campWrap.style.display = 'none'; campSel.value = ''; dyn.innerHTML = '';
    }
  };
  campSel.onchange = () => {
    dyn.innerHTML = '';
    const c = m.campaigns.find((x) => String(x.id) === campSel.value);
    if (!c) return;
    brandSel.value = c.brand;
    c.fields.forEach((f) => {
      let input;
      if (f.type === 'select') input = `<select name="x_${f.key}" ${f.required ? 'required' : ''}><option value="">Select…</option>${(f.options || []).map((o) => `<option>${esc(o)}</option>`).join('')}</select>`;
      else input = `<input name="x_${f.key}" type="${f.type === 'number' ? 'number' : 'text'}" ${f.required ? 'required' : ''} />`;
      dyn.appendChild(el(`<div class="field"><label>${esc(f.label)}${f.required ? ' *' : ''}</label>${input}</div>`));
    });
  };

  modal.querySelector('#lf-cancel').onclick = closeModal;
  modal.querySelector('#lead-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = { extra: {} };
    for (const [k, v] of fd.entries()) {
      if (k.startsWith('x_')) { if (v) body.extra[k.slice(2)] = v; }
      else if (v) body[k] = v;
    }
    if (body.campaign_id) body.campaign_id = Number(body.campaign_id);
    if (body.assigned_to) body.assigned_to = Number(body.assigned_to);
    try {
      await api.post('/leads', body);
      closeModal(); toast('Lead saved'); renderShell();
    } catch (err) { modal.querySelector('#lf-err').textContent = err.message; }
  };
}

// ---------------- Lead detail + follow-up ----------------
async function openLeadDetail(id) {
  const { lead: l, followups } = await api.get('/leads/' + id);
  const m = state.meta;
  const srcLabel = (m.sources.find((s) => s.key === l.source) || {}).label || l.source;
  const userOpts = m.users.filter((u) => u.role === 'sales').map((u) => `<option value="${u.id}" ${u.id === l.assigned_to ? 'selected' : ''}>${esc(u.name)}</option>`).join('');
  const extraRows = Object.entries(l.extra || {}).map(([k, v]) => `<div class="k">${titleCase(k)}</div><div>${esc(v)}</div>`).join('');

  const modal = openModal(l.name, `
    <div class="detail-grid">
      <div class="k">Brand</div><div><span class="badge b-${l.brand}">${esc(l.brand)}</span></div>
      <div class="k">Source</div><div>${esc(srcLabel)}${l.campaign_name ? ' · ' + esc(l.campaign_name) : ''}</div>
      <div class="k">Phone</div><div>${esc(l.phone || '—')}</div>
      <div class="k">Email</div><div>${esc(l.email || '—')}</div>
      <div class="k">Location</div><div>${esc([l.city, l.state].filter(Boolean).join(', ') || '—')}</div>
      <div class="k">Occupation</div><div>${esc(l.occupation || '—')}</div>
      ${l.message ? `<div class="k">Message</div><div>${esc(l.message)}</div>` : ''}
      ${extraRows}
      <div class="k">Status</div><div><span class="badge b-${l.status}">${titleCase(l.status)}</span> ${l.disposition ? `<span class="badge b-${l.disposition}">${titleCase(l.disposition)}</span>` : ''}</div>
      <div class="k">Owner</div><div>${esc(l.assigned_name || 'Unassigned')}</div>
      <div class="k">Next Follow-up</div><div>${fmtDate(l.next_followup)}</div>
    </div>
    ${isManager() ? `<div class="field" style="margin-top:14px"><label>Reassign Owner</label>
      <div style="display:flex;gap:8px"><select id="d-assign"><option value="">Unassigned</option>${userOpts}</select>
      <button class="btn sm" id="d-reassign">Update</button></div></div>` : ''}
    <hr style="border:none;border-top:1px solid var(--line);margin:18px 0" />
    <div class="card-title">Log a Follow-up</div>
    <div class="err" id="fu-err"></div>
    <form id="fu-form">
      <div class="row2">
        <div class="field"><label>Follow-up Done On</label><input type="date" name="followup_date" value="${new Date().toISOString().slice(0,10)}" /></div>
        <div class="field"><label>Next Follow-up</label><input type="date" name="next_followup" /></div>
      </div>
      <div class="row2">
        <div class="field"><label>Relevance</label><select name="disposition"><option value="">Select…</option>${m.dispositions.map((d) => `<option value="${d}" ${l.disposition===d?'selected':''}>${titleCase(d)}</option>`).join('')}</select></div>
        <div class="field"><label>Update Status</label><select name="status"><option value="">Keep current</option>${m.statuses.map((s) => `<option value="${s}">${titleCase(s)}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label>Remark</label><textarea name="remark" placeholder="What happened on this call / visit?"></textarea></div>
      <div class="btn-row"><button class="btn primary" type="submit">Save Follow-up</button></div>
    </form>
    <div class="card-title" style="margin-top:20px">History</div>
    <ul class="timeline" id="fu-timeline"></ul>
  `, true);

  const renderTimeline = (list) => {
    const tl = modal.querySelector('#fu-timeline');
    if (!list.length) { tl.innerHTML = `<li class="empty" style="border:none">No follow-ups logged yet.</li>`; return; }
    tl.innerHTML = list.map((f) => `<li>
      <div class="meta">${fmtDate(f.followup_date || f.created_at)} · ${esc(f.user_name)}
        ${f.disposition ? `· <span class="badge b-${f.disposition}">${titleCase(f.disposition)}</span>` : ''}
        ${f.status ? `· <span class="badge b-${f.status}">${titleCase(f.status)}</span>` : ''}</div>
      <div>${esc(f.remark || '—')}</div>
      ${f.next_followup ? `<div class="chip-src">Next: ${fmtDate(f.next_followup)}</div>` : ''}
    </li>`).join('');
  };
  renderTimeline(followups);

  if (modal.querySelector('#d-reassign')) {
    modal.querySelector('#d-reassign').onclick = async () => {
      try {
        await api.patch('/leads/' + id, { assigned_to: modal.querySelector('#d-assign').value ? Number(modal.querySelector('#d-assign').value) : null });
        toast('Owner updated'); closeModal(); renderShell();
      } catch (err) { toast(err.message, 'bad'); }
    };
  }

  modal.querySelector('#fu-form').onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    Object.keys(body).forEach((k) => { if (!body[k]) delete body[k]; });
    try {
      await api.post(`/leads/${id}/followups`, body);
      const fresh = await api.get('/leads/' + id);
      renderTimeline(fresh.followups);
      e.target.reset();
      e.target.querySelector('[name=followup_date]').value = new Date().toISOString().slice(0, 10);
      toast('Follow-up saved');
    } catch (err) { modal.querySelector('#fu-err').textContent = err.message; }
  };
}

// ---------------- Campaigns ----------------
async function renderCampaigns() {
  const main = $('main');
  main.innerHTML = `<div class="page-head"><div><h1>Ad Campaigns</h1><div class="sub">Define campaign-wise custom fields for Meta / Google Ads leads</div></div>
    <button class="btn primary" id="add-camp">+ New Campaign</button></div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Campaign</th><th>Brand</th><th>Platform</th><th>Custom Fields</th><th>Status</th></tr></thead>
      <tbody id="camp-rows"><tr><td colspan="5" class="empty">Loading…</td></tr></tbody>
    </table></div></div>`;
  $('add-camp').onclick = () => openCampaignForm();

  const camps = await api.get('/campaigns');
  const rows = $('camp-rows');
  if (!camps.length) { rows.innerHTML = `<tr><td colspan="5" class="empty">No campaigns yet.</td></tr>`; return; }
  rows.innerHTML = '';
  camps.forEach((c) => {
    const tr = el(`<tr>
      <td class="name">${esc(c.name)}</td>
      <td><span class="badge b-${c.brand}">${esc(c.brand)}</span></td>
      <td>${esc(c.platform)}</td>
      <td class="chip-src">${c.fields.map((f) => esc(f.label)).join(', ') || '—'}</td>
      <td>${c.active ? '<span class="badge b-won">Active</span>' : '<span class="badge b-lost">Inactive</span>'}</td>
    </tr>`);
    tr.onclick = () => openCampaignForm(c);
    rows.appendChild(tr);
  });
}

function openCampaignForm(camp) {
  const fields = camp ? [...camp.fields] : [];
  const modal = openModal(camp ? 'Edit Campaign' : 'New Campaign', `
    <div class="err" id="cf-err"></div>
    <div class="field"><label>Campaign Name *</label><input id="cf-name" value="${esc(camp?.name || '')}" /></div>
    <div class="row2">
      <div class="field"><label>Brand *</label><select id="cf-brand"><option ${camp?.brand==='EVamp'?'selected':''}>EVamp</option><option ${camp?.brand==='MobiLane'?'selected':''}>MobiLane</option></select></div>
      <div class="field"><label>Platform</label><select id="cf-platform"><option ${camp?.platform==='Meta'?'selected':''}>Meta</option><option ${camp?.platform==='Google'?'selected':''}>Google</option><option ${camp?.platform==='Other'?'selected':''}>Other</option></select></div>
    </div>
    <div class="card-title" style="margin-top:8px">Custom Fields (per campaign)</div>
    <div id="cf-fields"></div>
    <button class="btn sm ghost" id="cf-add" type="button">+ Add Field</button>
    ${camp ? `<label style="display:flex;align-items:center;gap:8px;margin-top:14px;font-size:13px"><input type="checkbox" id="cf-active" style="width:auto" ${camp.active?'checked':''}/> Active</label>` : ''}
    <div class="btn-row"><button class="btn ghost" id="cf-cancel" type="button">Cancel</button><button class="btn primary" id="cf-save" type="button">Save Campaign</button></div>
  `, true);

  const list = modal.querySelector('#cf-fields');
  const draw = () => {
    list.innerHTML = '';
    if (!fields.length) list.appendChild(el(`<div class="chip-src" style="margin-bottom:10px">No custom fields. Leads will use standard fields only.</div>`));
    fields.forEach((f, i) => {
      const row = el(`<div class="card pad" style="margin-bottom:10px;padding:12px">
        <div class="row2">
          <div class="field" style="margin:0"><label>Label</label><input value="${esc(f.label || '')}" data-i="${i}" data-k="label" /></div>
          <div class="field" style="margin:0"><label>Type</label>
            <select data-i="${i}" data-k="type">
              <option value="text" ${f.type==='text'?'selected':''}>Text</option>
              <option value="number" ${f.type==='number'?'selected':''}>Number</option>
              <option value="select" ${f.type==='select'?'selected':''}>Dropdown</option>
            </select></div>
        </div>
        <div class="field" style="margin:8px 0 0 0;${f.type==='select'?'':'display:none'}"><label>Options (comma separated)</label><input value="${esc((f.options||[]).join(', '))}" data-i="${i}" data-k="options" /></div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
          <label style="font-size:12px;display:flex;gap:6px;align-items:center"><input type="checkbox" style="width:auto" data-i="${i}" data-k="required" ${f.required?'checked':''}/> Required</label>
          <button class="btn sm danger" type="button" data-del="${i}">Remove</button>
        </div>
      </div>`);
      list.appendChild(row);
    });
    list.querySelectorAll('[data-k]').forEach((inp) => {
      const i = +inp.dataset.i, k = inp.dataset.k;
      inp.onchange = () => {
        if (k === 'options') fields[i].options = inp.value.split(',').map((s) => s.trim()).filter(Boolean);
        else if (k === 'required') fields[i].required = inp.checked;
        else { fields[i][k] = inp.value; if (k === 'type') draw(); }
        fields[i].key = (fields[i].label || 'field').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      };
    });
    list.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { fields.splice(+b.dataset.del, 1); draw(); });
  };
  draw();
  modal.querySelector('#cf-add').onclick = () => { fields.push({ label: '', type: 'text', required: false, key: '' }); draw(); };
  modal.querySelector('#cf-cancel').onclick = closeModal;
  modal.querySelector('#cf-save').onclick = async () => {
    const body = {
      name: modal.querySelector('#cf-name').value.trim(),
      brand: modal.querySelector('#cf-brand').value,
      platform: modal.querySelector('#cf-platform').value,
      fields: fields.filter((f) => f.label).map((f) => ({ ...f, key: (f.label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') })),
    };
    if (camp) body.active = modal.querySelector('#cf-active').checked;
    if (!body.name) { modal.querySelector('#cf-err').textContent = 'Name is required'; return; }
    try {
      if (camp) await api.patch('/campaigns/' + camp.id, body);
      else await api.post('/campaigns', body);
      state.meta = await api.get('/meta');
      closeModal(); toast('Campaign saved'); renderCampaigns();
    } catch (err) { modal.querySelector('#cf-err').textContent = err.message; }
  };
}

// ---------------- Team (admin) ----------------
async function renderTeam() {
  const main = $('main');
  main.innerHTML = `<div class="page-head"><div><h1>Team</h1><div class="sub">Manage users, roles &amp; who can sign up</div></div>
    <button class="btn primary" id="allow-btn">+ Authorise Email</button></div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Title</th><th>Regions</th><th>Role</th><th>Active</th><th></th></tr></thead>
      <tbody id="team-rows"><tr><td colspan="7" class="empty">Loading…</td></tr></tbody>
    </table></div></div>`;

  $('allow-btn').onclick = () => {
    const modal = openModal('Authorise a New Email', `
      <div class="err" id="al-err"></div>
      <div class="field"><label>Email *</label><input id="al-email" type="email" placeholder="person@evamp.in" /></div>
      <div class="field"><label>Note / Role</label><input id="al-note" placeholder="e.g. NDS - Rajasthan" /></div>
      <p class="chip-src">Once authorised, this person can sign up and set their own password.</p>
      <div class="btn-row"><button class="btn ghost" id="al-cancel">Cancel</button><button class="btn primary" id="al-save">Authorise</button></div>`);
    modal.querySelector('#al-cancel').onclick = closeModal;
    modal.querySelector('#al-save').onclick = async () => {
      try {
        await api.post('/users/allow', { email: modal.querySelector('#al-email').value.trim(), note: modal.querySelector('#al-note').value.trim() });
        closeModal(); toast('Email authorised');
      } catch (err) { modal.querySelector('#al-err').textContent = err.message; }
    };
  };

  const users = await api.get('/users');
  const rows = $('team-rows');
  rows.innerHTML = '';
  users.forEach((u) => {
    const tr = el(`<tr>
      <td class="name">${esc(u.name)}</td>
      <td class="chip-src">${esc(u.email)}</td>
      <td>${esc(u.title || '—')}</td>
      <td class="chip-src">${esc(u.regions || '—')}</td>
      <td>
        <select data-uid="${u.id}" data-k="role">
          <option value="admin" ${u.role==='admin'?'selected':''}>Admin</option>
          <option value="manager" ${u.role==='manager'?'selected':''}>Manager</option>
          <option value="sales" ${u.role==='sales'?'selected':''}>Sales</option>
        </select>
      </td>
      <td><input type="checkbox" style="width:auto" data-uid="${u.id}" data-k="active" ${u.active?'checked':''}/></td>
      <td></td>
    </tr>`);
    rows.appendChild(tr);
  });
  rows.querySelectorAll('[data-uid]').forEach((inp) => {
    inp.onchange = async () => {
      const body = {};
      body[inp.dataset.k] = inp.dataset.k === 'active' ? inp.checked : inp.value;
      try { await api.patch('/users/' + inp.dataset.uid, body); toast('Updated'); state.meta = await api.get('/meta'); }
      catch (err) { toast(err.message, 'bad'); }
    };
  });
}

// ---------------- Modal helpers ----------------
function openModal(title, bodyHtml, wide = false) {
  closeModal();
  const bg = el(`<div class="modal-bg"><div class="modal ${wide ? 'wide' : ''}">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="x">&times;</button></div>
    <div class="modal-body">${bodyHtml}</div></div></div>`);
  bg.querySelector('.x').onclick = closeModal;
  bg.onclick = (e) => { if (e.target === bg) closeModal(); };
  $('modal-root').appendChild(bg);
  return bg.querySelector('.modal-body');
}
function closeModal() { $('modal-root').innerHTML = ''; }
