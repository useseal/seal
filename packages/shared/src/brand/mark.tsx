export function SealMark({
  size = 24,
  animated = false,
  label,
  className,
}: {
  size?: number;
  animated?: boolean;
  label?: string;
  className?: string;
}) {
  const classes = [animated ? "mark-animated" : null, className].filter(Boolean).join(" ");
  const semantics = label ? { role: "img" as const, "aria-label": label } : { "aria-hidden": true };

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      fill="none"
      style={{ color: "var(--brand)" }}
      {...(classes ? { className: classes } : {})}
      {...semantics}
    >
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="50" cy="50" r="40" strokeWidth="4" className="mark-ring" />
        <path
          d="M50 10 A20 20 0 0 1 50 50 A20 20 0 0 0 50 90"
          strokeWidth="5"
          className="mark-check"
        />
      </g>
    </svg>
  );
}
