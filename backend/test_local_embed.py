import asyncio
import sys
import os

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), "backend"))

async def test_local_embeddings():
    print("Testing local embeddings migration...")
    from services.embedding_client import get_embedding, warmup_once
    
    # Test warmup
    success = await warmup_once()
    print(f"Warmup success: {success}")
    
    # Test generation
    text = "Software Engineer with Python and AI experience"
    vector = await get_embedding(text)
    
    if vector:
        print(f"Success! Generated vector of length: {len(vector)}")
        print(f"First 5 values: {vector[:5]}")
        if len(vector) == 384:
            print("Verified: Dimension is exactly 384.")
        else:
            print(f"ERROR: Expected 384, got {len(vector)}")
    else:
        print("ERROR: Failed to generate embedding.")

if __name__ == "__main__":
    asyncio.run(test_local_embeddings())
