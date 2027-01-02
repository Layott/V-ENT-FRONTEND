// A join code as one path the stage can fill, and a picture a page can show.
/** `{size, d}` for the stage: `d` is an SVG path in squares of one unit. */
export async function qrPath(address) {
  const { default: QRCode } = await import('qrcode');
  const { modules } = QRCode.create(address, { errorCorrectionLevel: 'M' });
  let d = '';
  for (let y = 0; y < modules.size; y += 1) {
    for (let x = 0; x < modules.size; x += 1) {
      if (modules.data[y * modules.size + x]) d += `M${x} ${y}h1v1h-1z`;
    }
  }
  return { size: modules.size, d };
}
