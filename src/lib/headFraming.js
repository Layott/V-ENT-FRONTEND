// How a player's picture is framed, decided once.
//
// Broadcast team rule (inbox 660, 10 December 2026): a player picture is
// portrait 4:5, 1080 x 1350, the face 30% of the picture's width, its centre
// halfway across and 34% of the way down. The camera guide, the crop and any
// preview all read the numbers in this file, so a face lined up in the guide
// comes out framed by the rule. No face detector: the guide is the method.
//
// A picture is never drawn above 1.2x its own pixels (owner rule), so a small
// source gives a smaller output at the same 4:5 rather than a stretched one.

export const FRAME_ASPECT = 4 / 5;          // width over height
export const OUTPUT_WIDTH = 1080;
export const OUTPUT_HEIGHT = 1350;
export const FACE_WIDTH = 0.30;             // share of the picture's width
export const FACE_CENTER_X = 0.5;           // share across
export const FACE_CENTER_Y = 0.34;          // share down
export const FACE_ASPECT = 1.3;             // oval height over oval width
export const MAX_UPSCALE = 1.2;
export const JPEG_QUALITY = 0.9;

/**
 * The oval the guide draws, as shares of the frame: left, top, width, height.
 * The frame is 4:5, so the oval's height share is its width in pixels times
 * the aspect, over the frame's height in pixels.
 */
export function faceGuide() {
  const width = FACE_WIDTH;
  const height = (FACE_WIDTH * FACE_ASPECT) / (1 / FRAME_ASPECT);
  return {
    left: FACE_CENTER_X - width / 2,
    top: FACE_CENTER_Y - height / 2,
    width,
    height,
  };
}

/** The 4:5 region of a source, centred: exactly what a cover-fitted 4:5 frame shows. */
export function framingRegion(sourceWidth, sourceHeight) {
  let sw = sourceWidth;
  let sh = sw / FRAME_ASPECT;
  if (sh > sourceHeight) {
    sh = sourceHeight;
    sw = sh * FRAME_ASPECT;
  }
  return {
    sx: Math.floor((sourceWidth - sw) / 2),
    sy: Math.floor((sourceHeight - sh) / 2),
    sw: Math.floor(sw),
    sh: Math.floor(sh),
  };
}

/** The output size for a region: 1080 x 1350, or smaller so the 1.2x limit holds, always 4:5. */
export function outputSize(regionWidth) {
  const cap = Math.floor((regionWidth * MAX_UPSCALE) / 4) * 4;
  const width = Math.max(4, Math.min(OUTPUT_WIDTH, cap));
  return { width, height: (width / 4) * 5 };
}

/**
 * Draw `source` (a video, an image or an ImageBitmap with the given pixel
 * size) framed by the rule, and give back a JPEG blob.
 */
export function frameToBlob(source, sourceWidth, sourceHeight) {
  const { sx, sy, sw, sh } = framingRegion(sourceWidth, sourceHeight);
  const { width, height } = outputSize(sw);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('NO_BLOB'))),
      'image/jpeg', JPEG_QUALITY);
  });
}

/** A picked file, loaded and framed. */
export async function frameFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error('NOT_AN_IMAGE')), 20000);
      el.onload = () => { clearTimeout(timer); resolve(el); };
      el.onerror = () => { clearTimeout(timer); reject(new Error('NOT_AN_IMAGE')); };
      el.src = url;
    });
    return await frameToBlob(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}
