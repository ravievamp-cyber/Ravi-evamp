'use strict';
const bcrypt = require('bcryptjs');
const db = require('./db');

// ---- Team from the brief (upper management to sales) ----
// role: admin (Ravi + platform owner), manager (management/sales head), sales
const TEAM = [
  { name: 'Ravi Kanzariya', email: 'ravi.kanzariya@evamp.in', role: 'admin',   title: 'Lead Operations / Platform Admin', regions: 'All', brands: 'Both' },
  { name: 'EVamp Admin',    email: 'info.evamp@gmail.com',     role: 'admin',   title: 'Platform Admin', regions: 'All', brands: 'Both' },
  { name: 'Gunjan Mehta',   email: 'gunjan.mehta@evamp.in',    role: 'manager', title: 'Co-Founder (Marketing & Sales)', regions: 'All', brands: 'Both' },
  { name: 'Suresh Kesiraju',email: 'suresh.kesiraju@evamp.in', role: 'manager', title: 'Sales Head (Targets)', regions: 'All', brands: 'Both' },
  { name: 'Jay Kansara',    email: 'jay.kansara@evamp.in',     role: 'sales',   title: 'NDM - Network Development Manager', regions: 'West, North', brands: 'MobiLane' },
  { name: 'Hempushp',       email: 'hempushp@evamp.in',        role: 'sales',   title: 'NDS - Network Development Specialist', regions: 'Maharashtra, Gujarat', brands: 'MobiLane' },
  { name: 'Tushar Parmar',  email: 'tushar.parmar@evamp.in',   role: 'sales',   title: 'NDS - B2C Charger Sales', regions: 'GJ, MP, RAJ, Delhi-NCR', brands: 'EVamp' },
  { name: 'Sahil Shinde',   email: 'sahil.shinde@evamp.in',    role: 'sales',   title: 'B2B & Fleet Engagement', regions: 'Pan India (MobiLane)', brands: 'MobiLane' },
  { name: 'Sanjay Pandya',  email: 'sanjay.pandya@evamp.in',   role: 'sales',   title: 'EVamp Distributor Network', regions: 'GJ, RAJ, MH, MP', brands: 'EVamp' },
  { name: 'Magesh Kumar',   email: 'magesh.kumar@evamp.in',    role: 'sales',   title: 'EV Charger Sales & Franchise', regions: 'South Zone (All South States)', brands: 'Both' },
];

// Default password for seeded accounts. Everyone should change it after first login.
const DEFAULT_PASSWORD = 'evamp@123';

const upsertAllowed = db.prepare(
  `INSERT INTO allowed_emails (email, note) VALUES (?, ?)
   ON CONFLICT(email) DO UPDATE SET note = excluded.note`
);
const getUser = db.prepare('SELECT id FROM users WHERE email = ?');
const insertUser = db.prepare(
  `INSERT INTO users (name, email, password_hash, role, title, regions, brands)
   VALUES (@name, @email, @password_hash, @role, @title, @regions, @brands)`
);

const hash = bcrypt.hashSync(DEFAULT_PASSWORD, 10);

const run = db.transaction(() => {
  for (const t of TEAM) {
    upsertAllowed.run(t.email, t.title);
    if (!getUser.get(t.email)) {
      insertUser.run({ ...t, password_hash: hash });
    }
  }

  // A sample MobiLane Franchise campaign showing custom, campaign-wise fields.
  const hasCampaign = db.prepare('SELECT id FROM campaigns LIMIT 1').get();
  if (!hasCampaign) {
    const fields = JSON.stringify([
      { key: 'space_type', label: 'Space Available', type: 'select', options: ['Own Land', 'Hotel Space', 'Commercial Space', 'Parking Space'], required: true },
      { key: 'investment', label: 'Investment Capacity', type: 'select', options: ['5-10 Lakh', '10-25 Lakh', '25-50 Lakh', '50 Lakh+'], required: true },
    ]);
    db.prepare(
      `INSERT INTO campaigns (name, brand, platform, fields) VALUES (?, ?, ?, ?)`
    ).run('MobiLane Franchise - Meta', 'MobiLane', 'Meta', fields);
  }
});

run();

const count = db.prepare('SELECT COUNT(*) c FROM users').get().c;
console.log(`Seed complete. Users: ${count}. Default password: ${DEFAULT_PASSWORD}`);
