import os
import sys
import unittest

from pydantic import ValidationError

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)

from datasets.live_ingestion import MarketDataIngestionLayer, normalize_demand_score  # noqa: E402
from main import PricePredictionRequest  # noqa: E402
from prediction.predictor import MandiPredictor  # noqa: E402


class MLServiceTests(unittest.TestCase):
    def test_demand_score_normalization(self):
        self.assertEqual(normalize_demand_score(4.5), 0.9)
        self.assertEqual(normalize_demand_score(3.5), 0.7)
        self.assertEqual(normalize_demand_score(0.78), 0.78)

    def test_request_validation_valid_and_invalid_demand(self):
        valid = PricePredictionRequest(
            commodity="Dry Red Chilli",
            variety="Teja",
            grade="Grade A Standard",
            state="Telangana",
            mandi="Warangal APMC",
            distance_km=25,
            arrivals_qtl=1000,
            buyer_demand_score=0.85,
        )
        self.assertEqual(valid.buyer_demand_score, 0.85)

        with self.assertRaises(ValidationError):
            PricePredictionRequest(
                commodity="Dry Red Chilli",
                variety="Teja",
                grade="Grade A Standard",
                state="Telangana",
                mandi="Warangal APMC",
                distance_km=25,
                arrivals_qtl=1000,
                buyer_demand_score=4.5,  # Out-of-scale > 1.0 must fail
            )

        with self.assertRaises(ValidationError):
            PricePredictionRequest(
                commodity="",
                variety="Teja",
                grade="Grade A Standard",
                state="Telangana",
                mandi="Warangal APMC",
                distance_km=-5,
                arrivals_qtl=1000,
                buyer_demand_score=0.5,
            )

    def test_predictor_output_and_live_separation(self):
        predictor = MandiPredictor()
        self.assertTrue(predictor.is_ready())
        res = predictor.predict(
            commodity="Dry Red Chilli",
            variety="Teja",
            grade="Grade A Standard",
            state="Telangana",
            mandi="Warangal APMC",
            distance_km=25,
            arrivals_qtl=1000,
            buyer_demand_score=0.82,
        )
        self.assertEqual(res["demand_score_scale"], "0.0-1.0")
        self.assertTrue(res["is_demo_data"])
        self.assertIn("uncertainty_note", res)

        ingestion = MarketDataIngestionLayer(live_source_url="", live_api_key="")
        live = ingestion.fetch_live_market_data("Wheat")
        self.assertFalse(live["live_available"])


if __name__ == "__main__":
    unittest.main()
