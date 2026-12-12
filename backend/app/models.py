from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import relationship
from app.database import Base


def utc_now():
    return datetime.now(timezone.utc)


class Dataset(Base):
    __tablename__ = "datasets"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    filename = Column(String(255), nullable=False)
    notes = Column(Text, nullable=True)

    # Links an updated upload to an earlier dataset version for comparison
    previous_dataset_id = Column(Integer, ForeignKey("datasets.id"), nullable=True)

    row_count = Column(Integer, nullable=False)
    column_count = Column(Integer, nullable=False)
    duplicate_rows = Column(Integer, nullable=False)
    total_missing = Column(Integer, nullable=False)
    total_outliers = Column(Integer, nullable=False)

    profile_data = Column(JSON, nullable=False)

    created_at = Column(DateTime, default=utc_now, nullable=False)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    previous_dataset = relationship("Dataset", remote_side=[id], uselist=False)
    sessions = relationship(
        "AnalysisSession", back_populates="dataset", cascade="all, delete-orphan"
    )


class AnalysisSession(Base):
    __tablename__ = "analysis_sessions"

    id = Column(Integer, primary_key=True, index=True)
    dataset_id = Column(Integer, ForeignKey("datasets.id"), nullable=False, index=True)
    label = Column(String(255), nullable=False)
    summary = Column(JSON, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    dataset = relationship("Dataset", back_populates="sessions")