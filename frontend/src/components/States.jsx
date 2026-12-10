import { RotateCw } from 'lucide-react';

// Loading, empty and error states shared by every section.

export function Loading({ children }) {
  return (
    <p className="state state-loading" role="status">
      {children}
    </p>
  );
}

export function Empty({ children }) {
  return <div className="state state-empty">{children}</div>;
}

export function ErrorMessage({ children, onRetry }) {
  return (
    <div className="state state-error" role="alert">
      <p>{children}</p>
      {onRetry && (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          <RotateCw aria-hidden="true" />
          Try again
        </button>
      )}
    </div>
  );
}
