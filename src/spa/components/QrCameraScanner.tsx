import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Camera, CameraOff, CheckCircle2, Copy, Loader2, ScanLine } from "lucide-react";
import { Button } from "./ui";
import {
  decodeQrFromRgba,
  mapCameraError,
  shouldIgnoreScan,
  type CameraEngine,
  type ScanCooldownState,
} from "../../lib/qr-decoder";

export type CameraScanFeedback = {
  kind: "success" | "duplicate" | "error";
  title: string;
  detail?: string;
};

type CameraUiState =
  | "idle"
  | "requesting"
  | "active"
  | "detected"
  | "success"
  | "duplicate"
  | "error"
  | "unsupported";

type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
};

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

interface QrCameraScannerProps {
  /** Désactivé si aucune séance ouverte */
  disabled?: boolean;
  /** Appelé lorsqu'un QR brut est détecté ; doit renvoyer le verdict serveur. */
  onDetect: (rawValue: string) => Promise<CameraScanFeedback>;
}

/**
 * Lecteur QR caméra réel (Phase 3B) :
 *  - Priorité au `BarcodeDetector` natif (accéléré matériellement sur Chrome/Android/Safari 17+).
 *  - Fallback universel `jsQR` (pure JS, zéro dépendance) pour Firefox / Safari plus anciens / webcams.
 *  - Privilégie la caméra arrière (`facingMode: { ideal: "environment" }`) sur smartphone/tablette.
 *  - Aucune donnée personnelle n'est affichée avant validation par le serveur.
 *  - Arrêt garanti des tracks caméra & boucles `requestAnimationFrame` à la désactivation et au démontage.
 */
