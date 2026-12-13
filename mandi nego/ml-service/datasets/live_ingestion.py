"""
Data Ingestion Layer for Agri Mandi AI Negotiator.

Separates clearly labeled synthetic demo datasets from verified live market
data sources (e.g., Agmarknet / data.gov.in / e-NAM / partner JSON API).
"""

import json
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import pandas as pd
import requests

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEMO_DATASET_PATH = os.path.join(BASE_DIR, "datasets", "mandi_demo_dataset.csv")
DEMO_METADATA_PATH = os.path.join(BASE_DIR, "datasets", "demo_metadata.json")
LIVE_CACHE_PATH = os.path.join(BASE_DIR, "datasets", "live_market_cache.json")


def normalize_demand_score(series_or_val: Any) -> Any:
    """
    Standardize buyer_demand_score to the 0.0-1.0 scale.
    The synthetic APMC dataset uses 3.5-5.0; divide >1.0 values by 5.0.
    """
    if isinstance(series_or_val, pd.Series):
        return series_or_val.astype(float).apply(
            lambda x: round(min(1.0, max(0.0, x / 5.0 if x > 1.0 else x)), 4)
        )
    val = float(series_or_val)
    return round(min(1.0, max(0.0, val / 5.0 if val > 1.0 else val)), 4)


def normalize_market_record(raw: Dict[str, Any], source_name: str) -> Optional[Dict[str, Any]]:
    """Validate and normalize an incoming external market record (e.g., Agmarknet/data.gov.in)."""
    commodity = str(raw.get("commodity") or raw.get("Commodity") or "").strip()
    mandi = str(raw.get("mandi") or raw.get("market") or raw.get("Market") or "").strip()
    state = str(raw.get("state") or raw.get("State") or "").strip()
    date_str = str(raw.get("arrival_date") or raw.get("date") or raw.get("Arrival_Date") or "").strip()

    try:
        modal_price = float(raw.get("modal_price") or raw.get("Modal_Price") or 0)
        min_price = float(raw.get("min_price") or raw.get("Min_Price") or modal_price)
        max_price = float(raw.get("max_price") or raw.get("Max_Price") or modal_price)
    except (TypeError, ValueError):
        return None

    if not commodity or not mandi or modal_price <= 0:
        return None

    # Normalize price unit if quoted per kg (<100) vs per quintal
    if modal_price < 100:
        modal_price *= 100
        min_price *= 100
        max_price *= 100

    # Normalize date to YYYY-MM-DD
    norm_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        if date_str:
            try:
                norm_date = datetime.strptime(date_str[:10], fmt).strftime("%Y-%m-%d")
                break
            except ValueError:
                continue

    return {
        "date": norm_date,
        "commodity": commodity,
        "variety": str(raw.get("variety") or raw.get("Variety") or "Standard").strip(),
        "grade": str(raw.get("grade") or raw.get("Grade") or "Fair Average Quality (FAQ)").strip(),
        "state": state or "Unknown",
        "mandi": mandi,
        "min_price": round(min_price, 2),
        "max_price": round(max_price, 2),
        "modal_price": round(modal_price, 2),
        "arrivals_qtl": float(raw.get("arrivals_qtl") or 0),
        "data_source": source_name,
        "is_demo_data": False,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
    }


