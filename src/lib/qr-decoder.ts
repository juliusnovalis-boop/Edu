/**
 * Phase 3B (complément caméra) — Helpers purs de décodage QR & anti-rebond.
 *
 * Aucune décision d'autorisation n'est prise côté navigateur : le texte décodé
 * est transmis brut à `POST /api/qr/attendance/scan` qui reste l'unique autorité.
 */
import jsQR from "jsqr";

export type CameraEngine = "barcode-detector" | "jsqr" | null;

export type ScanCooldownState = {
  lastRaw: string;
  lastAt: number;
  inFlight: boolean;
};

/** Délai minimal avant de re-soumettre le MÊME QR Code (ms). */
export const SAME_QR_COOLDOWN_MS = 4000;
/** Délai minimal entre deux détections consécutives (ms). */
export const ANY_QR_COOLDOWN_MS = 1200;

/**
 * Décode un QR Code à partir d'un buffer RGBA (`ImageData.data`) via `jsQR`.
 * Utilisé en fallback universel lorsque `BarcodeDetector` est absent ou échoue.
 */
export function decodeQrFromRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  if (!width || !height || data.length < width * height * 4) return null;
  const hit = jsQR(data, width, height, { inversionAttempts: "dontInvert" });
  const value = hit?.data?.trim();
  return value ? value : null;
}

/**
 * Garde anti-scans multiples involontaires :
 *  - ignore toute frame pendant qu'une requête serveur est déjà en cours ;
 *  - ignore un scan quelconque dans les `ANY_QR_COOLDOWN_MS` suivants ;
 *  - ignore le même QR Code pendant `SAME_QR_COOLDOWN_MS`.
 */
export function shouldIgnoreScan(
  state: ScanCooldownState,
  raw: string,
  now = Date.now(),
): boolean {
  if (state.inFlight) return true;
  const elapsed = now - state.lastAt;
  if (state.lastAt > 0 && elapsed < ANY_QR_COOLDOWN_MS) return true;
  if (raw === state.lastRaw && elapsed < SAME_QR_COOLDOWN_MS) return true;
  return false;
}

/** Traduit les erreurs `getUserMedia` en messages clairs orientés action. */
export function mapCameraError(err: unknown): { code: "denied" | "not_found" | "busy" | "unsupported" | "error"; message: string } {
  const name = (err as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return {
      code: "denied",
      message: "Autorisation caméra refusée. Activez l'accès dans votre navigateur ou utilisez la saisie manuelle ci-dessous.",
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      code: "not_found",
      message: "Aucune caméra détectée sur cet appareil. Utilisez la saisie manuelle ci-dessous.",
    };
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      code: "busy",
      message: "La caméra est déjà utilisée par une autre application. Fermez-la puis réessayez.",
    };
  }
  if (name === "OverconstrainedError") {
    return {
      code: "error",
      message: "La caméra arrière n'est pas disponible sur cet appareil.",
    };
  }
  if (name === "SecurityError") {
    return {
      code: "unsupported",
      message: "La caméra exige une connexion sécurisée (HTTPS ou localhost). Utilisez la saisie manuelle ci-dessous.",
    };
  }
  return {
    code: "error",
    message: "Impossible d'accéder à la caméra. Utilisez la saisie manuelle ci-dessous.",
  };
}
