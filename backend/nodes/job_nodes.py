from schemas.state import JobState
from chains.chain_1_jd import extract_criteria_from_jd
from services.embedding_client import EmbeddingClient
from services.supabase_client import supabase

async def extract_jd_criteria(state: JobState):
    """
    Node 1: Parses raw JD text in state, writes `jd_criteria` dict back to state,
    and generates/stores Gemini embeddings for technical criteria into Supabase.
    """
    raw_jd = state.get('raw_jd')
    job_id = state.get('job_id')
    tenant_id = state.get('tenant_id')
    
    if not raw_jd:
        raise ValueError("No raw_jd found in JobState")
    
    # Run Chain 1
    jd_criteria_pydantic = await extract_criteria_from_jd(raw_jd)
    
    # Embed only technical criteria and save to Supabase.
    # Meta criteria are scored later by Chain 3A and should not go through pgvector.
    embedding_client = EmbeddingClient()
    criteria_to_embed = []

    for criterion in jd_criteria_pydantic.criteria:
        if criterion.type == "technical":
            criteria_to_embed.append(
                {
                    "type": criterion.type,
                    "text": criterion.name,
                    "weight": criterion.weight,
                }
            )
        
    embeddings_list = []
    for criterion in criteria_to_embed:
        try:
            vector = await embedding_client.get_embedding(criterion["text"])
            embeddings_list.append({
                "job_id": job_id,
                "tenant_id": tenant_id,
                "criterion": criterion["text"],
                "embedding": vector
            })
        except Exception as e:
            print(f"Skipping JD criterion embedding due to error: {e}")
            
    if embeddings_list:
        try:
            supabase.table("jd_embeddings").insert(embeddings_list).execute()
        except Exception as e:
            print(f"Error inserting jd_embeddings into Supabase: {e}")
            # Do not hard fail locally, just warn
    
    # Convert Pydantic object to dict for LangGraph state storage
    return {"jd_criteria": jd_criteria_pydantic.model_dump()}

async def load_candidates(state: JobState):
    print(f"Stub: load_candidates for job {state.get('job_id')}")
    return {"candidates": [
        {"id": "stub_cand_1", "resume_text": "stub resume", "github_url": None}
    ]}

async def rank_and_reason(state: JobState):
    print("Stub: rank_and_reason on all results")
    return {"final_ranking": ["stub_cand_1"]}

async def write_final_ranking(state: JobState):
    print("Stub: write_final_ranking to DB")
    return {"status": "complete", "progress": 100}
