import { useEffect, useState } from 'react';
import { Choice, Select, Slider, Swatches, Toggle } from './ui.jsx';
import { FONTS, TEXT_COLORS } from '../modules/prompter/look.js';
import { WPM_MAX, WPM_MIN, clamp, formatTime, readingSeconds, wpmForDuration } from '../modules/scripts/text.js';

export const MODES = [['manual', 'Manual'], ['timed', 'Timed'], ['voice', 'Voice']];
const MODE_HELP = {
  manual: 'You move the text by dragging, with the wheel, or with the arrow keys.',
  timed: 'The text moves by itself at the speed you set.',
  voice: 'The text listens and keeps pace with you. It waits when you stop and finds you when you skip ahead.',
};

/** Speed, with the finishing time worked out from the script's length in both directions. */
export function Timing({ look, set, words, locked }) {
  const seconds = readingSeconds(words, look.wpm);
  return (
    <div className="space-y-4">
      <div>
        <Choice label="Scrolling" value={look.mode} options={MODES} onChange={(mode) => set({ mode })} />
        <p className="mt-2 text-sm text-mute">
          {MODE_HELP[look.mode]}
        </p>
      </div>
      <Slider label="Scrolling speed" value={look.wpm} min={WPM_MIN} max={WPM_MAX} unit=" words a minute" onChange={(wpm) => set({ wpm })} />
      <div className="grid grid-cols-2 gap-3">
        <NumberField label="Words per minute" value={look.wpm} onCommit={(n) => set({ wpm: clamp(Math.round(n), WPM_MIN, WPM_MAX) })} />
        <DurationField label="Finish in (min:sec)" seconds={seconds} disabled={!words} onCommit={(s) => set({ wpm: wpmForDuration(words, s) })} />
      </div>
      {words > 0 && (
        <p className="num text-sm text-mute">
          {words} words at {look.wpm} a minute takes about <b className="font-semibold text-cue">{formatTime(seconds)}</b>.
        </p>
      )}
      {!locked && (
        <>
          <Choice label="Countdown before recording" value={look.countdown} options={[[0, 'None'], [3, '3 s'], [5, '5 s'], [10, '10 s']]} onChange={(countdown) => set({ countdown })} />
          <Slider label="Wait before the text moves" value={look.startDelay} min={0} max={15} unit=" s" onChange={(startDelay) => set({ startDelay })} />
        </>
      )}
    </div>
  );
}

function NumberField({ label, value, onCommit }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => (Number(text) > 0 ? onCommit(Number(text)) : setText(String(value)));
  return (
    <label className="text-sm">
      {label}
      <input className="field num mt-1.5" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
    </label>
  );
}

function DurationField({ label, seconds, onCommit, disabled }) {
  const [text, setText] = useState(formatTime(seconds));
  useEffect(() => setText(formatTime(seconds)), [seconds]);
  const commit = () => {
    const parts = text.split(':').map(Number);
    const s = parts.length === 1 ? parts[0] * 60 : parts.reduce((a, b) => a * 60 + b, 0);
    if (s > 0 && text !== formatTime(seconds)) onCommit(s);
    else setText(formatTime(seconds));
  };
  return (
    <label className={`text-sm ${disabled ? 'opacity-45' : ''}`}>
      {label}
      <input className="field num mt-1.5" disabled={disabled} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
    </label>
  );
}

export function Placement({ look, set }) {
  return (
    <div className="space-y-4">
      <Choice label="Where the text sits" value={look.position} options={[['full', 'Full'], ['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']]} onChange={(position) => set({ position })} />
      <Slider label="Reading line height" value={look.readLine} min={15} max={85} unit="%" onChange={(readLine) => set({ readLine })} />
      <Slider label="Text width" value={look.textWidth} min={35} max={100} unit="%" onChange={(textWidth) => set({ textWidth })} />
      <Choice label="Alignment" value={look.align} options={[['left', 'Left'], ['center', 'Centre']]} onChange={(align) => set({ align })} />
      <Choice label="Scroll direction" value={look.direction} options={[['up', 'Upwards'], ['down', 'Downwards']]} onChange={(direction) => set({ direction })} />
      <Toggle label="Mirror the text" hint="For glass teleprompter rigs. Exports are never mirrored." checked={look.mirror} onChange={(mirror) => set({ mirror })} />
    </div>
  );
}

export function TextLook({ look, set }) {
  return (
    <div className="space-y-4">
      <Slider label="Text size" value={look.fontSize} min={18} max={110} unit=" px" onChange={(fontSize) => set({ fontSize })} />
      <Select label="Font" value={look.fontFamily} onChange={(fontFamily) => set({ fontFamily })}>
        {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
      </Select>
      <Swatches label="Text colour" value={look.color} colors={TEXT_COLORS} onChange={(color) => set({ color })} />
      <Toggle label="Bold text" checked={look.bold} onChange={(bold) => set({ bold })} />
      <Slider label="Line spacing" value={look.lineSpacing} min={1} max={2.4} step={0.05} format={(v) => v.toFixed(2)} onChange={(lineSpacing) => set({ lineSpacing })} />
      <Slider label="Paragraph spacing" value={look.paraSpacing} min={0} max={3} step={0.1} format={(v) => v.toFixed(1)} onChange={(paraSpacing) => set({ paraSpacing })} />
    </div>
  );
}

export function Visibility({ look, set }) {
  return (
    <div className="space-y-4">
      <Slider label="Text opacity" value={look.textOpacity} min={20} max={100} unit="%" onChange={(textOpacity) => set({ textOpacity })} />
      <Slider label="Background opacity" value={look.bgOpacity} min={0} max={100} unit="%" onChange={(bgOpacity) => set({ bgOpacity })} />
      <Slider label="Whole overlay opacity" value={look.overlayOpacity} min={10} max={100} unit="%" onChange={(overlayOpacity) => set({ overlayOpacity })} />
      <Toggle label="Highlight the current sentence" checked={look.highlight} onChange={(highlight) => set({ highlight })} />
      {look.highlight && <Swatches label="Highlight colour" value={look.highlightColor} colors={['#FFD32A', '#7CC0FF', '#C9B8FF', '#9CF0B5', '#FFFFFF']} onChange={(highlightColor) => set({ highlightColor })} />}
    </div>
  );
}
