import type { WritingTemplate } from "../templates";

/** The person's own templates, under "My setup". Built-in ones are offered by the New project menu. */
export function MyTemplates({ templates, onSave, onDelete }: {
  templates: WritingTemplate[];
  /** Left out when no project is open: there is nothing to save. */
  onSave?: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="stack gap-2 settings-block">
      <div role="heading" aria-level={3} className="settings-subheading">Templates</div>
      {templates.length > 0 && (
        <div className="stack gap-2">
          {templates.map((t) => (
            <div className="row" key={t.id}>
              <span className="choice-text">{t.name}</span>
              <button type="button" className="text-danger row-trail" aria-label={`Delete template ${t.name}`} onClick={() => onDelete(t.id)}>
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="cluster">
        <button type="button" className="settings-button" disabled={!onSave} onClick={onSave}>
          Save current project as template
        </button>
      </div>
    </div>
  );
}
