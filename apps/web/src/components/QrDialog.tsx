import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CheckIcon, CloseIcon, LinkIcon, QrIcon } from './icons';

interface QrDialogProps {
  url: string;
  onClose: () => void;
  onNewSession: () => void;
  busy: boolean;
}

export default function QrDialog({ url, onClose, onNewSession, busy }: QrDialogProps) {
  const [image, setImage] = useState('');
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 512,
      color: { dark: '#070912', light: '#FFFFFF' }
    })
      .then((data) => {
        if (alive) setImage(data);
      })
      .catch(() => setImage(''));
    return () => {
      alive = false;
    };
  }, [url]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/80 p-3 backdrop-blur-sm sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-title"
        className="animate-rise w-full max-w-md rounded-2xl border border-line bg-panel p-5 shadow-glow"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="tag border-magenta/40 text-magenta">
              <QrIcon className="h-3.5 w-3.5" />
              Phone requests
            </p>
            <h2 id="qr-title" className="mt-3 font-display text-2xl font-semibold">
              Scan to add songs
            </h2>
            <p className="mt-1 text-sm text-haze">Scan with your phone camera to pick a song.</p>
          </div>
          <button ref={closeRef} onClick={onClose} className="btn-quiet" aria-label="Close QR code">
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl bg-white p-3">
          {image ? (
            <img src={image} alt={`QR code for ${url}`} className="mx-auto h-auto w-full max-w-[280px]" />
          ) : (
            <p className="py-16 text-center text-sm text-ink">Making the QR code...</p>
          )}
        </div>

        <p className="mt-3 break-all rounded-lg border border-line bg-ink/60 px-3 py-2 text-xs text-haze">
          {url}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={copyLink} className="btn-ghost flex-1">
            {copied ? <CheckIcon className="h-4 w-4 text-ok" /> : <LinkIcon className="h-4 w-4" />}
            {copied ? 'Link copied' : 'Copy link'}
          </button>
          <button onClick={onNewSession} disabled={busy} className="btn-quiet border border-line">
            New session
          </button>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-haze">
          A new session turns off this QR code and makes a new one. Guests on the old code will see that
          the session has ended.
        </p>
      </div>
    </div>
  );
}
