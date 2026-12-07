/* Small shared UI pieces */
import { Link } from "react-router-dom";

export function Brand() {
  return (
    <Link to="/" className="brand" aria-label="FaceLogin home">
      <svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
        <path d="M4 11V6a2 2 0 0 1 2-2h5M21 4h5a2 2 0 0 1 2 2v5M28 21v5a2 2 0 0 1-2 2h-5M11 28H6a2 2 0 0 1-2-2v-5" />
        <ellipse cx="16" cy="16" rx="5.5" ry="7" />
      </svg>
      <span>FaceLogin</span>
    </Link>
  );
}

export function Field({ label, id, error, hint, ...props }) {
  return (
    <div className={`field${error ? " field--error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-msg` : undefined} {...props} />
      {(error || hint) && (
        <small id={`${id}-msg`} className={error ? "field__error" : "field__hint"}>
          {error || hint}
        </small>
      )}
    </div>
  );
}

export function Notice({ kind = "error", children }) {
  if (!children) return null;
  return (
    <div className={`notice notice--${kind}`} role={kind === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function Spinner({ label = "Loading" }) {
  return <span className="spinner" role="status" aria-label={label} />;
}
