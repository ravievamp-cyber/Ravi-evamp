'use strict';
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const db = require('./db');
const { PORT } = require('./config');
const { sign, authenticate, requireRole, isManager } = require('./auth');

const app = express();
app.use(express.json());
app.use(cookieParser());

// ----- Reference data -----
const SOURCES = [
  { key: 'evamp_contact',       brand: 'EVamp',    label: 'Website - Contact Us (General EV Charger)' },
  { key: 'evamp_quotation',     brand: 'EVamp',    label: 'Website - EV Charger Quotation' },
  { key: 'evamp_dealership',    brand: 'EVamp',    label: 'Website - Apply for Dealership' },
  { key: 'mobilane_contact',    brand: 'MobiLane', label: 'Website - Contact Us (General / Franchise)' },
  { key: 'mobilane_franchise',  brand: 'MobiLane', label: 'Website - Request Franchise Deck' },
  { key: 'customer_support',    brand: 'Both',     label: 'Customer Support' },
  { key: 'whatsapp_bot',        brand: 'Both',     label: 'WhatsApp Business Bot' },
  { key: 'social',              brand: 'Both',     label: 'Social (IG / FB / LinkedIn)' },
  { key: 'ads',                 brand: 'Both',     label: 'Meta / Google Ads Campaign' },
];
const DISPOSITIONS = ['relevant', 'not_relevant', 'interested', 'not_interested'];
const STATUSES = ['new', 'assigned', 'in_progress', 'won', 'lost'];

const api = express.Router();

// ---------- Auth ----------
api.post('/auth/signup', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email and password are required' });
  const mail = String(email).trim().toLowerCase();
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const allowed = db.prepare('SELECT email FROM allowed_emails WHERE email = ?').get(mail);
  if (!allowed) return res.status(403).json({ error: 'This email is not authorised. Ask an admin to add you.' });

  const hash = bcrypt.hashSync(password, 10);
  const existing = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(mail);
  let user;
  if (existing) {
    // Seeded account activating with their own password.
    db.prepare('UPDATE users SET password_hash = ?, name = ? WHERE id = ?').run(hash, name, existing.id);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id);
  } else {
    const info = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(name, mail, hash, 'sales');
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }
  issue(res, user);
});

api.post('/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const mail = String(email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(mail);
  if (!user || !user.password_hash || !bcrypt.compareSync(password || '', user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  if (!user.active) return res.status(403).json({ error: 'Account inactive' });
  issue(res, user);
});

api.post('/auth/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

function issue(res, user) {
  const token = sign(user);
  res.cookie('token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 3600 * 1000 });
  res.json({ token, user: publicUser(user) });
}
function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, role: u.role, title: u.title, regions: u.regions, brands: u.brands };
}

api.get('/me', authenticate, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: publicUser(u) });
});

api.get('/meta', authenticate, (req, res) => {
  res.json({
    sources: SOURCES,
    dispositions: DISPOSITIONS,
    statuses: STATUSES,
    campaigns: db.prepare('SELECT * FROM campaigns WHERE active = 1 ORDER BY name').all()
      .map((c) => ({ ...c, fields: JSON.parse(c.fields) })),
    users: db.prepare('SELECT id, name, email, role, title, regions, brands, active FROM users ORDER BY role, name').all(),
  });
});

// ---------- Users (admin) ----------
api.get('/users', authenticate, (req, res) => {
  res.json(db.prepare('SELECT id, name, email, role, title, regions, brands, active FROM users ORDER BY role, name').all());
});

api.post('/users/allow', authenticate, requireRole('admin'), (req, res) => {
  const { email, note } = req.body || {};
  const mail = String(email || '').trim().toLowerCase();
  if (!mail) return res.status(400).json({ error: 'Email required' });
  db.prepare(`INSERT INTO allowed_emails (email, note) VALUES (?, ?)
              ON CONFLICT(email) DO UPDATE SET note = excluded.note`).run(mail, note || null);
  res.json({ ok: true });
});

