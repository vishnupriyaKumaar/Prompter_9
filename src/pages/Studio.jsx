import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router-dom';
import {
  Camera, ChevronDown, Eye, EyeOff, Maximize, Mic, MicOff, Minus, Pause, Play, Plus, RotateCcw, ScrollText, SlidersHorizontal, SwitchCamera, X,
} from 'lucide-react';
import { Button, Choice, Notice, Select, Toggle } from '../components/ui.jsx';
import PrompterCanvas from '../components/PrompterCanvas.jsx';
import { MODES, Placement, TextLook, Timing, Visibility } from '../components/LookPanel.jsx';
import { useApp, useData, useLatest } from '../state/app.jsx';
import { getScript, listScripts, saveScript } from '../modules/storage/repo.js';
import { askToPersist, storageEstimate, storageMessage } from '../modules/storage/db.js';
import { PrompterEngine } from '../modules/prompter/engine.js';
import { SpeechListener, VoiceFollower, matchCommand, speechSupported } from '../modules/prompter/voice.js';
import { VoicePace } from '../modules/prompter/voicePace.js';
import { WordListener, wordsReady } from '../modules/prompter/wordListener.js';
import { oneMic } from '../modules/device.js';
import { readLips } from '../modules/camera/lipReader.js';
import { FRAME_RATES, RESOLUTIONS, facingOf, levelMeter, listDevices, openCamera, openVideoOnly, resolution, stopStream } from '../modules/camera/camera.js';
import { openDual } from '../modules/camera/dual.js';
import { nativeDual, recordDualNative } from '../modules/camera/native.js';
import { TakeRecorder } from '../modules/recording/recorder.js';
import { saveToDevice } from '../modules/recording/exporter.js';
import { formatTime, textToDoc, tokenize } from '../modules/scripts/text.js';

const STEP = 10; // words per minute per tap of - or +

export default function StudioPage() {
  const { id } = useParams();
  const [script, setScript] = useState(undefined);
  useEffect(() => {
    let live = true;
    setScript(undefined);
    (id ? getScript(id) : Promise.resolve(null)).then((s) => live && setScript(s || null));
    return () => {
      live = false;
    };
  }, [id]);
  if (script === undefined) return <div className="fixed inset-0 bg-black" />;
  return <Studio key={id || 'none'} script={script} />;
}

