import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { Bold, FileX, Gauge, Highlighter, Redo2, Save, Undo2, Video } from 'lucide-react';
import { Button, Empty, Notice, Page } from '../components/ui.jsx';
import { TextLook } from '../components/LookPanel.jsx';
import { useApp } from '../state/app.jsx';
import { extensions } from '../modules/scripts/editorKit.js';
import { clearDraft, getDraft, getScript, saveDraft, saveScript } from '../modules/storage/repo.js';
import { storageMessage } from '../modules/storage/db.js';
import { fontCss } from '../modules/prompter/look.js';
import { emptyDoc, formatTime, readingSeconds, tokenize } from '../modules/scripts/text.js';

export default function EditorPage() {
  const { id } = useParams();
  const [start, setStart] = useState(null);
  useEffect(() => {
    let live = true;
    setStart(null);
    Promise.all([id === 'new' ? null : getScript(id), getDraft(id)]).then(([script, draft]) => live && setStart({ script, draft }));
    return () => {
      live = false;
    };
  }, [id]);
  if (!start) return null;
  if (id !== 'new' && !start.script) {
    return <Page title="Script editor"><Empty icon={FileX} title="This script is gone" text="It was deleted, or it belongs to another account."><Button to="/library">Open the library</Button></Empty></Page>;
  }
  return <Workspace key={id} id={id} {...start} />;
}

