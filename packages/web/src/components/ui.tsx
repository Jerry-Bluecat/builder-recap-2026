import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

const Ctx = createContext<(msg: string, err?: boolean) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastHost({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; err: boolean; id: number } | null>(null);
  const show = useCallback((msg: string, err = false) => setT({ msg, err, id: Date.now() }), []);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => setT(null), 3200);
    return () => clearTimeout(h);
  }, [t]);
  return (
    <Ctx.Provider value={show}>
      {children}
      {t && <div key={t.id} className={'toast' + (t.err ? ' err' : '')} role="status">{t.msg}</div>}
    </Ctx.Provider>
  );
}

export function Modal({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.();
    addEventListener('keydown', f);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', f); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="modal-bg" onClick={e => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}
