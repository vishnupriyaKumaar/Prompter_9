// Cameras, microphones and permissions.

export const RESOLUTIONS = [
  { id: '480', label: '480p', w: 854, h: 480, mbps: 2.5 },
  { id: '720', label: '720p', w: 1280, h: 720, mbps: 5 },
  { id: '1080', label: '1080p', w: 1920, h: 1080, mbps: 9 },
  { id: '1440', label: '1440p', w: 2560, h: 1440, mbps: 16 },
  { id: '2160', label: '4K', w: 3840, h: 2160, mbps: 32 },
];
export const FRAME_RATES = [24, 25, 30, 50, 60];
export const resolution = (id) => RESOLUTIONS.find((r) => r.id === id) || RESOLUTIONS[1];

export class CameraError extends Error {
  constructor(message, kind) {
    super(message);
    this.kind = kind;
  }
}

export function cameraProblem() {
  if (!window.isSecureContext) return 'Browsers only allow the camera on a secure page. Open the app over https:// or on localhost.';
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser cannot use the camera. Try the latest Chrome, Edge, Safari or Firefox.';
  if (typeof MediaRecorder === 'undefined') return 'This browser can show the camera but cannot record. Update it, or use Chrome, Edge, Safari or Firefox.';
  return null;
}

function explain(error, what) {
  const kind = error?.name;
  const text = {
    NotAllowedError: `Access to the ${what} is blocked. Click the camera or lock icon in the address bar, choose Allow, then try again.`,
    SecurityError: `This page is not allowed to use the ${what}.`,
    NotFoundError: `No ${what} was found. Connect one, then try again.`,
    NotReadableError: `The ${what} is in use by another app. Close it, then try again.`,
    AbortError: `The ${what} stopped unexpectedly. Try again.`,
  }[kind];
  return new CameraError(text || `The ${what} could not start. ${error?.message || ''}`.trim(), kind);
}

export async function listDevices() {
  const all = (await navigator.mediaDevices?.enumerateDevices?.()) || [];
  return { cameras: all.filter((d) => d.kind === 'videoinput' && d.deviceId), mics: all.filter((d) => d.kind === 'audioinput' && d.deviceId) };
}

const videoConstraints = ({ facing, deviceId, res, fps }) => ({
  ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: facing } }),
  width: { ideal: res.w },
  height: { ideal: res.h },
  frameRate: { ideal: fps },
});

const audioConstraints = ({ micId, cleanAudio }) => ({
  ...(micId && { deviceId: { ideal: micId } }),
  echoCancellation: cleanAudio,
  noiseSuppression: cleanAudio,
  autoGainControl: cleanAudio,
});

/** Opens camera and microphone in one request, so the user answers one prompt. */
export async function openCamera(options) {
  const problem = cameraProblem();
  if (problem) throw new CameraError(problem, 'Unsupported');
  const video = videoConstraints(options);
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio: audioConstraints(options) });
  } catch (error) {
    if (error.name === 'OverconstrainedError') return openCamera({ ...options, deviceId: null });
    // One of the two may be missing or refused. Try the camera alone to say which.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video });
      stream.micError = explain(error, 'microphone');
      return stream;
    } catch (cameraError) {
      throw explain(cameraError, 'camera');
    }
  }
}

/** Opens another camera and keeps the microphone running. */
export async function openVideoOnly(options) {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(options) });
    return s.getVideoTracks()[0];
  } catch (error) {
    throw explain(error, 'camera');
  }
}

export const stopStream = (stream) => stream?.getTracks().forEach((t) => t.stop());

export function facingOf(track) {
  const mode = track?.getSettings?.().facingMode;
  if (mode) return mode;
  return /back|rear|environment/i.test(track?.label || '') ? 'environment' : 'user';
}

/** Microphone level, 0 to 1. */
export function levelMeter(stream) {
  if (!stream.getAudioTracks().length) return { read: () => 0, rms: () => 0, close() {} };
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(analyser);
  const data = new Float32Array(analyser.fftSize);
  const rms = () => {
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (const v of data) sum += v * v;
    return Math.sqrt(sum / data.length);
  };
  return {
    rms,
    read: () => Math.min(1, rms() * 5),
    close: () => ctx.close().catch(() => {}),
  };
}
