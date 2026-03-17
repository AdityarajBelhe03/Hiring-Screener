import asyncio
import os
import sys

# Add backend directory to path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__))))

from dotenv import load_dotenv
load_dotenv("../.env")

from graphs.candidate_graph import compiled_candidate_graph

async def test():
    initial_state = {
        "candidate_id": "test_parallel_cand",
        "job_id": "test_job",
        "tenant_id": "test_tenant",
        "resume_text": "Senior Python Backend Engineer. Projects: FastAPI and Docker.",
        "github_url": "https://github.com/tiangolo"
    }

    print("Running Candidate Graph (Testing Parallel Execution)...")
    from langchain_core.runnables import RunnableConfig
    config = RunnableConfig(recursion_limit=50)
    
    try:
        async for event in compiled_candidate_graph.astream(initial_state, config=config):
            for node_name, node_state in event.items():
                print(f"--- Node Completed: {node_name} ---")
                
        print("Graph execution successfully completed.")
    except Exception as e:
        print(f"Graph execution failed: {e}")
        exit(1)

if __name__ == "__main__":
    asyncio.run(test())
