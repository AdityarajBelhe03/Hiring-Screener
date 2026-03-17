import asyncio
import os
import sys
import json
from datetime import datetime, timezone

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__))))
from nodes.candidate_nodes import cross_validate

async def test():
    print("Testing Cross Validation Node...")

    state = {
        "candidate_id": "mock_cand",
        "enrichment_status": "completed",
        "parsed_claims": {
            "skills": [
                {"name": "Python", "claimed_years": 4},
                {"name": "Go", "claimed_years": 5},
                {"name": "FastAPI", "claimed_years": 2},
                {"name": "AWS", "claimed_years": 3}
            ]
        },
        "github_signals": {
            "language_profile": {
                "python": {"first_repo_date": "2014-01-01T00:00:00Z", "repo_count": 5, "bytes": 102400},
                "go": {"first_repo_date": "2023-01-01T00:00:00Z", "repo_count": 1, "bytes": 500}
            },
            "dependency_stack": ["fastapi", "pydantic", "uvicorn"]
        }
    }

    try:
        res = await cross_validate(state)
        print("RESULT:")
        print(json.dumps(res, indent=2))
    except Exception as e:
        print(f"Error: {e}")
        exit(1)

if __name__ == "__main__":
    asyncio.run(test())
