"""
Reproducible ML Training Pipeline for Agri Mandi AI Negotiator.

Improvements:
1. Consistent 0.0-1.0 buyer_demand_score scale (normalized via live_ingestion).
2. Chronological train/test split (oldest 80% train, newest 20% test).
3. Unseen-mandi generalization evaluation.
4. Baseline (DummyRegressor) vs GradientBoostingRegressor vs RandomForestRegressor.
5. Per-commodity MAE, RMSE, R2 breakdown + calibrated residual uncertainty.
"""

import json
import os
import sys
from datetime import datetime, timezone
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)

from datasets.live_ingestion import MarketDataIngestionLayer  # noqa: E402

MODELS_DIR = os.path.join(BASE_DIR, "models")
MODEL_PATH = os.path.join(MODELS_DIR, "mandi_price_model.joblib")
EVAL_REPORT_PATH = os.path.join(MODELS_DIR, "evaluation_report.json")
MODEL_META_PATH = os.path.join(MODELS_DIR, "model_metadata.json")

MODEL_VERSION = "2.0.0"
CATEGORICAL_FEATURES: List[str] = ["commodity", "variety", "grade", "state", "mandi"]
NUMERIC_FEATURES: List[str] = ["distance_km", "arrivals_qtl", "buyer_demand_score"]
ALL_FEATURES: List[str] = CATEGORICAL_FEATURES + NUMERIC_FEATURES
TARGET_COLUMN = "modal_price"


def build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL_FEATURES),
            ("num", StandardScaler(), NUMERIC_FEATURES),
        ]
    )


def compute_metrics(y_true: pd.Series, preds: np.ndarray) -> Dict[str, float]:
    mae = float(mean_absolute_error(y_true, preds))
    rmse = float(np.sqrt(mean_squared_error(y_true, preds)))
    r2 = float(r2_score(y_true, preds)) if len(y_true) > 1 else 0.0
    residuals = np.abs(np.asarray(y_true) - preds)
    p90_error = float(np.percentile(residuals, 90)) if len(residuals) > 0 else rmse
    return {
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "r2": round(r2, 4),
        "p90_abs_error": round(p90_error, 2),
    }


