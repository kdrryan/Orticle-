import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { AlertCircle, Camera, ImageUp, X } from 'lucide-react';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function extractQuizCodeFromQr(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  // Match /gabung/CODE URLs
  const urlMatch = trimmed.match(/\/gabung\/([A-Za-z0-9]{4,12})/i);
  if (urlMatch?.[1]) {
    return urlMatch[1].toUpperCase();
  }

  // Match standalone alphanumeric code
  const directMatch = trimmed.match(/^[A-Za-z0-9]{4,12}$/);
  if (directMatch) {
    return trimmed.toUpperCase();
  }

  return null;
}

export function QrScannerModal({ open, onClose, onDetected }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setCameraError(null);
    setCameraReady(false);

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Peramban tidak mendukung akses kamera langsung. Unggah gambar QR sebagai gantinya.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }

        const scanFrame = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState >= video.HAVE_ENOUGH_DATA) {
            const w = video.videoWidth;
            const h = video.videoHeight;
            if (w > 0 && h > 0) {
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, w, h);
                const imgData = ctx.getImageData(0, 0, w, h);
                const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
                if (decoded?.data) {
                  const code = extractQuizCodeFromQr(decoded.data);
                  if (code) {
                    onDetected(code);
                    onClose();
                    return;
                  }
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Izin kamera ditolak atau kamera tidak tersedia. Anda dapat mengunggah foto QR kuis di bawah ini.',
          );
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open, onClose, onDetected]);

  function handleFileQr(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, img.width, img.height);
        const decoded = jsQR(imgData.data, img.width, img.height);
        if (decoded?.data) {
          const code = extractQuizCodeFromQr(decoded.data);
          if (code) {
            URL.revokeObjectURL(url);
            onDetected(code);
            onClose();
            return;
          }
        }
      }
      URL.revokeObjectURL(url);
      setCameraError('QR kode kuis Orticle tidak terdeteksi pada gambar tersebut.');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setCameraError('Gagal membaca file gambar.');
    };
    img.src = url;
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pindai QR Kode Kuis"
    >
      <div className="bg-white border border-neutral-900 w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-900 bg-[#FF5500] text-white">
          <div className="flex items-center gap-2 font-display font-bold text-sm">
            <Camera className="w-4 h-4" />
            <span>Pindai QR Kuis</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemindai QR"
            className="p-1 hover:bg-black/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative aspect-square bg-neutral-950 border border-neutral-900 overflow-hidden flex items-center justify-center">
            <video
              ref={videoRef}
              muted
              playsInline
              className={`w-full h-full object-cover ${cameraReady ? 'block' : 'hidden'}`}
            />
            {!cameraReady && !cameraError && (
              <p className="text-xs text-neutral-300 px-6 text-center">
                Mengaktifkan kamera untuk memindai kode QR...
              </p>
            )}
            {cameraReady && (
              <div className="pointer-events-none absolute inset-10 border-2 border-[#FF5500]" />
            )}
          </div>

          <canvas ref={canvasRef} className="hidden" />

          {cameraError && (
            <div className="p-3 bg-red-50 border border-neutral-900 text-xs text-red-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{cameraError}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1 border-t border-neutral-200">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 cursor-pointer">
              <ImageUp className="w-4 h-4 text-[#FF5500]" />
              <span>Unggah Foto QR</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileQr}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold border border-neutral-900 bg-neutral-950 text-white hover:bg-neutral-800 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
