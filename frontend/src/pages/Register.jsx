import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import PhotoCapture from "../components/PhotoCapture";
import { Brand, Field, Notice, Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useServerConfig } from "../hooks/useServerConfig";

const USERNAME_RE = /^[a-z0-9_.]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(form) {
  const errors = {};
  if (form.full_name.trim().length < 2) errors.full_name = "Enter your full name.";
  if (!USERNAME_RE.test(form.username.trim().toLowerCase()))
    errors.username = "3-30 characters: letters, numbers, dot or underscore.";
  if (!EMAIL_RE.test(form.email.trim())) errors.email = "Enter a valid email address.";
  if (form.password.length < 8) errors.password = "Use at least 8 characters.";
  else if (form.password.length > 72) errors.password = "Use 72 characters or fewer.";
  if (form.confirm !== form.password) errors.confirm = "Passwords don't match.";
  return errors;
}

export default function Register() {
  const { user, signIn } = useAuth();
  const { registration_photos: photoCount } = useServerConfig();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ full_name: "", username: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("idle");

  useEffect(() => {
    setPhotos((p) => Array.from({ length: photoCount }, (_, i) => p[i] || null));
  }, [photoCount]);

  if (user && status !== "success") return <Navigate to="/dashboard" replace />;

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function goToPhotos(e) {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      setError("");
      setStep(2);
    }
  }

  async function createAccount() {
    setError("");
    setBusy(true);
    setStatus("scanning");
    try {
      const res = await api.register({
        full_name: form.full_name.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim(),
        password: form.password,
        images: photos,
      });
      setStatus("success");
      signIn(res);
      navigate("/dashboard", { replace: true, state: { welcome: true } });
    } catch (err) {
      setStatus("error");
      const msg = err.message;
      // Send the user back to the field that caused the problem
      if (/username is already/i.test(msg)) {
        setErrors({ username: msg });
        setStep(1);
      } else if (/email is already/i.test(msg)) {
        setErrors({ email: msg });
        setStep(1);
      } else {
        const photo = msg.match(/^Photo (\d+)/);
        if (photo) setPhotos((p) => p.map((x, i) => (i === Number(photo[1]) - 1 ? null : x)));
        setError(msg);
      }
      setTimeout(() => setStatus("idle"), 1600);
    } finally {
      setBusy(false);
    }
  }

  const allTaken = photos.length === photoCount && photos.every(Boolean);

  return (
    <div className="auth">
      <header className="auth__mobilebar">
        <Brand />
      </header>
      <section className="auth__visual" aria-label="Camera">
        {step === 2 ? (
          <PhotoCapture count={photoCount} photos={photos} setPhotos={setPhotos} disabled={busy} status={status} />
        ) : (
          <div className="auth__camera-off">
            <p>Next, you'll take {photoCount} quick photos so we can recognise you.</p>
          </div>
        )}
      </section>

      <section className="auth__panel">
        <Brand />
        <h1>Create your account</h1>

        <ol className="steps" aria-label="Progress">
          <li className={step === 1 ? "is-current" : "is-done"}>
            <span>1</span> Your details
          </li>
          <li className={step === 2 ? "is-current" : ""}>
            <span>2</span> Your face
          </li>
        </ol>

        {step === 1 ? (
          <form onSubmit={goToPhotos} noValidate>
            <Field id="full_name" label="Full name" autoComplete="name" value={form.full_name} onChange={update("full_name")} error={errors.full_name} />
            <Field
              id="username"
              label="Username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck="false"
              value={form.username}
              onChange={update("username")}
              error={errors.username}
              hint="You'll type this when you log in."
            />
            <Field id="email" label="Email" type="email" autoComplete="email" value={form.email} onChange={update("email")} error={errors.email} />
            <Field
              id="password"
              label="Password"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={update("password")}
              error={errors.password}
              hint="Backup login if the camera isn't available."
            />
            <Field id="confirm" label="Confirm password" type="password" autoComplete="new-password" value={form.confirm} onChange={update("confirm")} error={errors.confirm} />
            <button className="btn btn--primary btn--block">Continue to photos</button>
          </form>
        ) : (
          <div className="stack">
            <p className="lead">
              Take {photoCount} photos in good light with only you in the frame. Photos are turned into numbers on the server and never saved.
            </p>
            <Notice kind="error">{error}</Notice>
            <button type="button" className="btn btn--primary btn--block" onClick={createAccount} disabled={!allTaken || busy}>
              {busy ? <><Spinner label="Creating account" /> Checking your photos…</> : "Create account"}
            </button>
            <button type="button" className="btn btn--ghost btn--block" onClick={() => setStep(1)} disabled={busy}>
              Back to details
            </button>
          </div>
        )}

        <p className="switch">
          Already registered? <Link to="/login">Log in</Link>
        </p>
      </section>
    </div>
  );
}
