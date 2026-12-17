// Front and rear together. Most phones' browsers refuse a second camera, or silently
// freeze the first, so this opens both and checks that each one is delivering frames.
import { CameraError, stopStream } from './camera.js';

const get = (facing) =>
  navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } });

async function secondPair(cameras) {
  const open = (id) => navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: id }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  const main = await open(cameras[0].deviceId);
  try {
    return [main, await open(cameras[1].deviceId)];
  } catch (e) {
    stopStream(main);
    throw e;
  }
}

function play(stream) {
  const v = document.createElement('video');
  Object.assign(v, { srcObject: stream, muted: true, playsInline: true });
  return v.play().then(() => v);
}

const delivering = (v) =>
  new Promise((ok) => {
    const start = v.currentTime;
    setTimeout(() => ok(v.videoWidth > 0 && v.currentTime > start && !v.srcObject.getVideoTracks()[0].muted), 1200);
  });

/**
 * @returns {{stream: MediaStream, swap: () => void, close: () => void}} a canvas stream with the
 * second camera inset in a corner
 */
export async function openDual(cameras, fps = 30) {
  const unsupported = () => new CameraError('This browser cannot run two cameras at once. Use one camera here, or see docs/NATIVE.md for the native app route.', 'DualUnsupported');
  let pair = [];
  try {
    if (cameras.length < 2) throw new Error('one camera');
    try {
      const rear = await get('environment');
      pair = [rear];
      pair.push(await get('user'));
    } catch {
      pair.forEach(stopStream);
      pair = await secondPair(cameras);
    }
    const videos = await Promise.all(pair.map(play));
    if (!(await Promise.all(videos.map(delivering))).every(Boolean)) throw new Error('frozen');
    return compose(pair, videos, fps);
  } catch {
    pair.forEach(stopStream);
    throw unsupported();
  }
}

function compose(pair, videos, fps) {
  let [main, inset] = videos;
  const canvas = document.createElement('canvas');
  canvas.width = main.videoWidth;
  canvas.height = main.videoHeight;
  const ctx = canvas.getContext('2d', { alpha: false });
  let raf;
  const cover = (v, x, y, w, h) => {
    const k = Math.max(w / v.videoWidth, h / v.videoHeight);
    const sw = w / k;
    const sh = h / k;
    ctx.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, x, y, w, h);
  };
  const draw = () => {
    const { width: W, height: H } = canvas;
    cover(main, 0, 0, W, H);
    const w = Math.min(W, H) * 0.34;
    const h = w * 1.25;
    const x = W - w - W * 0.03;
    const y = H - h - H * 0.03;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, w * 0.09);
    ctx.clip();
    cover(inset, x, y, w, h);
    ctx.restore();
    raf = requestAnimationFrame(draw);
  };
  draw();
  const stream = canvas.captureStream(fps);
  return {
    stream,
    swap: () => ([main, inset] = [inset, main]),
    close: () => {
      cancelAnimationFrame(raf);
      pair.forEach(stopStream);
      stopStream(stream);
    },
  };
}
