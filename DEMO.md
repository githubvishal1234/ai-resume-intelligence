# Demo script (about 12 minutes)

## The night before

1. `git switch main && git pull`, then `alembic upgrade head` (backend) and `npm install` (frontend).
2. Start SQL Server, the backend and the frontend ([RUN.md](RUN.md), section 5). Open http://localhost:5173.
3. Check the keys in `backend/.env` (never show this file on screen):
   - `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY` (Groq): tailoring, cover letters, the assistant.
   - `JSEARCH_API_KEY`: live openings on Jobs That Fit.
   - Settings shows how many AI requests you have used today. Each account gets `AI_DAILY_LIMIT_PER_USER` (100) AI requests a day.
4. Sign in with your demo account and run the whole flow once. This also warms up the AI provider.
5. Keep these ready: a resume PDF or DOCX, and one real job description copied from a posting.

   If you need a description for **Job Analyzer → Paste**, run this in a Python shell.
   It reads a free US sample from The [Jobs API](https://thejobsapi.com/) without a key.
   The 500 jobs refresh daily at midnight UTC. Copy the printed posting into the form.
   This step is independent of the JSearch setup for Find Jobs.

   ```python
   import json
   from urllib.request import urlopen

   with urlopen("https://api.thejobsapi.com/v1/demo/jobs?limit=10", timeout=10) as response:
       jobs = json.load(response)["jobs"]

   for job in jobs:
       description = job.get("description_text")
       if description:
           text = f"{job['title']}\n{job['organization']}\n{description}"
           if 50 <= len(text) <= 50_000:
               print(text)
               break
   else:
       print("No suitable sample today.")
   ```

## Demo accounts (local database only)

All use the project's test password: the `PASSWORD` value in `frontend/e2e/helpers.ts`.
Never use these on a real server; there, everyone signs up with their own password.

| Role | Sign in at | Email |
|---|---|---|
| Job seeker (also the local admin) | `/login` | `e2e-audit-20261110@example.com` |
| Staffing vendor recruiter (Acme Analytics) | `/recruiter/login` | `recruiter-demo@example.com` |
| Client company (Northwind Technologies) | `/client/login` | `client-demo@example.com` |
| Vendor colleague (Sam Patel, same agency) | `/recruiter/login` | `team-demo@example.com` |

Candidates apply without an account, through a job's link (`/careers/...`, shown on the job's page).

### Vendor → client flow (seeded)

| # | Who | Screen | What to show |
|---|---|---|---|
| 1 | Vendor | **Clients** | Northwind Technologies and its invite link (client staff join at `/client/join/...`). |
| 2 | Vendor | **Talent pool** | Four uploaded resumes; upload more (up to 20 at once). |
| 3 | Vendor | **Requirements → Senior Backend Engineer** | **Matched from your talent pool**: ranked, with missing skills. **Add to pipeline**. |
| 4 | Vendor | A candidate in the pipeline | Mark Contacted, tick the consent box, **Record consent**, then **Forward to Northwind**. |
| 5 | Client | `/client/login` → the role → Priya Raman | Match proof per requirement, no contact details. Click **Interview** and send feedback. |
| 6 | Vendor | Back on Priya's page | The client's decision and feedback appear. |

### Agency features (seeded)

| Feature | Where | What to show |
|---|---|---|
| Client adds a role | Client: **Add a role**; Vendor: **Requirements** | "Data Engineer" was added by Northwind: it shows **Added by client**, already matched. |
| Openings, deadline, priority | Vendor: Requirements, and the requirement page | **Urgent**, "2 openings", "Due 20 Dec 2026"; edit them under **Openings and deadline**. |
| CTC and notice period | Vendor: a candidate's **Submission details**; Client: the forwarded profile | Priya: 22 LPA now, 30 LPA expected, 30 days' notice. |
| Interview | Client: Priya → **Interview**; Vendor: the pipeline and Priya's page | Round 1, technical · Sat 5 Dec, 10:00 · Google Meet. |
| Contact history | Vendor: Kavya Menon | A call by Rhea and an email by Sam, newest first; status changes are added automatically. |
| Team | Vendor: **Team** | Sam Patel joined through the team invite; colleagues share everything, only the owner sees **Team**. |
| Pool search | Vendor: **Talent pool** | "python bengaluru" with **5+ years**; "java" finds only Vikram. |
| Reports | Vendor: **Reports** | Per client: open roles, pipeline, forwarded, interview, selected. |
| Profile PDF | Client: Priya → **Profile PDF** | The resume without email, phone or links. |

Email alerts (forwarded profile, client decision, new client role) need `EMAIL_PROVIDER` set; locally it is empty, so they are skipped.

## The flow

| # | Screen | What to show | What to say |
|---|---|---|---|
| 1 | My Career Desk | The three steps: get ready → find & match → apply & practice | One verified master resume drives everything. |
| 2 | Resume Locker → Upload | Import the PDF, check the parsed fields, **Save as master resume** | It reads the file. Nothing is invented. You confirm every field. |
| 3 | Resume Health Check | The score and the fixes | It explains why, with rules you can check. |
| 4 | Jobs That Fit | Live openings for the master resume. Set **Job type: Full time**, **Work mode: Remote**. Open the LinkedIn, Naukri and Indeed buttons. | Ranked by skills your resume already proves. Missing skills are shown per job. |
| 5 | Job Explainer → New | Paste the job description | Pulls out the requirements, skills and seniority. |
| 6 | My Job Scorecard | Score, matched evidence and gaps | Every point links back to a line of your resume. |
| 7 | Rewrite for a Job | Run it, accept or reject each change, finalize | Each change is checked against the master. It can't claim what you haven't done. |
| 8 | Jobs That Fit → tailored resume | Pick the tailored resume | It searches for the role it was tailored for. |
| 9 | Application Pack | From a listing: tailor, cover letter, saved answers, open the posting, **I've applied** | You stay in control. You submit the form, and it is tracked with a follow-up date. |
| 10 | Where I Applied | The pipeline and the follow-up | It's tracked without a spreadsheet. |
| 11 | **Ask AI** (header) | "Which skills am I missing for my saved jobs?" | Answers from your own data, with links to the right page. |
| 12 | Practice with Ananya / Story Bank | Questions for the saved job | Prep comes from the same evidence. |

## If something goes wrong

- **The AI is slow or fails:** wait for it, or press *Try again*. The rule-based parts (import, analysis, match) never need AI.
- **Jobs That Fit shows "isn't set up yet":** the JSearch key is missing, or the backend wasn't restarted after you added it. The job-site buttons still work.
- **An exact title finds nothing:** the page widens the search and says so.
- **Indeed or Glassdoor shows a robot check:** those sites check new browsers. Click through it, or use LinkedIn or Naukri instead.
- **"You have used all of today's AI requests":** sign in with a second demo account, or raise `AI_DAILY_LIMIT_PER_USER` and restart the backend.

## Questions to expect

- *Does it auto-apply?* No, on purpose. Job sites forbid bots, and blind applying hurts response rates. The Application Pack prepares everything, and you press submit.
- *Where do the jobs come from?* JSearch, which collects live openings through Google for Jobs. LinkedIn, Naukri, Indeed and the others open as their own searches. The app never scrapes them.
- *Is my data sent anywhere?* Only to the AI provider when you press an AI button, and the app says so first.
