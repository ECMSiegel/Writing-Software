import { useState, type Dispatch, type SetStateAction } from "react";
import { bringBack, type Question } from "../carry/bringBack";
import { BringBackDialog } from "../carry/BringBackDialog";
import { useAppContext } from "../actions/context";
import type { Summary } from "../model";
import type { DamagedJournal } from "../save-queue";
import { ProjectLibrary } from "../components/ProjectLibrary";
import { SWATCHES, type Appearance } from "../appearance";
import { writingTemplates, type WritingTemplate } from "../templates";
import type { ManuscriptPreview } from "../import/manuscript";
import type { ImportDraft } from "../import/ImportPreview";
import type { NameDialog, ChoiceDialog } from "./ProjectDialogs";
import { journalCopyFile } from "./recoveryChoices";

export function LibraryHome({
  library,
  libraryListed,
  customTemplates,
  create,
  palette,
  run,
  open,
  trashProject,
  trashProjects,
  importProject,
  importWriting,
  busy,
  importBusy,
  importPreview,
  nameDialog,
  choice,
  setError,
  setNotice,
  setSettingsOpen,
  damagedJournals,
  download,
  damagedFolders,
  path,
  onDiscardJournal,
  onSetAside,
}: {
  library: Summary[];
  libraryListed: boolean;
  customTemplates: WritingTemplate[];
  create: (templateId?: string, folderId?: string) => void;
  palette: Appearance["palette"];
  run: (action: () => Promise<void>) => Promise<void>;
  open: (id: string) => Promise<void>;
  trashProject: (id: string) => Promise<void>;
  trashProjects: (ids: string[]) => Promise<void>;
  importProject: (file: File) => Promise<void>;
  importWriting: (file: File) => Promise<void>;
  busy: boolean;
  importBusy: { filename: string } | null;
  importPreview: ImportDraft | ManuscriptPreview | null;
  nameDialog: NameDialog | null;
  choice: ChoiceDialog | null;
  setError: Dispatch<SetStateAction<string>>;
  setNotice: (text: string) => void;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  damagedJournals: DamagedJournal[];
  download: (filename: string, data: string, type: string) => void;
  damagedFolders: string[];
  path: string;
  onDiscardJournal: (d: DamagedJournal) => void;
  onSetAside: (id: string) => void;
}) {
  // ---- bring-back (card O9): a complete project file is a zip; anything else is an old backup ----
  const [question, setQuestion] = useState<Question | null>(null);
  const { refreshLibrary } = useAppContext();
  const recover = async (file: File) => {
    const start = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    if (start[0] !== 0x50 || start[1] !== 0x4b) return importProject(file);
    const show = (id: string) => open(id).catch(async (e) => {
      await refreshLibrary(); // the list stays on screen, and the project is in it now
      throw e;
    });
    await bringBack(file, show, { ask: setQuestion, tell: setNotice });
  };
  return (<>
    <ProjectLibrary
      projects={library}
      listed={libraryListed}
      templates={[
        ...writingTemplates.filter((t) => !t.hidden),
        ...customTemplates,
      ].map((t) => ({
        id: t.id,
        name: t.name,
      }))}
      onCreate={create}
      colours={
        palette === "color"
          ? SWATCHES.map((s) => ({
              id: s,
              label: s[0].toUpperCase() + s.slice(1),
              colour: `var(--swatch-${s})`,
            }))
          : undefined
      }
      onOpen={(id) => void run(() => open(id))}
      onDelete={(s) => void trashProject(s.id)}
      onTrashMany={(list) => void trashProjects(list.map((s) => s.id))}
      onImport={(file) => void run(() => recover(file))}
      onImportWriting={(file) => void run(() => importWriting(file))}
      dropEnabled={!busy && !importBusy && !importPreview && !nameDialog && !choice && !question}
      onDropError={(message) => setError(message)}
      onOpenSettings={() => setSettingsOpen(true)}
      damagedJournals={damagedJournals}
      onExportJournal={(d) => {
        const file = journalCopyFile(d); // E4: every key of the journal, not the header alone
        download(file.name, file.text, "application/json");
      }}
      onDiscardJournal={onDiscardJournal}
      damagedFolders={damagedFolders}
      path={path}
      onSetAside={onSetAside}
    />
    {question && <BringBackDialog question={question} onClose={() => setQuestion(null)} />}
  </>);
}
