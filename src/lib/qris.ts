import { encode } from "uqr";

// Isi QR pada public/qris.jpg (QRIS statis Mandiri). Ganti bersamaan kalau gambarnya diganti.
export const QRIS_STATIC = "00020101021126690021ID.CO.BANKMANDIRI.WWW01189360000802341369860211723413698610303UMI51440014ID.CO.QRIS.WWW0215ID10266626610100303UMI5204581253033605802ID5914Kedai Fotokopi6015Jakarta Barat (61051144062070703A0163040938";

/** CRC-16/CCITT-FALSE, dipakai QRIS untuk tag 63. */
export function crc16(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const tlv = (tag: string, value: string) => tag + String(value.length).padStart(2, "0") + value;

/** Payload QRIS dengan nominal terkunci (rupiah bulat): tag 01 jadi dinamis, tag 54 diisi, CRC dihitung ulang. */
export function qrisWithAmount(payload: string, amount: number): string {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error("Nominal QRIS harus bilangan bulat positif");
  const fields: [string, string][] = [];
  for (let i = 0; i < payload.length; ) {
    const tag = payload.slice(i, i + 2);
    const len = Number(payload.slice(i + 2, i + 4));
    fields.push([tag, payload.slice(i + 4, i + 4 + len)]);
    i += 4 + len;
  }
  const kept = fields.filter(([t]) => t !== "54" && t !== "63").map(([t, v]): [string, string] => [t, t === "01" ? "12" : v]);
  kept.push(["54", String(amount)]);
  kept.sort(([a], [b]) => a.localeCompare(b));
  const body = kept.map(([t, v]) => tlv(t, v)).join("") + "6304";
  return body + crc16(body);
}

/** Matriks QR (true = hitam) untuk QRIS bernominal, dengan quiet zone 4 modul. */
export function qrisMatrix(amount: number): boolean[][] {
  return encode(qrisWithAmount(QRIS_STATIC, amount), { ecc: "M", border: 4 }).data;
}

export function qrisSvg(amount: number, label: string): string {
  const m = qrisMatrix(amount);
  // Modul hitam yang berderet digabung jadi satu persegi panjang per deret, supaya HTML tetap kecil.
  let d = "";
  m.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      if (!row[x]) { x++; continue; }
      let n = 1;
      while (row[x + n]) n++;
      d += `M${x} ${y}h${n}v1h-${n}z`;
      x += n;
    }
  });
  const safeLabel = label.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m.length} ${m.length}" role="img" aria-label="${safeLabel}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
