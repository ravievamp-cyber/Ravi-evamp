# EVamp & MobiLane — Lead Management System

A self-contained SaaS lead management platform for the EVamp Technologies &
MobiLane Network sales and marketing team. Captures leads from every source,
assigns them to the right owner, tracks the follow-up workflow, and gives
management a live overview of the whole pipeline.

## What it does

- **Email sign-in / sign-up** — only pre-authorised team emails can register,
  so no outsider can access the platform. Passwords are hashed (bcrypt),
  sessions are JWT cookies.
- **Lead capture from all your sources**
  - EVamp Website: Contact Us, EV Charger Quotation, Apply for Dealership
  - MobiLane Website: Contact Us, Request Franchise Deck
  - Customer Support
  - WhatsApp Business Bot
  - Social (Instagram / Facebook / LinkedIn)
  - **Meta / Google Ads — campaign-wise customisable fields**. Each campaign
    defines its own extra questions (e.g. a MobiLane franchise campaign asks
    Space Available + Investment), and the lead form adapts automatically.
- **Assignment & workflow** — assign a lead to any sales member. The owner logs
  each follow-up with: date done, next follow-up date, a **remark**, a
  **relevance dropdown** (Relevant / Not Relevant / Interested / Not Interested),
  and an optional status change (New → Assigned → In Progress → Won / Lost).
- **Overview dashboard** — totals (new, assigned, follow-up pending, in progress,
  won, lost), a **per-person wall** showing how many leads each person has and
  how many follow-ups are pending, plus breakdowns by source and relevance.
- **Roles**
  - **Admin** (Ravi Kanzariya, platform owner) — everything, plus manage users
    and authorise new emails.
  - **Manager** (Gunjan Mehta – Co-Founder, Suresh Kesiraju – Sales Head) — full
    pipeline visibility, assign leads, manage campaigns.
  - **Sales** (Jay, Hempushp, Tushar, Sahil, Sanjay, Magesh) — see and update
    only the leads assigned to them.

## Run it

```bash
npm install          # installs dependencies (uses SQLite, no external DB)
npm run seed         # creates the database + seeds the team & a sample campaign
npm start            # starts the server on http://localhost:3000
```

Then open http://localhost:3000 and **Sign Up** with a seeded email to set your
own password (or **Sign In** with the default password below).

### Seeded accounts

All team members from the brief are pre-loaded. Default password for every
seeded account is **`evamp@123`** — change it by signing up with the same email
and a new password. Example admin login:

- Ravi Kanzariya — `ravi.kanzariya@evamp.in`
- Platform admin — `info.evamp@gmail.com`

Managers: `gunjan.mehta@evamp.in`, `suresh.kesiraju@evamp.in`
Sales: `jay.kansara@evamp.in`, `hempushp@evamp.in`, `tushar.parmar@evamp.in`,
`sahil.shinde@evamp.in`, `sanjay.pandya@evamp.in`, `magesh.kumar@evamp.in`

> Emails are placeholders — an admin can authorise the real addresses from the
> **Team** page, and each person signs up to set their own password.

## Configuration

Environment variables (all optional):

| Variable     | Default                         | Purpose                       |
|--------------|---------------------------------|-------------------------------|
| `PORT`       | `3000`                          | HTTP port                     |
| `JWT_SECRET` | dev secret (**change in prod**) | Session signing key           |
| `DB_PATH`    | `./data/lms.db`                 | SQLite database file location |

## Tech

- **Backend:** Node.js + Express, SQLite (better-sqlite3) — zero external
  services, the whole database is a single file under `data/`.
- **Auth:** bcrypt password hashing + JWT (httpOnly cookie).
- **Frontend:** vanilla HTML/CSS/JS single-page app (no build step).

## Project layout

```
src/
  config.js    env + paths
  db.js        SQLite schema
  seed.js      team + sample campaign seed
  auth.js      JWT + role guards
  server.js    REST API + static hosting
public/
  index.html   app shell
  styles.css   styling
  app.js       SPA (auth, dashboard, leads, campaigns, team)
```
