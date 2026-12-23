import { useEffect, useRef, useState } from 'react';

interface DeviceMotionEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const SHAKE_DELTA_THRESHOLD = 16;
const SHAKE_COOLDOWN_MS = 900;

export function useShakeToRefresh(onShake: () => void) {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [hint, setHint] = useState('');
  const onShakeRef = useRef(onShake);
  const lastSampleRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const lastTriggerRef = useRef(0);
  const hintTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onShakeRef.current = onShake;
  }, [onShake]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ok = 'DeviceMotionEvent' in window && Boolean(window.isSecureContext);
    setSupported(ok);
  }, []);

  const flashHint = (text: string) => {
    setHint(text);
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
    }
    hintTimerRef.current = window.setTimeout(() => {
      setHint('');
      hintTimerRef.current = null;
    }, 1800);
  };

  useEffect(() => {
    if (!enabled || !supported) return;

    const handleMotion = (event: DeviceMotionEvent) => {
      const acc = event.accelerationIncludingGravity;
      if (!acc || acc.x === null || acc.y === null || acc.z === null) return;

      const prev = lastSampleRef.current;
      lastSampleRef.current = { x: acc.x, y: acc.y, z: acc.z };
      if (!prev) return;

      const delta =
        Math.abs(acc.x - prev.x) + Math.abs(acc.y - prev.y) + Math.abs(acc.z - prev.z);

      const now = Date.now();
      if (delta > SHAKE_DELTA_THRESHOLD && now - lastTriggerRef.current > SHAKE_COOLDOWN_MS) {
        lastTriggerRef.current = now;
        try {
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(40);
          }
        } catch {
          // ignore unsupported APIs
        }
        onShakeRef.current();
        flashHint('已为你摇出新搭配');
      }
    };

    window.addEventListener('devicemotion', handleMotion, { passive: true });
    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      lastSampleRef.current = null;
    };
  }, [enabled, supported]);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
    };
  }, []);

  const toggleShake = async () => {
    if (!supported) {
      flashHint('需在 HTTPS 手机浏览器中使用');
      return;
    }
    if (enabled) {
      setEnabled(false);
      flashHint('已关闭摇一摇');
      return;
    }

    const dme = window.DeviceMotionEvent as unknown as DeviceMotionEventWithPermission;
    if (typeof dme?.requestPermission === 'function') {
      try {
        const result = await dme.requestPermission();
        if (result !== 'granted') {
          flashHint('未获得运动传感器权限，请在系统设置中允许');
          return;
        }
      } catch {
        flashHint('请求运动传感器权限失败');
        return;
      }
    }

    setEnabled(true);
    flashHint('已开启摇一摇，轻轻晃动手机即可换一换');
  };

  return { supported, enabled, hint, toggleShake };
}
