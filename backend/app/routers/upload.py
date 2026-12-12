from fastapi import APIRouter, File, HTTPException, UploadFile
from app.services.analyzer import analyze_file

router = APIRouter(prefix="/api", tags=["Dataset"])


@router.post("/upload")
async def upload_dataset(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided.")

    try:
        contents = await file.read()
        result = analyze_file(contents, file.filename)
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to process file: {str(e)}")