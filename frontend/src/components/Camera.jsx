import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

const CAPTURE_WIDTH = 640;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function explainCameraError(err) {
  if (!window.isSecureContext) return "The camera only works on http://localhost or https. Open the app at http://localhost:3000.";
  switch (err?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Camera access is blocked. Click the camera icon in the address bar, choose Allow, then press Try again.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No camera found. Connect a webcam and press Try again.";
    case "NotReadableError":
    case "AbortError":
      return "Another app is using the camera (Zoom, Teams, the Camera app...). Close it and press Try again.";
    default:
      return "The camera couldn't start. Press Try again.";
  }
}

/**
 * Live webcam view with a face guide.
 *  status: "idle" | "scanning" | "success" | "error"   (colours the frame)
 *  Parent calls ref.current.capture() or ref.current.captureBurst(n, gapMs)
 */
const Camera = forwardRef(function Camera({ status = "idle", hint, onReadyChange }, ref) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [state, setState] = useState("starting"); // starting | ready | error
  const [error, setError] = useState("");

  const requestId = useRef(0); // ignores camera requests that finish after we stopped

  const stop = useCallback(() => {
    requestId.current += 1;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async () => {
    stop();
    const myRequest = requestId.current;
    setState("starting");
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setState("error");
      setError(explainCameraError(null));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
      if (myRequest !== requestId.current) {
        stream.getTracks().forEach((t) => t.stop()); // page changed while the camera was starting
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return stop();
      video.srcObject = stream;
      await video.play().catch(() => {});
      setState("ready");
    } catch (err) {
      if (myRequest !== requestId.current) return;
      setState("error");
      setError(explainCameraError(err));
    }
  }, [stop]);

  useEffect(() => {
    start();
    return stop; // always release the webcam when leaving the page
  }, [start, stop]);

  useEffect(() => {
    onReadyChange?.(state === "ready");
  }, [state, onReadyChange]);

  const grabFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || state !== "ready" || !video.videoWidth) throw new Error("The camera isn't ready yet.");
    const scale = Math.min(1, CAPTURE_WIDTH / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  }, [state]);

  useImperativeHandle(
    ref,
    () => ({
      capture: grabFrame,
      async captureBurst(count = 3, gapMs = 200, onProgress) {
        const frames = [];
        for (let i = 0; i < count; i += 1) {
          frames.push(grabFrame());
          onProgress?.(i + 1, count);
          if (i < count - 1) await sleep(gapMs);
        }
        return frames;
      },
      restart: start,
    }),
    [grabFrame, start]
  );

  return (
    <figure className={`camera camera--${state === "ready" ? status : state}`}>
      <video ref={videoRef} className="camera__video" playsInline muted aria-label="Camera preview" />

      {state === "ready" && (
        <svg className="camera__guide" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <mask id="face-hole">
              <rect width="400" height="300" fill="white" />
              <ellipse cx="200" cy="146" rx="78" ry="102" fill="black" />
            </mask>
          </defs>
          <rect width="400" height="300" className="camera__shade" mask="url(#face-hole)" />
          <ellipse cx="200" cy="146" rx="78" ry="102" className="camera__oval" />
          <path className="camera__corners" d="M24 64V34a10 10 0 0 1 10-10h30M336 24h30a10 10 0 0 1 10 10v30M376 236v30a10 10 0 0 1-10 10h-30M64 276H34a10 10 0 0 1-10-10v-30" />
        </svg>
      )}
      {state === "ready" && status === "scanning" && <span className="camera__scanline" aria-hidden="true" />}

      {state === "starting" && <div className="camera__overlay">Starting camera…</div>}
      {state === "error" && (
        <div className="camera__overlay camera__overlay--error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn--light" onClick={start}>
            Try again
          </button>
        </div>
      )}

      {hint && state === "ready" && (
        <figcaption className="camera__hint" aria-live="polite">
          {hint}
        </figcaption>
      )}
    </figure>
  );
});

export default Camera;
