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

export async function readJson(address: string): Promise<unknown> {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return response.json();
}
