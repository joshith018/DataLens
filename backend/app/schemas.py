from datetime import datetime
from typing import Any, Optional
from pydantic import BaseModel, ConfigDict


class DatasetUpdate(BaseModel):
    name: Optional[str] = None
    notes: Optional[str] = None
    previous_dataset_id: Optional[int] = None


class DatasetResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    filename: str
    notes: Optional[str]
    previous_dataset_id: Optional[int]
    row_count: int
    column_count: int
    duplicate_rows: int
    total_missing: int
    total_outliers: int
    profile_data: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class DatasetListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    filename: str
    previous_dataset_id: Optional[int]
    row_count: int
    column_count: int
    duplicate_rows: int
    total_missing: int
    total_outliers: int
    created_at: datetime


class DatasetComparisonResponse(BaseModel):
    previous_dataset_id: int
    previous_name: str
    current_dataset_id: int
    current_name: str
    improvements: dict[str, Any]
    column_diffs: list[dict[str, Any]]


class SessionCreate(BaseModel):
    label: str
    summary: dict[str, Any]


class SessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    dataset_id: int
    label: str
    summary: dict[str, Any]
    created_at: datetime