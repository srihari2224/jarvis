import { useEffect, useId, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { MAX_UPLOAD_BYTES, uploadPaper } from '../api.js';
import DotArt from './DotArt.jsx';

// Returns an error message, or '' if the file can be sent.
export async function checkFile(file) {
  if (!file) return 'Choose a PDF file first.';
  const looksLikePdf =
    file.type === 'application/pdf' || (file.type === '' && /\.pdf$/i.test(file.name));
  if (!looksLikePdf) return 'Only PDF files can be uploaded.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) return 'This file is larger than 20 MB.';
  try {
    const header = await file.slice(0, 5).text();
    if (header !== '%PDF-') return 'This file is not a valid PDF.';
  } catch {
    return 'Could not read this file.';
  }
  return '';
}

export default function UploadForm({ scope, onUploaded }) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(''); // file name while uploading
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const inputRef = useRef(null);
  const id = useId();
  const inputId = `${id}-file`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  // A file dropped outside the drop area would make the browser open it and leave the app.
  useEffect(() => {
    const stop = (e) => e.preventDefault();
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);

  async function handleFile(file) {
    if (uploading) return;
    setMessage('');
    const problem = await checkFile(file);
    if (problem) {
      setError(problem);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    setError('');
    setUploading(file.name);
    try {
      const result = await uploadPaper(file, scope);
      onUploaded(result, file);
      setMessage(`Uploaded "${file.name}". Processing has started.`);
    } catch (err) {
      setError(`Upload failed: ${err.message}`);
    } finally {
      setUploading('');
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (uploading) return;
    const files = event.dataTransfer.files;
    if (files.length > 1) {
      setMessage('');
      setError('Drop one PDF at a time.');
      return;
    }
    if (files.length === 1) handleFile(files[0]);
  }

  function handleDragOver(event) {
    event.preventDefault();
    event.dataTransfer.dropEffect = uploading ? 'none' : 'copy';
    if (!uploading) setDragging(true);
  }

  function handleDragLeave(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
  }

  const zoneClass = ['dropzone', 'frame', dragging && 'is-dragging', uploading && 'is-busy']
    .filter(Boolean)
    .join(' ');

  return (
    <div className="upload">
      {/* The input comes first so its keyboard focus can be shown on the drop area. */}
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        className="visually-hidden"
        accept="application/pdf,.pdf"
        disabled={Boolean(uploading)}
        aria-label={scope === 'global' ? 'Upload a global paper (PDF)' : 'Upload a paper (PDF)'}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        aria-invalid={error ? 'true' : undefined}
        onChange={(e) => e.target.files && e.target.files[0] && handleFile(e.target.files[0])}
      />
      <label
        htmlFor={inputId}
        className={zoneClass}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <DotArt name="chunk" className="dropzone-art" />
        <span className="dropzone-text">
          <span className="dropzone-title" role={uploading ? 'status' : undefined}>
            {uploading ? `Uploading ${uploading}...` : 'Drop a PDF here, or click to choose a file'}
          </span>
          <span id={hintId} className="hint">
            {scope === 'global'
              ? 'Global papers can be searched by everyone. PDF only, up to 20 MB.'
              : 'Added to your own library. PDF only, up to 20 MB.'}
          </span>
          <span className="btn btn-secondary dropzone-button" aria-hidden="true">
            <Upload aria-hidden="true" />
            Choose a PDF
          </span>
        </span>
      </label>
      {error && (
        <p id={errorId} className="message-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="message-ok" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
