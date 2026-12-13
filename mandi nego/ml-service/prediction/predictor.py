"""
Prediction & Market History Service for Agri Mandi AI Negotiator.
"""

import json
import os
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import joblib
import pandas as pd

from datasets.live_ingestion import MarketDataIngestionLayer

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL_PATH = os.path.join(BASE_DIR, "models", "mandi_price_model.joblib")
MODEL_META_PATH = os.path.join(BASE_DIR, "models", "model_metadata.json")
EVAL_REPORT_PATH = os.path.join(BASE_DIR, "models", "evaluation_report.json")


class MandiPredictor:
    """Loads trained Joblib pipeline and serves calibrated price predictions & history."""

    def __init__(self):
        self.model = None
        self.metadata: Dict[str, Any] = {}
        self.eval_report: Dict[str, Any] = {}
        self.dataset_df: Optional[pd.DataFrame] = None
        self.ingestion = MarketDataIngestionLayer()
        self._load_artifacts()

    def _load_artifacts(self) -> None:
        if os.path.exists(MODEL_PATH):
            self.model = joblib.load(MODEL_PATH)
        if os.path.exists(MODEL_META_PATH):
            with open(MODEL_META_PATH, "r", encoding="utf-8") as f:
                self.metadata = json.load(f)
        if os.path.exists(EVAL_REPORT_PATH):
            with open(EVAL_REPORT_PATH, "r", encoding="utf-8") as f:
                self.eval_report = json.load(f)
        try:
            bundle = self.ingestion.load_training_dataset()
            self.dataset_df = bundle["dataframe"]
        except FileNotFoundError:
            self.dataset_df = None

    def is_ready(self) -> bool:
        return self.model is not None

    def get_meta(self) -> Dict[str, Any]:
        ingestion_status = self.ingestion.get_status()
        return {
            "model_loaded": self.is_ready(),
            "model_version": self.metadata.get("model_version", "2.0.0"),
            "selected_model": self.metadata.get("selected_model"),
            "demand_score_scale": self.metadata.get("demand_score_scale", "0.0-1.0"),
            "metrics": self.metadata.get("metrics", {}),
            "unseen_mandi_metrics": self.metadata.get("unseen_mandi_metrics", {}),
            "trained_at": self.metadata.get("trained_at"),
            "is_demo_data": not ingestion_status["live_data_available"],
            "data_source": ingestion_status["active_source"],
            "status_label": ingestion_status["status_label"],
            "last_updated_at": ingestion_status["last_updated_at"],
            "commodities": self.metadata.get("commodities", []),
            "grades": self.metadata.get("grades", []),
            "states": self.metadata.get("states", []),
            "mandis": self.metadata.get("mandis", []),
            "state_mandis": self.metadata.get("state_mandis", {}),
            "commodity_stats": self.metadata.get("commodity_stats", {}),
        }

    def get_evaluation_report(self) -> Dict[str, Any]:
        return self.eval_report

    def get_live_market(
        self,
        commodity: Optional[str] = None,
        state: Optional[str] = None,
        limit: int = 50,
    ) -> Dict[str, Any]:
        return self.ingestion.fetch_live_market_data(commodity=commodity, state=state, limit=limit)

    def _compute_trend(self, commodity: str, state: Optional[str] = None) -> Dict[str, Any]:
        if self.dataset_df is None or self.dataset_df.empty:
            return {"trend": "Stable", "change_pct": 0.0}

        sub = self.dataset_df[self.dataset_df["commodity"] == commodity]
        if state and not sub[sub["state"] == state].empty:
            sub = sub[sub["state"] == state]
        if sub.empty:
            return {"trend": "Stable", "change_pct": 0.0}

        sub = sub.sort_values("date")
        daily = sub.groupby("date")["modal_price"].mean().reset_index()
        if len(daily) < 4:
            return {"trend": "Stable", "change_pct": 0.0}

        recent_avg = float(daily.tail(3)["modal_price"].mean())
        prior_avg = (
            float(daily.iloc[-7:-3]["modal_price"].mean())
            if len(daily) >= 7
            else float(daily.head(3)["modal_price"].mean())
        )
        if prior_avg <= 0:
            return {"trend": "Stable", "change_pct": 0.0}

        change_pct = ((recent_avg - prior_avg) / prior_avg) * 100.0
        if change_pct >= 1.5:
            trend = "Increasing"
        elif change_pct <= -1.5:
            trend = "Decreasing"
        else:
            trend = "Stable"

        return {"trend": trend, "change_pct": round(change_pct, 2)}

    def predict(
        self,
        commodity: str,
        variety: str,
        grade: str,
        state: str,
        mandi: str,
        distance_km: float,
        arrivals_qtl: float,
        buyer_demand_score: float,
    ) -> Dict[str, Any]:
        if not self.is_ready():
            raise RuntimeError("Trained ML model is not loaded. Run training/train_model.py first.")
        if not (0.0 <= float(buyer_demand_score) <= 1.0):
            raise ValueError("buyer_demand_score must be between 0.0 and 1.0")

        input_df = pd.DataFrame(
            [
                {
                    "commodity": commodity,
                    "variety": variety,
                    "grade": grade,
                    "state": state,
                    "mandi": mandi,
                    "distance_km": float(distance_km),
                    "arrivals_qtl": float(arrivals_qtl),
                    "buyer_demand_score": float(buyer_demand_score),
                }
            ]
        )

        predicted_modal = float(self.model.predict(input_df)[0])
        predicted_modal = max(100.0, round(predicted_modal, 2))

        per_comm = self.metadata.get("per_commodity_metrics", {}).get(commodity, {})
        mae = float(per_comm.get("mae") or self.metadata.get("metrics", {}).get("mae", predicted_modal * 0.04))
        rmse = float(per_comm.get("rmse") or self.metadata.get("metrics", {}).get("rmse", predicted_modal * 0.05))
        p90_err = float(per_comm.get("p90_abs_error") or rmse * 1.28)

        known_commodity = commodity in self.metadata.get("commodities", [])
        known_mandi = mandi in self.metadata.get("mandis", [])
        unseen_penalty = 1.0 if (known_commodity and known_mandi) else (1.25 if known_commodity else 1.5)
        uncertainty_band = max(round(p90_err * unseen_penalty, 2), round(predicted_modal * 0.035, 2))

        est_min = round(max(100.0, predicted_modal - uncertainty_band), 2)
        est_max = round(predicted_modal + uncertainty_band, 2)

        trend_info = self._compute_trend(commodity, state)
        trend_multiplier = (
            1.03 if trend_info["trend"] == "Increasing" else (0.99 if trend_info["trend"] == "Decreasing" else 1.01)
        )
        recommended_selling = round(predicted_modal * trend_multiplier, 2)
        suggested_floor = round(predicted_modal * 0.94, 2)

        # Calibrated confidence score penalizes unseen mandis/commodities and wide uncertainty
        rel_width = min(0.5, uncertainty_band / max(predicted_modal, 1.0))
        calibrated_conf = max(0.35, min(0.92, (0.92 - rel_width) / unseen_penalty))

        return {
            "predicted_modal_price": predicted_modal,
            "estimated_min_price": est_min,
            "estimated_max_price": est_max,
            "recommended_selling_price": recommended_selling,
            "suggested_negotiation_floor": suggested_floor,
            "market_trend": trend_info["trend"],
            "trend_change_pct": trend_info["change_pct"],
            "uncertainty_range": uncertainty_band,
            "confidence_score": round(calibrated_conf, 2),
            "uncertainty_note": "Interval calibrated on held-out synthetic demo residuals; use live mandi quotes to verify.",
            "model_version": self.metadata.get("model_version", "2.0.0"),
            "model_name": self.metadata.get("selected_model", "Unknown"),
            "model_mae": round(mae, 2),
            "model_rmse": round(rmse, 2),
            "demand_score_scale": "0.0-1.0",
            "is_demo_data": True,
            "data_source": "DEMO_SYNTHETIC_APMC",
            "predicted_at": datetime.now(timezone.utc).isoformat(),
        }

    def get_price_history(
        self,
        commodity: str,
        state: Optional[str] = None,
        mandi: Optional[str] = None,
        limit: int = 30,
    ) -> Dict[str, Any]:
        if self.dataset_df is None or self.dataset_df.empty:
            return {
                "commodity": commodity,
                "records": [],
                "is_demo_data": True,
                "data_source": "DEMO_SYNTHETIC_APMC",
            }

        sub = self.dataset_df[self.dataset_df["commodity"] == commodity]
        exact_mandi_match = False
        if state:
            state_sub = sub[sub["state"] == state]
            if not state_sub.empty:
                sub = state_sub
        if mandi:
            mandi_sub = sub[sub["mandi"] == mandi]
            if not mandi_sub.empty:
                sub = mandi_sub
                exact_mandi_match = True

        if sub.empty:
            return {
                "commodity": commodity,
                "records": [],
                "exact_mandi_match": False,
                "is_demo_data": True,
                "data_source": "DEMO_SYNTHETIC_APMC",
            }

        grouped = (
            sub.groupby("date", as_index=False)
            .agg(
                min_price=("min_price", "mean"),
                modal_price=("modal_price", "mean"),
                max_price=("max_price", "mean"),
                arrivals_qtl=("arrivals_qtl", "mean"),
            )
            .sort_values("date")
            .tail(limit)
        )

        records = [
            {
                "date": str(row["date"]),
                "min_price": round(float(row["min_price"]), 2),
                "modal_price": round(float(row["modal_price"]), 2),
                "max_price": round(float(row["max_price"]), 2),
                "arrivals_qtl": round(float(row["arrivals_qtl"]), 1),
            }
            for _, row in grouped.iterrows()
        ]

        return {
            "commodity": commodity,
            "state": state,
            "mandi": mandi,
            "exact_mandi_match": exact_mandi_match,
            "records": records,
            "is_demo_data": True,
            "data_source": "DEMO_SYNTHETIC_APMC",
        }