def train_and_evaluate() -> Dict[str, Any]:
    os.makedirs(MODELS_DIR, exist_ok=True)
    ingestion = MarketDataIngestionLayer()
    dataset_bundle = ingestion.load_training_dataset()
    df: pd.DataFrame = dataset_bundle["dataframe"].copy()

    required_cols = set(ALL_FEATURES + [TARGET_COLUMN, "min_price", "max_price", "date"])
    missing = required_cols - set(df.columns)
    if missing:
        raise ValueError(f"Dataset missing required columns: {sorted(missing)}")

    df = df.dropna(subset=ALL_FEATURES + [TARGET_COLUMN, "date"]).sort_values("date").reset_index(drop=True)

    # 1. Chronological Split (oldest 80% -> newest 20%)
    split_idx = int(len(df) * 0.8)
    train_df = df.iloc[:split_idx]
    test_df = df.iloc[split_idx:]

    X_train, y_train = train_df[ALL_FEATURES], train_df[TARGET_COLUMN]
    X_test, y_test = test_df[ALL_FEATURES], test_df[TARGET_COLUMN]

    candidates = {
        "BaselineDummyMean": DummyRegressor(strategy="mean"),
        "GradientBoostingRegressor": GradientBoostingRegressor(
            n_estimators=200,
            learning_rate=0.08,
            max_depth=5,
            random_state=42,
        ),
        "RandomForestRegressor": RandomForestRegressor(
            n_estimators=150,
            max_depth=16,
            random_state=42,
            n_jobs=-1,
        ),
    }

    results: Dict[str, Dict[str, Any]] = {}
    trained_pipelines: Dict[str, Pipeline] = {}

    for name, estimator in candidates.items():
        pipeline = Pipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                ("regressor", estimator),
            ]
        )
        pipeline.fit(X_train, y_train)
        preds = pipeline.predict(X_test)
        metrics = compute_metrics(y_test, preds)
        results[name] = metrics
        trained_pipelines[name] = pipeline
        print(f"[Chrono {name}] MAE: {metrics['mae']}, RMSE: {metrics['rmse']}, R2: {metrics['r2']}")

    # Select best non-baseline model by lowest RMSE
    non_baseline = [k for k in results.keys() if k != "BaselineDummyMean"]
    best_name = min(non_baseline, key=lambda k: (results[k]["rmse"], -results[k]["r2"]))
    best_pipeline = trained_pipelines[best_name]
    best_metrics = results[best_name]
    best_preds = best_pipeline.predict(X_test)

    # 2. Per-commodity evaluation on chronological test set
    per_commodity_metrics: Dict[str, Dict[str, float]] = {}
    test_eval_df = test_df.copy()
    test_eval_df["pred"] = best_preds
    for commodity, grp in test_eval_df.groupby("commodity"):
        per_commodity_metrics[str(commodity)] = compute_metrics(grp[TARGET_COLUMN], grp["pred"].to_numpy())

    # 3. Unseen-mandi validation using GroupShuffleSplit on 'mandi'
    gss = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42)
    train_g_idx, test_g_idx = next(gss.split(df[ALL_FEATURES], df[TARGET_COLUMN], groups=df["mandi"]))
    unseen_pipeline = Pipeline(
        steps=[
            ("preprocessor", build_preprocessor()),
            ("regressor", clone(candidates[best_name])),
        ]
    )
    unseen_pipeline.fit(df.iloc[train_g_idx][ALL_FEATURES], df.iloc[train_g_idx][TARGET_COLUMN])
    unseen_preds = unseen_pipeline.predict(df.iloc[test_g_idx][ALL_FEATURES])
    unseen_mandi_metrics = compute_metrics(df.iloc[test_g_idx][TARGET_COLUMN], unseen_preds)
    print(f"[Unseen Mandi {best_name}] MAE: {unseen_mandi_metrics['mae']}, RMSE: {unseen_mandi_metrics['rmse']}, R2: {unseen_mandi_metrics['r2']}")

    # Refit selected model on full dataset? Keep chronological model or refit; we save best_pipeline
    # so held-out calibration metrics match the deployed model artifact honestly.
    joblib.dump(best_pipeline, MODEL_PATH)

    commodity_stats: Dict[str, Dict[str, Any]] = {}
    for commodity, grp in df.groupby("commodity"):
        commodity_stats[str(commodity)] = {
            "varieties": sorted(grp["variety"].dropna().unique().tolist()),
            "states": sorted(grp["state"].dropna().unique().tolist()),
            "mandis": sorted(grp["mandi"].dropna().unique().tolist()),
            "avg_modal": round(float(grp["modal_price"].mean()), 2),
            "avg_min": round(float(grp["min_price"].mean()), 2),
            "avg_max": round(float(grp["max_price"].mean()), 2),
            "avg_arrivals_qtl": round(float(grp["arrivals_qtl"].mean()), 2),
            "avg_demand_score": round(float(grp["buyer_demand_score"].mean()), 3),
        }

    state_mandis: Dict[str, List[str]] = {}
    for state, grp in df.groupby("state"):
        state_mandis[str(state)] = sorted(grp["mandi"].dropna().unique().tolist())

    trained_at = datetime.now(timezone.utc).isoformat()
    evaluation_report = {
        "model_version": MODEL_VERSION,
        "trained_at": trained_at,
        "dataset_source": dataset_bundle["data_source"],
        "is_demo_data": dataset_bundle["is_demo_data"],
        "demand_score_scale": "0.0-1.0",
        "dataset_note": "Evaluated chronologically and on unseen mandis using synthetic demo data. Metrics do not represent real-world live APMC accuracy.",
        "total_records": int(len(df)),
        "train_records": int(len(X_train)),
        "test_records": int(len(X_test)),
        "features": ALL_FEATURES,
        "target": TARGET_COLUMN,
        "chronological_models_compared": results,
        "selected_model": best_name,
        "selected_metrics": best_metrics,
        "unseen_mandi_metrics": unseen_mandi_metrics,
        "per_commodity_metrics": per_commodity_metrics,
    }

    with open(EVAL_REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(evaluation_report, f, indent=2)

    model_metadata = {
        "model_version": MODEL_VERSION,
        "trained_at": trained_at,
        "selected_model": best_name,
        "metrics": best_metrics,
        "unseen_mandi_metrics": unseen_mandi_metrics,
        "per_commodity_metrics": per_commodity_metrics,
        "demand_score_scale": "0.0-1.0",
        "is_demo_data": True,
        "data_source": dataset_bundle["data_source"],
        "features": ALL_FEATURES,
        "commodities": sorted(df["commodity"].dropna().unique().tolist()),
        "grades": sorted(df["grade"].dropna().unique().tolist()),
        "states": sorted(df["state"].dropna().unique().tolist()),
        "mandis": sorted(df["mandi"].dropna().unique().tolist()),
        "state_mandis": state_mandis,
        "commodity_stats": commodity_stats,
    }

    with open(MODEL_META_PATH, "w", encoding="utf-8") as f:
        json.dump(model_metadata, f, indent=2)

    print(f"Saved best model ({best_name} v{MODEL_VERSION}) to {MODEL_PATH}")
    return evaluation_report


if __name__ == "__main__":
    train_and_evaluate()
