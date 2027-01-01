/** Long enough to keep the small print of a registration document readable. */
const MAX_SIDE = 2000;

/**
 * Any photo the browser can open → JPEG of at most 2000 px. A phone photo
 * drops from ~8 MB to well under 1 MB, and re-encoding drops its GPS position.
 * Rejects when the browser cannot decode the file.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    // JPEG has no transparency; without this a PNG screenshot turns black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    if (!blob) throw new Error("Photo could not be encoded");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
