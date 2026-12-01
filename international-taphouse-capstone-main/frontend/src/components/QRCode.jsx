import { useMemo } from 'react';
import QRCodeModel from '../lib/qrcode/index.js';

// Draws `text` as a QR code (black on white, with the quiet zone scanners need).
// Error correction M (index 0 in this library's table) suits a printed or on-screen code.
export function QRCode({ text, size = 220, label }) {
  const { count, path } = useMemo(() => {
    const qr = new QRCodeModel(-1, 0);
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { count: n + 8, path: d };
  }, [text]);
  return (
    <svg className="qr" width={size} height={size} viewBox={`0 0 ${count} ${count}`} role="img" aria-label={label ?? `QR code for ${text}`} shapeRendering="crispEdges">
      <rect width={count} height={count} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
