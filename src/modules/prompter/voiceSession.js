// Voice scrolling for the Motion preview, where no camera holds the microphone, so speech
// recognition can hear you on phones too. The text moves only for words that are in the script.
import { SpeechListener, VoiceFollower, speechSupported } from './voice.js';

const PATIENCE = 9000; // ms without a single word before saying so

/** Call this directly from a tap: iPhone starts speech recognition only from a tap. */
export function listenAlong({ engine, words, wpm, lang, onError, onNotice }) {
  const follower = new VoiceFollower(words, wpm);
  follower.seek(engine.pos);
  engine.follower = follower;
  let timer;
  const listener = new SpeechListener({
    lang,
    onText: (text) => {
      clearTimeout(timer);
      if (engine.playing) follower.feed(text, performance.now() / 1000);
    },
    onFatal: onError,
  });
  const session = {
    /** Call after the reader drags the text. */
    moved: () => listener.restart(),
    stop() {
      clearTimeout(timer);
      listener.stop();
      engine.follower = null;
    },
  };
  if (speechSupported()) {
    listener.start();
    timer = setTimeout(() => onNotice('No words heard yet. Speak closer to the phone, and check the language in Settings.'), PATIENCE);
  } else {
    // after this call returns, so the caller can store the session first
    timer = setTimeout(() => onError('This browser cannot recognise words here. Voice still works while you record in the studio.'), 0);
  }
  return session;
}
