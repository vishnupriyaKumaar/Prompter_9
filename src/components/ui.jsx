import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, LoaderCircle, X } from 'lucide-react';
import { useApp } from '../state/app.jsx';

const KINDS = {
  primary: 'bg-violet text-white hover:bg-[#6a3cf0]',
  record: 'bg-cue text-black hover:bg-[#ffe067]',
  plain: 'border border-line bg-raised text-ink hover:border-lilac/60',
  quiet: 'text-mute hover:bg-raised hover:text-ink',
  danger: 'bg-live text-black hover:bg-[#ff6b7b]',
};

export function Button({ kind = 'plain', icon: Icon, to, size = 'md', className = '', children, busy, ...rest }) {
  const sizing = children ? (size === 'lg' ? 'h-13 px-6 text-base' : size === 'sm' ? 'h-9 px-3 text-sm' : 'h-11 px-4') : size === 'sm' ? 'size-9' : 'size-11';
  const cls = `inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${sizing} ${KINDS[kind]} ${className}`;
  const inner = (
    <>
      {busy ? <LoaderCircle className="shrink-0 animate-spin" size={18} /> : Icon && <Icon className="shrink-0" size={size === 'lg' ? 21 : 18} aria-hidden />}
      {children}
    </>
  );
  return to ? <Link to={to} className={cls} {...rest}>{inner}</Link> : <button type="button" className={cls} {...rest} disabled={busy || rest.disabled}>{inner}</button>;
}

export function Slider({ label, value, min, max, step = 1, unit = '', format, onChange, disabled }) {
  const id = useId();
  const shown = format ? format(value) : `${value}${unit}`;
  return (
    <div className={disabled ? 'opacity-45' : ''}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id}>{label}</label>
        <span className="num text-mute">{shown}</span>
      </div>
      <input
        id={id} type="range" className="slider block" min={min} max={max} step={step} value={value} disabled={disabled} aria-valuetext={String(shown)}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange, disabled }) {
  const id = useId();
  return (
    <div className={`flex items-start justify-between gap-4 ${disabled ? 'opacity-45' : ''}`}>
      <label htmlFor={id} className="min-w-0 text-sm">
        {label}
        {hint && <span className="mt-0.5 block text-mute">{hint}</span>}
      </label>
      <button
        id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-violet' : 'bg-line'}`}
      >
        <span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  );
}

export function Choice({ label, value, options, onChange, disabled }) {
  return (
    <fieldset disabled={disabled} className="disabled:opacity-45">
      <legend className={label ? 'mb-1.5 text-sm' : 'sr-only'}>{label || 'Options'}</legend>
      <div className="flex rounded-lg border border-line bg-raised p-1">
        {options.map(([id, text]) => (
          <button
            key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
            className={`min-h-9 flex-1 rounded-md px-2 text-sm font-medium leading-tight transition-colors ${value === id ? 'bg-violet text-white' : 'text-mute hover:text-ink'}`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Select({ label, value, onChange, children, className = '', ...rest }) {
  const id = useId();
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="mb-1.5 block text-sm">{label}</label>}
      <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)} {...rest}>{children}</select>
    </div>
  );
}

export function Swatches({ label, value, colors, onChange }) {
  const custom = !colors.includes(value.toUpperCase());
  return (
    <div>
      <div className="mb-1.5 text-sm">{label}</div>
      <div className="flex flex-wrap items-center gap-2">
        {colors.map((c) => (
          <button key={c} type="button" aria-label={`Use colour ${c}`} aria-pressed={value.toUpperCase() === c} onClick={() => onChange(c)} style={{ background: c }}
            className="size-8 rounded-full border-2 border-black aria-pressed:ring-2 aria-pressed:ring-lilac" />
        ))}
        <label className={`relative size-8 overflow-hidden rounded-full border-2 border-black bg-[conic-gradient(#f44,#fd2,#4d8,#4af,#b5f,#f44)] ${custom ? 'ring-2 ring-lilac' : ''}`}>
          <span className="sr-only">Choose another colour for {label.toLowerCase()}</span>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 size-full opacity-0" />
        </label>
      </div>
    </div>
  );
}

export function Page({ title, intro, actions, children, wide }) {
  useEffect(() => {
    document.title = `${title} | Prompter 9`;
  }, [title]);
  return (
    <main className={`mx-auto w-full px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 md:pb-14 md:pt-9 lg:px-10 ${wide ? 'max-w-[1400px]' : 'max-w-[1160px]'}`}>
      <header className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="break-words text-[clamp(1.7rem,1.2rem+2.2vw,2.5rem)] font-bold leading-tight">{title}</h1>
          {intro && <p className="on-backdrop mt-2 max-w-[62ch] text-[#cfc9ea]">{intro}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </main>
  );
}

export function Empty({ icon: Icon, title, text, children }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-line bg-[#120c26]/90 px-6 py-10 sm:px-10">
      <Icon size={30} className="text-lilac" aria-hidden />
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="max-w-[56ch] text-mute">{text}</p>
      <div className="mt-2 flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function Progress({ value, label }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-line">
      <div className="h-full bg-blue transition-[width]" style={{ width: `${value * 100}%` }} />
    </div>
  );
}

export function Notice({ tone = 'info', children, action }) {
  const tones = { info: 'border-blue/50 bg-blue/10', warn: 'border-cue/50 bg-cue/10', error: 'border-live/60 bg-live/10' };
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>
      <div className="min-w-0 flex-1 basis-56">{children}</div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 md:bottom-6">
      {toasts.map((t) => (
        <div key={t.id} className="toast-in pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl border border-line bg-raised py-2.5 pl-4 pr-2 shadow-2xl shadow-black">
          {t.tone === 'error' ? <CircleAlert size={19} className="shrink-0 text-live" /> : <CircleCheck size={19} className="shrink-0 text-blue" />}
          <span className="text-sm">{t.text}</span>
          <Button kind="quiet" size="sm" icon={X} aria-label="Dismiss" onClick={() => dismiss(t.id)} />
        </div>
      ))}
    </div>
  );
}

export function QuestionDialog() {
  const { question, setQuestion } = useApp();
  const ref = useRef(null);
  const [text, setText] = useState('');
  useEffect(() => {
    if (!question) return;
    setText(question.value ?? '');
    if (!ref.current.open) ref.current.showModal();
  }, [question]);
  const close = (answer) => {
    const q = question;
    ref.current?.close();
    setQuestion(null);
    q?.resolve(answer);
  };
  if (!question) return null;
  const typed = question.input !== undefined;
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); close(false); }} className="sheet-in m-auto w-[min(27rem,calc(100vw-2rem))] rounded-2xl border border-line bg-panel p-6 text-ink">
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); close(typed ? text.trim() : true); }}>
        <h2 className="text-xl font-semibold">{question.title}</h2>
        {question.text && <p className="mt-2 text-mute">{question.text}</p>}
        {typed && (
          <label className="mt-4 block text-sm">
            {question.input}
            <input autoFocus className="field mt-1.5" value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} />
          </label>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button onClick={() => close(false)}>{question.cancel || 'Cancel'}</Button>
          <Button type="submit" kind={question.danger ? 'danger' : 'primary'} disabled={typed && !text.trim()}>{question.action}</Button>
        </div>
      </form>
    </dialog>
  );
}

export const when = (ms) => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400000);
  const time = new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days <= 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short', ...(days > 300 && { year: 'numeric' }) });
};
