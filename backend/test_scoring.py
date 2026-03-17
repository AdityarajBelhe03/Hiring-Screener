import asyncio
import os
import sys
import json

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__))))
from dotenv import load_dotenv
load_dotenv("../.env")

from nodes.candidate_nodes import score_candidate

async def test():
    print("Testing Scoring Node...")

    state = {
        "candidate_id": "c1",
        "job_id": "j1",
        "tenant_id": "t1",
        "validation_states": {
            "skills": [
                {"claim": "Python", "state": "CONFIRMED", "multiplier": 1.2, "evidence": "Confirmed"},
                {"claim": "Go", "state": "CONTRADICTED", "multiplier": 0.4, "evidence": "Contradicted"},
                {"claim": "AWS", "state": "UNVERIFIABLE", "multiplier": 0.8, "evidence": "Unverifiable"}
            ]
        }
    }

    try:
        res = await score_candidate(state)
        print("RESULT:")
        print(json.dumps(res, indent=2))
        
        agg = res["scores"]["aggregate"]
        print(f"\nExpected Aggregate: ~0.6733")
        print(f"Actual Aggregate: {agg:.4f}")
        
    except Exception as e:
        print(f"Error: {e}")
        exit(1)

if __name__ == "__main__":
    asyncio.run(test())
