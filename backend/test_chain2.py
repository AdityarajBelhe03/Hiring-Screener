import asyncio
import os
import sys

# Add backend directory to path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__))))

from dotenv import load_dotenv
load_dotenv("../.env")

from chains.chain_2_resume import parse_resume_to_claims

sample_markdown_resume = """
# Jane Doe
Email: jane.doe@example.com
GitHub: https://github.com/janedoe

## Skills
- Python (5 years)
- PostgreSQL
- Docker

## Experience
**Backend Engineer at Acme Corp** (Jan 2020 - Present)
Built scalable APIs using FastAPI and deployed them on AWS using Docker.

## Projects
**Hiring Screener**
A deterministic AI pipeline built with LangGraph, pgvector, and Next.js.

## Education
B.S. in Computer Science from University of Tech, 2019
"""

async def test():
    print("Running Chain 2 on sample markdown resume...")
    try:
        res = await parse_resume_to_claims(sample_markdown_resume)
        print("RESULT:")
        print(res.model_dump_json(indent=2))
    except Exception as e:
        print(f"Error: {e}")
        exit(1)

if __name__ == "__main__":
    asyncio.run(test())
