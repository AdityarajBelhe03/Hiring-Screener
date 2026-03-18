from langgraph.graph import END, StateGraph

from nodes.analysis_nodes import (
    classify_candidate_node,
    criterion_scoring_node,
    consistency_analysis_node,
    depth_extraction_node,
    quantitative_mining_node,
    writing_quality_node,
)
from nodes.candidate_nodes import (
    cross_validate_node,
    embed_resume_node,
    generate_questions_node,
    github_enrichment_node,
    merge_final_score_node,
    parse_resume_node,
    run_chain_3a_node,
    score_candidate_node,
    write_candidate_result_node,
)
from schemas.state import CandidateState


def build_candidate_graph():
    graph = StateGraph(CandidateState)

    # Sequential entry
    graph.add_node("parse_resume", parse_resume_node)
    graph.add_node("classify_candidate", classify_candidate_node)

    # Parallel superstep (token-heavy analysis nodes)
    graph.add_node("github_enrichment", github_enrichment_node)
    graph.add_node("embed_resume", embed_resume_node)
    graph.add_node("consistency_analysis", consistency_analysis_node)
    graph.add_node("depth_extraction", depth_extraction_node)
    graph.add_node("quantitative_mining", quantitative_mining_node)
    graph.add_node("writing_quality", writing_quality_node)

    # Criterion scoring is intentionally kept out of the first parallel burst
    # to reduce TPM spikes that can starve other analysis nodes (e.g., QUANT).
    graph.add_node("criterion_scoring", criterion_scoring_node)

    # Sequential after parallel
    graph.add_node("cross_validate", cross_validate_node)
    graph.add_node("score_candidate", score_candidate_node)
    graph.add_node("run_chain_3a", run_chain_3a_node)
    graph.add_node("merge_final_score", merge_final_score_node)
    graph.add_node("generate_questions", generate_questions_node)
    graph.add_node("write_candidate_result", write_candidate_result_node)

    graph.set_entry_point("parse_resume")
    graph.add_edge("parse_resume", "classify_candidate")

    graph.add_edge("classify_candidate", "github_enrichment")
    graph.add_edge("classify_candidate", "embed_resume")
    graph.add_edge("classify_candidate", "consistency_analysis")
    graph.add_edge("classify_candidate", "depth_extraction")
    graph.add_edge("classify_candidate", "quantitative_mining")
    graph.add_edge("classify_candidate", "writing_quality")
    # Barrier: cross_validate runs after core parallel analysis nodes finish.
    graph.add_edge(
        [
            "github_enrichment",
            "embed_resume",
            "consistency_analysis",
            "depth_extraction",
            "quantitative_mining",
            "writing_quality",
        ],
        "cross_validate",
    )

    # Run criterion scoring after cross_validate to avoid first-wave token bursts.
    graph.add_edge("cross_validate", "criterion_scoring")
    graph.add_edge("criterion_scoring", "score_candidate")
    graph.add_edge("score_candidate", "run_chain_3a")
    graph.add_edge("run_chain_3a", "merge_final_score")
    graph.add_edge("merge_final_score", "generate_questions")
    graph.add_edge("generate_questions", "write_candidate_result")
    graph.add_edge("write_candidate_result", END)

    return graph.compile()


compiled_candidate_graph = build_candidate_graph()
