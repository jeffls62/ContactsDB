import { useEffect, useRef, useState, type InputHTMLAttributes, type Ref } from 'react';

/**
 * A text box that saves when you leave it (or press Enter), only if the value changed. If onSave
 * returns the value as saved (e.g. a phone number put into the standard format), the box shows that.
 * If it returns false (the person chose to go back and fix the value), the text stays and the box keeps focus.
 */
export function TextField({ value, onSave, multiline, className, ref, ...rest }: {
  value: string; onSave: (v: string) => unknown; multiline?: boolean; className?: string; ref?: Ref<HTMLInputElement>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur'>) {
  const [text, setText] = useState(value);
  const saved = useRef(value);
  const own = useRef<HTMLInputElement | null>(null);
  const setRef = (el: HTMLInputElement | null) => {
    own.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) (ref as { current: HTMLInputElement | null }).current = el;
  };
  useEffect(() => {
    setText(value);
    saved.current = value;
  }, [value]);
  const commit = () => {
    if (text !== saved.current) {
      const before = saved.current;
      saved.current = text;
      void Promise.resolve(onSave(text)).then((stored) => {
        if (stored === false) {
          saved.current = before; // not saved: leaving the box again asks again
          setTimeout(() => own.current?.focus());
        } else if (typeof stored === 'string') {
          saved.current = stored;
          setText(stored);
        }
      });
    }
  };
  if (multiline) {
    return <textarea className={className} rows={3} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} aria-label={rest['aria-label']} />;
  }
  return (
    <input
      type="text"
      {...rest}
      ref={setRef}
      className={className}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setText(saved.current);
          setTimeout(() => (e.target as HTMLInputElement).blur());
        }
      }}
    />
  );
}

export function Dialog({ title, children, footer, onClose }: { title: string; children: React.ReactNode; footer: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-label={title}>
        <header>{title}</header>
        <div className="body">{children}</div>
        <footer>{footer}</footer>
      </div>
    </div>
  );
}

export const fmtDate = (d: string | null | undefined) => {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  return `${Number(m)}/${Number(day)}/${y}`;
};
