import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Download, FilePlus2, Gauge, ScrollText, Search, Trash2, Video } from 'lucide-react';
import { Button, Empty, Page, when } from '../components/ui.jsx';
import { FolderNav, MoveTo, inFolder } from '../components/Folders.jsx';
import { useApp, useData } from '../state/app.jsx';
import { deleteScript, getFile, listScripts, saveScript } from '../modules/storage/repo.js';
import { saveToDevice } from '../modules/recording/exporter.js';
import { docToText, formatTime, readingSeconds } from '../modules/scripts/text.js';

export default function Library() {
  const { defaultLook, ask, toast } = useApp();
  const scripts = useData(listScripts);
  const [folder, setFolder] = useState(null);
  const [query, setQuery] = useState('');
  if (!scripts) return null;
  const q = query.trim().toLowerCase();
  const shown = scripts.filter((s) => inFolder(s, folder) && (!q || s.title.toLowerCase().includes(q) || docToText(s.doc).toLowerCase().includes(q)));

  const remove = async (s) => {
    if (!(await ask({ title: `Delete “${s.title}”?`, text: 'The script and its original file are deleted. Recordings made with it are kept.', action: 'Delete script', danger: true }))) return;
    await deleteScript(s.id);
    toast('Script deleted');
  };
  const duplicate = async (s) => {
    await saveScript({ title: `${s.title} (copy)`, doc: s.doc, look: s.look, folder: s.folder });
    toast('Script copied');
  };
  const original = async (s) => {
    const f = await getFile(s.id);
    if (f) saveToDevice(f.blob, f.name);
    else toast('The original file is on the device you uploaded it from.', { tone: 'error' });
  };

  return (
    <Page title="Script library" actions={<Button kind="primary" icon={FilePlus2} to="/upload">Create new script</Button>}>
      {!scripts.length ? (
        <Empty icon={ScrollText} title="No scripts yet" text="Upload a document or paste your text. Each script keeps its own speed and text settings.">
          <Button kind="primary" icon={FilePlus2} to="/upload">Create new script</Button>
        </Empty>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-[210px_1fr] md:gap-10">
          <FolderNav kind="scripts" items={scripts} selected={folder} onSelect={setFolder} />
          <div className="glass min-w-0 p-4 sm:p-6">
            <div className="relative">
              <Search size={18} className="pointer-events-none absolute left-3 top-3 text-mute" aria-hidden />
              <input type="search" aria-label="Search scripts" placeholder="Search titles and text" className="field pl-10" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {shown.length ? (
              <ul className="mt-3 divide-y divide-line/70">
                {shown.map((s) => (
                  <li key={s.id} className="grid gap-x-5 gap-y-3 py-4 lg:grid-cols-[1fr_auto] lg:items-center">
                    <Link to={`/editor/${s.id}`} className="group min-w-0">
                      <span className="block truncate text-lg font-semibold group-hover:text-lilac">{s.title}</span>
                      <span className="line-clamp-1 text-mute">{docToText(s.doc).replace(/\s+/g, ' ').slice(0, 160) || 'Empty script'}</span>
                      <span className="num mt-1 block text-sm text-mute">{s.words} words, {formatTime(readingSeconds(s.words, s.look?.wpm || defaultLook.wpm))}. {when(s.updatedAt)}{s.folder && folder === null ? `. In ${s.folder}` : ''}</span>
                    </Link>
                    <div className="flex flex-wrap items-center gap-1">
                      <MoveTo kind="scripts" value={s.folder} onMove={(f) => saveScript({ id: s.id, folder: f })} className="!h-9 !w-32 text-sm" />
                      <Button kind="quiet" size="sm" icon={Gauge} to={`/motion/${s.id}`} aria-label="Motion settings" title="Motion settings" />
                      <Button kind="quiet" size="sm" icon={Copy} aria-label="Duplicate" title="Duplicate" onClick={() => duplicate(s)} />
                      {s.source && <Button kind="quiet" size="sm" icon={Download} aria-label="Download original file" title="Download original file" onClick={() => original(s)} />}
                      <Button kind="quiet" size="sm" icon={Trash2} aria-label="Delete" title="Delete" onClick={() => remove(s)} />
                      <Button kind="record" size="sm" icon={Video} to={`/studio/${s.id}`}>Record</Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-10 text-mute">{q ? `Nothing matches “${query}”${folder ? ' in this folder' : ''}.` : 'This folder is empty. Move scripts here with the folder menu beside each one.'}</p>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}
