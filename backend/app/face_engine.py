"""
Face detection, encoding, matching and the optional blink (liveness) check.

Uses the `face_recognition` library (dlib): every face becomes 128 numbers.
Two faces are "the same person" when the distance between their numbers is small.
"""
import base64
import binascii
import io
import logging
from dataclasses import dataclass, field
from typing import List, Optional, Sequence

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

import warnings

with warnings.catch_warnings():  # face_recognition_models prints a harmless pkg_resources warning
    warnings.simplefilter("ignore")
    import face_recognition

from .config import MAX_IMAGE_BYTES

logger = logging.getLogger("face_login")

MAX_SIDE = 640          # images are shrunk to this size first (faster, same accuracy for webcams)
MIN_FACE_PX = 70        # a face smaller than this is too far away
SAME_PERSON_LIMIT = 0.6  # registration photos must all be within this distance of each other
EAR_CLOSED = 0.21       # eye-aspect-ratio below this = eyes closed
EAR_OPEN = 0.25         # above this = eyes open


class FaceError(Exception):
    """A problem the user can fix (no face, two faces, blurry photo...)."""

    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass
class FaceScan:
    encoding: np.ndarray
    ear: Optional[float]  # eye openness, used for blink detection


@dataclass
class MatchResult:
    matched: bool
    distance: float
    confidence: float
    blink_detected: Optional[bool] = None
    frames_used: int = 0
    notes: List[str] = field(default_factory=list)


# ---------------------------------------------------------------- images
def decode_image(data: str, label: str = "Photo") -> np.ndarray:
    """Turns a base64 string (optionally a data: URL) into an RGB numpy array."""
    if "," in data[:100] and data.startswith("data:"):
        data = data.split(",", 1)[1]
    try:
        raw = base64.b64decode(data, validate=False)
    except (binascii.Error, ValueError):
        raise FaceError(f"{label} isn't a valid image.", 400)
    if len(raw) > MAX_IMAGE_BYTES:
        raise FaceError(f"{label} is larger than {MAX_IMAGE_BYTES // (1024 * 1024)} MB.", 413)
    try:
        img = Image.open(io.BytesIO(raw))
        img = ImageOps.exif_transpose(img).convert("RGB")
    except (UnidentifiedImageError, OSError):
        raise FaceError(f"{label} isn't a valid image.", 400)

    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE))
    return np.asarray(img)


def _eye_aspect_ratio(eye: Sequence[tuple]) -> float:
    p = np.asarray(eye, dtype=float)
    vertical = np.linalg.norm(p[1] - p[5]) + np.linalg.norm(p[2] - p[4])
    horizontal = 2.0 * np.linalg.norm(p[0] - p[3])
    return float(vertical / horizontal) if horizontal else 0.0


def scan_face(img: np.ndarray, label: str = "Photo", require_face: bool = True) -> Optional[FaceScan]:
    """Finds exactly one face and returns its encoding. Raises FaceError for user-fixable problems."""
    locations = face_recognition.face_locations(img, number_of_times_to_upsample=1, model="hog")
    if not locations:
        if require_face:
            raise FaceError(f"{label}: no face found. Face the camera in good light.")
        return None
    if len(locations) > 1:
        raise FaceError(f"{label}: more than one face found. Make sure only you are in the frame.")

    top, right, bottom, left = locations[0]
    if (bottom - top) < MIN_FACE_PX:
        raise FaceError(f"{label}: your face is too far away. Move closer to the camera.")

    encodings = face_recognition.face_encodings(img, known_face_locations=locations, num_jitters=1)
    if not encodings:
        raise FaceError(f"{label}: couldn't read the face clearly. Try again.")

    ear = None
    landmarks = face_recognition.face_landmarks(img, face_locations=locations)
    if landmarks and "left_eye" in landmarks[0] and "right_eye" in landmarks[0]:
        lm = landmarks[0]
        ear = (_eye_aspect_ratio(lm["left_eye"]) + _eye_aspect_ratio(lm["right_eye"])) / 2

    return FaceScan(encoding=encodings[0], ear=ear)


def confidence_from_distance(distance: float) -> float:
    """Maps distance (0 = identical, 0.6+ = different) to a 0-100 score for display."""
    return round(max(0.0, min(1.0, 1.0 - distance / 0.8)) * 100, 1)


# ---------------------------------------------------------------- enrolment
def enroll(images: List[str], required: int) -> List[np.ndarray]:
    """Validates registration photos and returns one encoding per photo."""
    if len(images) < required:
        raise FaceError(f"Take {required} photos to register (got {len(images)}).", 400)

    encodings = []
    for i, data in enumerate(images, start=1):
        label = f"Photo {i}"
        scan = scan_face(decode_image(data, label), label)
        encodings.append(scan.encoding)

    # All photos must show the same person
    for i in range(len(encodings)):
        for j in range(i + 1, len(encodings)):
            if face_recognition.face_distance([encodings[i]], encodings[j])[0] > SAME_PERSON_LIMIT:
                raise FaceError(
                    f"Photo {i + 1} and photo {j + 1} don't look like the same person. "
                    "Retake the photos with only you in front of the camera."
                )
    return encodings


def closest_distance(known: Sequence[Sequence[float]], encoding: np.ndarray) -> float:
    if not known:
        return 1.0
    return float(np.min(face_recognition.face_distance(np.asarray(known), encoding)))


# ---------------------------------------------------------------- login
def match_frames(
    known: Sequence[Sequence[float]],
    frames: List[str],
    tolerance: float,
    require_blink: bool,
) -> MatchResult:
    """
    Compares a burst of webcam frames against the user's stored faces.
    The best frame decides the match; all frames are used for the blink check.
    """
    scans: List[FaceScan] = []
    for i, data in enumerate(frames, start=1):
        scan = scan_face(decode_image(data, f"Frame {i}"), "Camera", require_face=False)
        if scan is not None:
            scans.append(scan)

    if not scans:
        raise FaceError("No face found. Face the camera in good light and try again.")

    distances = [closest_distance(known, s.encoding) for s in scans]
    best = float(min(distances))
    result = MatchResult(
        matched=best <= tolerance,
        distance=round(best, 4),
        confidence=confidence_from_distance(best),
        frames_used=len(scans),
    )

    if require_blink:
        ears = [s.ear for s in scans if s.ear is not None]
        blinked = bool(ears) and min(ears) < EAR_CLOSED and max(ears) > EAR_OPEN
        result.blink_detected = blinked
        if not blinked:
            result.matched = False
            result.notes.append("no blink detected")

    return result
