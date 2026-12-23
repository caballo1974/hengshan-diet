import { useEffect, useRef, useState } from 'react';
import { Eraser, RotateCcw, ShieldCheck } from 'lucide-react';

interface PrivacyMaskCanvasProps {
  imageDataUrl: string;
  onChangeMaskedUrl: (maskedUrl: string) => void;
}

/**
 * Allows users to paint opaque privacy blocks over sensitive personal info
 * (name, ID number, phone) on report photos before sending to remote AI.
 */
export function PrivacyMaskCanvas({ imageDataUrl, onChangeMaskedUrl }: PrivacyMaskCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [brushEnabled, setBrushEnabled] = useState(false);
  const [maskCount, setMaskCount] = useState(0);

  const drawOriginal = () => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    setMaskCount(0);
    onChangeMaskedUrl(imageDataUrl);
  };

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const maxWidth = 960;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      onChangeMaskedUrl(imageDataUrl);
    };
    img.src = imageDataUrl;
  }, [imageDataUrl]);

  const paintAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !brushEnabled) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#1A1917';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(14, canvas.width * 0.022), 0, Math.PI * 2);
    ctx.fill();
  };

  const commitMask = () => {
    if (!drawing) return;
    setDrawing(false);
    const canvas = canvasRef.current;
    if (!canvas) return;
    setMaskCount((c) => c + 1);
    onChangeMaskedUrl(canvas.toDataURL('image/png'));
  };

  return (
    <div className="rounded-lg border border-border-hairline bg-surface-subtle p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-ink-secondary">
          <ShieldCheck className="h-4 w-4 text-domain" aria-hidden="true" />
          <span>隐私遮罩画笔：上传 AI 识别前可涂抹姓名、身份证号等敏感区域</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setBrushEnabled((v) => !v)}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
              brushEnabled
                ? 'border-accent bg-accent text-white'
                : 'border-border-strong bg-surface text-ink hover:bg-surface-subtle'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            {brushEnabled ? '涂抹中（点击关闭）' : '开启遮罩涂抹'}
          </button>
          {maskCount > 0 && (
            <button
              type="button"
              onClick={drawOriginal}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border-hairline bg-surface px-2.5 text-xs text-ink-secondary hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              还原原图
            </button>
          )}
        </div>
      </div>
      <div className="overflow-hidden rounded-md border border-border-hairline bg-surface">
        <canvas
          ref={canvasRef}
          className={`block max-h-[320px] w-full object-contain ${brushEnabled ? 'cursor-crosshair touch-none' : 'cursor-default'}`}
          onPointerDown={(e) => {
            if (!brushEnabled) return;
            setDrawing(true);
            paintAt(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!drawing || !brushEnabled) return;
            paintAt(e.clientX, e.clientY);
          }}
          onPointerUp={commitMask}
          onPointerLeave={commitMask}
        />
      </div>
    </div>
  );
}
