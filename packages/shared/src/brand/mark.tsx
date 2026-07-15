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
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle
          cx="50"
          cy="50"
          r="44"
          strokeWidth="3"
          strokeDasharray="2 21.05"
          className="mark-bezel"
        />
        <circle cx="50" cy="50" r="38" className="mark-ring" />
        <polyline points="33,51 45,62 70,36" strokeWidth="3" className="mark-check" />
      </g>
      <g fill="currentColor" className="mark-nodes">
        <circle cx="33" cy="51" r="2.7" />
        <circle cx="45" cy="62" r="2.7" />
        <circle cx="70" cy="36" r="2.7" />
      </g>
    </svg>
  );
}
