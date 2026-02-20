# TRADELOG — by thatinvestrader

Your personal trading journal. Track P&L, win rate, and get AI coaching.

---

## Tech Stack

- **Next.js 14** (App Router)
- **Supabase** (Postgres database + auth)
- **Vercel** (hosting + auto-deploy)
- **Claude AI** (AI Coach feature)

---

## Deploy in 4 Steps

### Step 1 — Set up Supabase (5 min)

1. Go to [supabase.com](https://supabase.com) → **New Project**
2. Give it a name (e.g. `tradelog`) and set a database password
3. Once created, go to **SQL Editor** → **New Query**
4. Copy the contents of `supabase/schema.sql` and click **Run**
5. Go to **Project Settings → API** and copy:
   - `Project URL` → this is your `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → this is your `NEXT_PUBLIC_SUPABASE_ANON_KEY`

---

### Step 2 — Get your Anthropic API Key (2 min)

1. Go to [console.anthropic.com](https://console.anthropic.com)
2. Click **API Keys → Create Key**
3. Copy the key → this is your `ANTHROPIC_API_KEY`

---

### Step 3 — Push to GitHub (3 min)

```bash
# In this project folder:
git init
git add .
git commit -m "Initial commit"

# Create a new repo on github.com, then:
git remote add origin https://github.com/YOUR_USERNAME/tradelog.git
git push -u origin main
```

---

### Step 4 — Deploy on Vercel (3 min)

1. Go to [vercel.com](https://vercel.com) → **Add New Project**
2. Import your GitHub repo
3. In **Environment Variables**, add these 3 keys:

```
NEXT_PUBLIC_SUPABASE_URL       = https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY  = your-anon-key
ANTHROPIC_API_KEY              = sk-ant-your-key
```

4. Click **Deploy** — your site goes live in ~60 seconds 🚀

Your URL will be: `https://tradelog.vercel.app` (or whatever you name it)

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Set up env
cp .env.local.example .env.local
# Fill in your keys in .env.local

# 3. Run dev server
npm run dev
# → http://localhost:3000
```

---

## Making Changes After Publishing

This is the best part — it's fully automatic:

```bash
# Make your changes, then:
git add .
git commit -m "describe your change"
git push
```

Vercel detects the push → rebuilds → live in ~30 seconds. ✅

---

## Project Structure

```
tradelog/
├── app/
│   ├── actions.ts        ← Server actions (add/edit/delete trades, AI)
│   ├── layout.tsx        ← Root layout
│   ├── page.tsx          ← Home page (fetches trades server-side)
│   └── globals.css
├── components/
│   └── TradingJournal.tsx ← Main UI component
├── lib/
│   └── supabase.ts       ← Supabase client + types
├── supabase/
│   └── schema.sql        ← Run this in Supabase SQL Editor
├── .env.local.example    ← Copy → .env.local and fill in keys
└── .gitignore            ← Keeps your secrets safe
```
