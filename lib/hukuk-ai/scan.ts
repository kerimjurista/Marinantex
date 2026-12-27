type Reading = { text: string; confidence: number };
type Angle = 0 | 90 | 180 | 270;

// Tek harfli şekiller ve noktalama, güven puanı yüksek olsa da yön kanıtı değildir.
export async function orientedText(read: (angle: Angle) => Promise<Reading>, sideways: boolean) {
  let best = '', score = 0;
  const angles: Angle[] = sideways ? [90, 270, 0, 180] : [0, 90, 270, 180];
  for (const angle of angles) {
    const { text, confidence } = await read(angle);
    const words = text.match(/\p{L}{3,}|\d{3,}/gu)?.length ?? 0;
    if (!words || confidence < 45) continue;
    const rank = confidence * Math.min(1, words / 6);
    if (rank > score) { score = rank; best = text.trim(); }
    if (rank >= 72) break;
  }
  return best;
}

// Yazı satırları boyunca mürekkep yoğunluğu, satırlar arasına göre daha yüksektir.
function sideways(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const data = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  const rows = new Uint32Array(height), cols = new Uint32Array(width);
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
    if (data[4 * (y * width + x) + 1] < 160) { rows[y]++; cols[x]++; }
  }
  function variation(values: Uint32Array) {
    let sum = 0;
    for (let i = 2; i < values.length; i += 2) sum += Math.abs(values[i] - values[i - 2]);
    return sum;
  }
  return variation(cols) > variation(rows) * 1.22;
}

export async function scanPage(canvas: HTMLCanvasElement, recognize: (image: HTMLCanvasElement) => Promise<Reading>) {
  return orientedText(async angle => {
    if (!angle) return recognize(canvas);
    const rotated = document.createElement('canvas');
    rotated.width = angle === 180 ? canvas.width : canvas.height;
    rotated.height = angle === 180 ? canvas.height : canvas.width;
    try {
      const ctx = rotated.getContext('2d')!;
      ctx.translate(rotated.width / 2, rotated.height / 2);
      ctx.rotate(angle * Math.PI / 180);
      ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
      return await recognize(rotated);
    } finally {
      rotated.width = rotated.height = 0;
    }
  }, sideways(canvas));
}
