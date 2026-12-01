import { useEffect, useRef } from 'react';

// Accessible dialog: Escape and the backdrop close it, focus moves into it and
// returns to where it was afterwards.
export function Modal({ title, onClose, children, wide = false }) {
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    const onKey = (e) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('modal-open');
      before?.focus?.();
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close.current()}>
      <div
        className={`modal plank big flat ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={box}
      >
        <button className="modal-close btn sm" type="button" onClick={() => close.current()} aria-label="Close">
          ✕
        </button>
        {children}
      </div>
    </div>
  );
}
