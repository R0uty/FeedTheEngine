const ASSETS = `${import.meta.env.BASE_URL}assets/`;

/** Tries twice. Whatever cannot be loaded is missing in the picture, and the rest is drawn. */
export async function load<T>(
  file: string,
  read: (address: string) => Promise<T>,
): Promise<T | null> {
  const address = ASSETS + file;
  try {
    return await read(address).catch(() => read(address));
  } catch (error) {
    console.error(`Could not load ${file}.`, error);
    return null;
  }
}

export async function readImage(address: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = address;
  await image.decode();
  return image;
}

/** What a loaded picture holds. Only for one without transparency, which would change the colours. */
export function pixelsOf(image: HTMLImageElement): ImageData {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No canvas to read a picture with.');
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export async function readJson(address: string): Promise<unknown> {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return response.json();
}
