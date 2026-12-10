// The pixel logo from the reference: a page outline with one orange corner.
export default function Logo({ className = '' }) {
  return (
    <svg className={`logo ${className}`} viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden="true">
      <path className="logo-ink" d="M1 0h5v1H2v6h4v1H1zM6 1h1v4H6zM3 2h2v1H3zM3 4h2v1H3z" />
      <path className="logo-hot" d="M6 6h2v2H6z" />
    </svg>
  );
}
