import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Pause, Play, RotateCcw, Video } from 'lucide-react';
import { Button, Page, Select } from '../components/ui.jsx';
import PrompterCanvas from '../components/PrompterCanvas.jsx';
import { Placement, TextLook, Timing, Visibility } from '../components/LookPanel.jsx';
import { useApp, useData, useLatest } from '../state/app.jsx';
import { listScripts, saveScript } from '../modules/storage/repo.js';
import { storageMessage } from '../modules/storage/db.js';
import { PrompterEngine } from '../modules/prompter/engine.js';
import { listenAlong } from '../modules/prompter/voiceSession.js';
import { SAMPLE_SCRIPT, formatTime, readingSeconds, textToDoc, tokenize } from '../modules/scripts/text.js';

const SAMPLE = textToDoc(SAMPLE_SCRIPT);

export default function Motion() {
  const { id } = useParams();
  return <MotionFor key={id || 'defaults'} id={id} />;
}

function MotionFor({ id }) {
  const navigate = useNavigate();
  const { defaultLook, updateSettings, toast } = useApp();
  const scripts = useData(listScripts);
  const script = scripts?.find((s) => s.id === id);
  const [patch, setPatch] = useState({}); // changes not yet written to the script

  const pending = useLatest({ patch, script });
  const flush = () => {
    const { patch: p, script: s } = pending.current;
    if (s && Object.keys(p).length) return saveScript({ id: s.id, look: { ...s.look, ...p } });
    return null;
  };
  useEffect(() => {
    if (!Object.keys(patch).length) return undefined;
    const t = setTimeout(() => flush()?.catch((e) => toast(storageMessage(e), { tone: 'error' })), 400);
    return () => clearTimeout(t);
  }, [patch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const look = { ...defaultLook, ...script?.look, ...(script ? patch : {}) };
  const set = (p) => (script ? setPatch((x) => ({ ...x, ...p })) : updateSettings('look', p));
  const doc = script?.words ? script.doc : SAMPLE;
  const tokens = useMemo(() => tokenize(doc), [JSON.stringify(doc)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!scripts) return null;

  return (
    <Page
      wide title="Motion settings" intro="Set how the text moves and how it sits over the camera. Changes save as you make them."
      actions={script && <Button kind="record" icon={Video} onClick={async () => { await flush(); navigate(`/studio/${script.id}`); }}>Open the studio</Button>}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4 lg:sticky lg:top-6">
          <Select className="glass p-4" label="Settings for" value={script ? id : ''} onChange={(v) => navigate(v ? `/motion/${v}` : '/motion', { replace: true })}>
            <option value="">All new scripts</option>
            {scripts.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </Select>
          <Preview tokens={tokens} look={look} />
        </div>
        <div className="space-y-3">
          <Group title="Timing" open><Timing look={look} set={set} words={tokens.words.length} /></Group>
          <Group title="Position" open><Placement look={look} set={set} /></Group>
          <Group title="Visibility"><Visibility look={look} set={set} /></Group>
          <Group title="Text"><TextLook look={look} set={set} /></Group>
        </div>
      </div>
    </Page>
  );
}

function Group({ title, open, children }) {
  return (
    <details open={open} className="glass">
      <summary className="rounded-2xl px-5 py-4 text-lg font-semibold">{title}</summary>
      <div className="px-5 pb-6">{children}</div>
    </details>
  );
}

function Preview({ tokens, look }) {
  const { settings, toast } = useApp();
  const ears = useRef(null); // the microphone, while the voice preview plays
  const [playing, setPlaying] = useState(false);
  const engine = useMemo(() => new PrompterEngine({ total: tokens.words.length }), [tokens]);
  const clock = useRef(null);
  const manual = look.mode === 'manual';
  engine.wpm = look.wpm;
  engine.mode = look.mode;
  const voice = look.mode === 'voice';
  const halt = () => {
    ears.current?.stop();
    ears.current = null;
    engine.pause();
    setPlaying(false);
  };
  useEffect(() => halt, [engine, look.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    if (playing) return halt();
    if (engine.pos > engine.total - 1) engine.seek(0);
    if (voice) {
      const onError = (message) => {
        toast(message, { tone: 'error' });
        halt();
      };
      ears.current = listenAlong({ engine, words: tokens.words, wpm: look.wpm, lang: settings.voice.lang, onError, onNotice: toast });
    }
    engine.play(engine.pos === 0 && !voice ? look.startDelay : 0);
    return setPlaying(true);
  };
  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <div className="h-[46vh] min-h-72 bg-[radial-gradient(ellipse_22%_30%_at_50%_45%,#d9a883_0%,#b98562_55%,transparent_100%),radial-gradient(ellipse_42%_48%_at_50%_108%,#31507f_0%,#24406b_70%,transparent_100%),linear-gradient(120deg,#6f7c94,#b8b2a6_55%,#59657d)]">
        <PrompterCanvas
          tokens={tokens} look={look} scale={0.72} label="Preview of the moving script over a stand-in camera picture"
          onScrub={(pos) => { if (manual) engine.target = pos; else { engine.seek(pos); ears.current?.moved(); } }}
          frame={(dt, now) => {
            engine.tick(dt, now);
            if (playing && !manual && (!engine.playing || engine.pos > engine.total - 0.3)) halt();
            if (clock.current) clock.current.textContent = formatTime(readingSeconds(engine.pos, look.wpm));
            return { pos: engine.pos, target: engine.target, spoken: voice && engine.follower ? Math.floor(engine.follower.heard) : -1 };
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 bg-panel p-3">
        {!manual && <Button kind="primary" icon={playing ? Pause : Play} onClick={toggle}>{playing ? 'Pause' : voice ? 'Start and speak' : 'Play preview'}</Button>}
        <Button icon={RotateCcw} onClick={() => { halt(); engine.seek(0); }}>Restart</Button>
        <p className="num ml-auto pr-2 text-sm text-mute">
          {manual ? 'Drag the text to move it' : <><span ref={clock}>0:00</span> of {formatTime(readingSeconds(tokens.words.length, look.wpm))}</>}
        </p>
      </div>
    </div>
  );
}
