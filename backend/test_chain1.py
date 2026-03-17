import asyncio
import os
import sys

# Add backend directory to path to resolve absolute imports like config.models
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__))))

from dotenv import load_dotenv
# Load from parent directory since test is inside backend but env is in root
load_dotenv("../.env")

from chains.chain_1_jd import extract_criteria_from_jd

sample_jd = """
Senior Python Engineer
We are looking for a Senior Python backend engineer with at least 5 years of experience building APIs.
You must know FastAPI and Postgres. Experience with Docker and AWS is a huge plus.
We value strong communication and the ability to mentor junior engineers.
Must scale our APIs to handle 10k RPS.
"""

async def test():
    print("Running Chain 1 on sample JD...")
    try:
        res = await extract_criteria_from_jd(sample_jd)
        print("RESULT:")
        print(res.model_dump_json(indent=2))
    except Exception as e:
        print(f"Error: {e}")
        exit(1)

if __name__ == "__main__":
    asyncio.run(test())
