# Deploy CorCareer AI, step by step

This takes CorCareer AI from this GitHub repository to a live website with HTTPS, on one Linux
server, in about an hour. You don't need to know Docker well: copy the commands in order.

[DEPLOYMENT.md](DEPLOYMENT.md) is the technical reference behind it (every setting, release
rules, monitoring). This guide is the quickest safe path.

> The files in `deploy/` follow the repository's tested Dockerfiles, but this exact setup had not
> yet been run on a live server when it was written. Do the first deployment on a test domain
> (for example `test.yourcompany.com`) and click through the site before you announce it.

## What you will have

```
Visitor ──HTTPS──> Caddy (certificates) ──> web (nginx: website + /api proxy) ──> api (Python) ──> SQL Server Express
                                                                                    └─> uploaded files (a Docker volume)
```

All four run as Docker containers on one server, started by `deploy/docker-compose.prod.yml`.
Only Caddy is reachable from the internet (ports 80 and 443).

## 1. What you need first

| Item | Notes |
|---|---|
| A Linux server (VPS) | Ubuntu 24.04, **at least 4 GB RAM** and 2 CPUs (SQL Server alone needs 2 GB), 40 GB disk. Any provider works: DigitalOcean, Hetzner, AWS Lightsail, Azure, Hostinger VPS. Pick a data centre near your users (Mumbai or Bangalore for India). |
| A domain | For example `corcareer.in`, from any registrar. You'll point it at the server. |
| Your keys | A Groq API key (AI features), a JSearch key (job search), and optionally SMTP details (email) and Razorpay live keys (payments). Each is optional: without a key, that feature says it isn't set up. |
| A GitHub login | The repository is private, so the server needs access (step 3). |

## 2. Point the domain at the server

In your domain registrar's DNS settings, add an **A record**:

| Type | Name | Value |
|---|---|---|
| A | `app` (for `app.yourdomain.com`), or `@` for the bare domain | your server's public IP address |

DNS can take from a few minutes to a few hours to work. Check from your PC:

```powershell
nslookup app.yourdomain.com
```

It must show the server's IP before step 6, or the HTTPS certificate can't be issued.

## 3. Prepare the server

Connect from your PC (the provider shows the IP and the root password or SSH key):

```powershell
ssh root@YOUR_SERVER_IP
```

On the server, install Docker and Git, and open the firewall for the website only:

```bash
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh
apt install -y git
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```

Get the code. The repository is private, so use a GitHub personal access token with **read-only
Contents** access to this one repository (GitHub → Settings → Developer settings → Fine-grained
tokens), and paste it when Git asks for a password:

```bash
cd /opt
git clone https://github.com/githubvishal1234/ai-resume-intelligence.git
cd ai-resume-intelligence/deploy
```

## 4. Fill in the settings

```bash
cp .env.example .env
cp .env.db.example .env.db
nano .env.db
```

In `.env.db`, set two **new, strong** passwords (8+ characters with upper case, lower case, a
digit and a symbol, and no quote marks). Save with Ctrl+O, Enter, Ctrl+X.

```bash
nano .env
```

In `.env`, set at least:

- `DOMAIN`: your domain, with no `https://` (for example `app.corcareer.in`).
- `APP_BASE_URL`: the same with `https://`.
- `DATABASE_URL`: replace `CHANGE_ME_App_Passw0rd` with the **APP_DB_PASSWORD** you chose in `.env.db`.
  If it contains `@`, `:`, `/` or `%`, write those as `%40`, `%3A`, `%2F`, `%25`.
- `LLM_API_KEY` and `JSEARCH_API_KEY`: your keys. Leave a key empty to keep that feature off.

Never commit these two files: Git ignores them already.

## 5. Start the database and create the tables

```bash
docker compose -f docker-compose.prod.yml up -d db
docker compose -f docker-compose.prod.yml ps        # wait until db shows "healthy" (about 30 s)
sh init-db.sh
```

`init-db.sh` creates the `resume_intel` database, the app's own login (`resume_app`, so the app
never uses the administrator account) and all the tables. It ends with `Done.`

## 6. Start everything

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

The first build takes 5 to 10 minutes. Then check:

```bash
docker compose -f docker-compose.prod.yml ps
curl -s https://app.yourdomain.com/api/v1/health/ready
```

The last command must print `{"status":"ok","database":"up","migrations":"current"}`. Open
`https://app.yourdomain.com` in a browser: you should see the CorCareer AI home page with a
padlock.

## 7. Create your admin account

Sign up on the website with your own email, then make that account the platform admin:

```bash
docker compose -f docker-compose.prod.yml exec api python -m app.admin.grant you@yourcompany.com
```

Sign out and in again: the **Admin** menu appears. Recruiters sign up at `/recruiter/register`;
their client companies join through the invite links recruiters send.

