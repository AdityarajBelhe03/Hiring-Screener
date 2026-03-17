from langgraph.graph import StateGraph, START, END
from schemas.state import JobState
from nodes.job_nodes import (
    extract_jd_criteria,
    load_candidates,
    rank_and_reason,
    write_final_ranking
)
from langgraph.types import Send
from graphs.candidate_graph import compiled_candidate_graph


async def process_candidate(state: dict):
    """
    Run one candidate through the candidate subgraph and append output to all_results.
    """
    candidate_input = {
        "job_id": state.get("job_id"),
        "tenant_id": state.get("tenant_id"),
        "candidate_id": state.get("candidate_id"),
        "resume_text": state.get("resume_text", ""),
        "github_url": state.get("github_url"),
        "jd_criteria": state.get("jd_criteria", {}),
    }
    result = await compiled_candidate_graph.ainvoke(candidate_input)
    return {
        "all_results": [
            {
                "candidate_id": result.get("candidate_id", candidate_input.get("candidate_id")),
                "scores": result.get("scores", {}),
                "reasoning": result.get("reasoning", {}),
                "candidate_result": result.get("candidate_result", {}),
            }
        ]
    }


def dispatch_candidates(state: JobState):
    """
    Fan out candidate processing in parallel with Send API.
    LangGraph will fan-in before downstream rank_and_reason.
    """
    candidates = state.get("candidates", []) or []
    if not candidates:
        return "rank_and_reason"

    sends = []
    for candidate in candidates:
        if not isinstance(candidate, dict):
            continue
        candidate_id = candidate.get("id") or candidate.get("candidate_id")
        if not candidate_id:
            continue
        sends.append(
            Send(
                "process_candidate",
                {
                    "job_id": state.get("job_id"),
                    "tenant_id": state.get("tenant_id"),
                    "jd_criteria": state.get("jd_criteria"),
                    "candidate_id": candidate_id,
                    "resume_text": candidate.get("resume_text", ""),
                    "github_url": candidate.get("github_url"),
                },
            )
        )
    return sends if sends else "rank_and_reason"

def build_job_graph():
    graph = StateGraph(JobState)

    graph.add_node("extract_jd_criteria", extract_jd_criteria)
    graph.add_node("load_candidates", load_candidates)
    graph.add_node("process_candidate", process_candidate)
    graph.add_node("rank_and_reason", rank_and_reason)
    graph.add_node("write_final_ranking", write_final_ranking)

    graph.add_edge(START, "extract_jd_criteria")
    graph.add_edge("extract_jd_criteria", "load_candidates")
    
    # Conditional edge fans out to candidate subgraphs via Send API.
    graph.add_conditional_edges("load_candidates", dispatch_candidates)

    # Fan-in: rank_and_reason is executed after process_candidate branches complete.
    graph.add_edge("process_candidate", "rank_and_reason")
    graph.add_edge("rank_and_reason", "write_final_ranking")
    graph.add_edge("write_final_ranking", END)

    return graph.compile()

compiled_job_graph = build_job_graph()
