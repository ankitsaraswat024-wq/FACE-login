import { useRef, useState } from "react";
import Camera from "./Camera";

const POSES = [
  "Look straight at the camera",
  "Turn your head a little to the left",
  "Turn your head a little to the right",
  "Tilt your chin up slightly",
  "Look straight again, with a small smile",
];

/**
 * Camera + a row of photo slots. Used for registration and for updating your face.
 * photos / setPhotos are controlled by the parent.
 */
export default function PhotoCapture({ count, photos, setPhotos, disabled, status = "idle" }) {
  const camRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  const nextSlot = photos.findIndex((p) => !p);
  const slot = nextSlot === -1 ? count : nextSlot;
  const done = slot >= count;

  function take() {
    setError("");
    try {
      const shot = camRef.current.capture();
      setPhotos((prev) => {
        const next = [...prev];
        next[slot] = shot;
        return next;
      });
    } catch (e) {
      setError(e.message);
    }
  }

  function retake(index) {
    setPhotos((prev) => prev.map((p, i) => (i === index ? null : p)));
  }

  const hint = done ? "All photos taken. Tap a photo to retake it." : `Photo ${slot + 1} of ${count}: ${POSES[slot % POSES.length]}`;

  return (
    <div className="capture">
      <Camera ref={camRef} status={status} hint={hint} onReadyChange={setReady} />

      <ol className="shots" aria-label="Your photos">
        {Array.from({ length: count }, (_, i) => (
          <li key={i} className={`shot${i === slot ? " shot--next" : ""}`}>
            {photos[i] ? (
              <button type="button" className="shot__btn" onClick={() => retake(i)} disabled={disabled} aria-label={`Retake photo ${i + 1}`}>
                <img src={photos[i]} alt={`Photo ${i + 1}`} />
                <span className="shot__retake">Retake</span>
              </button>
            ) : (
              <span className="shot__empty">{i + 1}</span>
            )}
          </li>
        ))}
      </ol>

      {error && <p className="field__error">{error}</p>}

      {!done && (
        <button type="button" className="btn btn--primary btn--block" onClick={take} disabled={!ready || disabled}>
          Take photo {slot + 1}
        </button>
      )}
    </div>
  );
}
