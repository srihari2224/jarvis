import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, Plus, Square } from 'lucide-react';
import PaperPicker from './PaperPicker.jsx';
import { UploadChips, useUploads } from './Uploads.jsx';

// The question box. Enter sends, Shift+Enter adds a line; it grows up to 6
// lines. While an answer is coming, Send becomes Stop.
// With `tools`, "+" uploads a PDF and "Papers" limits the question to chosen papers.
export default function Composer({
  busy,
  onSend,
  onStop,
  placeholder = 'Ask a question about your papers',
  tools = false,
  paperIds = [],
  onPaperIdsChange,
  inputRef,
}) {
  const [value, setValue] = useState('');
  const ownRef = useRef(null);
  const textRef = inputRef || ownRef;
  const fileRef = useRef(null);
  const uploads = useUploads();
  const id = useId();
  const empty = !value.trim();

  useLayoutEffect(() => {
    const area = textRef.current;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight}px`; // CSS caps it at 6 lines
  }, [value, textRef]);

  function submit(event) {
    event.preventDefault();
    if (busy || empty) return;
    onSend(value.trim());
    setValue('');
  }

  function onKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form.requestSubmit();
    }
  }

  return (
    <form className="composer" onSubmit={submit} noValidate>
      {tools && <UploadChips uploads={uploads} />}
      <div className="composer-box">
        <label htmlFor={`${id}-q`} className="visually-hidden">
          Your question
        </label>
        <textarea
          id={`${id}-q`}
          ref={textRef}
          rows={1}
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="composer-bar">
          {tools && (
            <>
              <input
                ref={fileRef}
                type="file"
                className="visually-hidden"
                accept="application/pdf,.pdf"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) uploads.add(file);
                }}
              />
              <button
                type="button"
                className="round-btn round-btn-quiet"
                aria-label="Upload a PDF"
                title="Upload a PDF"
                onClick={() => fileRef.current?.click()}
              >
                <Plus aria-hidden="true" />
              </button>
              <PaperPicker value={paperIds} onChange={onPaperIdsChange} />
            </>
          )}
          {/* One button that changes, so keyboard focus stays on it. */}
          <button
            type={busy ? 'button' : 'submit'}
            className="round-btn round-btn-main"
            aria-label={busy ? 'Stop' : 'Send'}
            title={busy ? 'Stop' : 'Send'}
            aria-disabled={!busy && empty ? 'true' : undefined}
            onClick={busy ? onStop : undefined}
          >
            {busy ? <Square aria-hidden="true" className="stop-icon" /> : <ArrowUp aria-hidden="true" />}
          </button>
        </div>
      </div>
      {tools && uploads.error && (
        <p className="message-error" role="alert">
          {uploads.error}
        </p>
      )}
    </form>
  );
}