api.patch('/users/:id', authenticate, requireRole('admin'), (req, res) => {
  const { role, title, regions, brands, active } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found' });
  db.prepare(`UPDATE users SET role = COALESCE(?, role), title = COALESCE(?, title),
              regions = COALESCE(?, regions), brands = COALESCE(?, brands),
              active = COALESCE(?, active) WHERE id = ?`)
    .run(role ?? null, title ?? null, regions ?? null, brands ?? null,
         active === undefined ? null : (active ? 1 : 0), u.id);
  res.json({ ok: true });
});

// ---------- Campaigns ----------
api.get('/campaigns', authenticate, (req, res) => {
  res.json(db.prepare('SELECT * FROM campaigns ORDER BY created_at DESC').all()
    .map((c) => ({ ...c, fields: JSON.parse(c.fields) })));
});

api.post('/campaigns', authenticate, requireRole('admin', 'manager'), (req, res) => {
  const { name, brand, platform, fields } = req.body || {};
  if (!name || !brand) return res.status(400).json({ error: 'Name and brand required' });
  const info = db.prepare('INSERT INTO campaigns (name, brand, platform, fields, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(name, brand, platform || 'Meta', JSON.stringify(Array.isArray(fields) ? fields : []), req.user.id);
  res.json({ id: info.lastInsertRowid });
});

api.patch('/campaigns/:id', authenticate, requireRole('admin', 'manager'), (req, res) => {
  const { name, brand, platform, fields, active } = req.body || {};
  const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Campaign not found' });
  db.prepare(`UPDATE campaigns SET name = COALESCE(?, name), brand = COALESCE(?, brand),
              platform = COALESCE(?, platform), fields = COALESCE(?, fields),
              active = COALESCE(?, active) WHERE id = ?`)
    .run(name ?? null, brand ?? null, platform ?? null,
         fields ? JSON.stringify(fields) : null,
         active === undefined ? null : (active ? 1 : 0), c.id);
  res.json({ ok: true });
});

// ---------- Leads ----------
function leadRow(l) {
  return {
    ...l,
    extra: l.extra ? JSON.parse(l.extra) : {},
    assigned_name: l.assigned_name || null,
    campaign_name: l.campaign_name || null,
  };
}

const LEAD_SELECT = `
  SELECT l.*, u.name AS assigned_name, c.name AS campaign_name
  FROM leads l
  LEFT JOIN users u ON u.id = l.assigned_to
  LEFT JOIN campaigns c ON c.id = l.campaign_id
`;

api.get('/leads', authenticate, (req, res) => {
  const { status, source, brand, assigned_to, disposition, q, mine, followup } = req.query;
  const where = [];
  const params = {};

  // Sales users only see their own assigned leads (plus unassigned they created).
  if (!isManager(req.user)) {
    where.push('(l.assigned_to = @uid OR l.created_by = @uid)');
    params.uid = req.user.id;
  } else if (mine === '1') {
    where.push('l.assigned_to = @uid');
    params.uid = req.user.id;
  }
  if (assigned_to) { where.push('l.assigned_to = @assigned_to'); params.assigned_to = assigned_to; }
  if (status)      { where.push('l.status = @status'); params.status = status; }
  if (source)      { where.push('l.source = @source'); params.source = source; }
  if (brand)       { where.push('l.brand = @brand'); params.brand = brand; }
  if (disposition) { where.push('l.disposition = @disposition'); params.disposition = disposition; }
  if (followup === 'pending') {
    where.push(`(l.status IN ('new','assigned','in_progress')) AND (l.next_followup IS NULL OR l.next_followup <= date('now'))`);
  }
  if (q) {
    where.push('(l.name LIKE @q OR l.phone LIKE @q OR l.email LIKE @q OR l.city LIKE @q OR l.state LIKE @q)');
    params.q = `%${q}%`;
  }
  const sql = LEAD_SELECT + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY l.updated_at DESC LIMIT 500';
  res.json(db.prepare(sql).all(params).map(leadRow));
});

api.get('/leads/:id', authenticate, (req, res) => {
  const l = db.prepare(LEAD_SELECT + ' WHERE l.id = ?').get(req.params.id);
  if (!l) return res.status(404).json({ error: 'Lead not found' });
  if (!isManager(req.user) && l.assigned_to !== req.user.id && l.created_by !== req.user.id) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  const followups = db.prepare(
    `SELECT f.*, u.name AS user_name FROM followups f JOIN users u ON u.id = f.user_id
     WHERE f.lead_id = ? ORDER BY f.created_at DESC`
  ).all(req.params.id);
  res.json({ lead: leadRow(l), followups });
});

api.post('/leads', authenticate, (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.brand || !b.source) return res.status(400).json({ error: 'Name, brand and source are required' });
  const info = db.prepare(`
    INSERT INTO leads (name, phone, email, brand, source, source_detail, occupation, city, state,
                       message, campaign_id, extra, status, assigned_to, next_followup, created_by)
    VALUES (@name, @phone, @email, @brand, @source, @source_detail, @occupation, @city, @state,
            @message, @campaign_id, @extra, @status, @assigned_to, @next_followup, @created_by)
  `).run({
    name: b.name, phone: b.phone || null, email: b.email || null, brand: b.brand,
    source: b.source, source_detail: b.source_detail || null, occupation: b.occupation || null,
    city: b.city || null, state: b.state || null, message: b.message || null,
    campaign_id: b.campaign_id || null, extra: JSON.stringify(b.extra || {}),
    status: b.assigned_to ? 'assigned' : 'new',
    assigned_to: b.assigned_to || null, next_followup: b.next_followup || null,
    created_by: req.user.id,
  });
  res.json({ id: info.lastInsertRowid });
});

