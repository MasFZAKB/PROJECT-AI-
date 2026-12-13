import { useCallback, useEffect, useRef, useState } from "react";

export const ALL = "Semua objek";

// Ambil kotak ternormalisasi (0..1). Riwayat lama mungkin hanya punya bbox piksel.
function normBox(d, width, height) {
  if (d.bbox_norm) return d.bbox_norm;
  if (d.bbox && width && height) {
    return {
      x: d.bbox.x1 / width,
      y: d.bbox.y1 / height,
      w: (d.bbox.x2 - d.bbox.x1) / width,
      h: (d.bbox.y2 - d.bbox.y1) / height,
    };
  }
  return null;
}

/**
 * Foto asli + kotak deteksi yang digambar di frontend, sehingga bisa
 * difilter per kategori. Kotak dihitung terhadap area gambar yang benar-benar
 * tampil (object-fit: contain), jadi tetap pas di ukuran layar berapa pun.
 */
export default function DetectionImage({
  src,
  detections,
  width,
  height,
  filter = ALL,
  colorOf,
  className = "",
  alt = "Foto dengan kotak deteksi",
}) {
  const imgRef = useRef(null);
  const [rect, setRect] = useState(null);

  const measure = useCallback(() => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) return;
    const cw = img.clientWidth;
    const ch = img.clientHeight;
    const scale = Math.min(cw / img.naturalWidth, ch / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    setRect({
      left: img.offsetLeft + img.clientLeft + (cw - w) / 2,
      top: img.offsetTop + img.clientTop + (ch - h) / 2,
      width: w,
      height: h,
    });
  }, []);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const observer = new ResizeObserver(measure);
    observer.observe(img);
    if (img.complete) measure();
    return () => observer.disconnect();
  }, [measure, src]);

  const visible = detections.filter(
    (d) => filter === ALL || d.label === filter,
  );

  return (
    <div className={`detect-view ${className}`}>
      <img ref={imgRef} src={src} alt={alt} onLoad={measure} />
      {rect && (
        <div
          className="detect-overlay"
          style={{
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }}
          aria-hidden="true"
        >
          {visible.map((d, i) => {
            const box = normBox(d, width, height);
            if (!box) return null;
            const color = colorOf?.(d.label) ?? d.color ?? "#999";
            return (
              <div
                key={i}
                className={`detect-box ${box.y < 0.06 ? "label-inside" : ""}`}
                style={{
                  left: `${box.x * 100}%`,
                  top: `${box.y * 100}%`,
                  width: `${box.w * 100}%`,
                  height: `${box.h * 100}%`,
                  borderColor: color,
                }}
              >
                <span
                  className="detect-label"
                  style={{ backgroundColor: color }}
                >
                  {d.label} {Math.round(d.confidence * 100)}%
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
