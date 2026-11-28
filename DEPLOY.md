# Deploying HeartSpace on Railway (free tier)

Railway runs both services from this same repo. No Caddy, no Vercel.

## 1. Create the project

- Go to https://railway.app, sign in with GitHub, click **New Project** → **Deploy from GitHub repo** → select `heartspace`.
- Railway will create one service from the repo. Rename it to **web**.

## 2. Add the socket service

- In the same project, click **+ New** → **GitHub Repo** → select `heartspace` again.
- Rename it to **socket**.
- Open the socket service → **Settings** → set the **Dockerfile path** to `Dockerfile.socket`.
- Under **Settings → Networking**, generate a public domain (e.g. `heartspace-socket.up.railway.app`). Copy it.

## 3. Environment variables

**web service:**
- `DATABASE_URL` — your Neon Postgres URL (same as before)
- `NEXTAUTH_URL` — `https://<your-web-domain>`
- `NEXTAUTH_SECRET` — long random string
- `OPENAI_API_KEY` / `ZAI_API_KEY` — Aria keys
- `RESEND_API_KEY` / `RESEND_FROM` — email
- `REQUIRE_EMAIL_VERIFICATION` — `true`
- `SEED_SECRET` — protect the seed route
- `ADMIN_EMAIL` — your admin email
- `NEXT_PUBLIC_SOCKET_URL` — `https://<socket-domain>` (the domain from step 2, no trailing slash)

**socket service:**
- `PORT` is set automatically by Railway — do not override it.

## 4. Custom domain (optional)

- On the **web** service, add your domain under **Settings → Networking**.
- Point the domain's DNS at the CNAME Railway gives you.

## 5. Database

- Keep using Neon (external). No Railway database needed.
- After first deploy, run `npm run db:deploy` once via Railway's one-off shell if the AriaMemory table isn't there yet.

## 6. Go live

- Both services deploy on every push to `main`.
- The Vercel deployment can stay as a fallback until this one is proven.

## Cost

- Free tier: $5 of usage per month across services. A small Next.js app plus a tiny socket server fits comfortably inside that.
- If you outgrow it, Hobby is $5/month per service.
