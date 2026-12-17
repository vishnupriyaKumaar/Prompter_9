import { useState } from 'react';
import { LogOut, RefreshCw } from 'lucide-react';
import { Button, Choice, Notice, Page, Progress, Select, Toggle, when } from '../components/ui.jsx';
import { useApp, useData } from '../state/app.jsx';
import { cloudMessage, firebaseReady, resetPassword, signIn, signInGoogle, signOut, signUp } from '../modules/storage/firebase.js';
import { syncNow } from '../modules/storage/sync.js';
import { formatBytes, storageEstimate } from '../modules/storage/db.js';
import { FRAME_RATES, RESOLUTIONS } from '../modules/camera/camera.js';
import { installed, isApple } from '../modules/device.js';
import { LANGUAGES, speechSupported } from '../modules/prompter/voice.js';

const COMMANDS = ['Start recording', 'Stop recording', 'Pause script', 'Resume script', 'Speed up', 'Slow down', 'Restart script'];
const KEYS = [
  ['Space', 'Start, then hold or move the text'], ['R', 'Start or stop recording'], ['P', 'Pause or resume recording'], ['H', 'Hide or show the script'],
  ['Up and down', 'Faster or slower (in manual mode, move the text)'], ['Left and right, or a presenter clicker', 'Previous or next sentence'], ['Home', 'Restart the script'],
];

export default function Settings() {
  const { settings, updateSettings } = useApp();
  const space = useData(storageEstimate);
  const speech = speechSupported();
  return (
    <Page title="Settings">
      <div className="space-y-5">
        <Section title="Account" text="Sign in to keep scripts, documents, settings and videos in your own Firebase project and open them on other devices.">
          {firebaseReady ? <Account /> : <Notice>Cloud saving is off because Firebase is not set up. Everything works and stays in this browser. The README explains how to connect Firebase.</Notice>}
        </Section>
        <Section title="Camera" text="What the studio starts with. You can change it there too.">
          <Choice label="Camera" value={settings.camera.facing} options={[['user', 'Front'], ['environment', 'Rear']]} onChange={(facing) => updateSettings('camera', { facing, deviceId: '' })} />
          <Choice label="Resolution" value={settings.camera.res} options={RESOLUTIONS.map((r) => [r.id, r.label])} onChange={(res) => updateSettings('camera', { res })} />
          <Choice label="Frames per second" value={settings.camera.fps} options={FRAME_RATES.map((f) => [f, String(f)])} onChange={(fps) => updateSettings('camera', { fps })} />
        </Section>
        <Section title="Voice" text="Used by Voice scrolling and by spoken commands. Some browsers, such as Chrome, send the sound to their maker’s servers to recognise it. While you record on a phone with Voice scrolling, the sound goes to Deepgram if this site is set up for it.">
          {!speech && <Notice tone="warn">This browser has no speech recognition. Use Chrome, Edge or Safari for voice features. Manual and timed scrolling work everywhere.</Notice>}
          <Select label="Language you speak" value={settings.voice.lang} onChange={(lang) => updateSettings('voice', { lang })}>
            {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </Select>
          <Toggle label="Voice commands in the studio" hint={`Say ${COMMANDS.map((c) => `“${c.toLowerCase()}”`).join(', ')}. Commands are in English, so choose an English language above to use them.`} checked={settings.voice.commands} disabled={!speech} onChange={(commands) => updateSettings('voice', { commands })} />
        </Section>
        <Section title="Storage" text="Recordings are large. Download the ones you want to keep, then delete them here.">
          {space && (
            <>
              <Progress value={Math.min(1, space.used / space.limit)} label="Storage used" />
              <p className="num"><b className="text-2xl font-bold">{formatBytes(space.used)}</b> <span className="text-mute">used of 50 GB</span></p>
              {space.device < space.limit && <p className="num text-sm text-mute">This browser allows about {formatBytes(space.device)} on this device, so it will fill up before 50 GB. A device with more storage gives you the full amount.</p>}
              {isApple && !installed && <Notice tone="warn">On iPhone and iPad, add Prompter 9 to your Home Screen before you record. Safari can delete a site’s data after seven days without a visit. Tap Share, then Add to Home Screen, and use the app from there.</Notice>}
            </>
          )}
        </Section>
        <Section title="Appearance" text="The background follows your finger or mouse.">
          <Toggle label="Moving background" hint="Turn off to save battery." checked={settings.background} onChange={(v) => updateSettings('background', v)} />
        </Section>
        <Section title="Studio shortcuts" text="For a keyboard or a Bluetooth presenter.">
          <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-6 gap-y-2.5 text-sm">
            {KEYS.map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold text-lilac">{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </Section>
      </div>
    </Page>
  );
}

function Section({ title, text, children }) {
  return (
    <section className="glass grid gap-x-12 gap-y-5 p-5 sm:p-7 lg:grid-cols-[260px_1fr]">
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-1.5 text-sm text-mute">{text}</p>
      </div>
      <div className="max-w-xl space-y-5">{children}</div>
    </section>
  );
}

function Account() {
  const { user, sync, syncError, settings, updateSettings, toast } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('in');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (fn) => async (e) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(cloudMessage(err));
    }
    setBusy(false);
  };

  if (user) {
    return (
      <>
        <p>Signed in as <b className="font-semibold">{user.email || user.name}</b></p>
        {syncError ? <Notice tone="error">{syncError}</Notice> : <p className="text-sm text-mute" role="status">{sync.state === 'syncing' ? 'Syncing' : sync.at ? `Last synced ${when(sync.at).replace('Today, ', 'at ')}` : ''}</p>}
        <Toggle label="Upload new recordings by themselves" hint="Off by default, because videos use a lot of data." checked={settings.autoUpload} onChange={(v) => updateSettings('autoUpload', v)} />
        <div className="flex flex-wrap gap-2">
          <Button icon={RefreshCw} busy={sync.state === 'syncing'} onClick={() => syncNow().catch(() => {})}>Sync now</Button>
          <Button icon={LogOut} onClick={run(signOut)}>Sign out</Button>
        </div>
      </>
    );
  }
  const signingUp = mode === 'up';
  return (
    <form className="space-y-4" onSubmit={run(() => (signingUp ? signUp : signIn)(email, password))}>
      <Choice value={mode} options={[['in', 'Sign in'], ['up', 'Create account']]} onChange={setMode} />
      <label className="block text-sm">Email<input className="field mt-1.5" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="block text-sm">Password<input className="field mt-1.5" type="password" autoComplete={signingUp ? 'new-password' : 'current-password'} minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" kind="primary" busy={busy}>{signingUp ? 'Create account' : 'Sign in'}</Button>
        <Button onClick={run(signInGoogle)} disabled={busy}>Continue with Google</Button>
        {!signingUp && <Button kind="quiet" onClick={() => (email ? run(async () => { await resetPassword(email); toast('Password reset email sent'); })() : setError('Enter your email above first.'))}>Forgot password</Button>}
      </div>
    </form>
  );
}
