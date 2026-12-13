"""
FastAPI ML Prediction Service for Agri Mandi AI Negotiator.
"""

from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from prediction.predictor import MandiPredictor

app = FastAPI(
    title="Agri Mandi AI Negotiator — ML Price Prediction Service",
    description="Standalone FastAPI service for mandi price prediction, evaluation metadata, and live market ingestion.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

predictor = MandiPredictor()


class PricePredictionRequest(BaseModel):
    commodity: str = Field(..., min_length=1, description="Crop/commodity name")
    variety: str = Field(..., min_length=1, description="Crop variety")
    grade: str = Field(..., min_length=1, description="Crop quality grade")
    state: str = Field(..., min_length=1, description="State name")
    mandi: str = Field(..., min_length=1, description="Target mandi name")
    distance_km: float = Field(..., ge=0, le=3000, description="Distance in km")
    arrivals_qtl: float = Field(..., ge=0, description="Market arrivals in quintals")
    buyer_demand_score: float = Field(..., ge=0.0, le=1.0, description="Normalized demand index (0.0 to 1.0)")


@app.get("/health")
def health_check():
    status = predictor.ingestion.get_status()
    return {
        "status": "ok" if predictor.is_ready() else "degraded",
        "model_loaded": predictor.is_ready(),
        "model_version": predictor.metadata.get("model_version", "2.0.0"),
        "demand_score_scale": "0.0-1.0",
        "data_source": status["active_source"],
        "is_demo_data": not status["live_data_available"],
        "live_data_available": status["live_data_available"],
    }


@app.get("/meta")
def get_meta():
    return predictor.get_meta()


@app.get("/evaluation")
def get_evaluation():
    return predictor.get_evaluation_report()


@app.get("/live-market")
def get_live_market(
    commodity: Optional[str] = Query(None),
    state: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
):
    return predictor.get_live_market(commodity=commodity, state=state, limit=limit)


@app.post("/predict")
def predict_price(payload: PricePredictionRequest):
    if not predictor.is_ready():
        raise HTTPException(
            status_code=503,
            detail="ML model is not loaded. Run training/train_model.py first.",
        )
    try:
        return predictor.predict(
            commodity=payload.commodity,
            variety=payload.variety,
            grade=payload.grade,
            state=payload.state,
            mandi=payload.mandi,
            distance_km=payload.distance_km,
            arrivals_qtl=payload.arrivals_qtl,
            buyer_demand_score=payload.buyer_demand_score,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction error: {str(exc)}") from exc


@app.get("/price-history")
def price_history(
    commodity: str = Query(..., min_length=1),
    state: Optional[str] = Query(None),
    mandi: Optional[str] = Query(None),
    limit: int = Query(30, ge=1, le=120),
):
    return predictor.get_price_history(
        commodity=commodity,
        state=state,
        mandi=mandi,
        limit=limit,
    )