api.patch('/leads/:id', authenticate, (req, res) => {
  const l = db.prepare('SELECT * FROM leads WHERE id = ?').get(req.params.id);
  if (!l) return res.status(404).json({ error: 'Lead not found' });
  const b = req.body || {};

  // Only managers/admin can reassign or edit core lead identity.
  const canManage = isManager(req.user) || l.created_by === req.user.id;
  const fields = [];
  const params = { id: l.id };
  const set = (col, val) => { fields.push(`${col} = @${col}`); params[col] = val; };

  if (canManage) {
    if (b.name !== undefined) set('name', b.name);
    if (b.phone !== undefined) set('phone', b.phone);
    if (b.email !== undefined) set('email', b.email);
    if (b.brand !== undefined) set('brand', b.brand);
    if (b.source !== undefined) set('source', b.source);
    if (b.occupation !== undefined) set('occupation', b.occupation);
    if (b.city !== undefined) set('city', b.city);
    if (b.state !== undefined) set('state', b.state);
    if (b.message !== undefined) set('message', b.message);
    if (b.extra !== undefined) set('extra', JSON.stringify(b.extra));
    if (b.assigned_to !== undefined) {
      set('assigned_to', b.assigned_to || null);
      if (b.assigned_to && l.status === 'new') set('status', 'assigned');
    }
  }
  // Anyone assigned can update workflow fields.
  const isOwner = l.assigned_to === req.user.id || canManage;
  if (isOwner) {
    if (b.status !== undefined && STATUSES.includes(b.status)) set('status', b.status);
    if (b.disposition !== undefined) set('disposition', b.disposition || null);
    if (b.next_followup !== undefined) set('next_followup', b.next_followup || null);
  }
  if (!fields.length) return res.status(403).json({ error: 'Nothing to update or not allowed' });
  set('updated_at', new Date().toISOString().slice(0, 19).replace('T', ' '));
  db.prepare(`UPDATE leads SET ${fields.join(', ')} WHERE id = @id`).run(params);
  res.json({ ok: true });
});

