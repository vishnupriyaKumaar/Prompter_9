import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircleAlert, CircleCheck, FileUp, FolderUp, LoaderCircle, Save } from 'lucide-react';
import { Button, Page } from '../components/ui.jsx';
import { useApp } from '../state/app.jsx';
import { ACCEPT, filesFromDrop, filesFromInput, importFile, isSupported } from '../modules/scripts/importers.js';
import { toDoc } from '../modules/scripts/editorKit.js';
import { clearDraft, getDraft, saveDraft, saveFile, saveScript } from '../modules/storage/repo.js';
import { storageMessage } from '../modules/storage/db.js';
import { formatTime, readingSeconds, textToDoc } from '../modules/scripts/text.js';

export default function Upload() {
  const navigate = useNavigate();
  const { toast } = useApp();
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const fileInput = useRef(null);
  const folderInput = useRef(null);
  const canFolder = 'webkitdirectory' in document.createElement('input');

  const take = async (list) => {
    const files = list.filter(({ file }) => isSupported(file.name));
    const skipped = list.length - files.length;
    if (!files.length) {
      toast(list.length ? 'None of those files are PDF, DOC, DOCX or TXT.' : 'That folder is empty.', { tone: 'error' });
      return;
    }
    setBusy(true);
    const rows = files.map(({ file, path }) => ({ name: file.name, path, state: 'reading' }));
    setResults(rows);
    let last;
    let done = 0;
    for (let i = 0; i < files.length; i++) {
      const { file, path } = files[i];
      try {
        const { title, content, warning } = await importFile(file);
        const script = await saveScript({ title, doc: toDoc(content), folder: path, source: { name: file.name, size: file.size } });
        await saveFile(script.id, file);
        rows[i] = { ...rows[i], state: 'done', id: script.id, words: script.words, warning };
        if (warning && files.length === 1) toast(warning, { tone: 'error' });
        last = script;
        done++;
      } catch (e) {
        rows[i] = { ...rows[i], state: 'failed', error: storageMessage(e) };
      }
      setResults([...rows]);
    }
    setBusy(false);
    if (skipped) toast(`${skipped} ${skipped === 1 ? 'file was' : 'files were'} skipped: not PDF, DOC, DOCX or TXT.`);
    if (files.length === 1 && done) navigate(`/editor/${last.id}`);
  };

  const drop = async (e) => {
    e.preventDefault();
    setOver(false);
    if (!busy) take(await filesFromDrop(e.dataTransfer));
  };
  const picked = (e) => {
    const list = filesFromInput(e.target.files);
    e.target.value = '';
    if (list.length) take(list);
  };

  return (
    <Page title="Add a script" intro="Upload documents, bring in a whole folder, or write it here.">
      <div className="grid items-start gap-8 lg:grid-cols-[5fr_6fr]">
        <section>
          <div
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
            className={`rounded-2xl border-2 border-dashed p-6 transition-colors sm:p-8 ${over ? 'border-cue bg-cue/10' : 'border-violet bg-[#170e33]/90'}`}
          >
            <FileUp size={34} className="text-cue" aria-hidden />
            <h2 className="mt-4 text-xl font-semibold">Drop files or a folder here</h2>
            <p className="mt-1.5 text-mute">PDF, DOC, DOCX or TXT. Folders keep their structure in your library.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button kind="primary" icon={FileUp} busy={busy} onClick={() => fileInput.current.click()}>Choose files</Button>
              {canFolder && <Button icon={FolderUp} disabled={busy} onClick={() => folderInput.current.click()}>Choose a folder</Button>}
            </div>
            <input ref={fileInput} type="file" multiple accept={ACCEPT} hidden onChange={picked} data-testid="files" />
            <input ref={folderInput} type="file" webkitdirectory="" hidden onChange={picked} data-testid="folder" />
          </div>
          {results.length > 0 && (
            <ul className="mt-5 divide-y divide-line/70" aria-label="Upload results">
              {results.map((r, i) => (
                <li key={i} className="flex items-start gap-3 py-3">
                  {r.state === 'reading' ? <LoaderCircle size={19} className="mt-0.5 shrink-0 animate-spin text-mute" /> : r.state === 'done' && !r.warning ? <CircleCheck size={19} className="mt-0.5 shrink-0 text-blue" /> : <CircleAlert size={19} className={`mt-0.5 shrink-0 ${r.warning ? 'text-cue' : 'text-live'}`} />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{r.name}</p>
                    <p className="text-sm text-mute">{r.error || r.warning || [r.path, r.words !== undefined && `${r.words} words`].filter(Boolean).join(', ') || 'Reading'}</p>
                  </div>
                  {r.id && <Button size="sm" to={`/editor/${r.id}`}>Open</Button>}
                </li>
              ))}
            </ul>
          )}
          {results.length > 1 && !busy && <p className="mt-3 text-sm"><Link className="text-blue underline" to="/library">See them in the library</Link></p>}
        </section>
        <QuickText />
      </div>
    </Page>
  );
}

function QuickText() {
  const navigate = useNavigate();
  const { toast, defaultLook } = useApp();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(null);
  const loaded = useRef(false);
  useEffect(() => {
    getDraft('quick').then((d) => {
      if (d) {
        setTitle(d.title);
        setText(d.text);
        setSaved('Draft restored');
      }
      loaded.current = true;
    });
  }, []);
  useEffect(() => {
    if (!loaded.current || (!text && !title)) return undefined;
    const t = setTimeout(() => saveDraft({ id: 'quick', title, text }).then(() => setSaved('Draft saved'), (e) => setSaved(storageMessage(e))), 600);
    return () => clearTimeout(t);
  }, [title, text]);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const save = async () => {
    try {
      const s = await saveScript({ title: title || text.trim().split(/\s+/).slice(0, 6).join(' '), doc: textToDoc(text.trim()) });
      await clearDraft('quick');
      navigate(`/editor/${s.id}`);
    } catch (e) {
      toast(storageMessage(e), { tone: 'error' });
    }
  };
  return (
    <section className="glass p-5 sm:p-7">
      <h2 className="text-xl font-semibold">Type or paste</h2>
      <label className="mt-4 block text-sm">
        Title
        <input className="field mt-1.5" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Evening bulletin" />
      </label>
      <label className="mt-4 block text-sm">
        Script
        <textarea className="field mt-1.5 h-72 resize-y py-3 text-lg leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste or type your script. Leave a blank line between paragraphs." />
      </label>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="num text-sm text-mute">{words} words, about {formatTime(readingSeconds(words, defaultLook.wpm))}{saved ? `. ${saved}.` : ''}</p>
        <Button kind="primary" icon={Save} disabled={!words} onClick={save}>Save script</Button>
      </div>
    </section>
  );
}
