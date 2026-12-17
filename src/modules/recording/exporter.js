// Turns a recording into a finished file: trims, resizes, converts to MP4 and, when asked,
// draws the script into every frame. Uses WebCodecs, with a real-time fallback without it.
import { PrompterRenderer } from '../prompter/render.js';
import { loadLookFonts } from '../prompter/look.js';
import { tokenize } from '../scripts/text.js';
import { recordingType, timelineAt } from './recorder.js';

export const QUALITIES = [
  { id: 'original', label: 'Original' },
  { id: '1080', label: '1080p', px: 1080, mbps: 8 },
  { id: '720', label: '720p', px: 720, mbps: 4.5 },
  { id: '480', label: '480p', px: 480, mbps: 2 },
];

export const canOverlay = (rec) => Boolean(rec?.timeline?.samples?.length && rec.scriptDoc);
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

export async function exportVideo({ blob, rec, overlay, quality, trim, signal, onProgress }) {
  const q = QUALITIES.find((x) => x.id === quality) || QUALITIES[0];
  const start = trim?.start || 0;
  const end = trim?.end || rec.duration;
  const trimmed = start > 0.05 || end < rec.duration - 0.05;
  const draw = overlay ? await overlayPainter(rec) : null;
  const untouched = !draw && !trimmed && !q.px;
  const job = { blob, rec, q, start, end, trimmed, draw, signal, onProgress };
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return untouched ? { blob, ext: extOf(rec) } : exportRealtime(job);
  try {
    return await exportFast(job);
  } catch (error) {
    if (signal?.aborted) throw cancelled();
    if (untouched) return { blob, ext: extOf(rec) };
    console.warn('Fast export failed; using the real-time exporter.', error);
    return exportRealtime(job);
  }
}

const cancelled = () => Object.assign(new Error('Export cancelled.'), { cancelled: true });

/** Returns draw(ctx, w, h, t), which paints the script as it stood t seconds into the recording. */
export async function overlayPainter(rec) {
  await Promise.all(rec.timeline.looks.map((l) => loadLookFonts(l.look)));
  const renderer = new PrompterRenderer(tokenize(rec.scriptDoc));
  const stage = rec.stage || { w: rec.width, h: rec.height };
  return (ctx, w, h, t) => {
    const state = timelineAt(rec.timeline, t);
    if (!state) return;
    // Match the share of the frame the text took on screen, whichever way the frame is cropped.
    const scale = Math.min(h / stage.h, (w / stage.w) * 1.35);
    renderer.draw(ctx, w, h, { ...state, look: { ...state.look, mirror: false }, scale, guide: false });
  };
}

async function exportFast({ blob, rec, q, start, end, trimmed, draw, signal, onProgress }) {
  const mb = await import('mediabunny');
  const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw new Error('No video in this recording.');
  const inW = video.displayWidth;
  const inH = video.displayHeight;
  const short = Math.min(inW, inH);
  const resize = q.px && q.px < short;
  const width = resize ? even((inW * q.px) / short) : even(inW);
  const height = resize ? even((inH * q.px) / short) : even(inH);

  const mp4 = video.codec === 'avc' || (await mb.canEncodeVideo('avc', { width, height }));
  if (mp4 && !(await mb.canEncodeAudio('aac'))) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
  }
  const sink = await openSink(mb);
  const format = mp4 ? new mb.Mp4OutputFormat({ fastStart: sink.file ? false : 'in-memory' }) : new mb.WebMOutputFormat();
  const output = new mb.Output({ format, target: sink.target });

  let canvas;
  let ctx;
  if (draw) {
    canvas = new OffscreenCanvas(width, height);
    ctx = canvas.getContext('2d', { alpha: false });
  }
  const mustEncode = Boolean(draw || resize);
  const bitrate = resize ? q.mbps * 1e6 : Math.max(4e6, Math.min(40e6, (blob.size * 8) / Math.max(1, rec.duration)));
  const conversion = await mb.Conversion.init({
    input,
    output,
    trim: trimmed ? { start, end } : { start: 0 },
    video: {
      codec: mp4 ? 'avc' : undefined,
      forceTranscode: mustEncode,
      ...(mustEncode && { width, height, fit: 'contain', bitrate }),
      ...(draw && {
        process(sample) {
          sample.draw(ctx, 0, 0, width, height);
          draw(ctx, width, height, sample.timestamp + (trimmed ? start : 0));
          return canvas;
        },
      }),
    },
    audio: { codec: mp4 ? 'aac' : 'opus', bitrate: 160000 },
    showWarnings: false,
  });
  const lost = conversion.discardedTracks.find((d) => d.track.type === 'audio' || d.track.type === 'video');
  if (!conversion.isValid || lost) throw new Error(`Cannot convert: ${lost?.reason || 'invalid'}`);
  conversion.onProgress = (p) => onProgress?.(p);
  const stop = () => conversion.cancel();
  signal?.addEventListener('abort', stop);
  try {
    if (signal?.aborted) throw cancelled();
    await conversion.execute();
  } finally {
    signal?.removeEventListener('abort', stop);
    input.dispose?.();
  }
  return { blob: await sink.finish(mp4 ? 'video/mp4' : 'video/webm'), ext: mp4 ? 'mp4' : 'webm' };
}

