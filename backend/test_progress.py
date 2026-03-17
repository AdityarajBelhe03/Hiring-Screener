import asyncio
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__))))
from dotenv import load_dotenv
load_dotenv("../.env")

from services.supabase_client import supabase
from graphs.candidate_graph import compiled_candidate_graph
from langchain_core.runnables import RunnableConfig

async def test():
    print("Testing Realtime Progress Hooks (astream tracking)...")
    
    initial_state = {
        "candidate_id": "test_parallel_cand",
        "job_id": "test_job_uuid",
        "tenant_id": "test_tenant_uuid",
        "resume_text": "Backend Engineer with Python skills.",
        "github_url": "https://github.com/tiangolo" # Fast profile
    }

    # Total inner graph nodes = 7
    total_nodes = 7
    completed_nodes = 0
    config = RunnableConfig(recursion_limit=50)
    
    try:
        async for event in compiled_candidate_graph.astream(initial_state, config=config):
            for node_name in event.keys():
                completed_nodes += 1
                # Math ceiling to 100 if we slightly miscalculate total_nodes
                progress_pct = min(100, int((completed_nodes / total_nodes) * 100))
                
                print(f"[Supabase Mock DB Push] Job ID 'test_job_uuid': progress={progress_pct}%, current_step='{node_name}'")
                
                # Attempt DB Write (Will gracefully fail due to UUID mock missing in local DB)
                try:
                    supabase.table("jobs").update({
                        "progress": progress_pct,
                        "current_step": node_name
                    }).eq("id", "test_job_uuid").execute()
                except Exception as db_err:
                    # Ignore FK / Invalid UUID errors in local DB-less testing
                    pass
                
        print("\nProgress test successfully completed.")
    except Exception as e:
        print(f"Error: {e}")
        exit(1)

if __name__ == "__main__":
    asyncio.run(test())
