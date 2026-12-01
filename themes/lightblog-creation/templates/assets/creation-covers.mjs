export function createImageLoader(ImageType = Image) {
  const images = new Map();

  return function loadImage(source) {
    if (images.has(source)) return images.get(source);

    const image = new ImageType();
    image.decoding = "async";
    const pending = new Promise((resolve, reject) => {
      image.onload = async () => {
        try {
          await image.decode?.();
        } catch {
          // A browser may reject decode after successfully loading a usable image.
        }
        if (image.naturalWidth) {
          resolve(image);
        } else {
          reject(new Error("The cover image has no usable pixels."));
        }
      };
      image.onerror = () => reject(new Error("The cover image could not be loaded."));
      image.src = source;
    }).catch((error) => {
      images.delete(source);
      throw error;
    });

    images.set(source, pending);
    return pending;
  };
}
