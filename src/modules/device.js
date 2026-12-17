// What kind of device this is, for the few places where iPhone needs different handling.
export const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** Phones and tablets let only one thing use the microphone at a time. */
export const oneMic = isApple || /Android/i.test(navigator.userAgent);
export const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/** True where a video can go to the share sheet, which is how it reaches Photos on iPhone. */
export function canShareVideo(file) {
  return matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [file] }));
}
