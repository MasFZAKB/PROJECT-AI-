from __future__ import annotations
import io
import logging
import threading
import time
from dataclasses import dataclass
import cv2
import numpy as np
from PIL import Image, ImageOps
from .. import config

log = logging.getLogger("detekta.detector")

COLOR_BY_NAME = {c["name"]: c["color"] for c in config.ALL_CATEGORIES}
_ALL_IDS = {c["name"]: i for i, c in enumerate(config.ALL_CATEGORIES)}
ID_BY_NAME = {c["name"]: _ALL_IDS[c["name"]] for c in config.CATEGORIES}
_NAME_LOOKUP = {c["name"].lower(): c["name"] for c in config.CATEGORIES}


def to_category(model_class_name: str) -> str | None:
    """Petakan nama kelas model ke kategori Detekta (None = abaikan,
    termasuk kategori yang ada di config.DISABLED_CATEGORIES)."""
    key = model_class_name.strip().lower().replace("_", " ")
    cat = _NAME_LOOKUP.get(key) or config.COCO_ALIASES.get(key)
    return cat if cat in ID_BY_NAME else None


def _hex_to_bgr(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return b, g, r


@dataclass
class RawDetection:
    label: str
    class_id: int
    confidence: float
    x1: float
    y1: float
    x2: float
    y2: float
    source: str = "custom"  # "custom" (best.pt) atau "coco" (mode hybrid)


def iou(a: RawDetection, b: RawDetection) -> float:
    ix1, iy1 = max(a.x1, b.x1), max(a.y1, b.y1)
    ix2, iy2 = min(a.x2, b.x2), min(a.y2, b.y2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0:
        return 0.0
    area_a = (a.x2 - a.x1) * (a.y2 - a.y1)
    area_b = (b.x2 - b.x1) * (b.y2 - b.y1)
    return inter / (area_a + area_b - inter)

_NOT_ON_BOARD_LABELS = {
    "Monitor", "Laptop", "Keyboard", "Mouse",
    "Buku", "Tas", "Botol", "Meja", "Kursi",
}

def _is_inside_or_overlapping_board(mon: RawDetection, boards: list[RawDetection]) -> bool:
    """Cek apakah deteksi Monitor sebenarnya adalah Papan tulis yang salah tebak."""
    cx = (mon.x1 + mon.x2) / 2.0
    cy = (mon.y1 + mon.y2) / 2.0
    for b in boards:
        if iou(mon, b) >= 0.20:
            return True
        if b.x1 <= cx <= b.x2 and b.y1 <= cy <= b.y2:
            return True
    return False


def merge_detections(
    primary: list[RawDetection], extra: list[RawDetection], iou_thr: float
) -> list[RawDetection]:
    """Gabung deteksi best.pt (primary) dengan COCO (extra) per kategori."""
    boards = [d for d in primary if d.label == "Papan tulis"]
    kept = list(primary)
    for d in sorted(extra, key=lambda x: x.confidence, reverse=True):
        # Tolak deteksi COCO jika menempel/bertumpuk pada Papan tulis
        if d.label in _NOT_ON_BOARD_LABELS and _is_inside_or_overlapping_board(d, boards):
            continue

        dupes = [k for k in kept if k.label == d.label and iou(k, d) >= iou_thr]
        if not dupes:
            kept.append(d)
        elif d.confidence > max(k.confidence for k in dupes):
            kept = [k for k in kept if not any(k is x for x in dupes)]
            kept.append(d)
    kept.sort(key=lambda x: x.confidence, reverse=True)
    return kept


class Detector:
    def __init__(self) -> None:
        self._model = None
        self._coco = None  # model COCO tambahan untuk mode hybrid
        self._lock = threading.Lock()
        self.mode = "not-loaded"
        self.model_name = ""
        self._class_map: dict[int, str] = {}
        self._coco_map: dict[int, str] = {}

    def load(self) -> None:
        if self._model is not None:
            return
        from ultralytics import YOLO  # import lambat -> ditunda

        if config.MODEL_PATH.exists():
            log.info("Memuat model kustom: %s", config.MODEL_PATH)
            self._model = YOLO(str(config.MODEL_PATH))
            self.mode = "custom"
            self.model_name = config.MODEL_PATH.name
        else:
            log.warning(
                "Model kustom %s belum ada -> memakai model COCO pretrained (%s).",
                config.MODEL_PATH,
                config.FALLBACK_MODEL,
            )
            self._model = YOLO(config.FALLBACK_MODEL)  # diunduh otomatis
            self.mode = "pretrained-coco"
            self.model_name = config.FALLBACK_MODEL

        names = self._model.names  # {id: name}
        self._class_map = {
            i: cat for i, n in names.items() if (cat := to_category(n)) is not None
        }
        log.info("Kelas yang dipetakan: %s", self._class_map)

        if config.HYBRID_MODE and self.mode == "custom":
            try:
                coco = YOLO(config.FALLBACK_MODEL)
            except Exception:  # noqa: BLE001 - hybrid opsional, jangan gagalkan start
                log.exception("Gagal memuat %s, mode hybrid dimatikan.", config.FALLBACK_MODEL)
            else:
                lookup = {k.lower(): v for k, v in config.HYBRID_COCO_MAP.items()}
                self._coco_map = {
                    i: lookup[n.lower()]
                    for i, n in coco.names.items()
                    if n.lower() in lookup and lookup[n.lower()] in ID_BY_NAME
                }
                self._coco = coco
                self.mode = "hybrid"
                self.model_name = f"{config.MODEL_PATH.name} + {config.FALLBACK_MODEL}"
                log.info("Mode hybrid aktif, kelas COCO dipetakan: %s", self._coco_map)

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def info(self) -> dict:
        cats = set(self._class_map.values()) | set(self._coco_map.values())
        supported = sorted(cats, key=ID_BY_NAME.get)
        return {
            "mode": self.mode,
            "name": self.model_name,
            "supported_categories": supported,
            "missing_categories": [
                c["name"] for c in config.CATEGORIES if c["name"] not in supported
            ],
        }

    @staticmethod
    def _valid_geometry(
        label: str,
        x1: float,
        y1: float,
        x2: float,
        y2: float,
        img_w: int,
        img_h: int,
    ) -> bool:
        """Validasi proporsi & ukuran kotak deteksi agar tidak salah tebak."""
        w = max(0.0, x2 - x1)
        h = max(0.0, y2 - y1)
        if w <= 0 or h <= 0:
            return False

        if label == "Papan tulis":
            # Tolak layar proyektor (4:3 / 1:1) & pintu vertikal
            if w < (h * 1.35):
                return False

        elif label == "Monitor":
# Monitor komputer berada di atas meja (area tengah-bawah foto),
            # tolak jendela kaca/ventilasi yang posisinya tinggi di bagian atas dinding.
            cy = (y1 + y2) / 2.0
            if img_h > 0 and cy < (img_h * 0.42):
                return False

            # Tolak jika ukurannya raksasa seperti papan tulis (> 22% luas foto)
            img_area = float(img_w * img_h)
            if img_area > 0 and ((w * h) / img_area) > 0.22:
                return False
            # Izinkan sudut foto dari samping maupun depan
            ratio = w / h
            if ratio < 0.45 or ratio > 2.5:
                return False

        return True

    def _run(
        self,
        model,
        class_map: dict[int, str],
        bgr: np.ndarray,
        base_conf: float,
        iou_thr: float,
        categories: set[str] | None,
        source: str,
    ) -> list[RawDetection]:
        img_h, img_w = bgr.shape[:2]
        with self._lock:  # model Ultralytics tidak dijamin thread-safe
            results = model.predict(
                bgr,
                conf=base_conf,
                iou=iou_thr,
                imgsz=config.IMGSZ,
                device=config.DEVICE,
                verbose=False,
            )
        out: list[RawDetection] = []
        boxes = results[0].boxes
        for xyxy, score, cls in zip(
            boxes.xyxy.cpu().numpy(), boxes.conf.cpu().numpy(), boxes.cls.cpu().numpy()
        ):
            label = class_map.get(int(cls))
            if label is None or (categories and label not in categories):
                continue
            x1, y1, x2, y2 = (float(v) for v in xyxy)
            if not self._valid_geometry(label, x1, y1, x2, y2, img_w, img_h):
                continue
            out.append(
                RawDetection(label, ID_BY_NAME[label], float(score), x1, y1, x2, y2, source)
            )
        return out

    @staticmethod
    def _min_conf(d: RawDetection, base_conf: float) -> float:
        m = max(base_conf, config.CLASS_MIN_CONF.get(d.label, 0.0))
        if d.source == "coco":
            m = max(m, config.COCO_MIN_CONF, config.COCO_CLASS_MIN_CONF.get(d.label, 0.0))
        return m

    def predict(
        self,
        image: Image.Image,
        conf: float | None = None,
        iou: float | None = None,
        categories: set[str] | None = None,
    ) -> tuple[list[RawDetection], float]:
        if not self.loaded:
            raise RuntimeError("Model belum dimuat")

        bgr = np.asarray(image.convert("RGB"))[:, :, ::-1]  # Ultralytics: BGR
        base_conf = conf if conf is not None else config.DEFAULT_CONF
        iou_thr = iou if iou is not None else config.DEFAULT_IOU

        start = time.perf_counter()
        dets = self._run(
            self._model, self._class_map, bgr, base_conf, iou_thr, categories, "custom"
        )
        if self._coco is not None:
            coco = self._run(
                self._coco, self._coco_map, bgr, base_conf, iou_thr, categories, "coco"
            )
            dets = [d for d in dets if d.confidence >= self._min_conf(d, base_conf)]
            coco = [d for d in coco if d.confidence >= self._min_conf(d, base_conf)]
            dets = merge_detections(dets, coco, config.HYBRID_MERGE_IOU)
        elapsed = (time.perf_counter() - start) * 1000

        out = [d for d in dets if d.confidence >= self._min_conf(d, base_conf)]
        out.sort(key=lambda d: d.confidence, reverse=True)
        return out, elapsed


def load_image(data: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(data))
    img = ImageOps.exif_transpose(img)  # hormati rotasi foto dari HP
    return img.convert("RGB")


def draw_detections(image: Image.Image, dets: list[RawDetection]) -> Image.Image:
    canvas = np.asarray(image.convert("RGB")).copy()[:, :, ::-1].copy()
    h, w = canvas.shape[:2]
    thick = max(2, round(max(h, w) / 400))
    scale = max(0.5, max(h, w) / 1400)

    for d in dets:
        color = _hex_to_bgr(COLOR_BY_NAME[d.label])
        p1, p2 = (int(d.x1), int(d.y1)), (int(d.x2), int(d.y2))
        cv2.rectangle(canvas, p1, p2, color, thick, cv2.LINE_AA)
        text = f"{d.label} {d.confidence:.0%}"
        (tw, th), base = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, scale, 1)
        top = max(p1[1] - th - base - 4, 0)
        cv2.rectangle(canvas, (p1[0], top), (p1[0] + tw + 6, top + th + base + 4), color, -1)
        cv2.putText(
            canvas, text, (p1[0] + 3, top + th + 1),
            cv2.FONT_HERSHEY_SIMPLEX, scale, (255, 255, 255), 1, cv2.LINE_AA,
        )
    return Image.fromarray(canvas[:, :, ::-1])


detector = Detector()