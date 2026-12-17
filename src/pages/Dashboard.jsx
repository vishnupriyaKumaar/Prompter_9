import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clapperboard, FilePlus2, FolderOpen, Pause, Play, ScrollText, Video } from 'lucide-react';
import { Button, Notice, when } from '../components/ui.jsx';
import PrompterCanvas from '../components/PrompterCanvas.jsx';
import { useApp, useData } from '../state/app.jsx';
import { deleteRecording, finishTake, listInterrupted, listRecordings, listScripts } from '../modules/storage/repo.js';
import { PrompterEngine } from '../modules/prompter/engine.js';
import { SAMPLE_SCRIPT, formatTime, readingSeconds, textToDoc, tokenize } from '../modules/scripts/text.js';

export default function Dashboard() {
  const { defaultLook } = useApp();
  const scripts = useData(listScripts);
  const recordings = useData(listRecordings);
  useEffect(() => {
    document.title = 'Prompter 9';
  }, []);
  if (!scripts || !recordings) return null;
  const latest = scripts.find((s) => s.words);

  return (
    <main className="mx-auto w-full max-w-[1160px] px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 md:pb-14 md:pt-9 lg:px-10">
      <h1 className="sr-only">Dashboard</h1>
      <Interrupted />
      <Stage script={latest} look={{ ...defaultLook, ...latest?.look }} />
      <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>a]:whitespace-nowrap max-sm:[&>a]:px-2 max-sm:[&>a]:text-sm">
        <Button kind="primary" icon={FilePlus2} to="/upload">Create new script</Button>
        <Button icon={ScrollText} to="/library">Script library</Button>
        <Button icon={Clapperboard} to="/videos">Video library</Button>
        <Button icon={FolderOpen} to="/upload">Upload files</Button>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <section className="glass min-w-0 p-5 sm:p-6">
          <Heading n={scripts.length} one="script" many="scripts" to="/library" />
          {scripts.length ? (
            <ul className="divide-y divide-line/70">
              {scripts.slice(0, 5).map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2.5">
                  <Link to={`/editor/${s.id}`} className="group min-w-0 flex-1 py-1">
                    <span className="block truncate font-semibold group-hover:text-lilac">{s.title}</span>
                    <span className="num block truncate text-sm text-mute">{formatTime(readingSeconds(s.words, s.look?.wpm || defaultLook.wpm))} to read, edited {when(s.updatedAt).replace(/^[TY]/, (c) => c.toLowerCase())}</span>
                  </Link>
                  <Button kind="quiet" icon={Video} to={`/studio/${s.id}`} aria-label={`Record ${s.title}`} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-mute">Scripts you upload or type appear here. <Link className="text-blue underline" to="/upload">Add your first script</Link>.</p>
          )}
        </section>
        <section className="glass min-w-0 p-5 sm:p-6">
          <Heading n={recordings.length} one="recording" many="recordings" to="/videos" />
          {recordings.length ? (
            <ul className="divide-y divide-line/70">
              {recordings.slice(0, 5).map((r) => (
                <li key={r.id}>
                  <Link to={`/videos/${r.id}`} className="group flex items-center gap-4 py-2.5">
                    <span className="grid aspect-video w-24 shrink-0 place-items-center overflow-hidden rounded-md bg-raised">
                      {r.thumb ? <img src={r.thumb} alt="" className="size-full object-cover" /> : <Clapperboard size={18} className="text-mute" aria-hidden />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold group-hover:text-lilac">{r.name}</span>
                      <span className="num block text-sm text-mute">{formatTime(r.duration)} long, {when(r.createdAt).replace(/^[TY]/, (c) => c.toLowerCase())}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-mute">Finished recordings appear here, ready to trim and download.</p>
          )}
        </section>
      </div>
    </main>
  );
}

function Heading({ n, one, many, to }) {
  return (
    <div className="mb-2 flex items-baseline justify-between border-b-2 border-violet pb-2">
      <h2 className="num text-2xl font-bold">{n} {n === 1 ? one : many}</h2>
      <Link to={to} className="text-sm font-medium text-blue hover:underline">See all</Link>
    </div>
  );
}

/** A working prompter running the latest script at its real speed. */
function Stage({ script, look }) {
  const still = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const tokens = useMemo(() => tokenize(script?.doc || textToDoc(SAMPLE_SCRIPT)), [script?.doc]);
  const engine = useMemo(() => new PrompterEngine({ total: tokens.words.length, wpm: look.wpm }), [tokens, look.wpm]);
  const [playing, setPlaying] = useState(!still);
  const rest = useRef(0);
  useEffect(() => {
    if (playing) engine.play(1);
    else engine.pause();
  }, [engine, playing]);
  const shown = { ...look, position: 'full', readLine: 46, fontSize: 1, textWidth: 88, bgOpacity: 0, overlayOpacity: 100, textOpacity: 100, highlight: true, mirror: false, align: 'left' };
  const size = innerWidth < 640 ? 25 : 38;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-violet/50 bg-[linear-gradient(115deg,#3a1d92e8_0%,#1a0e46e0_45%,#062048e8_100%)] shadow-[0_24px_80px_rgb(91_54_214/0.35)]">
      <div className="h-[clamp(190px,38dvh,330px)]">
        <PrompterCanvas
          tokens={tokens} look={shown} scale={size} label="Your script, scrolling at its reading speed"
          frame={(dt) => {
            engine.tick(dt);
            if (playing && engine.finished && (rest.current += dt) > 2) {
              rest.current = 0;
              engine.play(1);
            }
            return { pos: engine.pos };
          }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-black/55 px-5 py-4 sm:px-8">
        <div className="min-w-0 flex-1 basis-52">
          <p className="truncate text-lg font-semibold">{script ? script.title : 'See how it reads'}</p>
          <p className="num text-sm text-mute">{script ? `${script.words} words, about ${formatTime(readingSeconds(script.words, look.wpm))} at ${look.wpm} words a minute` : 'This is the prompter. Add a script to see your own words here.'}</p>
        </div>
        <div className="flex gap-2">
          <Button icon={playing ? Pause : Play} aria-label={playing ? 'Pause the text' : 'Play the text'} onClick={() => setPlaying(!playing)} />
          <Button kind="record" icon={Video} to={script ? `/studio/${script.id}` : '/studio'}>Start recording</Button>
        </div>
      </div>
    </section>
  );
}

function Interrupted() {
  const { toast, ask } = useApp();
  const [busy, setBusy] = useState('');
  const takes = useData(listInterrupted) || [];
  const recover = async (t) => {
    setBusy(t.id);
    try {
      await finishTake(t.id, { duration: t.duration || t.chunks, name: `${t.name} (recovered)` });
      toast('Recording recovered');
    } catch (e) {
      toast(e.message, { tone: 'error' });
    }
    setBusy('');
  };
  const discard = async (t) => (await ask({ title: 'Discard this recording?', text: 'The unfinished video will be deleted for good.', action: 'Discard recording', danger: true })) && deleteRecording(t.id);
  return takes.map((t) => (
    <div key={t.id} className="mb-5">
      <Notice tone="warn" action={<><Button size="sm" kind="primary" busy={busy === t.id} onClick={() => recover(t)}>Recover it</Button><Button size="sm" onClick={() => discard(t)}>Discard</Button></>}>
        <b className="font-semibold">“{t.name}” was cut off</b> before it was saved. About {formatTime(t.chunks)} of video can be recovered.
      </Notice>
    </div>
  ));
}
