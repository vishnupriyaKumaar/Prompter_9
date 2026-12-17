import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CloudUpload, Download, Share, FileX, Pause, PenLine, Play, Trash2, Video, X } from 'lucide-react';
import { Button, Choice, Empty, Notice, Page, Progress, when } from '../components/ui.jsx';
import { MoveTo } from '../components/Folders.jsx';
import { useApp, useData } from '../state/app.jsx';
import { deleteRecording, getRecording, getVideo, updateRecording } from '../modules/storage/repo.js';
import { formatBytes, storageMessage } from '../modules/storage/db.js';
import { cloudMessage, firebaseReady } from '../modules/storage/firebase.js';
import { cloudVideoUrl, downloadVideo, uploadVideo } from '../modules/storage/sync.js';
import { QUALITIES, canOverlay, exportVideo, overlayPainter, safeName, saveToDevice } from '../modules/recording/exporter.js';
import { canShareVideo } from '../modules/device.js';
import { clamp, formatTime } from '../modules/scripts/text.js';

export default function Preview() {
  const { id } = useParams();
  const { user, settings, ask, toast } = useApp();
  const navigate = useNavigate();
  const rec = useData(() => getRecording(id), [id]);
  const [source, setSource] = useState(null); // { url, blob? }
  const [version, setVersion] = useState('clean');
  const [quality, setQuality] = useState('original');
  const [job, setJob] = useState(null); // { progress, abort }
  const [upload, setUpload] = useState(null);
  const [ready, setReady] = useState(null); // a finished file waiting for the share sheet
  useEffect(() => setReady(null), [version, quality, rec?.trim?.start, rec?.trim?.end, rec?.name]);

  useEffect(() => {
    if (rec?.status !== 'ready') return undefined;
    let url;
    let live = true;
    (async () => {
      const blob = await getVideo(id);
      if (!live) return;
      if (blob) setSource({ blob, url: (url = URL.createObjectURL(blob)) });
      else if (rec.cloudPath) setSource({ url: await cloudVideoUrl(rec.cloudPath) });
      else setSource({ missing: true });
    })().catch((e) => live && setSource({ missing: true, error: cloudMessage(e) }));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, rec?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = () => {
    const task = uploadVideo(user.uid, rec, source.blob, (p) => setUpload((u) => u && { ...u, progress: p }));
    setUpload({ progress: 0, cancel: task.cancel });
    task.promise
      .then((cloudPath) => updateRecording(id, { cloudPath }))
      .then(() => toast('Saved to the cloud'))
      .catch((e) => toast(cloudMessage(e), { tone: 'error' }))
      .finally(() => setUpload(null));
  };
  const autoSent = useRef(false);
  useEffect(() => {
    const fresh = rec && Date.now() - rec.createdAt < rec.duration * 1000 + 120000;
    if (!user || !settings.autoUpload || !source?.blob || !fresh || rec.cloudPath || autoSent.current) return;
    autoSent.current = true;
    send();
  }, [user, source, rec]); // eslint-disable-line react-hooks/exhaustive-deps

  if (rec === undefined) return null;
  if (!rec || rec.status !== 'ready') {
    return <Page title="Recording"><Empty icon={FileX} title="This recording is gone" text="It was deleted, or it belongs to another account."><Button to="/videos">Open My videos</Button></Empty></Page>;
  }
  const trim = rec.trim || { start: 0, end: rec.duration };

  const save = async () => {
    const abort = new AbortController();
    setJob({ progress: 0, abort });
    try {
      const blob = source.blob || (await downloadVideo(rec));
      const out = await exportVideo({ blob, rec, overlay: version === 'overlay', quality, trim, signal: abort.signal, onProgress: (p) => setJob((j) => j && { ...j, progress: p }) });
      const name = `${safeName(rec.name)}${version === 'overlay' ? ' with script' : ''}.${out.ext}`;
      const file = new File([out.blob], name, { type: out.blob.type });
      if (canShareVideo(file)) {
        // The share sheet opens only from a fresh tap, so offer it as the next button.
        setReady(file);
        setJob(null);
        return;
      }
      saveToDevice(out.blob, name);
      toast(out.ext === 'mp4' ? 'Downloaded as MP4' : 'Downloaded as WebM. This browser cannot make MP4 files.');
    } catch (e) {
      toast(e.cancelled ? 'Download cancelled' : `The video could not be made. ${storageMessage(e)}`, { tone: e.cancelled ? 'info' : 'error' });
    }
    setJob(null);
  };
  const share = async () => {
    try {
      await navigator.share({ files: [ready] });
    } catch (e) {
      if (e.name !== 'AbortError') saveToDevice(ready, ready.name);
    }
  };
  const rename = async () => {
    const name = await ask({ title: 'Rename recording', input: 'Name', value: rec.name, action: 'Rename' });
    if (name) await updateRecording(id, { name });
  };
  const remove = async () => {
    if (!(await ask({ title: 'Delete this recording?', text: `The video is removed from this device${rec.cloudPath ? ' and from your cloud storage' : ''}. This cannot be undone.`, action: 'Delete recording', danger: true }))) return;
    await deleteRecording(id);
    navigate('/videos', { replace: true });
    toast('Recording deleted');
  };
  const short = Math.min(rec.width, rec.height);
  const overlayReady = canOverlay(rec);

  return (
    <Page
      wide title={rec.name}
      actions={
        <>
          <Button icon={PenLine} onClick={rename}>Rename</Button>
          <Button icon={Video} to={rec.scriptId ? `/studio/${rec.scriptId}` : '/studio'}>Re-record</Button>
          <Button icon={Trash2} onClick={remove}>Delete</Button>
        </>
      }
    >
      {source?.missing ? (
        <Notice tone="error">{source.error || 'This video is on the device that recorded it. Save it to the cloud from there to open it here.'}</Notice>
      ) : (
        <div className="grid items-start gap-7 lg:grid-cols-[1fr_330px]">
          <Player rec={rec} url={source?.url} trim={trim} overlay={version === 'overlay'} onTrim={(t) => updateRecording(id, { trim: t })} />
          <aside className="glass space-y-5 p-5">
            <h2 className="text-lg font-semibold">Download</h2>
            <div>
              <Choice label="Version" value={version} options={[['clean', 'Clean'], ['overlay', 'With script']]} onChange={setVersion} disabled={Boolean(job) || !overlayReady} />
              <p className="mt-2 text-sm text-mute">
                {!overlayReady ? 'Camera and sound only. No script was on screen in this take.' : version === 'clean' ? 'Camera and sound only. The script is not in the video.' : 'The script is drawn into every frame for good. The player shows how it will look.'}
              </p>
            </div>
            <Choice label="Quality" value={quality} options={QUALITIES.filter((q) => !q.px || q.px < short).map((q) => [q.id, q.label])} onChange={setQuality} disabled={Boolean(job)} />
            {job ? (
              <div className="space-y-3">
                <Progress value={job.progress} label="Making the video" />
                <div className="flex items-center justify-between">
                  <p className="num text-sm" role="status">Making the video, {Math.round(job.progress * 100)}%</p>
                  <Button size="sm" icon={X} onClick={() => job.abort.abort()}>Cancel</Button>
                </div>
              </div>
            ) : ready ? (
              <div className="space-y-2">
                <Button kind="record" size="lg" icon={Share} className="w-full" onClick={share}>Save to Photos</Button>
                <Button icon={Download} className="w-full" onClick={() => saveToDevice(ready, ready.name)}>Save to Files</Button>
                <p className="text-sm text-mute" role="status">Your video is ready. For Photos, choose Save Video in the next menu.</p>
              </div>
            ) : (
              <Button kind="record" size="lg" icon={Download} className="w-full" disabled={!source} onClick={save}>Download video</Button>
            )}
            <div className="space-y-4 border-t border-line pt-5">
              <div>
                <p className="mb-1.5 text-sm">Folder</p>
                <MoveTo kind="recordings" value={rec.folder} onMove={(folder) => updateRecording(id, { folder })} />
              </div>
              {upload ? (
                <div className="space-y-3">
                  <Progress value={upload.progress} label="Uploading" />
                  <div className="flex items-center justify-between">
                    <p className="num text-sm" role="status">Uploading, {Math.round(upload.progress * 100)}%</p>
                    <Button size="sm" icon={X} onClick={upload.cancel}>Cancel</Button>
                  </div>
                </div>
              ) : rec.cloudPath ? (
                <p className="text-sm text-mute">Saved to your cloud storage.</p>
              ) : user ? (
                <Button icon={CloudUpload} className="w-full" disabled={!source?.blob} onClick={send}>Save to the cloud</Button>
              ) : (
                <p className="text-sm text-mute">{firebaseReady ? 'Sign in under Settings to save videos to the cloud.' : 'This video is stored in this browser only. Download it to keep a copy.'}</p>
              )}
              <p className="num text-sm text-mute">{when(rec.createdAt)}. {rec.width} × {rec.height}, {formatBytes(rec.size)}.</p>
            </div>
          </aside>
        </div>
      )}
    </Page>
  );
}

function Player({ rec, url, trim, overlay, onTrim }) {
  const video = useRef(null);
  const canvas = useRef(null);
  const head = useRef(null);
  const time = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [draft, setDraft] = useState(null);
  const range = draft || trim;
  const at = useRef(range);
  at.current = range;
  const length = rec.duration;
  const pct = (t) => `${(clamp(t, 0, length) / length) * 100}%`;

  // Playback head, the end of the trimmed range, and the script overlay
  useEffect(() => {
    let raf;
    let paint = null;
    let on = true;
    if (overlay) overlayPainter(rec).then((p) => on && (paint = p));
    const step = () => {
      const v = video.current;
      const c = canvas.current;
      if (v) {
        if (!v.paused && v.currentTime >= at.current.end - 0.03) {
          v.pause();
          v.currentTime = at.current.start;
        }
        if (head.current) head.current.style.left = pct(v.currentTime);
        if (time.current) time.current.textContent = formatTime(Math.max(0, v.currentTime - at.current.start));
        if (c && v.videoWidth) {
          if (c.width !== v.videoWidth) c.width = v.videoWidth;
          if (c.height !== v.videoHeight) c.height = v.videoHeight;
          const ctx = c.getContext('2d');
          ctx.clearRect(0, 0, c.width, c.height);
          paint?.(ctx, c.width, c.height, v.currentTime);
        }
      }
      raf = requestAnimationFrame(step);
    };
    step();
    return () => {
      on = false;
      cancelAnimationFrame(raf);
    };
  }, [overlay, rec.id, length]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    const v = video.current;
    if (!v.paused) return v.pause();
    if (v.currentTime < range.start - 0.05 || v.currentTime >= range.end - 0.05) v.currentTime = range.start;
    return v.play().catch(() => {});
  };
  const seek = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    video.current.currentTime = clamp(((e.clientX - r.left) / r.width) * length, range.start, range.end);
  };
  const change = (patch) => {
    const t = { ...range, ...patch };
    const gap = Math.min(0.5, length / 2);
    if (patch.start !== undefined) t.start = clamp(t.start, 0, t.end - gap);
    if (patch.end !== undefined) t.end = clamp(t.end, t.start + gap, length);
    setDraft(t);
    video.current.pause();
    video.current.currentTime = patch.start !== undefined ? t.start : t.end;
  };
  const commit = () => {
    if (!draft) return;
    const whole = draft.start < 0.05 && draft.end > length - 0.05;
    onTrim(whole ? null : draft); // the draft stays in charge, so quick repeated nudges are never lost
  };
  const trimmed = Boolean(rec.trim);

  return (
    <div className="glass min-w-0 p-3 sm:p-5">
      <div className="relative grid place-items-center overflow-hidden rounded-2xl bg-panel">
        <div className="relative max-w-full" style={{ aspectRatio: `${rec.width} / ${rec.height}`, width: `min(100%, calc(64vh * ${rec.width / rec.height}))` }}>
          {url && (
            <video
              ref={video} src={url} playsInline preload="auto" className="size-full" onClick={toggle}
              onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedData={(e) => { if (e.currentTarget.currentTime < range.start) e.currentTarget.currentTime = range.start; }}
            />
          )}
          {overlay && <canvas ref={canvas} className="pointer-events-none absolute inset-0 size-full" />}
        </div>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <Button kind="primary" icon={playing ? Pause : Play} onClick={toggle} disabled={!url}>{playing ? 'Pause' : 'Play'}</Button>
        <p className="num text-mute"><span ref={time} className="text-ink">0:00</span> of {formatTime(range.end - range.start)}</p>
        {trimmed && <Button size="sm" kind="quiet" className="ml-auto" onClick={() => { setDraft({ start: 0, end: length }); onTrim(null); }}>Undo trim</Button>}
      </div>
      <div className="relative mt-4 h-12 select-none px-2">
        <div className="relative h-full overflow-hidden rounded-lg bg-raised" onPointerDown={seek}>
          <div className="absolute inset-y-0 border-y-4 border-cue bg-violet/45" style={{ left: pct(range.start), right: `calc(100% - ${pct(range.end)})` }} />
          <div ref={head} className="absolute inset-y-0 w-0.5 bg-white" />
        </div>
        {[['start', 'Trim the beginning'], ['end', 'Trim the end']].map(([edge, label]) => (
          <input
            key={edge} type="range" className="trim" aria-label={label} aria-valuetext={formatTime(range[edge])} min={0} max={length} step={0.05} value={range[edge]}
            onChange={(e) => change({ [edge]: Number(e.target.value) })} onPointerUp={commit} onKeyUp={commit} onBlur={commit}
          />
        ))}
      </div>
      <p className="mt-2 text-sm text-mute">Drag the yellow handles to trim the beginning and end. The original is kept, so you can undo it.</p>
    </div>
  );
}