// Sales team logs a follow-up: date done, remark, disposition (+ optional status/next date).
api.post('/leads/:id/followups', authenticate, (req, res) => {
  const l = db.prepare('SELECT * FROM leads WHERE id = ?').get(req.params.id);
  if (!l) return res.status(404).json({ error: 'Lead not found' });
  if (!isManager(req.user) && l.assigned_to !== req.user.id && l.created_by !== req.user.id) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  const b = req.body || {};
  db.prepare(`INSERT INTO followups (lead_id, user_id, followup_date, next_followup, remark, disposition, status)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(l.id, req.user.id, b.followup_date || null, b.next_followup || null,
         b.remark || null, b.disposition || null, b.status || null);

  // Roll latest disposition/status/next date onto the lead for quick views.
  const upd = [];
  const p = { id: l.id };
  if (b.disposition) { upd.push('disposition = @disposition'); p.disposition = b.disposition; }
  if (b.status && STATUSES.includes(b.status)) { upd.push('status = @status'); p.status = b.status; }
  else if (l.status === 'new' || l.status === 'assigned') { upd.push("status = 'in_progress'"); }
  if (b.next_followup !== undefined) { upd.push('next_followup = @next_followup'); p.next_followup = b.next_followup || null; }
  upd.push("updated_at = datetime('now')");
  db.prepare(`UPDATE leads SET ${upd.join(', ')} WHERE id = @id`).run(p);
  res.json({ ok: true });
});

// ---------- Dashboard ----------
api.get('/dashboard', authenticate, (req, res) => {
  const scope = isManager(req.user) ? '' : ` AND (assigned_to = ${req.user.id})`;

  const totals = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_leads,
      SUM(CASE WHEN assigned_to IS NOT NULL THEN 1 ELSE 0 END) AS assigned,
      SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
      SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) AS won,
      SUM(CASE WHEN status = 'lost' THEN 1 ELSE 0 END) AS lost,
      SUM(CASE WHEN status IN ('new','assigned','in_progress')
               AND (next_followup IS NULL OR next_followup <= date('now')) THEN 1 ELSE 0 END) AS followup_pending
    FROM leads WHERE 1=1 ${scope}
  `).get();

  const byPerson = db.prepare(`
    SELECT u.id, u.name, u.title, u.role,
      COUNT(l.id) AS assigned,
      SUM(CASE WHEN l.status IN ('new','assigned','in_progress')
               AND (l.next_followup IS NULL OR l.next_followup <= date('now')) THEN 1 ELSE 0 END) AS followup_pending,
      SUM(CASE WHEN l.status = 'won' THEN 1 ELSE 0 END) AS won,
      SUM(CASE WHEN l.status = 'lost' THEN 1 ELSE 0 END) AS lost,
      SUM(CASE WHEN l.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress
    FROM users u
    LEFT JOIN leads l ON l.assigned_to = u.id
    WHERE u.role = 'sales' AND u.active = 1 ${isManager(req.user) ? '' : `AND u.id = ${req.user.id}`}
    GROUP BY u.id ORDER BY assigned DESC
  `).all();

  const bySource = db.prepare(`SELECT source, COUNT(*) c FROM leads WHERE 1=1 ${scope} GROUP BY source ORDER BY c DESC`).all();
  const byBrand = db.prepare(`SELECT brand, COUNT(*) c FROM leads WHERE 1=1 ${scope} GROUP BY brand`).all();
  const byDisposition = db.prepare(`SELECT COALESCE(disposition,'pending') d, COUNT(*) c FROM leads WHERE 1=1 ${scope} GROUP BY d`).all();

  res.json({ totals, byPerson, bySource, byBrand, byDisposition, sources: SOURCES, isManager: isManager(req.user) });
});

app.use('/api', api);

// Static frontend
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.listen(PORT, () => console.log(`EVamp & MobiLane LMS running on http://localhost:${PORT}`));