/** Writes to a private file where the browser allows it, so long exports do not fill memory. */
async function openSink(mb) {
  try {
    const root = await navigator.storage.getDirectory();
    const file = await root.getFileHandle('export.tmp', { create: true });
    const writable = await file.createWritable();
    return {
      file: true,
      target: new mb.StreamTarget(writable, { chunked: true }),
      finish: async (type) => new Blob([await file.getFile()], { type }),
    };
  } catch {
    const target = new mb.BufferTarget();
    return { target, finish: async (type) => new Blob([target.buffer], { type }) };
  }
}

/** Plays the recording through a canvas and re-records it. Takes as long as the video lasts. */
async function exportRealtime({ blob, q, start, end, draw, signal, onProgress }) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  Object.assign(v, { src: url, playsInline: true, preload: 'auto' });
  const audio = new AudioContext();
  let raf;
  let recorder;
  try {
    await once(v, 'loadeddata');
    if (start > 0) {
      v.currentTime = start;
      await once(v, 'seeked');
    }
    const short = Math.min(v.videoWidth, v.videoHeight);
    const k = q.px && q.px < short ? q.px / short : 1;
    const canvas = document.createElement('canvas');
    canvas.width = even(v.videoWidth * k);
    canvas.height = even(v.videoHeight * k);
    const ctx = canvas.getContext('2d', { alpha: false });
    const stream = canvas.captureStream(30);
    const out = audio.createMediaStreamDestination();
    audio.createMediaElementSource(v).connect(out);
    out.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const mimeType = recordingType();
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: (q.mbps || 8) * 1e6 });
    const parts = [];
    recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const paint = () => {
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      draw?.(ctx, canvas.width, canvas.height, v.currentTime);
    };
    await audio.resume();
    paint();
    recorder.start(1000);
    await v.play();
    await new Promise((ok, no) => {
      const step = () => {
        paint();
        onProgress?.(Math.min(1, (v.currentTime - start) / (end - start)));
        if (signal?.aborted) return no(cancelled());
        if (v.error) return no(new Error('The recording could not be played back.'));
        if (v.ended || v.currentTime >= end) return ok();
        raf = requestAnimationFrame(step);
      };
      step();
    });
    v.pause();
    const stopped = once(recorder, 'stop');
    recorder.stop();
    await stopped;
    const type = recorder.mimeType.split(';')[0];
    return { blob: new Blob(parts, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
  } finally {
    cancelAnimationFrame(raf);
    if (recorder?.state !== 'inactive') recorder?.stop();
    v.pause();
    audio.close().catch(() => {});
    URL.revokeObjectURL(url);
  }
}

const once = (target, name) =>
  new Promise((ok, no) => {
    target.addEventListener(name, ok, { once: true });
    target.addEventListener('error', () => no(new Error('The recording could not be read.')), { once: true });
  });

export const safeName = (name) => name.replace(/[\\/,:*?"<>|#%&{}$!'@+`=]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Recording';

export function saveToDevice(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export const extOf = (rec) => (rec.mime?.includes('mp4') ? 'mp4' : 'webm');
