from __future__ import annotations
import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = BACKEND_DIR.parent
DATASET_DIR = ROOT_DIR / "dataset"

load_dotenv(BACKEND_DIR / ".env")

def _path(value: str) -> Path:
    p = Path(value)
    return p if p.is_absolute() else (BACKEND_DIR / p)

# Semua kategori yang dikenal (termasuk yang dinonaktifkan). Warna kategori
# nonaktif tetap disimpan supaya riwayat lama tetap tampil dengan warnanya.
ALL_CATEGORIES: list[dict[str, str]] = [
    {"name": "Kursi", "color": "#6478e8"},
    {"name": "Meja", "color": "#d69b42"},
    {"name": "Papan tulis", "color": "#299c83"},
    {"name": "Laptop", "color": "#bc78d4"},
    {"name": "Lemari", "color": "#dc7777"},
    {"name": "Buku", "color": "#e0679a"},
    {"name": "Tas", "color": "#4aa3c9"},
    {"name": "Botol", "color": "#7cb342"},
    {"name": "Jam", "color": "#f0883e"},
    {"name": "Ponsel", "color": "#8e7cc3"},
    {"name": "Monitor", "color": "#3f8f8f"},
    {"name": "Keyboard", "color": "#a1887f"},
    {"name": "Mouse", "color": "#c0a030"},
    {"name": "Gunting", "color": "#d1495b"},
]

# Kategori yang dimatikan: tidak dideteksi (best.pt maupun COCO), tidak
# dihitung, tidak digambar, tidak masuk riwayat, dan tidak muncul di
# /api/categories atau missing_categories. Untuk mengaktifkan lagi, hapus
# namanya dari sini (atau timpa lewat .env, contoh: DISABLED_CATEGORIES=
# kosong = semua aktif) lalu restart backend.
DISABLED_CATEGORIES: set[str] = {
    s.strip()
    for s in os.getenv("DISABLED_CATEGORIES", "Monitor").split(",")
    if s.strip()
}

# Kategori aktif (yang dipakai di seluruh backend & dikirim ke frontend).
CATEGORIES: list[dict[str, str]] = [
    c for c in ALL_CATEGORIES if c["name"] not in DISABLED_CATEGORIES
]

COCO_ALIASES: dict[str, str] = {
    "chair": "Kursi", "bench": "Kursi", "couch": "Kursi",
    "dining table": "Meja", "desk": "Meja", "table": "Meja",
    "laptop": "Laptop",
    "whiteboard": "Papan tulis", "blackboard": "Papan tulis",
    "cabinet": "Lemari", "wardrobe": "Lemari", "closet": "Lemari",
    "book": "Buku",
    "backpack": "Tas", "handbag": "Tas",
    "bottle": "Botol",
    "clock": "Jam",
    "cell phone": "Ponsel",
    "tv": "Monitor", "monitor": "Monitor",
    "keyboard": "Keyboard",
    "mouse": "Mouse",
    "scissors": "Gunting",
}
COCO_ALIASES = {k: v for k, v in COCO_ALIASES.items() if v not in DISABLED_CATEGORIES}

MODEL_PATH = _path(os.getenv("MODEL_PATH", "models/best.pt"))
FALLBACK_MODEL = os.getenv("FALLBACK_MODEL", "yolov8s.pt")
DEFAULT_CONF = float(os.getenv("DEFAULT_CONF", "0.25"))
DEFAULT_IOU = float(os.getenv("DEFAULT_IOU", "0.45"))

# Batas confidence minimum per kategori. Deteksi kategori ini di bawah nilainya
# dibuang (tidak dihitung, tidak digambar, tidak masuk riwayat). Kategori yang
# tidak ada di sini cukup memakai DEFAULT_CONF / nilai conf dari request.
# Bisa ditimpa lewat .env, contoh: CLASS_MIN_CONF=Papan tulis=0.9,Meja=0.5
CLASS_MIN_CONF: dict[str, float] = {
    "Papan tulis": 0.90,  # pintu sering terdeteksi papan tulis di ~80%
    "Jam": 0.25,  # jam tetap muncul mulai 25%
}


def _parse_class_conf(value: str) -> dict[str, float]:
    out: dict[str, float] = {}
    for part in value.split(","):
        name, sep, num = part.partition("=")
        if sep and name.strip():
            out[name.strip()] = float(num)
    return out


CLASS_MIN_CONF.update(_parse_class_conf(os.getenv("CLASS_MIN_CONF", "")))


def _bool(value: str) -> bool:
    return value.strip().lower() in {"1", "true", "yes", "on", "ya"}


# ---------------------------------------------------------------------------
# Mode hybrid: best.pt + model COCO (FALLBACK_MODEL) dijalankan pada foto yang
# sama lalu hasilnya digabung, supaya objek yang terlewat oleh best.pt bisa
# ditambal COCO. Matikan dengan HYBRID_MODE=0 di .env untuk kembali ke
# best.pt saja. Biaya: ~2x waktu inferensi per foto.
# ---------------------------------------------------------------------------
HYBRID_MODE = _bool(os.getenv("HYBRID_MODE", "1"))

# Nama kelas COCO (persis seperti di yolov8s.pt) -> kategori Detekta.
# Lemari dan Papan tulis tidak punya padanan di COCO, jadi hanya dari best.pt.
HYBRID_COCO_MAP: dict[str, str] = {
    "chair": "Kursi",
    "dining table": "Meja",
    "laptop": "Laptop",
    "book": "Buku",
    "backpack": "Tas",
    "handbag": "Tas",
    "bottle": "Botol",
    "clock": "Jam",
    "cell phone": "Ponsel",
    "tv": "Monitor",
    "keyboard": "Keyboard",
    "mouse": "Mouse",
    "scissors": "Gunting",
}
HYBRID_COCO_MAP = {
    k: v for k, v in HYBRID_COCO_MAP.items() if v not in DISABLED_CATEGORIES
}

# Kalau kotak COCO dan kotak best.pt berkategori sama tumpang tindih dengan
# IoU >= nilai ini, dianggap objek yang sama -> yang confidence-nya lebih
# tinggi saja yang dipakai. Turunkan (mis. 0.4) kalau masih ada kotak ganda.
HYBRID_MERGE_IOU = float(os.getenv("HYBRID_MERGE_IOU", "0.5"))

# Confidence minimum khusus kotak dari COCO (berlaku bersama CLASS_MIN_CONF,
# diambil yang paling tinggi). Naikkan kalau COCO menambah deteksi palsu.
COCO_MIN_CONF = float(os.getenv("COCO_MIN_CONF", "0.30"))
# Per kategori khusus COCO, contoh di .env: COCO_CLASS_MIN_CONF=Buku=0.5,Tas=0.4
COCO_CLASS_MIN_CONF: dict[str, float] = {}
COCO_CLASS_MIN_CONF.update(_parse_class_conf(os.getenv("COCO_CLASS_MIN_CONF", "")))
IMGSZ = int(os.getenv("IMGSZ", "640"))
DEVICE = os.getenv("DEVICE") or None
MAX_UPLOAD_BYTES = int(float(os.getenv("MAX_UPLOAD_MB", "10")) * 1024 * 1024)
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if o.strip()
]

STORAGE_DIR = BACKEND_DIR / "storage"
UPLOAD_DIR = STORAGE_DIR / "uploads"
RESULT_DIR = STORAGE_DIR / "results"
DB_PATH = STORAGE_DIR / "history.db"
for _d in (UPLOAD_DIR, RESULT_DIR):
    _d.mkdir(parents=True, exist_ok=True)
