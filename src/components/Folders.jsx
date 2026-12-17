import { Folder, FolderPlus, Trash2 } from 'lucide-react';
import { Button } from './ui.jsx';
import { useApp, useData } from '../state/app.jsx';
import { addFolder, listFolders, removeFolder } from '../modules/storage/repo.js';

export const inFolder = (item, folder) => folder === null || (item.folder || '') === folder || (folder !== '' && (item.folder || '').startsWith(`${folder}/`));

/** Folder list at the side on wide screens, a menu on small ones. `null` selects everything. */
export function FolderNav({ kind, items, selected, onSelect }) {
  const { ask, toast } = useApp();
  const folders = useData(() => listFolders(kind), [kind]) || [];
  const count = (f) => items.filter((i) => inFolder(i, f)).length;

  const create = async () => {
    const name = await ask({ title: 'New folder', input: selected ? `Name, inside “${selected}”` : 'Name', action: 'Create folder' });
    if (!name) return;
    const path = await addFolder(kind, selected ? `${selected}/${name}` : name);
    if (path) onSelect(path);
  };
  const remove = async () => {
    const ok = await ask({ title: `Delete the folder “${selected.split('/').pop()}”?`, text: 'Everything inside is kept and moves up one level.', action: 'Delete folder', danger: true });
    if (!ok) return;
    await removeFolder(kind, selected);
    onSelect(null);
    toast('Folder deleted');
  };
  const row = (key, label, depth = 0, icon = true) => (
    <button
      key={key ?? 'all'} type="button" aria-pressed={selected === key} onClick={() => onSelect(key)} style={{ paddingLeft: 12 + depth * 16 }}
      className={`flex min-h-10 w-full items-center gap-2 rounded-lg pr-3 text-left text-sm font-medium transition-colors ${selected === key ? 'bg-raised text-ink' : 'text-mute hover:text-ink'}`}
    >
      {icon && <Folder size={17} className="shrink-0 text-lilac" aria-hidden />}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="num">{count(key)}</span>
    </button>
  );

  return (
    <div className="glass p-3">
      <div className="hidden space-y-0.5 md:block">
        {row(null, 'Everything', 0, false)}
        {folders.map((f) => row(f, f.split('/').pop(), f.split('/').length - 1))}
      </div>
      <select aria-label="Folder" className="field md:hidden" value={selected ?? '*'} onChange={(e) => onSelect(e.target.value === '*' ? null : e.target.value)}>
        <option value="*">Everything ({items.length})</option>
        {folders.map((f) => <option key={f} value={f}>{f} ({count(f)})</option>)}
      </select>
      <div className="mt-2 flex gap-1">
        <Button kind="quiet" size="sm" icon={FolderPlus} onClick={create}>New folder</Button>
        {selected && <Button kind="quiet" size="sm" icon={Trash2} aria-label="Delete this folder" onClick={remove} />}
      </div>
    </div>
  );
}

export function MoveTo({ kind, value, onMove, className = '' }) {
  const { ask } = useApp();
  const folders = useData(() => listFolders(kind), [kind]) || [];
  const change = async (e) => {
    let path = e.target.value;
    if (path === '+') {
      const name = await ask({ title: 'New folder', input: 'Name', action: 'Create and move' });
      if (!name) return;
      path = await addFolder(kind, name);
    }
    onMove(path);
  };
  return (
    <select aria-label="Move to folder" className={`field ${className}`} value={value || ''} onChange={change}>
      <option value="">No folder</option>
      {folders.map((f) => <option key={f} value={f}>{f}</option>)}
      <option value="+">New folder…</option>
    </select>
  );
}
