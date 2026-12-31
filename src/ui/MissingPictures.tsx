import { useWorldStore } from './worldStore';

/** Lets every click through, so there is nothing to close it with. */
export function MissingPictures() {
  const arePicturesMissing = useWorldStore((world) => world.arePicturesMissing);
  if (!arePicturesMissing) return null;
  return (
    <p
      role="alert"
      className="mx-2 mt-2 self-center border border-bronze/50 bg-iron/95 px-3 py-1"
      data-hud
    >
      Some pictures could not be loaded. Loading the page again may bring them back, but what is not
      saved is lost.
    </p>
  );
}