## 8. Turn on backups (do not skip)

The database holds people's resumes. Back it up every night, and keep a copy **off** the server:

```bash
chmod +x backup.sh
sh backup.sh                         # run once now to test it
crontab -e
```

Add this line (every night at 02:30) and save:

```
30 2 * * * cd /opt/ai-resume-intelligence/deploy && sh backup.sh >> backups/backup.log 2>&1
```

Backups go to `deploy/backups/`, and the last 14 are kept. At least weekly, copy them to another
place: your provider's object storage, or your PC with
`scp -r root@YOUR_SERVER_IP:/opt/ai-resume-intelligence/deploy/backups ./`.

To restore a backup (it replaces the live data, and asks you to type `RESTORE` first):

```bash
sh restore.sh backups/2026-12-14_0230
```

Practise this once on your test domain, so you know it works before you need it.

## 9. Release an update

When new code is on GitHub's `main` branch:

```bash
cd /opt/ai-resume-intelligence/deploy
sh backup.sh
git pull
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml run --rm api alembic upgrade head
docker compose -f docker-compose.prod.yml up -d
curl -s https://app.yourdomain.com/api/v1/health/ready
```

`alembic upgrade head` applies any database changes the new code needs. Readiness reports
`"migrations": "pending"` if you forget it.

To go back to the previous version: `git checkout <previous commit>`, then `build` and `up -d`
again. Database changes so far only add tables and columns, so older code keeps working with them.

## 10. Optional features

Each turns on as soon as its settings are in `deploy/.env` and you run
`docker compose -f docker-compose.prod.yml up -d` again.

| Feature | Settings | Notes |
|---|---|---|
| Password reset and recruiter email alerts | `EMAIL_PROVIDER=smtp`, `EMAIL_FROM`, `SMTP_HOST`, `SMTP_USERNAME`, `SMTP_PASSWORD` | Any provider with SMTP: Zoho Mail, Brevo, Amazon SES, Google Workspace. Use a sending domain you own. |
| AI writing help | `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY` | Groq is set up in `.env.example`. `AI_DAILY_LIMIT_PER_USER` caps cost per person per day. Check Groq's current limits and pricing for your traffic. |
| Live job search | `JSEARCH_API_KEY` | Each page of 10 openings uses one paid request. The free plan (200 a month) is only enough for testing. |
| Ananya's own voice | `COMPOSE_PROFILES=voice` and `VOICE_URL=http://voice:9931` | Needs a server with **8 GB RAM and 4 CPUs**. The first start downloads 2 GB: run `docker compose -f docker-compose.prod.yml up -d --build`. **Not yet run on a Linux server:** try an interview after turning it on, and if she pauses for long between sentences the server is too slow; empty both settings and the browser speaks for her. |
| Pro payments | the five `RAZORPAY_*` settings | Live keys only (the app refuses `rzp_test_` keys in production). Create the plans once with `docker compose -f docker-compose.prod.yml exec api python -m app.billing.create_plans`, then add the webhook `https://<your domain>/api/v1/billing/webhooks/razorpay` in Razorpay with the `subscription.*` events. |
| Close sign-ups | `REGISTRATION_ENABLED=false` | Only existing accounts can sign in. |

## 11. When something goes wrong

| Symptom | Check |
|---|---|
| The site doesn't load, or shows a certificate warning | `docker compose -f docker-compose.prod.yml logs caddy`. Usually the domain's DNS doesn't point at this server yet, or ports 80 and 443 are blocked by the provider's firewall. |
| "Something went wrong" on a page | `docker compose -f docker-compose.prod.yml logs api --tail 100`. Every error has a request id; search the log for it. |
| Readiness says `"database":"down"` | `docker compose -f docker-compose.prod.yml logs db`. Is the server out of memory (`free -h`)? SQL Server needs 2 GB. |
| Readiness says `"migrations":"pending"` | Run the `alembic upgrade head` line from step 9. |
| The API won't start and the log says `Unsafe production configuration` | The message lists what to fix in `deploy/.env` (for example a test Razorpay key). |
| The disk is filling up | `df -h`, then `docker system prune` removes old images. Backups live in `deploy/backups/`. |

See everything at once with `docker compose -f docker-compose.prod.yml logs -f` (Ctrl+C stops it).

## 12. Security checklist before going public

- [ ] Fresh passwords in `deploy/.env.db`, used nowhere else.
- [ ] New API keys made for production. Keys that were ever pasted into a chat, an email or a
      screenshot should be rotated (create a new one, delete the old one) at the provider.
