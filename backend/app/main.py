from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import Base, engine
from app.routers import datasets, upload

Base.metadata.create_all(bind=engine)

app = FastAPI(title="DataLens API", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(upload.router)
app.include_router(datasets.router)


@app.get("/")
def health_check():
    return {"status": "ok", "message": "DataLens backend is running"}