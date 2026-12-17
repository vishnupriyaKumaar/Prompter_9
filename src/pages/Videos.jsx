import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Clapperboard, Cloud, PenLine, Trash2, Video } from 'lucide-react';
import { Button, Empty, Page, when } from '../components/ui.jsx';
import { FolderNav, MoveTo, inFolder } from '../components/Folders.jsx';
import { useApp, useData } from '../state/app.jsx';
import { deleteRecording, listRecordings, updateRecording } from '../modules/storage/repo.js';
import { formatBytes } from '../modules/storage/db.js';
import { formatTime } from '../modules/scripts/text.js';

export default function Videos() {
  const { ask, toast } = useApp();
  const recordings = useData(listRecordings);
  const [folder, setFolder] = useState(null);
  if (!recordings) return null;
  const shown = recordings.filter((r) => inFolder(r, folder));
  const rename = async (r) => {
    const name = await ask({ title: 'Rename recording', input: 'Name', value: r.name, action: 'Rename' });
    if (name) await updateRecording(r.id, { name });
  };
  const remove = async (r) => {
    if (!(await ask({ title: `Delete “${r.name}”?`, text: `The video is removed from this device${r.cloudPath ? ' and from your cloud storage' : ''}. This cannot be undone.`, action: 'Delete recording', danger: true }))) return;
    await deleteRecording(r.id);
    toast('Recording deleted');
  };
  return (
    <Page title="My videos" actions={<Button kind="record" icon={Video} to="/studio">Start recording</Button>}>
      {!recordings.length ? (
        <Empty icon={Clapperboard} title="No recordings yet" text="Record a take in the studio. It is saved here by itself, ready to trim and download.">
          <Button kind="record" icon={Video} to="/studio">Start recording</Button>
        </Empty>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-[210px_1fr] md:gap-10">
          <FolderNav kind="recordings" items={recordings} selected={folder} onSelect={setFolder} />
          {shown.length ? (
            <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((r) => (
                <li key={r.id} className="glass min-w-0 p-3">
                  <Link to={`/videos/${r.id}`} className="group block">
                    <span className="relative grid aspect-video place-items-center overflow-hidden rounded-lg bg-raised">
                      {r.thumb ? <img src={r.thumb} alt="" className="size-full object-contain" /> : <Clapperboard className="text-mute" aria-hidden />}
                      <span className="num absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-sm font-semibold">{formatTime(r.trim ? r.trim.end - r.trim.start : r.duration)}</span>
                      {r.cloudPath && <span className="absolute left-2 top-2 rounded bg-black/80 p-1.5" title="Saved to the cloud"><Cloud size={15} aria-label="Saved to the cloud" /></span>}
                    </span>
                    <span className="mt-2.5 block truncate font-semibold group-hover:text-lilac">{r.name}</span>
                    <span className="num block text-sm text-mute">{when(r.createdAt)}, {formatBytes(r.size)}</span>
                  </Link>
                  <div className="mt-2 flex items-center gap-1">
                    <MoveTo kind="recordings" value={r.folder} onMove={(f) => updateRecording(r.id, { folder: f })} className="!h-9 min-w-0 flex-1 text-sm" />
                    <Button kind="quiet" size="sm" icon={PenLine} aria-label={`Rename ${r.name}`} title="Rename" onClick={() => rename(r)} />
                    <Button kind="quiet" size="sm" icon={Trash2} aria-label={`Delete ${r.name}`} title="Delete" onClick={() => remove(r)} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-mute">This folder is empty. Move recordings here with the folder menu under each one.</p>
          )}
        </div>
      )}
    </Page>
  );
}
