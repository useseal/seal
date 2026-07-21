import { SealMark } from "./mark.js";

export function SealLogo({
  size = 30,
  wordmark = "Seal",
  subtitle,
  showWordmark = true,
  animated = false,
  className,
}: {
  size?: number;
  wordmark?: string;
  subtitle?: string;
  showWordmark?: boolean;
  animated?: boolean;
  className?: string;
}) {
  const classes = ["seal-logo", className].filter(Boolean).join(" ");
  return (
    <span className={classes} style={{ fontSize: size }}>
      <SealMark size={size} animated={animated} {...(showWordmark ? {} : { label: wordmark })} />
      {showWordmark ? (
        subtitle ? (
          <span className="seal-lockup-text">
            <span className="seal-wordmark">{wordmark}</span>
            <span className="seal-subtitle">{subtitle}</span>
          </span>
        ) : (
          <span className="seal-wordmark">{wordmark}</span>
        )
      ) : null}
    </span>
  );
}
