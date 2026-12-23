import { useEffect, useState } from 'react';
import { PlusSquare, Share, X } from 'lucide-react';
import { IS_PAGES_MODE } from '@/api/client';

const DISMISS_KEY = 'hs_ios_install_dismissed';

function shouldShowIosInstallHint(): boolean {
  if (!IS_PAGES_MODE || typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem(DISMISS_KEY) === '1') return false;
  } catch {
    return false;
  }
  const ua = window.navigator.userAgent || '';
  const isIosDevice =
    /iPhone|iPad|iPod/i.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (!isIosDevice) return false;

  const isStandalone =
    Boolean((window.navigator as { standalone?: boolean }).standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches;
  return !isStandalone;
}

export function IosInstallBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(shouldShowIosInstallHint());
  }, []);

  if (!visible) return null;

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div
      role="region"
      aria-label="添加到 iPhone 主屏幕提示"
      className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-border-hairline bg-surface p-3.5 text-xs text-ink-secondary"
    >
      <div className="space-y-1">
        <div className="font-medium text-ink">添加到 iPhone 主屏幕，像 App 一样打开</div>
        <div className="flex flex-wrap items-center gap-1.5 leading-relaxed">
          <span>轻点 Safari 底部</span>
          <span className="inline-flex items-center gap-1 rounded border border-border-hairline bg-surface-subtle px-1.5 py-0.5 text-ink">
            <Share className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            共享
          </span>
          <span>再选择</span>
          <span className="inline-flex items-center gap-1 rounded border border-border-hairline bg-surface-subtle px-1.5 py-0.5 text-ink">
            <PlusSquare className="h-3.5 w-3.5 text-domain" aria-hidden="true" />
            添加到主屏幕
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="关闭提示"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle hover:text-ink"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
