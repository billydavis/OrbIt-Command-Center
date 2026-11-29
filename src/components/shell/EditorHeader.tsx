interface EditorHeaderProps {
  /** Where the editor was opened from, outermost first, e.g. ["Screens", "Screen 4"]. */
  trail: string[];
  /** What's being edited: the saved name, or "New drawing". */
  title: string;
  titleId: string;
  /** Names where Back goes, e.g. "Screen 4" or "Library". */
  backTo: string;
  /** Back was pressed with unsaved changes: the button now discards them. */
  confirmingDiscard: boolean;
  onBack: () => void;
}

// The top of a full-window editor (drawings, clock faces): the path from the
// space it was opened in down to what's being edited, and the one way back.
// With unsaved changes, the first press of Back turns it into Discard
// changes rather than losing them silently.
export function EditorHeader({ trail, title, titleId, backTo, confirmingDiscard, onBack }: EditorHeaderProps) {
  return (
    <div className="editor-header">
      <button
        type="button"
        className={`editor-back${confirmingDiscard ? " destructive" : ""}`}
        onClick={onBack}
      >
        {!confirmingDiscard && (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        )}
        {confirmingDiscard ? "Discard changes" : `Back to ${backTo}`}
      </button>
      <nav className="editor-trail" aria-label="Where this is">
        <ol>
          {trail.map((step) => (
            <li key={step}>{step}</li>
          ))}
          <li aria-current="page">
            <h2 id={titleId}>{title}</h2>
          </li>
        </ol>
      </nav>
    </div>
  );
}
