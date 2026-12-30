/** Drawn on a square of 16, in the colour of the text beside it. */
const PATHS = {
  saves: 'M2 2h10l2 2v10H2zM5 2v4h6V2M4.5 14V9h7v5',
  settings: 'M2 4h7M13 4h1M2 8h2M8 8h6M2 12h6M12 12h2M9 2.5h4v3H9zM4 6.5h4v3H4zM8 10.5h4v3H8z',
  manual:
    'M8 4v10M8 4C6.5 2.7 4.5 2.3 2 2.5V12c2.5-.2 4.5.4 6 2 1.5-1.6 3.5-2.2 6-2V2.5C11.5 2.3 9.5 2.7 8 4z',
  map: 'M8 4.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6zM4.3 9.4C2.4 11 1.2 12.5 1.7 13.200c.8 1 4.5-1.2 7.9-4.300s5.4-6 4.7-6.700c-.6-.6-2.5.3-4.7 1.9',
  pause: 'M4 3h2.5v10H4zM9.5 3H12v10H9.5z',
  resume: 'M4 2.5 13 8l-9 5.5z',
} as const;

/** Stands for a word that the button has as its label. */
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="mx-0.5 size-4 fill-none stroke-current"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
