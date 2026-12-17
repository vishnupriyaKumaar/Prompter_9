// Hook for a native shell (Capacitor, React Native WebView, or your own). The shell sets
// window.Prompter9Native before the app loads. The contract is described in docs/NATIVE.md.
export const nativeDual = () => {
  const bridge = globalThis.Prompter9Native;
  return typeof bridge?.recordDual === 'function' ? bridge : null;
};

/** Hands the script to the native recorder and returns the finished video. */
export async function recordDualNative({ text, look }) {
  const result = await nativeDual().recordDual({ text, look });
  if (!result?.url) return null; // the user cancelled
  const blob = await (await fetch(result.url)).blob();
  return { blob, duration: result.duration, width: result.width, height: result.height };
}
