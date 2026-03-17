import asyncio
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__))))
from dotenv import load_dotenv
load_dotenv("../.env")

from services.embedding_client import EmbeddingClient

async def test():
    client = EmbeddingClient()
    try:
        res = await client.get_embedding("Senior Python developer with FastAPI and Docker.")
        print("RESULT:")
        print(f"Dimension: {len(res)}")
        print(f"First 5 values: {res[:5]}")
    except Exception as e:
        print(f"Error: {e}")
        exit(1)

if __name__ == "__main__":
    asyncio.run(test())
