import { useId, useState } from 'react';
import { ArrowUp } from 'lucide-react';

// The question box, shared by the Ask page and "Ask about these two papers".
export default function AskBox({ onAsk, busy, placeholder = 'Ask a question about your papers', autoFocus = false }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const id = useId();
  const inputId = `${id}-question`;
  const errorId = `${id}-error`;

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!value.trim()) {
      setError('Type a question first.');
      return;
    }
    setError('');
    if (onAsk(value)) setValue('');
  }

  function handleKeyDown(event) {
    // Enter asks; Shift+Enter adds a new line.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form.requestSubmit();
    }
  }

  return (
    <form className="askbox" onSubmit={submit} noValidate>
      <label htmlFor={inputId} className="visually-hidden">
        Your question
      </label>
      <div className="askbox-row">
        <textarea
          id={inputId}
          rows={1}
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError('');
          }}
          onKeyDown={handleKeyDown}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={error ? 'true' : undefined}
        />
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <ArrowUp aria-hidden="true" />
          {busy ? 'Asking...' : 'Ask'}
        </button>
      </div>
      {error && (
        <p id={errorId} className="message-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
