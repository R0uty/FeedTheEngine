import type { ComponentProps } from 'react';

/** A button that does not take keyboard focus when clicked, so hotkeys keep working. */
export function Button({ className = '', ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={`cursor-pointer border border-bronze px-2 py-0.5 hover:bg-bronze/40 focus-visible:outline-2 focus-visible:outline-bone aria-pressed:bg-bronze ${className}`}
      onMouseDown={(event) => event.preventDefault()}
      {...props}
    />
  );
}
