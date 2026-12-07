import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import PhotoCapture from "../components/PhotoCapture";
import { Brand, Field, Notice, Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useServerConfig } from "../hooks/useServerConfig";

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const formatDate = (iso) => (iso ? dateFmt.format(new Date(iso)) : "–");

const METHOD_LABEL = { face: "Face login", password: "Password login", register: "Account created", "face update": "Face updated" };

export default function Dashboard() {
  const { user, setUser, signOut } = useAuth();
  const { registration_photos: photoCount } = useServerConfig();
  const location = useLocation();
  const navigate = useNavigate();

  const [activity, setActivity] = useState(null);
  const [activityError, setActivityError] = useState("");
  const [panel, setPanel] = useState(null); // null | "face" | "delete"

  const loadActivity = useCallback(() => {
    setActivityError("");
    api.activity(20).then(setActivity).catch((e) => setActivityError(e.message));
  }, []);

  useEffect(loadActivity, [loadActivity]);

  function logout() {
    signOut();
    navigate("/login", { replace: true });
  }

  const firstName = user.full_name.split(" ")[0];

  return (
    <div className="dash">
      <header className="topbar">
        <Brand />
        <div className="topbar__user">
          <span className="avatar" aria-hidden="true">{firstName[0]?.toUpperCase()}</span>
          <span className="topbar__name">{user.full_name}</span>
          <button className="btn btn--ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <main className="dash__main">
        <h1>{location.state?.welcome ? `Welcome, ${firstName}` : `Hello, ${firstName}`}</h1>
        <p className="lead">You're logged in. Your face is your password here.</p>

        <div className="dash__grid">
          <section className="panel" aria-labelledby="profile-h">
            <h2 id="profile-h">Profile</h2>
            <dl className="facts">
              <div><dt>Username</dt><dd>{user.username}</dd></div>
              <div><dt>Email</dt><dd>{user.email}</dd></div>
              <div><dt>Member since</dt><dd>{formatDate(user.created_at)}</dd></div>
              <div><dt>Last login</dt><dd>{formatDate(user.last_login_at)}</dd></div>
            </dl>
          </section>

          <section className="panel" aria-labelledby="face-h">
            <h2 id="face-h">Face data</h2>
            <p className="facts__big">
              {user.face_samples} <span>face sample{user.face_samples === 1 ? "" : "s"} stored</span>
            </p>
            <p className="muted small">Only 128 numbers per sample are stored, never your photos.</p>
            {panel !== "face" && (
              <button className="btn btn--secondary" onClick={() => setPanel("face")}>
                Update my face
              </button>
            )}
          </section>
        </div>

        {panel === "face" && (
          <UpdateFace
            photoCount={photoCount}
            onCancel={() => setPanel(null)}
            onDone={(u) => {
              setUser(u);
              setPanel(null);
              loadActivity();
            }}
          />
        )}

        <section className="panel" aria-labelledby="activity-h">
          <div className="panel__head">
            <h2 id="activity-h">Recent activity</h2>
            <button className="btn btn--ghost btn--small" onClick={loadActivity}>
              Refresh
            </button>
          </div>
          {activityError && <Notice kind="error">{activityError}</Notice>}
          {!activity && !activityError && <Spinner label="Loading activity" />}
          {activity && activity.length === 0 && <p className="muted">No activity yet.</p>}
          {activity && activity.length > 0 && (
            <div className="table-wrap">
              <table className="activity">
                <thead>
                  <tr>
                    <th scope="col">What</th>
                    <th scope="col">Result</th>
                    <th scope="col">When</th>
                    <th scope="col">Device IP</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.map((a) => (
                    <tr key={a.id}>
                      <td data-label="What">{METHOD_LABEL[a.method] || a.method}</td>
                      <td data-label="Result">
                        <span className={`badge badge--${a.success ? "ok" : "fail"}`}>
                          {a.success ? "Success" : `Failed${a.reason ? `: ${a.reason}` : ""}`}
                        </span>
                      </td>
                      <td data-label="When">{formatDate(a.created_at)}</td>
                      <td data-label="Device IP" className="muted">{a.ip_address || "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel panel--danger" aria-labelledby="danger-h">
          <h2 id="danger-h">Delete account</h2>
          <p className="muted">Permanently deletes your account, face data and activity. This can't be undone.</p>
          {panel === "delete" ? (
            <DeleteAccount onCancel={() => setPanel(null)} onDeleted={logout} />
          ) : (
            <button className="btn btn--danger" onClick={() => setPanel("delete")}>
              Delete my account
            </button>
          )}
        </section>
      </main>
    </div>
  );
}

function UpdateFace({ photoCount, onCancel, onDone }) {
  const [photos, setPhotos] = useState(() => Array(photoCount).fill(null));
  // The photo count comes from the server and may arrive after this panel opens
  useEffect(() => {
    setPhotos((p) => Array.from({ length: photoCount }, (_, i) => p[i] || null));
  }, [photoCount]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("idle");

  async function save() {
    setError("");
    if (!password) return setError("Enter your password to confirm.");
    setBusy(true);
    setStatus("scanning");
    try {
      const u = await api.updateFace(password, photos);
      setStatus("success");
      onDone(u);
    } catch (e) {
      setStatus("error");
      setError(e.message);
      setTimeout(() => setStatus("idle"), 1600);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel panel--split" aria-labelledby="update-h">
      <div className="panel__camera">
        <PhotoCapture count={photoCount} photos={photos} setPhotos={setPhotos} disabled={busy} status={status} />
      </div>
      <div className="stack">
        <h2 id="update-h">Update your face</h2>
        <p className="muted">Take {photoCount} new photos. They replace your current face data.</p>
        <Field id="confirm-password" label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
        <Notice kind="error">{error}</Notice>
        <div className="row">
          <button className="btn btn--primary" onClick={save} disabled={busy || photos.length !== photoCount || !photos.every(Boolean)}>
            {busy ? <><Spinner label="Saving" /> Saving…</> : "Save new face"}
          </button>
          <button className="btn btn--ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </section>
  );
}

function DeleteAccount({ onCancel, onDeleted }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirmDelete(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api.deleteAccount(password);
      onDeleted();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="stack stack--narrow" onSubmit={confirmDelete}>
      <Field id="delete-password" label="Enter your password to confirm" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
      <Notice kind="error">{error}</Notice>
      <div className="row">
        <button className="btn btn--danger" disabled={busy || !password}>
          {busy ? "Deleting…" : "Delete permanently"}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}
