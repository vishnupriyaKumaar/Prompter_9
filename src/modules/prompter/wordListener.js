// Hears your words from the sound the camera is already recording. A phone cannot run its own
// speech recognition while it records, so the sound goes to Deepgram, which sends back words.
// It has the same methods as SpeechListener in voice.js, so the studio can use either.

/** True when the site has a Deepgram key set up. */
export async function wordsReady() {
  try {
    const answer = await fetch('/api/listen');
    return answer.ok && (await answer.json()).ready === true;
  } catch {
    return false;
  }
}

// Sends sound out of the audio thread in pieces of about a tenth of a second, at about 16 kHz.
const WORKLET = `
registerProcessor('take-sound', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = Math.max(1, Math.round(sampleRate / 16000));
    this.out = new Int16Array(1600);
    this.n = 0; this.sum = 0; this.count = 0;
  }
  process([input]) {
    for (const v of input[0] || []) {
      this.sum += v;
      if (++this.count < this.step) continue;
      this.out[this.n++] = Math.max(-1, Math.min(1, this.sum / this.step)) * 32767;
      this.sum = 0; this.count = 0;
      if (this.n === this.out.length) {
        this.port.postMessage(this.out.buffer, [this.out.buffer]);
        this.out = new Int16Array(1600);
        this.n = 0;
      }
    }
    return true;
  }
});`;

const MAX_WAITING = 40; // pieces kept while connecting, about four seconds
const MAX_TRIES = 4;

export class WordListener {
  constructor({ stream, lang, onText, onFatal, onStatus }) {
    Object.assign(this, { stream, onText, onFatal, onStatus });
    this.lang = lang.startsWith('en') ? lang : lang.split('-')[0]; // ta-IN becomes ta
    this.waiting = [];
    this.said = [];
    this.sent = 0; // seconds of sound sent on this connection
    this.ignoreBefore = 0;
    this.tries = 0;
  }

  async start() {
    this.active = true;
    try {
      await this.#openSound();
      await this.#connect();
    } catch (error) {
      this.#retry(error);
    }
  }

  async #openSound() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    if (!this.active) return;
    this.rate = Math.round(ctx.sampleRate / Math.max(1, Math.round(ctx.sampleRate / 16000)));
    const node = new AudioWorkletNode(ctx, 'take-sound', { numberOfOutputs: 1 });
    ctx.createMediaStreamSource(new MediaStream(this.stream.getAudioTracks())).connect(node);
    node.connect(ctx.destination); // it plays nothing; some browsers only run connected nodes
    node.port.onmessage = ({ data }) => this.#send(data);
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  #send(piece) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(piece);
      this.sent += piece.byteLength / 2 / this.rate;
    } else {
      this.waiting.push(piece);
      if (this.waiting.length > MAX_WAITING) this.waiting.shift();
    }
  }

  async #connect() {
    const answer = await fetch('/api/listen', { method: 'POST' });
    if (!answer.ok) throw new Error((await answer.json().catch(() => ({}))).error || 'No access to word listening.');
    const { token } = await answer.json();
    if (!this.active) return;
    const options = new URLSearchParams({
      model: 'nova-3', language: this.lang, encoding: 'linear16', sample_rate: this.rate, channels: 1, interim_results: true, endpointing: 300,
    });
    const socket = new WebSocket(`wss://api.deepgram.com/v1/listen?${options}`, ['bearer', token]);
    this.socket = socket;
    socket.onopen = () => {
      this.sent = 0;
      this.ignoreBefore = 0;
      this.said = [];
      this.waiting.splice(0).forEach((piece) => this.#send(piece));
      this.onStatus?.('listening');
    };
    socket.onmessage = ({ data }) => this.#read(JSON.parse(data));
    socket.onclose = (e) => this.socket === socket && this.#retry(new Error(`Connection closed (${e.code}).`));
  }

  #read(message) {
    if (message.type !== 'Results') return;
    this.tries = 0;
    const text = message.channel?.alternatives?.[0]?.transcript?.trim();
    if (!text || message.start < this.ignoreBefore) return;
    this.onText?.([...this.said, text].join(' '), { isFinal: message.is_final, latest: text });
    if (message.is_final) this.said = [...this.said, text].slice(-3);
  }

  #retry(error) {
    if (!this.active) return;
    console.warn(error);
    this.onStatus?.('off');
    if (++this.tries > MAX_TRIES || !this.ctx) {
      this.stop();
      this.onFatal?.(error.message);
      return;
    }
    this.timer = setTimeout(() => this.active && this.#connect().catch((e) => this.#retry(e)), 400 * this.tries);
  }

  /** Forgets what was heard so far, after the reader moves to another place. */
  restart() {
    this.said = [];
    this.ignoreBefore = this.sent;
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ type: 'Finalize' }));
  }

  stop() {
    this.active = false;
    clearTimeout(this.timer);
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ type: 'CloseStream' }));
    this.socket?.close();
    this.ctx?.close().catch(() => {});
  }
}