class MarketDataIngestionLayer:
    """Provides market datasets with explicit provenance and demo/live separation."""

    def __init__(self, live_source_url: Optional[str] = None, live_api_key: Optional[str] = None):
        self.live_source_url = live_source_url if live_source_url is not None else os.getenv("LIVE_MANDI_API_URL", "")
        self.live_api_key = live_api_key if live_api_key is not None else os.getenv("LIVE_MANDI_API_KEY", "")
        self.last_live_error: Optional[str] = None
        self.last_updated_at: Optional[str] = None

    def is_live_configured(self) -> bool:
        return bool(self.live_source_url and self.live_api_key)

    def get_status(self) -> Dict[str, Any]:
        return {
            "live_data_available": self.is_live_configured(),
            "active_source": "VERIFIED_LIVE_API" if self.is_live_configured() else "DEMO_SYNTHETIC",
            "status_label": (
                "Live Market API Connected"
                if self.is_live_configured()
                else "Demo Data (Live Market API Credentials Not Configured)"
            ),
            "last_updated_at": self.last_updated_at,
            "last_error": self.last_live_error,
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }

    def fetch_live_market_data(
        self,
        commodity: Optional[str] = None,
        state: Optional[str] = None,
        limit: int = 50,
    ) -> Dict[str, Any]:
        """Fetch, validate, normalize, deduplicate, and cache genuine live market records."""
        if not self.is_live_configured():
            return {
                "live_available": False,
                "records": [],
                "data_source": "LIVE_API_UNCONFIGURED",
                "message": "LIVE_MANDI_API_URL and LIVE_MANDI_API_KEY are not configured.",
            }

        params: Dict[str, Any] = {"api-key": self.live_api_key, "format": "json", "limit": limit}
        if commodity:
            params["filters[commodity]"] = commodity
        if state:
            params["filters[state]"] = state

        try:
            resp = requests.get(self.live_source_url, params=params, timeout=6)
            if resp.status_code == 429:
                self.last_live_error = "Rate limit exceeded on external market API (HTTP 429)"
                return {"live_available": False, "records": [], "error": self.last_live_error}
            resp.raise_for_status()
            payload = resp.json()
        except requests.RequestException as exc:
            self.last_live_error = f"Network/API error: {str(exc)}"
            return {"live_available": False, "records": [], "error": self.last_live_error}

        raw_records = payload.get("records") or payload.get("data") or []
        normalized: List[Dict[str, Any]] = []
        seen_keys = set()

        for item in raw_records:
            rec = normalize_market_record(item, "VERIFIED_LIVE_API")
            if not rec:
                continue
            dedup_key = (rec["date"], rec["commodity"].lower(), rec["mandi"].lower(), rec["variety"].lower())
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)
            normalized.append(rec)

        now_iso = datetime.now(timezone.utc).isoformat()
        self.last_updated_at = now_iso
        self.last_live_error = None
        self._merge_into_live_cache(normalized)

        return {
            "live_available": True,
            "records": normalized,
            "record_count": len(normalized),
            "data_source": "VERIFIED_LIVE_API",
            "fetched_at": now_iso,
        }

    def _merge_into_live_cache(self, new_records: List[Dict[str, Any]]) -> None:
        existing: List[Dict[str, Any]] = []
        if os.path.exists(LIVE_CACHE_PATH):
            try:
                with open(LIVE_CACHE_PATH, "r", encoding="utf-8") as f:
                    existing = json.load(f)
            except (json.JSONDecodeError, OSError):
                existing = []

        by_key = {
            (r["date"], r["commodity"].lower(), r["mandi"].lower(), r.get("variety", "").lower()): r
            for r in existing
            if isinstance(r, dict) and "date" in r
        }
        for rec in new_records:
            key = (rec["date"], rec["commodity"].lower(), rec["mandi"].lower(), rec["variety"].lower())
            by_key[key] = rec

        merged = sorted(by_key.values(), key=lambda x: x["date"], reverse=True)[:1000]
        with open(LIVE_CACHE_PATH, "w", encoding="utf-8") as f:
            json.dump(merged, f, indent=2)

    def load_training_dataset(self) -> Dict[str, Any]:
        """Load synthetic demo dataset with normalized 0.0-1.0 demand score and explicit source tag."""
        if not os.path.exists(DEMO_DATASET_PATH):
            raise FileNotFoundError(f"Demo dataset not found at {DEMO_DATASET_PATH}")

        df = pd.read_csv(DEMO_DATASET_PATH)
        if "buyer_demand_score" in df.columns:
            df["buyer_demand_score"] = normalize_demand_score(df["buyer_demand_score"])

        return {
            "dataframe": df,
            "is_demo_data": True,
            "data_source": "DEMO_SYNTHETIC_APMC",
            "source_label": "Demo Data (Synthetic APMC Reference Dataset)",
            "demand_score_scale": "0.0-1.0",
            "record_count": len(df),
            "loaded_at": datetime.now(timezone.utc).isoformat(),
        }

    def load_demo_metadata(self) -> Dict[str, Any]:
        if not os.path.exists(DEMO_METADATA_PATH):
            return {}
        with open(DEMO_METADATA_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