- [ ] `https://` works, and `http://` redirects to it (Caddy does this automatically).
- [ ] The first backup ran, and a copy exists off the server.
- [ ] Only ports 22, 80 and 443 are open (`ufw status`).
- [ ] The privacy and terms pages have been checked, and `CONTACT` is filled in (see below).

## Handover: what's left

The app is complete and in production shape; these are the open items, most important first.

**Before real users**
1. **Legal pages.** `/privacy` and `/terms` are written from what the code really does, in plain
   words, but nobody qualified has read them. Before launch:
   - Fill in `CONTACT` in `frontend/src/constants/branding.ts` (email, phone, address). Until then
     the footer and both pages show no way to reach you.
   - Recruiters hold candidates' resumes, so India's Digital Personal Data Protection Act (DPDP)
     applies: have both pages and the consent wording on the apply page checked. The rule that users
     must be 18 or older, and what is said about backups, are choices to confirm.
   - The apply page names the agency that receives the details but gives no way to contact it: the
     Act expects a consent request to say whom to contact to withdraw consent or ask for deletion.
   When the app starts to store or send something new, change `pages/legal/LegalPages.tsx` too.
2. **Email provider.** Needed for password reset and recruiter alerts (step 10).
3. **Email checks and alerts.** Sign-up doesn't confirm the email address (for any account
   type), and nobody is emailed when a candidate applies through a link: not the agency, not
   the candidate.
4. **Browser tests for the portals.** The job seeker app has full end-to-end tests; the vendor
   and client portals have unit and API tests only.

**Business**

5. **Payments.** Razorpay subscriptions are built but have never taken a real test-mode payment
   or received a webhook: do both with test keys before going live (step 10). There are no GST
   invoices, and nothing to bill agencies: the only paid plan is the job seekers' Pro.
6. **Paid API plans.** JSearch (job search) and Groq (AI) for real traffic. The Groq key in use on
   2026-12-28 allowed 100 requests a day and 8,000 tokens a minute for the whole site: an interview
   uses one or two requests and about 1,200 tokens each for every question.
7. **Website improvements** (designed, not built): an audience split ("For job seekers /
   recruiters / employers") with a `/recruiters` page, a trust row (numbers, quotes, logos), a
   shorter landing page, a larger product screenshot, a fuller footer, an agency plan on Pricing.
8. **Demo guide PDF.** `documents/CorCareer-AI-Demo-Guide.pdf` predates the agency features
   (teams, reports, history, interviews, pool search, client roles, CTC, profile PDF), the
   portals' phone layout and settings pages, and the apply page's new consent wording.
9. **Admin panel.** It lists every account but doesn't show which are job seekers, recruiters
   or employers, or which agency they belong to.

**Technical notes**

10. FastAPI is held below 0.165.1 in `backend/pyproject.toml`: that release changes the API
    description and makes CI's type check fail. To upgrade, raise the limit, run
    `npm run gen:api` in `frontend/` and commit the result.
11. Re-importing a PDF made with a **Timeline** template can merge roles that have no location.
    One-column templates import back correctly.
12. The login rate limiter is per process: keep one API container until it moves to a shared store.
13. `scripts/backup.sh` and `scripts/restore.sh` are from the PostgreSQL era; use
    `deploy/backup.sh` and the SQL Server restore in DEPLOYMENT.md instead.
14. Two old pull requests (#14 and #15) are still open, though their changes are already in
    `main`: they can be closed.
15. CI's security audit skips one Pillow flaw (CVE-2026-137940) because no fixed version existed
    on 22 Dec 2026. Once a Pillow newer than 13.0.0 fixes it, raise it in
    `backend/requirements.lock`, then search the repository for `CVE-2026-137940` and remove
    what you find: `--ignore-vuln` and its comment in `.github/workflows/ci.yml`, the
    `ImageMath` ban and its `TID251` rule in `backend/pyproject.toml`, the note in
    `docs/SECURITY.md`, and this item.
16. It also skips one pypdf flaw (CVE-2026-150312). pypdf 7.2.0 fixes it, but every release from
    there to 7.4.2 joins a large name to the line below it (github.com/py-pdf/pypdf/issues/4568),
    so resumes would import with no name and a wrong email. The app limits uploads instead. Once
    that issue is fixed, raise pypdf in `backend/requirements.lock` and run the tests:
    `test_an_exported_pdf_imports_back_the_same` fails if it isn't. Then search for
    `CVE-2026-150312` and remove `--ignore-vuln GHSA-vxwm-8m4v-3m2w` with its comment, the note in
    `docs/SECURITY.md`, and this item. Keep `MAX_PDF_UNPACKED`: it is a good limit anyway.
17. The spoken interview needs HTTPS: browsers only allow the microphone there (and on localhost).
    The privacy page says that the browser may send the user's voice, and what Ananya says, to its
    maker (such as Google or Microsoft).
