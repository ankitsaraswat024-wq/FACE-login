import { useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import Camera from "../components/Camera";
import { Brand, Field, Notice, Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useServerConfig } from "../hooks/useServerConfig";

const USERNAME_RE = /^[a-z0-9_.]{3,30}$/;

export default function Login() {
  const { user, signIn } = useAuth();
  const config = useServerConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const camRef = useRef(null);

  const [mode, setMode] = useState("face"); // face | password
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [scanStatus, setScanStatus] = useState("idle");
  const [hint, setHint] = useState("Fit your face inside the oval");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [usernameError, setUsernameError] = useState("");

  if (user && !success) return <Navigate to="/dashboard" replace />;

  const goNext = () => navigate(location.state?.from || "/dashboard", { replace: true });

  function checkUsername() {
    const value = username.trim().toLowerCase();
    if (!USERNAME_RE.test(value)) {
      setUsernameError("Enter your username (3-30 letters, numbers, dot or underscore).");
      return null;
    }
    setUsernameError("");
    return value;
  }

  async function handleFaceLogin(e) {
    e.preventDefault();
    setError("");
    const name = checkUsername();
    if (!name) return;

    setBusy(true);
    setScanStatus("scanning");
    try {
      const blink = config.liveness_check;
      setHint(blink ? "Blink once now…" : "Hold still…");
      const frames = await camRef.current.captureBurst(blink ? 12 : 3, blink ? 220 : 180);
      setHint("Checking your face…");
      const res = await api.loginWithFace(name, frames);
      setScanStatus("success");
      setHint("Face matched");
      setSuccess(`Welcome back, ${res.user.full_name.split(" ")[0]}. Match confidence ${res.match?.confidence ?? "–"}%.`);
      signIn(res);
      setTimeout(goNext, 900);
    } catch (err) {
      setScanStatus("error");
      setHint("Fit your face inside the oval");
      setError(err.message);
      setTimeout(() => setScanStatus("idle"), 1600);
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordLogin(e) {
    e.preventDefault();
    setError("");
    const name = checkUsername();
    if (!name) return;
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.loginWithPassword(name, password);
      signIn(res);
      goNext();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next) {
    setMode(next);
    setError("");
    setScanStatus("idle");
  }

  return (
    <div className="auth">
      <header className="auth__mobilebar">
        <Brand />
      </header>
      <section className="auth__visual" aria-label="Camera">
        {mode === "face" ? (
          <Camera ref={camRef} status={scanStatus} hint={hint} onReadyChange={setCameraReady} />
        ) : (
          <div className="auth__camera-off">
            <p>The camera is off while you log in with your password.</p>
          </div>
        )}
      </section>

      <section className="auth__panel">
        <Brand />
        <h1>Log in</h1>
        <p className="lead">Look at the camera to log in. No password needed.</p>

        <div className="tabs" role="tablist" aria-label="Login method">
          <button role="tab" aria-selected={mode === "face"} className="tabs__tab" onClick={() => switchMode("face")} type="button">
            Face
          </button>
          <button role="tab" aria-selected={mode === "password"} className="tabs__tab" onClick={() => switchMode("password")} type="button">
            Password
          </button>
        </div>

        <form onSubmit={mode === "face" ? handleFaceLogin : handlePasswordLogin} noValidate>
          <Field
            id="username"
            label="Username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck="false"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            error={usernameError}
            disabled={busy || Boolean(success)}
          />

          {mode === "password" && (
            <Field
              id="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
            />
          )}

          <Notice kind="error">{error}</Notice>
          <Notice kind="success">{success}</Notice>

          {mode === "face" ? (
            <button className="btn btn--primary btn--block" disabled={busy || !cameraReady || Boolean(success)}>
              {busy ? <><Spinner label="Scanning" /> Scanning…</> : "Scan my face"}
            </button>
          ) : (
            <button className="btn btn--primary btn--block" disabled={busy}>
              {busy ? <><Spinner label="Logging in" /> Logging in…</> : "Log in"}
            </button>
          )}
        </form>

        {mode === "face" && config.liveness_check && (
          <p className="muted small">You'll be asked to blink once, so a photo can't be used to log in as you.</p>
        )}

        <p className="switch">
          New here? <Link to="/register">Create an account</Link>
        </p>
      </section>
    </div>
  );
}