/** Selects the sentence around the cursor, so one tap highlights all of it. */
function sentenceRange(state) {
  const { $from, empty, from, to } = state.selection;
  if (!empty) return { from, to };
  const text = $from.parent.textBetween(0, $from.parent.content.size, ' ', ' ');
  const at = $from.parentOffset;
  const isEnd = (i) => /[.!?।…]/.test(text[i]) && (i + 1 >= text.length || /[\s"”’)]/.test(text[i + 1]));
  let a = at;
  while (a > 0 && !isEnd(a - 1)) a--;
  while (a < at && /\s/.test(text[a])) a++;
  let b = at;
  while (b < text.length && !isEnd(b)) b++;
  return { from: $from.start() + a, to: $from.start() + Math.min(text.length, b + 1) };
}

function Workspace({ id, script, draft }) {
  const navigate = useNavigate();
  const { defaultLook, toast } = useApp();
  const restored = Boolean(draft);
  const begin = draft || script || { title: '', doc: emptyDoc(), look: {} };
  const [title, setTitle] = useState(begin.title);
  const [own, setOwn] = useState(begin.look || {});
  const [notice, setNotice] = useState(restored);
  const [dirty, setDirty] = useState(restored);
  const [draftState, setDraftState] = useState('');
  const [version, setVersion] = useState(0);
  const look = { ...defaultLook, ...own };
  const touch = useCallback(() => {
    setDirty(true);
    setVersion((v) => v + 1);
  }, []);

  const editor = useEditor({ extensions, content: begin.doc, onUpdate: touch, editorProps: { attributes: { 'aria-label': 'Script text', spellcheck: 'true' } } });
  const marks = useEditorState({ editor, selector: ({ editor: e }) => ({ bold: e?.isActive('bold'), highlight: e?.isActive('highlight'), undo: e?.can().undo(), redo: e?.can().redo() }) });
  const words = useMemo(() => (editor ? tokenize(editor.getJSON()).words.length : 0), [editor, version]);

  const latest = useRef();
  latest.current = { id, title, look: own, dirty, doc: () => editor?.getJSON() };
  useEffect(() => {
    if (!version) return undefined;
    setDraftState('');
    const t = setTimeout(() => {
      const l = latest.current;
      saveDraft({ id, title: l.title, look: l.look, doc: l.doc() }).then(() => setDraftState('Draft saved'), (e) => setDraftState(storageMessage(e)));
    }, 600);
    return () => clearTimeout(t);
  }, [version, id]);

  const save = async () => {
    const saved = await saveScript({ ...(id !== 'new' && { id }), title, look: own, doc: editor.getJSON() });
    await clearDraft(id);
    setTitle(saved.title);
    setDirty(false);
    setNotice(false);
    setDraftState('');
    return saved;
  };
  const guarded = (after) => async () => {
    try {
      after(dirty || id === 'new' ? await save() : script);
    } catch (e) {
      toast(storageMessage(e), { tone: 'error' });
    }
  };
  const onSave = guarded((s) => {
    toast('Script saved');
    if (id === 'new') navigate(`/editor/${s.id}`, { replace: true });
  });
  const discard = async () => {
    await clearDraft(id);
    editor.commands.setContent(script?.doc || emptyDoc(), { emitUpdate: false });
    setTitle(script?.title || '');
    setOwn(script?.look || {});
    setVersion(0);
    setDirty(false);
    setNotice(false);
  };
  const saveRef = useRef();
  saveRef.current = onSave;
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const tool = (on) => (on ? '!border-violet !bg-violet !text-white' : '');
  return (
    <Page
      wide title="Script editor"
      actions={
        <>
          <Button icon={Save} kind="primary" onClick={onSave} disabled={!dirty && id !== 'new'}>{dirty || id === 'new' ? 'Save script' : 'Saved'}</Button>
          <Button icon={Gauge} onClick={guarded((s) => navigate(`/motion/${s.id}`))}>Motion settings</Button>
          <Button icon={Video} kind="record" disabled={!words} onClick={guarded((s) => navigate(`/studio/${s.id}`))}>Record</Button>
        </>
      }
    >
      {notice && (
        <div className="mb-5">
          <Notice action={script && <Button size="sm" onClick={discard}>Go back to the saved version</Button>}>Your unsaved changes from last time are back. Save the script to keep them.</Notice>
        </div>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_300px]">
        <section className="min-w-0 rounded-2xl border border-line bg-black">
          <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-t-2xl border-b border-line bg-panel p-3">
            <Button size="sm" icon={Bold} className={tool(marks?.bold)} aria-pressed={Boolean(marks?.bold)} onClick={() => editor.chain().focus().toggleBold().run()}>Bold</Button>
            <Button
              size="sm" icon={Highlighter} className={tool(marks?.highlight)} aria-pressed={Boolean(marks?.highlight)} title="Highlights the selected text, or the sentence at the cursor"
              onClick={() => {
                const caret = editor.state.selection.to;
                editor.chain().focus().setTextSelection(sentenceRange(editor.state)).toggleHighlight().setTextSelection(caret).run();
              }}
            >
              Highlight<span className="max-sm:sr-only"> sentence</span>
            </Button>
            <span className="ml-auto flex">
            <Button size="sm" kind="quiet" icon={Undo2} aria-label="Undo" disabled={!marks?.undo} onClick={() => editor.chain().focus().undo().run()} />
            <Button size="sm" kind="quiet" icon={Redo2} aria-label="Redo" disabled={!marks?.redo} onClick={() => editor.chain().focus().redo().run()} />
            </span>
          </div>
          <div className="px-5 pb-8 pt-6 sm:px-10">
            <input aria-label="Script title" placeholder="Untitled script" value={title} onChange={(e) => { setTitle(e.target.value); touch(); }} className="w-full bg-transparent text-2xl font-bold placeholder:text-mute" />
            <div
              className="script-editor mt-5"
              style={{ fontFamily: fontCss(look.fontFamily), fontSize: Math.max(15, look.fontSize * 0.55), color: look.color, fontWeight: look.bold ? 700 : 500, lineHeight: look.lineSpacing, '--para-gap': `${look.paraSpacing}em` }}
            >
              <EditorContent editor={editor} />
            </div>
          </div>
          <div className="num flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-line px-5 py-3 text-sm text-mute sm:px-10" aria-live="polite">
            <span>{words} {words === 1 ? 'word' : 'words'}</span>
            <span>About <b className="font-semibold text-cue">{formatTime(readingSeconds(words, look.wpm))}</b> at {look.wpm} words a minute</span>
            <span>{draftState || (dirty ? 'Not saved yet' : 'Saved')}</span>
          </div>
        </section>
        <aside className="glass p-5">
          <h2 className="mb-4 text-lg font-semibold">How it looks on camera</h2>
          <TextLook look={look} set={(patch) => { setOwn((l) => ({ ...l, ...patch })); touch(); }} />
          <p className="mt-4 text-sm text-mute">The page shows text at about half its on-screen size.</p>
        </aside>
      </div>
    </Page>
  );
}
