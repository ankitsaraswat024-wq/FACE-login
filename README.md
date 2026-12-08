# FaceLogin – Face Recognition Login System

**Live demo:** https://face-login-abcs15.vercel.app

Log in with your face. React frontend, FastAPI backend, PostgreSQL database.

## Features

- **Register** with your details and 3 webcam photos (checked: one face, same person, not already registered)
- **Face login**: type your username, look at the camera
- **Password login** as a backup
- **Account lock** after 5 failed attempts for 15 minutes
- **Activity history**: every login, success or failure, with the reason
- **Update your face** or **delete your account** from the dashboard
- **Optional blink check** so a printed photo can't log in (`LIVENESS_CHECK=true`)
- **Privacy**: photos are never saved. Only 128 numbers per face are stored.
- The database and tables are **created automatically**
- **Responsive**: works on phones (portrait and landscape), tablets and desktops

**Deploying?** Step-by-step guide for GitHub, Neon (database), Render (backend) and Vercel (frontend): [DEPLOY.md](DEPLOY.md)

## Folder structure

```
FaceLoginSystem/
├── DEPLOY.md                  run → GitHub → deploy, step by step
├── render.yaml                Render settings for the backend
├── start-backend.bat          double-click: install + start the backend
├── start-frontend.bat         double-click: install + start the frontend
├── backend/
│   ├── .env                   settings (database password, strictness...)
│   ├── requirements.txt
│   └── app/
│       ├── main.py            starts the API, error handling
│       ├── config.py          reads .env
│       ├── database.py        PostgreSQL connection, auto-creates DB + tables
│       ├── models.py          tables: users, face_embeddings, login_attempts
│       ├── schemas.py         request/response validation
│       ├── security.py        bcrypt passwords, JWT tokens
│       ├── face_engine.py     face detection, matching, blink check
│       ├── services.py        lockout, history, helpers
│       └── routers/
│           ├── auth.py        /api/auth/register, /login/face, /login/password
│           └── users.py       /api/users/me, activity, update face, delete
└── frontend/
    ├── package.json
    ├── vercel.json            Vercel settings (page refresh works on all routes)
    ├── vite.config.js         dev server on port 3000, forwards /api to the backend
    └── src/
        ├── App.jsx            pages and routes
        ├── styles.css
        ├── api/client.js      all backend calls
        ├── context/AuthContext.jsx
        ├── hooks/useServerConfig.js
        ├── components/        Camera, PhotoCapture, ProtectedRoute, ui
        └── pages/             Login, Register, Dashboard
```

## What you need (once)

| Software | Version | Check with |
|---|---|---|
| Python | 3.10 or newer | `python --version` |
| Node.js | 20.19 or newer | `node -v` |
| PostgreSQL | any recent version, running | `Get-Service *postgres*` shows **Running** |

When you install PostgreSQL, the password you choose for the `postgres` user must match `backend/.env`. The default is `12345`.
You **don't** need to create a database. The backend creates `face_login` on first start.

## Run it

### Easiest (Windows)
1. Double-click **`start-backend.bat`**. The first run installs packages (about 3–5 minutes). Wait for `Application startup complete`.
2. Double-click **`start-frontend.bat`**. The browser opens at http://localhost:3000.

Keep both windows open while you use the app.

### Manually (PowerShell)

Terminal 1, backend:
```powershell
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
pip install dlib-bin
pip install face_recognition --no-deps
python -m uvicorn app.main:app --reload
```

Terminal 2, frontend:
```powershell
cd frontend
npm install
npm start
```

Next time, only run `venv\Scripts\activate` + `python -m uvicorn app.main:app --reload` in the backend, and `npm start` in the frontend.

## Using the app

1. **Create an account**: fill in your details, then take 3 photos (straight, slightly left, slightly right).
2. **Log in**: type your username and click **Scan my face**.
3. The **dashboard** shows your profile, face data and login history.

Tips for reliable matching: good front light, face inside the oval, only you in the frame, no strong backlight from a window.

## Settings (`backend/.env`)

| Setting | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | `postgresql+psycopg2://postgres:12345@localhost:5432/face_login` | Change `12345` to your PostgreSQL password |
| `FACE_MATCH_TOLERANCE` | `0.5` | Lower = stricter. 0.4 strict, 0.5 balanced, 0.6 lenient |
| `LIVENESS_CHECK` | `false` | `true` = user must blink during face login |
| `REGISTRATION_PHOTOS` | `3` | Photos taken at sign-up |
| `MAX_FAILED_ATTEMPTS` / `LOCKOUT_MINUTES` | `5` / `15` | Account lock rules |
| `ACCESS_TOKEN_MINUTES` | `60` | How long a login lasts |
| `JWT_SECRET` | random | Keep secret. Changing it logs everyone out |
| `CORS_ORIGINS` | `http://localhost:3000,...` | Frontend addresses allowed to call the API (add your Vercel address when deployed) |
| `CORS_ORIGIN_REGEX` | empty | Optional pattern, e.g. to allow Vercel preview links |

Restart the backend after editing `.env`.

## API

Interactive docs: **http://localhost:8000/docs**

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Backend + database status |
| GET | `/api/config` | Settings the frontend needs |
| POST | `/api/auth/register` | `{username, full_name, email, password, images[]}` |
| POST | `/api/auth/login/face` | `{username, frames[]}` |
| POST | `/api/auth/login/password` | `{username, password}` |
| GET | `/api/users/me` | Current user (Bearer token) |
| GET | `/api/users/me/activity` | Login history |
| PUT | `/api/users/me/face` | `{password, images[]}` replace face data |
| DELETE | `/api/users/me` | `{password}` delete account |

Images are base64 JPEGs (data URLs are fine).

## How it works

1. The browser captures webcam frames and sends them to the backend.
2. `face_engine.py` finds the face (dlib) and turns it into 128 numbers.
3. At login, those numbers are compared with the stored ones. A small distance means the same person.
4. If they match, the backend returns a JWT token. The frontend stores it and sends it with every request.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Can't reach PostgreSQL at localhost:5432` | PostgreSQL isn't running. Win+R → `services.msc` → **postgresql-x64-…** → Start |
| `password authentication failed` | Fix the password in `DATABASE_URL` in `backend/.env` |
| `Can't reach the backend` in the browser | Start the backend (`start-backend.bat`) |
| Camera blocked | Click the camera icon in the address bar → Allow, then **Try again** |
| `Another app is using the camera` | Close Zoom, Teams or the Camera app |
| `no face found` / `face didn't match` | Better light, face inside the oval, look straight at the camera |
| `pip` tries to build numpy/dlib (`Unknown compiler`) | You're using an old `requirements.txt`. Use this project's files, delete `backend\venv` and reinstall |
| `uvicorn is not recognized` | Use `python -m uvicorn app.main:app --reload` with the venv activated |
| `npm start` fails with a Node version error | Install Node.js 20.19+ from nodejs.org |
| First backend start looks stuck | Loading the face model takes up to a minute the first time. Don't press Ctrl+C |

## Security notes

- Passwords are hashed with bcrypt. Tokens are signed JWTs that expire after 60 minutes.
- Face login alone can be fooled by a good photo of the user. Turn on `LIVENESS_CHECK=true` to require a blink, which stops printed photos but not videos.
- For real deployment, serve over HTTPS. Browsers only allow the camera on `https://` or `localhost`.