export function QrCameraScanner({ disabled = false, onDetect }: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const mountedRef = useRef(true);
  const activeRef = useRef(false);
  const onDetectRef = useRef(onDetect);
  const cooldownRef = useRef<ScanCooldownState>({ lastRaw: "", lastAt: 0, inFlight: false });

  const [uiState, setUiState] = useState<CameraUiState>("idle");
  const [engine, setEngine] = useState<CameraEngine>(null);
  const [feedback, setFeedback] = useState<CameraScanFeedback | null>(null);
  const [cameraError, setCameraError] = useState<string>("");

  onDetectRef.current = onDetect;

  const stopCamera = useCallback((nextState: CameraUiState = "idle") => {
    activeRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          /* ignore */
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        /* ignore */
      }
    }
    cooldownRef.current.inFlight = false;
    if (mountedRef.current) {
      setUiState(nextState);
    }
  }, []);

  // Nettoyage garanti au démontage de la page (quitter la route / fermer l'onglet).
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera("idle");
    };
  }, [stopCamera]);

  // Si la séance se ferme pendant le scan, couper immédiatement la caméra.
  useEffect(() => {
    if (disabled && activeRef.current) {
      stopCamera("idle");
    }
  }, [disabled, stopCamera]);

  const handleDecoded = useCallback(async (raw: string) => {
    if (!activeRef.current || !mountedRef.current) return;
    if (shouldIgnoreScan(cooldownRef.current, raw)) return;

    cooldownRef.current.inFlight = true;
    cooldownRef.current.lastRaw = raw;
    cooldownRef.current.lastAt = Date.now();
    setUiState("detected");
    setFeedback(null);

    try {
      const verdict = await onDetectRef.current(raw);
      if (!mountedRef.current) return;
      setFeedback(verdict);
      setUiState(verdict.kind);
    } catch (e) {
      if (!mountedRef.current) return;
      setFeedback({
        kind: "error",
        title: "Erreur de vérification",
        detail: (e as Error).message || "Réessayez.",
      });
      setUiState("error");
    } finally {
      cooldownRef.current.inFlight = false;
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      if (mountedRef.current && activeRef.current) {
        resetTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current && activeRef.current && !cooldownRef.current.inFlight) {
            setUiState("active");
          }
        }, 2400);
      }
    }
  }, []);

  const startScanLoop = useCallback(() => {
    const tick = async () => {
      if (!activeRef.current || !mountedRef.current) return;
      const video = videoRef.current;

      if (video && video.readyState >= 2 && !cooldownRef.current.inFlight) {
        let found: string | null = null;

        // 1) BarcodeDetector natif en priorité
        if (detectorRef.current) {
          try {
            const hits = await detectorRef.current.detect(video);
            const first = hits.find((h) => typeof h.rawValue === "string" && h.rawValue.trim().length > 0);
            if (first?.rawValue) found = first.rawValue.trim();
          } catch {
            // Repli silencieux vers jsQR si le moteur natif échoue sur cette frame
          }
        }

        // 2) Fallback universel jsQR sur <canvas>
        if (!found) {
          const canvas = canvasRef.current;
          const w = video.videoWidth;
          const h = video.videoHeight;
          if (canvas && w > 0 && h > 0) {
            const scale = Math.min(1, 640 / w);
            const tw = Math.max(1, Math.round(w * scale));
            const th = Math.max(1, Math.round(h * scale));
            if (canvas.width !== tw) canvas.width = tw;
            if (canvas.height !== th) canvas.height = th;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, tw, th);
              const img = ctx.getImageData(0, 0, tw, th);
              found = decodeQrFromRgba(img.data, tw, th);
            }
          }
        }

        if (found) {
          void handleDecoded(found);
        }
      }

      if (activeRef.current && mountedRef.current) {
        rafRef.current = requestAnimationFrame(() => {
          void tick();
        });
      }
    };

    rafRef.current = requestAnimationFrame(() => {
      void tick();
    });
  }, [handleDecoded]);

  const startCamera = useCallback(async () => {
    setCameraError("");
    setFeedback(null);

    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setUiState("unsupported");
      setCameraError("Votre navigateur ne prend pas en charge la lecture caméra. Utilisez la saisie manuelle ci-dessous.");
      return;
    }

    setUiState("requesting");

    // Prépare BarcodeDetector natif si disponible
    const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (BD) {
      try {
        detectorRef.current = new BD({ formats: ["qr_code"] });
        setEngine("barcode-detector");
      } catch {
        detectorRef.current = null;
        setEngine("jsqr");
      }
    } else {
      detectorRef.current = null;
      setEngine("jsqr");
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (firstErr) {
        // Repli webcam générique si la contrainte `environment` échoue
        if ((firstErr as { name?: string })?.name === "OverconstrainedError") {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw firstErr;
        }
      }

      if (!mountedRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }

      streamRef.current = stream;
      activeRef.current = true;
      setUiState("active");

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }

      startScanLoop();
    } catch (err) {
      const mapped = mapCameraError(err);
      stopCamera(mapped.code === "unsupported" ? "unsupported" : "error");
      setCameraError(mapped.message);
    }
  }, [startScanLoop, stopCamera]);

  const isRunning = uiState === "active" || uiState === "detected" || uiState === "success" || uiState === "duplicate";
  const frameBorderColor =
    uiState === "success"
      ? "#0E8F6E"
      : uiState === "duplicate"
        ? "#F4C542"
        : uiState === "error"
          ? "#B42318"
          : uiState === "detected"
            ? "#F4C542"
            : "#12355B";

  return (
    <div className="space-y-3 rounded-xl border border-[#12355B]/20 bg-[#FBF8F1]/80 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#12355B]">
          <Camera className="size-4" />
          <span>Scanner caméra</span>
          {engine && isRunning && (
            <span className="rounded-full bg-[#12355B]/10 px-2 py-0.5 text-[10px] font-medium text-[#12355B]">
              {engine === "barcode-detector" ? "Natif" : "jsQR"}
            </span>
          )}
        </div>

        {!isRunning ? (
          <Button
            type="button"
            size="sm"
            disabled={disabled || uiState === "requesting"}
            onClick={() => void startCamera()}
            className="bg-[#12355B] text-white hover:bg-[#12355B]/90"
          >
            {uiState === "requesting" ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Camera className="mr-1.5 size-3.5" />
            )}
            {uiState === "requesting" ? "Autorisation…" : "Activer la caméra"}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => stopCamera("idle")}
            className="border-[#12355B]/30 text-[#12355B]"
          >
            <CameraOff className="mr-1.5 size-3.5" />
            Arrêter
          </Button>
        )}
      </div>

      {/* Zone vidéo (toujours montée en masqué quand activeRef s'allume) */}
      <div
        className={`relative overflow-hidden rounded-lg border-2 bg-[#0B1F36] transition-colors ${
          isRunning ? "block" : "hidden"
        }`}
        style={{ borderColor: frameBorderColor }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="aspect-video w-full object-cover"
        />

        {/* Cadre de visée EduGabon */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="relative h-44 w-44 rounded-lg border-2 border-dashed border-[#F4C542]/80">
            <span className="absolute -left-0.5 -top-0.5 h-5 w-5 rounded-tl border-l-4 border-t-4 border-[#F4C542]" />
            <span className="absolute -right-0.5 -top-0.5 h-5 w-5 rounded-tr border-r-4 border-t-4 border-[#F4C542]" />
            <span className="absolute -bottom-0.5 -left-0.5 h-5 w-5 rounded-bl border-b-4 border-l-4 border-[#F4C542]" />
            <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-br border-b-4 border-r-4 border-[#F4C542]" />
          </div>
        </div>

        {/* Bandeau d'état en direct */}
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-[#12355B]/80 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
          {uiState === "detected" ? (
            <span className="flex items-center gap-1.5 text-[#F4C542]">
              <Loader2 className="size-3.5 animate-spin" />
              QR détecté — vérification serveur en cours…
            </span>
          ) : uiState === "success" ? (
            <span className="flex items-center gap-1.5 text-[#6CE5BE]">
              <CheckCircle2 className="size-3.5" />
              {feedback?.title ?? "Présence enregistrée"}
            </span>
          ) : uiState === "duplicate" ? (
            <span className="flex items-center gap-1.5 text-[#F4C542]">
              <Copy className="size-3.5" />
              {feedback?.title ?? "Déjà pointé"}
            </span>
          ) : (
            <span className="flex items-center gap-1.5">
              <ScanLine className="size-3.5 text-[#F4C542]" />
              Placez la carte QR dans le cadre
            </span>
          )}
        </div>
      </div>

      {/* Canvas invisible pour le décodage jsQR */}
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      {/* État repos */}
      {uiState === "idle" && (
        <p className="text-xs text-muted-foreground">
          Caméra désactivée. Cliquez sur « Activer la caméra » pour scanner automatiquement les cartes QR des élèves (caméra arrière privilégiée sur téléphone).
        </p>
      )}

      {/* État demande d'autorisation */}
      {uiState === "requesting" && (
        <p className="flex items-center gap-2 text-xs font-medium text-[#12355B]">
          <Loader2 className="size-3.5 animate-spin" />
          En attente de votre autorisation d&apos;accès à la caméra…
        </p>
      )}

      {/* Retour serveur structuré (après vérification backend uniquement) */}
      {feedback && (uiState === "success" || uiState === "duplicate" || uiState === "error") && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            feedback.kind === "success"
              ? "border-[#0E8F6E]/40 bg-[#0E8F6E]/10 text-[#0A6A52]"
              : feedback.kind === "duplicate"
                ? "border-[#F4C542]/60 bg-[#F4C542]/15 text-[#7A5900]"
                : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.kind === "success" ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          ) : feedback.kind === "duplicate" ? (
            <Copy className="mt-0.5 size-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
          )}
          <div>
            <p className="font-semibold">{feedback.title}</p>
            {feedback.detail && <p className="mt-0.5 opacity-90">{feedback.detail}</p>}
          </div>
        </div>
      )}

      {/* Erreur / caméra non supportée → orienter vers saisie manuelle */}
      {(uiState === "error" || uiState === "unsupported") && cameraError && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <p>{cameraError}</p>
        </div>
      )}
    </div>
  );
}
