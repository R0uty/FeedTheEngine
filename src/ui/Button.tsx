import type { ComponentProps } from 'react';

const STYLES = {
  /** An iron plate in a bronze frame. */
  plate:
    'plate bg-iron px-1.5 hover:enabled:bg-bronze/40 aria-expanded:bg-bronze/60 aria-pressed:bg-bronze aria-pressed:brightness-140',
  /** A tool with its picture. The chosen one is lit. */
  tile: 'relative border border-bronze/60 bg-charcoal hover:bg-bronze/40 aria-pressed:border-bone aria-pressed:bg-bronze/70 aria-pressed:shadow-[0_0_0.5rem_#d98a35]',
  /** A thin line, for what is locked or stands in a long list. */
  line: 'border border-bronze px-2 py-0.5 hover:bg-bronze/40 aria-pressed:bg-bronze',
  /** A large one in the menu. */
  entry: 'entry px-19 font-title text-lg',
};

/** A button that does not take keyboard focus when clicked, so hotkeys keep working. */
export function Button({
  className = '',
  look = 'plate',
  ...props
}: ComponentProps<'button'> & { look?: keyof typeof STYLES }) {
  return (
    <button
      type="button"
      className={`cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-bone disabled:cursor-default disabled:opacity-50 ${STYLES[look]} ${className}`}
      onMouseDown={(event) => event.preventDefault()}
      {...props}
    />
  );
}
