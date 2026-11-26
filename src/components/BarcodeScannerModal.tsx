import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, X } from 'lucide-react';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function BarcodeScannerModal({ open, onClose, onDetected }: BarcodeScannerModalProps) {
  const uniqueId = useId().replace(/:/g, '');
  const containerId = `qr-reader-${uniqueId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const detectedOnceRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    detectedOnceRef.current = false;
    setErrorMsg(null);
    setStarting(true);

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        const scanner = new Html5Qrcode(containerId);
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 260, height: 150 },
          },
          (decodedText) => {
            if (detectedOnceRef.current) return;
            detectedOnceRef.current = true;
            onDetected(decodedText.trim());
            onClose();
          },
          () => {
            // ignore continuous frame scan misses
          }
        );

        if (!cancelled) {
          setStarting(false);
        }
      } catch (err) {
        if (!cancelled) {
          setStarting(false);
          const msg =
            err instanceof Error
              ? err.message
              : 'No se pudo acceder a la cámara.';
          setErrorMsg(
            msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')
              ? 'Permiso de cámara denegado. Habilita el acceso a la cámara en tu navegador o utiliza un lector USB.'
              : 'No se detectó una cámara disponible en este dispositivo. Puedes usar un lector USB o ingresar el código manualmente.'
          );
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        instance
          .stop()
          .then(() => instance.clear())
          .catch(() => {
            // ignore stop errors when camera never started
          });
      }
    };
  }, [open, containerId, onDetected, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Camera className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Escanear Código de Barras</h3>
              <p className="text-xs text-slate-500">Enfoca el código dentro del recuadro</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5">
          {errorMsg ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 p-6 text-center">
              <CameraOff className="h-10 w-10 text-rose-500 mb-3" />
              <p className="text-sm font-medium text-rose-800">{errorMsg}</p>
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-xl bg-slate-950 min-h-[250px] flex items-center justify-center">
              <div id={containerId} className="w-full" />
              {starting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white">
                  <div className="h-7 w-7 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent mb-2" />
                  <p className="text-xs text-slate-300">Iniciando cámara...</p>
                </div>
              )}
            </div>
          )}

          <p className="mt-3 text-center text-xs text-slate-500">
            Compatible con EAN-13, UPC, Code-128 y QR. También puedes usar lectores USB directamente en el campo de código.
          </p>
        </div>

        <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
