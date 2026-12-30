import { useEffect, useId, useRef, useState } from 'react';
import { XIcon } from './Icons';

interface PasteJsonDialogProps {
  readonly open: boolean;
  readonly hasActiveSession?: boolean;
  readonly onClose: () => void;
  readonly onImport: (rawJson: string) => string | null;
  readonly onMerge?: (rawJson: string) => string | null;
}

export function PasteJsonDialog({
  open,
  hasActiveSession = false,
  onClose,
  onImport,
  onMerge,
}: PasteJsonDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const fieldId = useId();
  const errorId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
        textareaRef.current?.focus();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Enable native light-dismiss (`closedby="any"`) when supported, with Safari pointer fallback.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }

    if ('closedBy' in HTMLDialogElement.prototype) {
      dialog.setAttribute('closedby', 'any');
      return;
    }

    let pressedOutside = false;
    const isOutside = (event: PointerEvent): boolean => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutside(event);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutside(event)) {
        dialog.close();
      }
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  function submitImport(mode: 'replace' | 'merge') {
    const handler = mode === 'merge' && onMerge !== undefined ? onMerge : onImport;
    const parseError = handler(text);
    if (parseError !== null) {
      setError(parseError);
      textareaRef.current?.focus();
      return;
    }
    setText('');
    setError(null);
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        setError(null);
        onClose();
      }}
      className="paste-dialog"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-panel-header)] px-5 py-3.5">
        <h2 id={titleId} className="text-base font-semibold text-[var(--text-primary)]">
          Paste JSON
        </h2>
        <button
          type="button"
          onClick={() => {
            dialogRef.current?.close();
          }}
          aria-label="Close Paste JSON dialog"
          className="btn-press inline-flex h-10 w-10 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submitImport('replace');
        }}
        className="space-y-3.5 p-5"
      >
        <div>
          <label htmlFor={fieldId} className="block text-xs leading-relaxed text-[var(--text-secondary)]">
            Paste a full SPT profile, a single weapon build, or an{' '}
            <code translate="no">ItemPresets</code> file. Everything stays in your browser.
          </label>
          <textarea
            ref={textareaRef}
            id={fieldId}
            name="pastedProfileJson"
            rows={11}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            aria-invalid={error !== null}
            aria-describedby={error !== null ? errorId : undefined}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (error !== null) setError(null);
            }}
            placeholder='{ "Id": "66f0…", "Name": "My M4A1", "Root": "…", "Items": […] }…'
            className={`workbench-scroll mt-2 block w-full resize-y rounded-md border bg-[var(--bg-canvas)] p-3 font-mono text-xs leading-5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
              error !== null
                ? 'border-[var(--danger-border)]'
                : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
            }`}
          />
        </div>

        {error !== null ? (
          <p
            id={errorId}
            role="alert"
            className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
          >
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              dialogRef.current?.close();
            }}
            className="btn-press inline-flex min-h-[40px] items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          {hasActiveSession && onMerge !== undefined ? (
            <button
              type="button"
              disabled={text.trim().length === 0}
              onClick={() => {
                submitImport('merge');
              }}
              className="btn-press inline-flex min-h-[40px] items-center rounded-md border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-4 py-2 text-xs font-semibold text-[var(--accent-amber)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Add / Merge
            </button>
          ) : null}
          <button
            type="submit"
            disabled={text.trim().length === 0}
            className="btn-press inline-flex min-h-[40px] items-center rounded-md bg-[var(--accent-amber)] px-4 py-2 text-xs font-semibold text-[var(--accent-amber-ink)] hover:bg-[var(--accent-amber-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {hasActiveSession ? 'Replace current' : 'Load JSON'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