function Studio({ script }) {
  const navigate = useNavigate();
  const { settings, updateSettings, defaultLook, toast, ask } = useApp();
  const cam = settings.camera;

  const [phase, setPhase] = useState('ready'); // ready | countdown | recording | paused | saving
  const [count, setCount] = useState(0);
  const [stream, setStream] = useState(null);
  const [cameraError, setCameraError] = useState(null);
  const [opening, setOpening] = useState(false);
  const [devices, setDevices] = useState({ cameras: [], mics: [] });
  const [dual, setDual] = useState(null);
  const [mirrored, setMirrored] = useState(true);
  const [panel, setPanel] = useState(null); // null | 'text' | 'camera' | 'scripts'
  const [visible, setVisible] = useState(true);
  const [scrolling, setScrolling] = useState(false);
  const [voice, setVoice] = useState('off');
  const [warning, setWarning] = useState('');
  const [ownLook, setOwnLook] = useState(script?.look || {});

  const look = useMemo(() => ({ ...defaultLook, ...ownLook }), [defaultLook, ownLook]);
  const tokens = useMemo(() => tokenize(script?.doc || textToDoc('')), [script]);
  const total = tokens.words.length;
  const engine = useMemo(() => new PrompterEngine({ total }), [total]);
  const [earsFailed, setEarsFailed] = useState(false);
  const ownEars = speechSupported() && !earsFailed; // the browser recognises your words, on phones too
  const [wordsOnline, setWordsOnline] = useState(false); // words are recognised by Deepgram instead
  useEffect(() => {
    if (oneMic || !ownEars) wordsReady().then(setWordsOnline);
  }, [ownEars]);
  const byPace = !ownEars && !wordsOnline; // neither is available: follow lips and sound
  const follower = useMemo(() => {
    const f = byPace ? new VoicePace(tokens.words, look.wpm) : new VoiceFollower(tokens.words, look.wpm);
    f.seek(engine.pos);
    return f;
  }, [tokens, byPace]); // eslint-disable-line react-hooks/exhaustive-deps
  const usesVoice = look.mode === 'voice' && !(byPace && stream && !stream.getAudioTracks().length);
  if (byPace) follower.base = look.wpm;
  engine.wpm = look.wpm;
  engine.follower = follower;

  const video = useRef(null);
  const stage = useRef(null);
  const recorder = useRef(null);
  const listener = useRef(null);
  const clock = useRef(null);
  const meterBar = useRef(null);
  const loudness = useRef(null);
  const heard = useRef({ all: 0, silent: 0 }); // looks at the sound in this take; a microphone that was taken away gives exact silence
  const lips = useRef(null);
  const [lipState, setLipState] = useState('off');
  const speedLabel = useRef(null);
  const countdown = useRef(null);
  const alive = useRef(true);
  const live = useLatest({ phase, look, visible, usesVoice, stream, dual });
  const [sideways, setSideways] = useState(false); // a phone held on its side
  useEffect(() => {
    const q = matchMedia('(max-height: 500px) and (orientation: landscape)');
    const read = () => setSideways(q.matches);
    read();
    q.addEventListener('change', read);
    return () => q.removeEventListener('change', read);
  }, []);
  const recording = phase === 'recording' || phase === 'paused';

  useEffect(() => {
    document.title = 'Recording studio | Prompter 9';
  }, []);
  useEffect(() => {
    const mode = look.mode === 'voice' && !usesVoice ? 'timed' : look.mode;
    if (engine.mode !== mode) engine.setMode(mode);
  }, [engine, look.mode, usesVoice]);

  /* Look changes apply at once and are kept with the script */
  const setLook = useCallback((patch) => setOwnLook((l) => ({ ...l, ...patch })), []);
  useEffect(() => {
    if (ownLook === script?.look || !Object.keys(ownLook).length) return undefined;
    const t = setTimeout(() => (script ? saveScript({ id: script.id, look: ownLook }).catch(() => {}) : updateSettings('look', ownLook)), 500);
    return () => clearTimeout(t);
  }, [ownLook, script, updateSettings]);

  /* Camera */
  const attach = useCallback((next, isDual) => {
    setStream(next);
    if (video.current) {
      video.current.srcObject = next;
      video.current.play().catch(() => {});
    }
    setMirrored(!isDual && facingOf(next.getVideoTracks()[0]) === 'user');
  }, []);

  const closeCamera = useCallback(() => {
    live.current.dual?.close();
    stopStream(live.current.stream);
    live.current.stream = null;
    live.current.dual = null;
    setDual(null);
    setStream(null);
  }, [live]);

  const startCamera = useCallback(async (patch = {}) => {
    const c = { ...cam, ...patch };
    setOpening(true);
    setCameraError(null);
    closeCamera();
    try {
      const next = await openCamera({ ...c, res: resolution(c.res) });
      if (!alive.current) {
        stopStream(next);
        return null;
      }
      attach(next, false);
      live.current.stream = next;
      if (next.micError) toast(`Recording without sound. ${next.micError.message}`, { tone: 'error' });
      setDevices(await listDevices());
      return next;
    } catch (e) {
      if (alive.current) setCameraError(e.message);
      return null;
    } finally {
      if (alive.current) setOpening(false);
    }
  }, [cam, attach, closeCamera, toast, live]);

  useEffect(() => {
    alive.current = true;
    startCamera();
    askToPersist();
    return () => {
      alive.current = false;
      clearInterval(countdown.current);
      listener.current?.stop();
      // Leaving mid-take (say, with the browser's Back button) still saves it.
      const r = recorder.current;
      recorder.current = null;
      const release = () => {
        live.current.dual?.close();
        stopStream(live.current.stream);
      };
      if (r) r.stop().catch(() => {}).finally(release);
      else release();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changeCamera = (patch) => {
    updateSettings('camera', patch);
    startCamera(patch);
  };

  const switchCamera = async () => {
    if (dual) return dual.swap();
    const old = stream.getVideoTracks()[0];
    const { cameras } = devices;
    const touch = matchMedia('(pointer: coarse)').matches;
    const patch = touch || cameras.length < 2
      ? { facing: facingOf(old) === 'user' ? 'environment' : 'user', deviceId: '' }
      : { deviceId: cameras[(cameras.findIndex((c) => c.deviceId === old.getSettings().deviceId) + 1) % cameras.length].deviceId };
    old.stop(); // phones allow one open camera at a time
    const options = { ...cam, ...patch, res: resolution(cam.res) };
    try {
      const track = await openVideoOnly(options);
      const next = new MediaStream([track, ...stream.getAudioTracks()]);
      attach(next, false);
      updateSettings('camera', patch);
    } catch (e) {
      toast(e.message, { tone: 'error' });
      startCamera();
    }
    return undefined;
  };

  const toggleDual = async (on) => {
    if (!on) return startCamera();
    setOpening(true);
    const audio = stream?.getAudioTracks() || [];
    stream?.getVideoTracks().forEach((t) => t.stop());
    try {
      const d = await openDual(devices.cameras, 30);
      audio.forEach((t) => d.stream.addTrack(t));
      setDual(d);
      attach(d.stream, true);
      toast('Both cameras are on. Switch swaps the large and small pictures.');
    } catch (e) {
      audio.forEach((t) => t.stop());
      toast(e.message, { tone: 'error' });
      await startCamera();
    }
    setOpening(false);
    return undefined;
  };

  useEffect(() => {
    if (!stream) return undefined;
    const meter = levelMeter(stream);
    loudness.current = meter;
    const t = setInterval(() => {
      const level = meter.read();
      heard.current.all++;
      if (level < 0.0001) heard.current.silent++;
      if (meterBar.current) meterBar.current.style.transform = `scaleX(${level})`;
    }, 80);
    return () => {
      clearInterval(t);
      loudness.current = null;
      meter.close();
    };
  }, [stream]);

  /* Lips: on phones, proof that the voice is yours. The rear camera faces away, so it goes by sound. */
  const watchLips = byPace && usesVoice && Boolean(stream) && mirrored && !dual;
  useEffect(() => {
    if (!watchLips) return undefined;
    const reader = readLips(video.current);
    lips.current = reader;
    const t = setInterval(() => setLipState(reader.state), 250);
    return () => {
      clearInterval(t);
      reader.stop();
      lips.current = null;
      setLipState('off');
    };
  }, [watchLips]);

  /* Script controls */
  const playScript = useCallback((delay = 0) => {
    engine.play(delay);
    setScrolling(true);
  }, [engine]);
  const pauseScript = useCallback(() => {
    engine.pause();
    setScrolling(false);
  }, [engine]);
  const jumpTo = useCallback((pos) => {
    engine.seek(pos);
    listener.current?.restart();
  }, [engine]);
  const restartScript = useCallback(() => {
    jumpTo(0);
    if (live.current.phase === 'recording') playScript(0);
  }, [jumpTo, playScript, live]);
  const changeSpeed = useCallback((d) => setLook({ wpm: engine.setWpm(live.current.look.wpm + d) }), [engine, setLook, live]);
  const jumpSentence = (d) => {
    const { sentences, words } = tokens;
    if (!words.length) return;
    const now = words[Math.min(words.length - 1, Math.floor(engine.pos))].sentence;
    jumpTo(sentences[Math.min(sentences.length - 1, Math.max(0, now + d))].start);
  };

  /* Recording */
  const begin = async () => {
    const s = live.current.stream;
    if (!s || !alive.current) return setPhase('ready');
    const { width, height, frameRate } = { ...s.getVideoTracks()[0].getSettings() };
    const v = video.current;
    const w = v.videoWidth || width;
    const h = v.videoHeight || height;
    const mbps = [...RESOLUTIONS].reverse().find((r) => Math.min(w, h) >= r.h * 0.95)?.mbps || 2.5;
    const r = new TakeRecorder({
      stream: s,
      bitrate: mbps * 1e6 * ((frameRate || 30) > 45 ? 1.5 : 1),
      meta: {
        name: `${script?.title || 'Recording'}, ${new Date().toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`,
        scriptId: script?.id || null,
        scriptDoc: script?.doc || null,
        width: w,
        height: h,
        thumb: grabThumb(v),
        stage: { w: stage.current.clientWidth, h: stage.current.clientHeight },
      },
      onWarning: setWarning,
      onFailure: (e) => stopTake(`${e.message} The recording up to that point was saved.`),
    });
    try {
      await r.start();
    } catch (e) {
      toast(`Recording could not start. ${storageMessage(e)}`, { tone: 'error' });
      return setPhase('ready');
    }
    recorder.current = r;
    heard.current = { all: 0, silent: 0 };
    setPhase('recording');
    setWarning('');
    engine.seek(0);
    if (total) playScript(live.current.look.startDelay);
    return undefined;
  };

  const start = async () => {
    if (live.current.phase !== 'ready') return;
    setPanel(null);
    live.current.phase = 'countdown';
    setPhase('countdown');
    if (!live.current.stream && !(await startCamera())) return setPhase('ready');
    const { free } = await storageEstimate();
    if (free < 20 * 1024 * 1024) {
      toast('Storage is full. Delete or download old recordings, then record again.', { tone: 'error' });
      return setPhase('ready');
    }
    if (free < 200 * 1024 * 1024 && !(await ask({ title: 'Storage is nearly full', text: 'There may be room for only a few minutes of video. Delete old recordings to make space.', action: 'Record anyway' }))) return setPhase('ready');
    let n = live.current.look.countdown;
    if (!n) return begin();
    setCount(n);
    countdown.current = setInterval(() => {
      n -= 1;
      setCount(n);
      if (n <= 0) {
        clearInterval(countdown.current);
        begin();
      }
    }, 1000);
    return undefined;
  };
  const cancelCountdown = () => {
    clearInterval(countdown.current);
    setPhase('ready');
  };

  const pauseTake = () => {
    recorder.current?.pause();
    recorder.current.scriptWasMoving = engine.playing;
    engine.pause();
    setPhase('paused');
  };
  const resumeTake = () => {
    recorder.current?.resume();
    if (recorder.current?.scriptWasMoving) engine.play(0);
    setPhase('recording');
  };

  const finish = async (message) => {
    const r = recorder.current;
    if (!r) return null;
    recorder.current = null;
    setPhase('saving');
    pauseScript();
    try {
      const rec = await r.stop();
      if (message) toast(message, { tone: 'error' });
      return rec;
    } catch (e) {
      if (e.blob) {
        saveToDevice(e.blob, `${r.meta.name.replace(/[:/,]/g, ' ')}.${e.blob.type.includes('mp4') ? 'mp4' : 'webm'}`);
        toast('The app’s storage is full, so the recording was sent to your downloads instead.', { tone: 'error' });
      } else toast(storageMessage(e), { tone: 'error' });
      setPhase('ready');
      return null;
    }
  };
  const stopTake = async (message) => {
    const silent = live.current.usesVoice && live.current.stream?.getAudioTracks().length && heard.current.silent > heard.current.all / 2;
    const rec = await finish(message);
    if (rec && silent) toast('This video may have no sound, because your phone gave the microphone to voice scrolling. Play it to check.', { tone: 'error' });
    if (rec && alive.current) navigate(`/videos/${rec.id}`, { replace: true });
  };

  // Leaving the page while recording: ask, then save.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => recording && Boolean(recorder.current) && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    ask({ title: 'Stop recording?', text: 'The video so far will be saved to My videos.', action: 'Stop and save', cancel: 'Keep recording' }).then(async (ok) => {
      if (!ok) return blocker.reset();
      const rec = await finish();
      if (rec) toast('Recording saved');
      return blocker.proceed();
    });
  }, [blocker.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!recording) return undefined;
    const warn = (e) => e.preventDefault();
    addEventListener('beforeunload', warn);
    let lock;
    const keepAwake = () => document.visibilityState === 'visible' && navigator.wakeLock?.request('screen').then((l) => (lock = l), () => {});
    keepAwake();
    document.addEventListener('visibilitychange', keepAwake);
    return () => {
      removeEventListener('beforeunload', warn);
      document.removeEventListener('visibilitychange', keepAwake);
      lock?.release().catch(() => {});
    };
  }, [recording]);

  const recordNative = async () => {
    try {
      const out = await recordDualNative({ text: tokens.words.map((w) => w.text).join(' '), look });
      if (out) saveToDevice(out.blob, 'Dual camera recording.mp4');
    } catch (e) {
      toast(e.message, { tone: 'error' });
    }
  };

  /* Voice */
  const commandsOn = settings.voice.commands && ownEars && !wordsOnline;
  const listening = Boolean(stream) && (commandsOn || (usesVoice && !byPace && recording));
  const actions = useLatest({
    'start-recording': start,
    'stop-recording': () => recording && stopTake(),
    'pause-script': () => recording && pauseScript(),
    'resume-script': () => phase === 'recording' && playScript(0),
    'restart-script': restartScript,
    'speed-up': () => changeSpeed(STEP * 2),
    'slow-down': () => changeSpeed(-STEP * 2),
  });
  useEffect(() => {
    if (!listening) return undefined;
    const l = new (wordsOnline ? WordListener : SpeechListener)({
      stream,
      lang: settings.voice.lang,
      onStatus: setVoice,
      onFatal: (message) => {
        toast(message, { tone: 'error' });
        setVoice('off');
        if (wordsOnline) setWordsOnline(false); // carry on by lips and sound
        else setEarsFailed(true); // never fall back to a timer: the text must not move by itself
      },
      onText: (text, { isFinal, latest }) => {
        if (live.current.usesVoice && live.current.phase === 'recording' && engine.playing) follower.feed(text, performance.now() / 1000);
        if (!commandsOn || !isFinal) return;
        const at = Math.floor(engine.pos);
        const command = matchCommand(latest, tokens.words.slice(Math.max(0, at - 15), at + 30).map((w) => w.text).join(' '));
        if (command) {
          toast(`Heard “${command.replace('-', ' ')}”`);
          actions.current[command]();
        }
      },
    });
    listener.current = l;
    l.start();
    return () => {
      l.stop();
      listener.current = null;
      setVoice('off');
    };
  }, [listening, settings.voice.lang, commandsOn, tokens, engine, follower, wordsOnline, stream]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Frame loop, shared by the screen and the recording's timeline */
  const frame = (dt, now) => {
    const l = live.current;
    const wasPlaying = engine.playing;
    if (byPace && engine.mode === 'voice' && l.phase === 'recording' && engine.playing && engine.delay <= 0) {
      const seen = lips.current?.state;
      follower.hear(loudness.current?.rms() || 0, dt, now, !seen || seen === 'failed' ? null : seen === 'talking');
    }
    const pos = l.phase === 'paused' ? engine.pos : engine.tick(dt, now);
    if (wasPlaying && !engine.playing && engine.finished) setScrolling(false);
    const spoken = engine.mode === 'voice' ? Math.floor(follower.heard) : -1;
    const r = recorder.current;
    if (r) {
      r.log(pos, spoken, l.visible, l.look);
      if (clock.current) clock.current.textContent = formatTime(Math.floor(r.time));
    }
    if (speedLabel.current) speedLabel.current.textContent = engine.mode === 'voice' ? `You: ${follower.wpm}` : l.look.wpm;
    return { pos, spoken, visible: l.visible, target: engine.target };
  };
  const scrub = (pos) => {
    if (engine.mode === 'manual') engine.target = pos;
    else jumpTo(pos);
  };

  /* Keyboard, including presenter clickers, which send Page Up and Page Down */
  const keys = useLatest((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
    const manual = engine.mode === 'manual';
    const act = {
      ' ': () => (phase === 'ready' ? start() : phase === 'countdown' ? cancelCountdown() : phase === 'recording' && !manual && (engine.playing ? pauseScript() : playScript(0))),
      r: () => (phase === 'ready' ? start() : recording && stopTake()),
      p: () => (phase === 'recording' ? pauseTake() : phase === 'paused' && resumeTake()),
      h: () => setVisible((v) => !v),
      ArrowUp: () => (manual ? engine.nudge(-4) : changeSpeed(5)),
      ArrowDown: () => (manual ? engine.nudge(4) : changeSpeed(-5)),
      PageUp: () => jumpSentence(-1),
      PageDown: () => jumpSentence(1),
      ArrowLeft: () => jumpSentence(-1),
      ArrowRight: () => jumpSentence(1),
      Home: restartScript,
      Escape: () => (panel ? setPanel(null) : phase === 'countdown' && cancelCountdown()),
    }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!act || (e.key === ' ' && e.target.tagName === 'BUTTON')) return;
    e.preventDefault();
    act();
  });
  useEffect(() => {
    const on = (e) => keys.current(e);
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [keys]);

  const voiceStatus = {
    loading: 'Getting ready to follow you',
    'no-face': 'The text is waiting. Show your face to the camera.',
    still: 'Waiting for you to speak',
    failed: 'Following sound. Choose a quiet place.',
    off: byPace ? 'Following sound. Choose a quiet place.' : 'Following your voice',
  }[lipState] || 'Following your voice';
  const glass = '!border-white/20 !bg-black/55 backdrop-blur-sm hover:!bg-black/80';
  const track = stream?.getVideoTracks()[0];

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black">
      <div ref={stage} className="absolute inset-0">
        <video ref={video} muted playsInline autoPlay className={`size-full ${cam.fill ? 'object-cover' : 'object-contain'} ${mirrored ? '-scale-x-100' : ''}`} />
        {/* Also runs without a script, because it drives the recording clock */}
        <PrompterCanvas tokens={tokens} look={look} frame={frame} onScrub={total ? scrub : undefined} clear={sideways ? 84 : 150} label={total ? 'Your script over the camera' : ''} className="!absolute inset-0" />
      </div>

      {/* Top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 pb-3 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] [&>*]:pointer-events-auto">
        <div className="flex min-w-0 gap-2">
          <Button icon={X} className={glass} aria-label="Leave the studio" onClick={() => navigate(script ? '/library' : '/')} />
          {!recording && phase !== 'countdown' && phase !== 'saving' && (
            <Button className={`${glass} min-w-0 !shrink`} icon={ScrollText} onClick={() => setPanel(panel === 'scripts' ? null : 'scripts')}>
              <span className="truncate">{script?.title || 'Choose a script'}</span><ChevronDown size={16} className="shrink-0" />
            </Button>
          )}
        </div>
        {recording && (
          <div className="num flex h-11 items-center gap-2.5 rounded-lg bg-black/65 px-4 text-lg font-semibold" role="timer" aria-label="Recording time">
            <span className={`size-3 rounded-full ${phase === 'paused' ? 'bg-mute' : 'animate-pulse bg-live'}`} />
            <span ref={clock}>0:00</span>
            {phase === 'paused' && <span className="text-sm font-medium text-mute">Paused</span>}
          </div>
        )}
        <div className="flex gap-2">
          {stream && (
            <div className="flex h-11 items-center gap-2 rounded-lg bg-black/55 px-3" title="Microphone level">
              {stream.getAudioTracks().length ? <Mic size={17} aria-hidden /> : <MicOff size={17} className="text-live" aria-label="No microphone" />}
              <span className="h-1.5 w-10 overflow-hidden rounded-full bg-white/25 sm:w-16"><span ref={meterBar} className="block size-full origin-left scale-x-0 bg-blue" /></span>
            </div>
          )}
          {document.fullscreenEnabled && (
            <Button icon={Maximize} className={`${glass} hidden sm:inline-flex`} aria-label="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})} />
          )}
        </div>
      </div>

      {(warning || (listening && voice === 'listening') || (byPace && usesVoice && recording)) && (
        <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center px-4">
          {warning ? <div className="max-w-md bg-black"><Notice tone="warn">{warning}</Notice></div> : <p className="rounded-full bg-black/65 px-4 py-1.5 text-sm">{usesVoice && recording ? voiceStatus : 'Listening for commands. Say “start recording”.'}</p>}
        </div>
      )}

      {phase === 'countdown' && count > 0 && (
        <div className="absolute inset-0 grid place-items-center bg-black/45">
          <div className="text-center">
            <p key={count} className="count num text-[min(38vh,50vw)] font-bold leading-none text-cue [font-stretch:125%]" role="status">{count}</p>
            <Button className={`${glass} mt-6`} onClick={cancelCountdown}>Cancel</Button>
          </div>
        </div>
      )}
      {phase === 'saving' && <div className="absolute inset-0 grid place-items-center bg-black/70 text-xl font-semibold" role="status">Saving your recording</div>}

      {!stream && !opening && cameraError && (
        <div className="absolute inset-0 grid place-items-center p-6">
          <div className="max-w-md rounded-2xl border border-line bg-panel p-6">
            <Camera size={28} className="text-cue" aria-hidden />
            <h1 className="mt-3 text-xl font-semibold">The camera is not on</h1>
            <p className="mt-2 text-mute">{cameraError}</p>
            <Button kind="primary" className="mt-5" icon={Camera} onClick={() => startCamera()}>Try the camera again</Button>
          </div>
        </div>
      )}
      {opening && !stream && <p className="absolute inset-0 grid place-items-center p-8 text-center text-mute" role="status">Starting the camera. If the browser asks, allow the camera and microphone.</p>}
      {stream && !total && phase === 'ready' && panel !== 'scripts' && (
        <div className="absolute inset-0 grid place-items-center p-6">
          <div className="max-w-sm rounded-2xl bg-black/75 p-6 text-center">
            <p className="text-lg font-semibold">{script ? 'This script is empty' : 'No script chosen'}</p>
            <p className="mt-1 text-mute">You can still record without one.</p>
            <Button kind="primary" className="mt-4" icon={ScrollText} onClick={() => (script ? navigate(`/editor/${script.id}`) : setPanel('scripts'))}>{script ? 'Write the script' : 'Choose a script'}</Button>
          </div>
        </div>
      )}

      {/* Bottom controls */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 to-transparent pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-10 short:flex short:flex-row-reverse short:items-center short:justify-center short:gap-6 short:pb-3 [&>*]:pointer-events-auto">
        {total > 0 && phase !== 'countdown' && phase !== 'saving' && (
          <div className="mx-auto mb-4 flex w-fit items-center gap-1.5 short:m-0">
            {engine.mode !== 'manual' && (
              <>
                <Button size="sm" icon={Minus} className={glass} aria-label="Slower" disabled={engine.mode === 'voice' && !byPace} onClick={() => changeSpeed(-STEP)} />
                <span className="num min-w-20 rounded-lg min-[380px]:min-w-24 bg-black/55 px-2 py-1.5 text-center text-sm font-semibold"><span ref={speedLabel}>{look.wpm}</span> wpm</span>
                <Button size="sm" icon={Plus} className={glass} aria-label="Faster" disabled={engine.mode === 'voice' && !byPace} onClick={() => changeSpeed(STEP)} />
                {recording && <Button size="sm" disabled={phase === 'paused'} icon={scrolling ? Pause : Play} className={glass} onClick={() => (scrolling ? pauseScript() : playScript(0))}><span className="max-[379px]:sr-only">{scrolling ? 'Hold text' : 'Move text'}</span></Button>}
              </>
            )}
            <Button size="sm" icon={RotateCcw} className={glass} aria-label="Restart the script" title="Restart the script" onClick={restartScript} />
          </div>
        )}
        {phase !== 'countdown' && phase !== 'saving' && (
          <div className="mx-auto grid max-w-xl grid-cols-[1fr_auto_1fr] items-center gap-2 min-[360px]:gap-4 short:m-0">
            <div className="flex justify-end gap-2">
              <Button icon={visible ? EyeOff : Eye} className={glass} aria-label={visible ? 'Hide the script' : 'Show the script'} title={visible ? 'Hide the script' : 'Show the script'} disabled={!total} onClick={() => setVisible(!visible)} />
              <Button icon={SlidersHorizontal} className={glass} aria-label="Text and speed" title="Text and speed" aria-expanded={panel === 'text'} onClick={() => setPanel(panel === 'text' ? null : 'text')} />
            </div>
            <button
              type="button" onClick={() => (recording ? stopTake() : start())} disabled={(!stream && !cameraError) || opening} aria-label={recording ? 'Stop recording' : 'Start recording'}
              className="grid size-[76px] short:size-16 place-items-center rounded-full border-4 border-white bg-black/30 transition-opacity disabled:opacity-40"
            >
              <span className={`bg-live transition-all duration-200 ${recording ? 'size-7 rounded-md' : 'size-[58px] rounded-full short:size-12'}`} />
            </button>
            <div className="flex gap-2">
              {recording ? (
                <Button icon={phase === 'paused' ? Play : Pause} className={glass} onClick={phase === 'paused' ? resumeTake : pauseTake} aria-label={phase === 'paused' ? 'Resume recording' : 'Pause recording'}>
                  <span className="hidden sm:inline">{phase === 'paused' ? 'Resume' : 'Pause'}</span>
                </Button>
              ) : (
                <>
                  <Button icon={SwitchCamera} className={glass} aria-label={dual ? 'Swap pictures' : 'Switch camera'} title={dual ? 'Swap pictures' : 'Switch camera'} disabled={!stream || opening || devices.cameras.length < 2} onClick={switchCamera} />
                  <Button icon={Camera} className={glass} aria-label="Camera settings" title="Camera settings" aria-expanded={panel === 'camera'} onClick={() => setPanel(panel === 'camera' ? null : 'camera')} />
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {panel && (
        <Sheet title={{ text: 'Text and speed', camera: 'Camera', scripts: 'Choose a script' }[panel]} onClose={() => setPanel(null)}>
          {panel === 'scripts' && <ScriptPicker current={script?.id} onPick={(s) => { setPanel(null); navigate(`/studio/${s}`, { replace: true }); }} />}
          {panel === 'text' && (
            <div className="space-y-7">
              <Timing look={look} set={setLook} words={total} locked={recording} />
              <Visibility look={look} set={setLook} />
              <TextLook look={look} set={setLook} />
              <Placement look={look} set={setLook} />
            </div>
          )}
          {panel === 'camera' && !recording && (
            <div className="space-y-4">
              <Choice label="Camera" value={dual ? 'both' : mirrored ? 'user' : 'environment'} options={[['user', 'Front'], ['environment', 'Rear']]} onChange={(facing) => changeCamera({ facing, deviceId: '' })} />
              {devices.cameras.length > 0 && (
                <Select label="Camera device" value={track?.getSettings().deviceId || ''} onChange={(deviceId) => changeCamera({ deviceId })}>
                  {dual && <option value="">Both cameras</option>}
                  {devices.cameras.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
                </Select>
              )}
              <Choice label="Resolution" value={cam.res} options={RESOLUTIONS.map((r) => [r.id, r.label])} onChange={(res) => changeCamera({ res })} />
              <Choice label="Frames per second" value={cam.fps} options={FRAME_RATES.map((f) => [f, String(f)])} onChange={(fps) => changeCamera({ fps })} />
              {track && !dual && <ActualFormat video={video} track={track} wanted={cam} />}
              {devices.mics.length > 0 && (
                <Select label="Microphone" value={cam.micId || devices.mics[0].deviceId} onChange={(micId) => changeCamera({ micId })}>
                  {devices.mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
                </Select>
              )}
              <Toggle label="Clean up sound" hint="Removes echo and background noise. Turn off for a studio microphone." checked={cam.cleanAudio} onChange={(cleanAudio) => changeCamera({ cleanAudio })} />
              <Toggle label="Fill the screen" hint="When off, you see the whole frame that will be recorded." checked={cam.fill} onChange={(fill) => updateSettings('camera', { fill })} />
              <Toggle label="Use both cameras at once" hint="Experimental. Few phones allow it in a browser. The app checks and tells you." checked={Boolean(dual)} disabled={devices.cameras.length < 2 || opening} onChange={toggleDual} />
              {nativeDual() && <Button onClick={recordNative}>Record both with the native camera</Button>}
            </div>
          )}
          {panel === 'text' && usesVoice && !byPace && <p className="mt-5 text-sm text-mute">Voice scrolling listens in {settings.voice.lang}. Change the language in Settings.</p>}
        </Sheet>
      )}
      <span className="sr-only" role="status">{phase === 'recording' ? `Recording. ${MODES.find(([m]) => m === look.mode)[1]} scrolling.` : ''}</span>
    </div>
  );
}

function ActualFormat({ video, track, wanted }) {
  const { frameRate } = track.getSettings();
  const v = video.current;
  if (!v?.videoWidth) return null;
  const short = Math.min(v.videoWidth, v.videoHeight);
  const lower = short < resolution(wanted.res).h * 0.95;
  return <p className="num text-sm text-mute">{lower ? 'This camera’s closest match is ' : 'Recording at '}{v.videoWidth} × {v.videoHeight}{frameRate ? `, ${Math.round(frameRate)} frames per second` : ''}.</p>;
}

function Sheet({ title, onClose, children }) {
  return (
    <section aria-label={title} className="sheet-in absolute inset-x-0 bottom-0 z-20 flex max-h-[58dvh] flex-col rounded-t-2xl border border-line bg-panel/95 backdrop-blur md:inset-y-3 md:left-auto md:right-3 md:max-h-none md:w-[350px] md:rounded-2xl short:inset-y-2 short:left-auto short:right-[max(0.5rem,env(safe-area-inset-right))] short:max-h-none short:w-[340px] short:rounded-2xl">
      <header className="flex items-center justify-between py-3 pl-5 pr-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Button kind="quiet" size="sm" icon={X} aria-label="Close" onClick={onClose} />
      </header>
      <div className="overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
    </section>
  );
}

function ScriptPicker({ current, onPick }) {
  const scripts = useData(listScripts);
  if (!scripts) return null;
  return (
    <>
      <ul className="space-y-1">
        {scripts.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onPick(s.id)} aria-pressed={s.id === current} className="w-full rounded-lg px-3 py-2.5 text-left hover:bg-raised aria-pressed:bg-violet">
              <span className="block truncate font-semibold">{s.title}</span>
              <span className="num text-sm opacity-75">{s.words} words</span>
            </button>
          </li>
        ))}
      </ul>
      {!scripts.length && <p className="text-mute">You have no scripts yet.</p>}
      <Button className="mt-4 w-full" to="/upload">Add a script</Button>
    </>
  );
}

function grabThumb(v) {
  try {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = Math.round((320 * v.videoHeight) / v.videoWidth);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch {
    return null;
  }
}
