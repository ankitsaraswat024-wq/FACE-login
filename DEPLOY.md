# Run, push to GitHub, and deploy – step by step

Free setup used here:

| Part | Where | Cost |
|---|---|---|
| Database (PostgreSQL) | **Neon** | Free plan |
| Backend (FastAPI + face recognition) | **Render** web service | Free plan |
| Frontend (React) | **Vercel** | Free Hobby plan (personal, non-commercial use) |

Order matters: **database → backend → frontend → connect them**.

---

## Part 1 – Run it on your computer (Windows)

You need Python 3.10+, Node.js 20.19+ and PostgreSQL running (see README).

1. Replace your old extracted folder with this one (keep your old `backend\.env`
   file: copy it into the new `backend\` folder so your database password stays).
2. If your old folder had a `backend\venv` made with an older `requirements.txt`,
   don't copy it. Let it be created fresh.
3. Double-click **`start-backend.bat`**. First run installs packages (3–5 min).
   Wait for `Application startup complete`.
4. Double-click **`start-frontend.bat`**. The browser opens http://localhost:3000.
5. Check: http://localhost:8000/api/health shows `{"status":"ok","database":"up"}`.
6. Register with 3 photos, log out, log in with your face.

Manual PowerShell equivalent:

```powershell
# Terminal 1
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
pip install dlib-bin
pip install face_recognition --no-deps
python -m uvicorn app.main:app --reload

# Terminal 2
cd frontend
npm install
npm start
```

---

## Part 2 – Push to GitHub

**Before anything: your `backend\.env` contains your database password and JWT
secret. It must never be uploaded.** The `.gitignore` files in this project
already exclude it, plus `venv`, `node_modules` and `dist`.

1. Create an empty repository on https://github.com/new (e.g. `face-login-system`).
   Don't add a README, .gitignore or license there (the project has them).
2. In PowerShell, in the project folder (the one with `backend` and `frontend`):

```powershell
git init
git add .
git status
```

3. **Read the `git status` list.** It must NOT contain `backend/.env`,
   `backend/venv/` or `frontend/node_modules/`. If it does, stop and check that
   the `.gitignore` file is in the project folder.

```powershell
git commit -m "Face login system"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/face-login-system.git
git push -u origin main
```

GitHub asks you to sign in the first time (browser window or a personal access token).

> If you ever pushed `.env` by mistake: delete it from the repo, then **change
> your PostgreSQL password and JWT_SECRET**. Removing the file does not remove
> it from Git history.

---

## Part 3 – Database on Neon (free)

1. Sign up at https://neon.com → **Create project** (pick the region closest to you,
   e.g. Singapore or Mumbai if available).
2. On the project dashboard click **Connect** and copy the connection string. It
   looks like:
   `postgresql://neondb_owner:xxxx@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
3. Keep it secret. You'll paste it into Render in the next part.

Tables are created automatically when the backend starts.

---

## Part 4 – Backend on Render (free)

1. Sign up at https://render.com with your GitHub account.
2. **New → Blueprint**, choose your repository. Render reads `render.yaml`.
   (Or **New → Web Service** and enter these settings yourself:)

| Setting | Value |
|---|---|
| Root Directory | `backend` |
| Runtime | Python 3 |
| Build Command | `pip install -r requirements.txt && pip install dlib-bin && pip install face_recognition --no-deps` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips "*"` |
| Health Check Path | `/api/health` |
| Instance type | Free |

3. Environment variables:

| Key | Value |
|---|---|
| `PYTHON_VERSION` | `3.13` |
| `DATABASE_URL` | the Neon string from Part 3 (paste as it is) |
| `JWT_SECRET` | a long random string (the Blueprint generates one) |
| `CORS_ORIGINS` | leave as `http://localhost:3000` for now; you'll set the Vercel address in Part 6 |
| `LIVENESS_CHECK` | `false` (see the note on speed below) |

4. Deploy. When it's live, open `https://YOUR-SERVICE.onrender.com/api/health`.
   You should see `{"status":"ok","database":"up"}`.

**Free plan behaviour:** the service sleeps after 15 minutes without traffic and
takes about a minute to wake up, so the first request after a pause is slow. The
frontend waits up to 70 seconds and tells the user to retry if needed. The free
plan has a small CPU share. A face login (3 frames) takes several seconds, and
registration a little longer. With `LIVENESS_CHECK=true` the login sends 12
frames and can take ~25 seconds, so leave it off on the free plan.

---

## Part 5 – Frontend on Vercel (free)

1. Sign up at https://vercel.com with GitHub → **Add New → Project** → import
   your repository.
2. **Root Directory: `frontend`** (click Edit next to it). Framework preset: Vite.
3. Environment variable:
   - `VITE_API_URL` = `https://YOUR-SERVICE.onrender.com` (no slash at the end)
4. Deploy. You get an address like `https://face-login-system.vercel.app`.

`frontend/vercel.json` makes refreshing `/dashboard` or `/login` work (without
it Vercel shows a 404 on refresh).

---

## Part 6 – Connect frontend and backend

1. In Render → your service → **Environment**, set:
   `CORS_ORIGINS` = `https://face-login-system.vercel.app`
   (your exact Vercel address, comma-separated if more than one, e.g.
   `http://localhost:3000,https://face-login-system.vercel.app`).
2. Optional, to also allow Vercel preview links:
   `CORS_ORIGIN_REGEX` = `^https://face-login-system(-[a-z0-9-]+)?\.vercel\.app$`
3. Save. Render restarts the backend.
4. Open your Vercel address on your phone and laptop: register, log out, log in
   with your face. The camera works because Vercel serves HTTPS.

Every `git push` to `main` now redeploys both Render and Vercel automatically.

---

## Troubleshooting deployment

| Problem | Fix |
|---|---|
| Browser console: "blocked by CORS policy" | `CORS_ORIGINS` on Render must exactly match the Vercel address (https, no trailing path) |
| "Can't reach the server… waking up" | Free Render was asleep. Wait a minute and retry, or open `/api/health` first |
| `/api/health` says `"database":"down"` | Check `DATABASE_URL` on Render; it must be the full Neon string including `?sslmode=require` |
| Render build fails on dlib | Make sure the build command installs `dlib-bin` (not `dlib`) and `PYTHON_VERSION` is set |
| Refreshing a page on Vercel gives 404 | Root Directory must be `frontend` so `frontend/vercel.json` is used |
| Camera doesn't start on the phone | Use the https Vercel address, not an http/IP address |
| Activity shows the same IP for everyone | The start command must include `--proxy-headers --forwarded-allow-ips "*"` |
