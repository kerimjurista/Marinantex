#!/bin/sh
set -e

DB_CONTAINER="${DB_CONTAINER:-marinantex-supabase-db}"
PROJECT_ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
SQL_DIR="${PROJECT_ROOT}/supabase"

if [ ! -d "$SQL_DIR" ]; then
  echo "supabase SQL directory not found: $SQL_DIR"
  exit 1
fi

apply_sql() {
  file="$1"
  path="$SQL_DIR/$file"
  if [ ! -f "$path" ]; then
    echo "skip (missing): $file"
    return
  fi

  echo "apply: $file"
  docker exec -i "$DB_CONTAINER" psql -v ON_ERROR_STOP=1 -U postgres -d postgres < "$path"
}

# Core schema + domain modules
apply_sql "schema.sql"
apply_sql "rbac.sql"
apply_sql "social.sql"
apply_sql "litigation.sql"
apply_sql "finance.sql"
apply_sql "portal.sql"
apply_sql "portal_v2_step01_enterprise_foundation.sql"

# RAG baseline + v2 evolution
apply_sql "rag.sql"
apply_sql "rag_v2_step2_metadata.sql"
apply_sql "rag_v2_step3_authority.sql"
apply_sql "rag_v2_step4_versioning.sql"
apply_sql "rag_v2_step5_ingest.sql"
apply_sql "rag_v2_step6_tenant.sql"
apply_sql "rag_v2_step7_mustcite.sql"
apply_sql "rag_v2_step10_lehe_kanun.sql"
apply_sql "rag_v2_step11_rrf.sql"
apply_sql "rag_v2_step12_reranking.sql"
apply_sql "rag_v2_step13_graph.sql"
apply_sql "rag_v2_step14_tools.sql"
apply_sql "rag_v2_step15_audit.sql"
apply_sql "rag_v2_step16_checkpoint.sql"
apply_sql "rag_v2_step17_memory.sql"
apply_sql "rag_v2_step18_save_targets.sql"
apply_sql "rag_v2_step19_work_product_versioning.sql"
apply_sql "rag_v2_step20_citation_snapshot.sql"
apply_sql "rag_v2_step21_tenant_hardening.sql"
apply_sql "rag_v2_step22_audit_foundation.sql"
apply_sql "rag_v2_step24_save_and_clients.sql"
apply_sql "rag_v2_step25_quality_gate_rollout_memory.sql"
apply_sql "rag_v2_step26_message_feedback.sql"
apply_sql "rag_v2_step27_clients_cases_office_flow.sql"
apply_sql "rag_v2_step28_schema_compat.sql"
apply_sql "rag_v2_step29_retrieval_type_compat.sql"
apply_sql "rag_v2_step30_office_task_legal_fields.sql"
apply_sql "rag_v2_step31_news_interactions.sql"
apply_sql "rag_v2_step32_client_invite_atomic.sql"
apply_sql "rag_v2_step33_finance_ops_core.sql"

# RAG v3 rollout
apply_sql "rag_v3_step01_documents_chunks.sql"
apply_sql "rag_v3_step02_hybrid_lanes.sql"
apply_sql "rag_v3_step03_governance_ops.sql"
apply_sql "rag_v3_step04_chunk_stability.sql"
apply_sql "rag_v3_step05_query_trace_contract.sql"
apply_sql "rag_v3_step06_classification_rbac_contracts.sql"
apply_sql "rag_v3_step07_snapshot_revocation_control_plane.sql"
apply_sql "rag_v3_step08_ingest_quality_review_ops.sql"
apply_sql "rag_v3_step09_legal_exact_doc_shortlist.sql"
apply_sql "rag_v3_step10_single_pipeline_rollout.sql"
apply_sql "rag_v3_step11_chunk_metadata_contract.sql"
apply_sql "rag_v3_step12_audit_trace_completeness.sql"
apply_sql "rag_v3_step13_ops_freshness_retention_logs.sql"
apply_sql "rag_v3_step14_chunk_source_span_contract.sql"
apply_sql "rag_v3_step15_chunk_source_provenance_contract.sql"
apply_sql "rag_v3_step16_document_metadata_normalization_contract.sql"
apply_sql "rag_v3_step17_operational_readiness_evidence_contract.sql"

echo "All Supabase SQL migrations applied"
