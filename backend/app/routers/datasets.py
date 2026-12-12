from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AnalysisSession, Dataset
from app.schemas import (
    DatasetComparisonResponse,
    DatasetListItem,
    DatasetResponse,
    DatasetUpdate,
    SessionCreate,
    SessionResponse,
)
from app.services.analyzer import analyze_file, compare_profiles

router = APIRouter(prefix="/api", tags=["Datasets & History"])


def _extract_totals(profile: dict) -> tuple[int, int, int, int, int]:
    overview = profile.get("overview", {})
    columns = profile.get("columns", [])
    row_count = int(overview.get("rows", 0))
    column_count = int(overview.get("columns", 0))
    duplicate_rows = int(overview.get("duplicate_rows", 0))
    total_missing = sum(int(col.get("missing_count", 0)) for col in columns)
    total_outliers = sum(
        int(col.get("stats", {}).get("outlier_count", 0)) for col in columns
    )
    return row_count, column_count, duplicate_rows, total_missing, total_outliers


@router.post("/datasets", response_model=DatasetResponse, status_code=status.HTTP_201_CREATED)
async def create_dataset(
    file: UploadFile = File(...),
    name: Optional[str] = Form(default=None),
    notes: Optional[str] = Form(default=None),
    previous_dataset_id: Optional[int] = Form(default=None),
    auto_link_previous: bool = Form(default=True),
    db: Session = Depends(get_db),
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided.")

    contents = await file.read()
    try:
        profile = analyze_file(contents, file.filename)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to process file: {str(e)}")

    dataset_name = (name or file.filename).strip()

    resolved_prev_id = previous_dataset_id
    if resolved_prev_id is not None:
        prev_exists = db.query(Dataset).filter(Dataset.id == resolved_prev_id).first()
        if not prev_exists:
            raise HTTPException(
                status_code=404, detail=f"Previous dataset {resolved_prev_id} not found."
            )
    elif auto_link_previous:
        latest_same_name = (
            db.query(Dataset)
            .filter(Dataset.name == dataset_name)
            .order_by(Dataset.id.desc())
            .first()
        )
        if latest_same_name:
            resolved_prev_id = latest_same_name.id

    row_count, column_count, duplicate_rows, total_missing, total_outliers = _extract_totals(
        profile
    )

    dataset = Dataset(
        name=dataset_name,
        filename=file.filename,
        notes=notes,
        previous_dataset_id=resolved_prev_id,
        row_count=row_count,
        column_count=column_count,
        duplicate_rows=duplicate_rows,
        total_missing=total_missing,
        total_outliers=total_outliers,
        profile_data=profile,
    )
    db.add(dataset)
    db.commit()
    db.refresh(dataset)
    return dataset


@router.get("/datasets", response_model=list[DatasetListItem])
def list_datasets(
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Dataset)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            (Dataset.name.ilike(pattern)) | (Dataset.filename.ilike(pattern))
        )
    return query.order_by(Dataset.created_at.desc(), Dataset.id.desc()).all()


@router.get("/datasets/{dataset_id}", response_model=DatasetResponse)
def get_dataset(dataset_id: int, db: Session = Depends(get_db)):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return dataset


@router.patch("/datasets/{dataset_id}", response_model=DatasetResponse)
def update_dataset(
    dataset_id: int,
    payload: DatasetUpdate,
    db: Session = Depends(get_db),
):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "previous_dataset_id" in updates and updates["previous_dataset_id"] is not None:
        if updates["previous_dataset_id"] == dataset_id:
            raise HTTPException(
                status_code=400, detail="A dataset cannot reference itself as previous."
            )
        prev_ds = (
            db.query(Dataset).filter(Dataset.id == updates["previous_dataset_id"]).first()
        )
        if not prev_ds:
            raise HTTPException(status_code=404, detail="Referenced previous dataset not found.")

    for field, value in updates.items():
        setattr(dataset, field, value)

    db.commit()
    db.refresh(dataset)
    return dataset


@router.delete("/datasets/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset(dataset_id: int, db: Session = Depends(get_db)):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    db.query(Dataset).filter(Dataset.previous_dataset_id == dataset_id).update(
        {Dataset.previous_dataset_id: None}
    )

    db.delete(dataset)
    db.commit()
    return None


@router.get("/datasets/{dataset_id}/compare", response_model=DatasetComparisonResponse)
def compare_dataset_version(
    dataset_id: int,
    previous_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    current = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not current:
        raise HTTPException(status_code=404, detail="Current dataset not found.")

    target_prev_id = previous_id if previous_id is not None else current.previous_dataset_id
    if target_prev_id is None:
        raise HTTPException(
            status_code=400,
            detail="No previous dataset linked. Pass ?previous_id=<id> or link one first.",
        )

    previous = db.query(Dataset).filter(Dataset.id == target_prev_id).first()
    if not previous:
        raise HTTPException(status_code=404, detail="Previous dataset not found.")

    comparison = compare_profiles(previous.profile_data, current.profile_data)
    return {
        "previous_dataset_id": previous.id,
        "previous_name": previous.name,
        "current_dataset_id": current.id,
        "current_name": current.name,
        "improvements": comparison["improvements"],
        "column_diffs": comparison["column_diffs"],
    }


@router.post(
    "/datasets/{dataset_id}/sessions",
    response_model=SessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_analysis_session(
    dataset_id: int,
    payload: SessionCreate,
    db: Session = Depends(get_db),
):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    session_entry = AnalysisSession(
        dataset_id=dataset_id,
        label=payload.label,
        summary=payload.summary,
    )
    db.add(session_entry)
    db.commit()
    db.refresh(session_entry)
    return session_entry


@router.get("/datasets/{dataset_id}/sessions", response_model=list[SessionResponse])
def list_analysis_sessions(dataset_id: int, db: Session = Depends(get_db)):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    return (
        db.query(AnalysisSession)
        .filter(AnalysisSession.dataset_id == dataset_id)
        .order_by(AnalysisSession.created_at.desc(), AnalysisSession.id.desc())
        .all()
    )


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_analysis_session(session_id: int, db: Session = Depends(get_db)):
    session_entry = (
        db.query(AnalysisSession).filter(AnalysisSession.id == session_id).first()
    )
    if not session_entry:
        raise HTTPException(status_code=404, detail="Analysis session not found.")

    db.delete(session_entry)
    db.commit()
    return None 