import { useEffect, useState } from "react";
import { api } from "../api/client";

const DEFAULTS = { registration_photos: 3, liveness_check: false, max_failed_attempts: 5, lockout_minutes: 15 };

/** Settings from backend/.env that change how the camera screens behave. */
export function useServerConfig() {
  const [config, setConfig] = useState(DEFAULTS);
  useEffect(() => {
    let alive = true;
    api
      .config()
      .then((c) => alive && setConfig({ ...DEFAULTS, ...c }))
      .catch(() => {}); // keep defaults; the real error shows when the user submits
    return () => {
      alive = false;
    };
  }, []);
  return config;
}
