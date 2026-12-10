// Zeno's logo, traced from a screenshot of the real one. Colour is the brand red (--color-zeno-red).
const RED = "#FF3B06";

// The mark: a Z inside a diamond, its two ends running parallel to the diamond's sides.
export function ZenoLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" stroke={RED} strokeWidth={2.3} role="img" aria-label="Zeno">
      <path d="M24 1.5 46.5 24 24 46.5 1.5 24Z" />
      <path d="M9.5 24 17.5 16H33L15 32H30.5L38.5 24" />
    </svg>
  );
}

// The "ZENO" lettering: wide, squared capitals with flat-cut corners, drawn as shapes so no font is loaded.
export function ZenoWordmark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 86 14" className={className} fill={RED} role="img" aria-label="Zeno">
      <path d="M0 0H17V2.2L5.2 11.3H17V14H0V11.8L11.8 2.7H0Z" />
      <path d="M23 0H40V2.7H25.7V5.65H38.5V8.35H25.7V11.3H40V14H23Z" />
      <path d="M46 14V0H49.2L60.3 9.6V0H63V14H59.8L48.7 4.4V14Z" />
      <path fillRule="evenodd" d="M70.8 0H84.2A1.8 1.8 0 0 1 86 1.8V12.2A1.8 1.8 0 0 1 84.2 14H70.8A1.8 1.8 0 0 1 69 12.2V1.8A1.8 1.8 0 0 1 70.8 0ZM71.7 2.7V11.3H83.3V2.7Z" />
    </svg>
  );
}
