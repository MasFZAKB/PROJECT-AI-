from __future__ import annotations
from pydantic import BaseModel, Field

class BBox(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float

class BBoxNorm(BaseModel):
    x: float
    y: float
    w: float
    h: float

class Detection(BaseModel):
    label: str
    class_id: int
    confidence: float
    color: str
    bbox: BBox
    bbox_norm: BBoxNorm
    source: str = "custom"  # "custom" (best.pt) atau "coco" (mode hybrid)

class ModelInfo(BaseModel):
    mode: str
    name: str
    supported_categories: list[str]
    missing_categories: list[str]

class DetectResponse(BaseModel):
    id: int | None
    filename: str
    width: int
    height: int
    total: int
    counts: dict[str, int]
    detections: list[Detection]
    original_url: str | None
    annotated_url: str | None
    inference_ms: float
    model: ModelInfo
    created_at: str | None = None

class HistoryItem(BaseModel):
    id: int
    filename: str
    created_at: str
    total: int
    counts: dict[str, int]
    annotated_url: str | None
    model_mode: str

class HistoryList(BaseModel):
    items: list[HistoryItem]
    total: int

class DeleteManyRequest(BaseModel):
    ids: list[int] = Field(..., min_length=1, max_length=500)

class DeleteResult(BaseModel):
    deleted: int
    ids: list[int]
