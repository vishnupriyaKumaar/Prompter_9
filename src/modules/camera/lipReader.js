// Watches the speaker's lips in the camera picture, so that other voices, music or a
// television in the room cannot move the script. Everything runs on the device.
import scriptUrl from '@mediapipe/face_mesh/face_mesh.js?url&no-inline';
import graph from '@mediapipe/face_mesh/face_mesh.binarypb?url&no-inline';
import assets from '@mediapipe/face_mesh/face_mesh_solution_packed_assets.data?url&no-inline';
import assetsLoader from '@mediapipe/face_mesh/face_mesh_solution_packed_assets_loader.js?url&no-inline';
import simdJs from '@mediapipe/face_mesh/face_mesh_solution_simd_wasm_bin.js?url&no-inline';
import simdWasm from '@mediapipe/face_mesh/face_mesh_solution_simd_wasm_bin.wasm?url&no-inline';
import plainJs from '@mediapipe/face_mesh/face_mesh_solution_wasm_bin.js?url&no-inline';
import plainWasm from '@mediapipe/face_mesh/face_mesh_solution_wasm_bin.wasm?url&no-inline';
import { LipMotion } from './lipMotion.js';

const FILES = {
  'face_mesh.binarypb': graph,
  'face_mesh_solution_packed_assets.data': assets,
  'face_mesh_solution_packed_assets_loader.js': assetsLoader,
  'face_mesh_solution_simd_wasm_bin.js': simdJs,
  'face_mesh_solution_simd_wasm_bin.wasm': simdWasm,
  'face_mesh_solution_wasm_bin.js': plainJs,
  'face_mesh_solution_wasm_bin.wasm': plainWasm,
};

let loading;
function loadMesh() {
  loading ||= (async () => {
    if (!window.FaceMesh) {
      await new Promise((ok, no) => {
        const tag = document.createElement('script');
        Object.assign(tag, { src: scriptUrl, onload: ok, onerror: () => no(new Error('Face tracking did not load.')) });
        document.head.append(tag);
      });
    }
    const mesh = new window.FaceMesh({ locateFile: (name) => FILES[name] || name });
    mesh.setOptions({ maxNumFaces: 1, refineLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    await mesh.initialize();
    return mesh;
  })().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

const GAP = 60; // ms of rest between looks, about 12 looks a second

/**
 * @param video the live camera preview
 * @returns a reader whose `state` is 'loading', 'failed', 'no-face', 'still' or 'talking'
 */
export function readLips(video) {
  const motion = new LipMotion();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  let timer;
  let stopped = false;
  let phase = 'loading';

  (async () => {
    let mesh;
    try {
      mesh = await loadMesh();
    } catch (error) {
      console.warn(error);
      phase = 'failed';
      return;
    }
    let mistakes = 0;
    const look = async () => {
      if (stopped) return;
      try {
        if (video.videoWidth) {
          // a small copy is enough to see lips, and keeps the phone cool
          const k = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
          canvas.width = Math.round(video.videoWidth * k);
          canvas.height = Math.round(video.videoHeight * k);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          mesh.onResults((r) => !stopped && motion.add(r.multiFaceLandmarks?.[0] || null, canvas.width, canvas.height, performance.now() / 1000));
          await mesh.send({ image: canvas });
          phase = 'watching';
          mistakes = 0;
        }
      } catch (error) {
        if (++mistakes > 5) {
          console.warn(error);
          phase = 'failed';
          return;
        }
      }
      timer = setTimeout(look, GAP);
    };
    look();
  })();

  return {
    get state() {
      return phase === 'watching' ? motion.stateAt(performance.now() / 1000) : phase;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
