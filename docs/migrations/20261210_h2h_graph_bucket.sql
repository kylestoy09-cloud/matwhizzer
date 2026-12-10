-- H2H connection graph storage (Kyle 2026-12-10). A private Storage bucket holding one gzip JSON file per side
-- (M.json.gz, F.json.gz): every win on file as a compact graph, built by src/lib/h2hChain.ts (nightly in
-- /api/admin/refresh-leaderboards; by hand: scripts/build_h2h_chain_graph.mts). Read and written by the server key only;
-- no policies, so no signed-in user or visitor can read it directly.
-- APPLIED 2026-12-10 through the Storage API (saveChainGraph creates the bucket if missing); this file is the equivalent.
insert into storage.buckets (id, name, public)
values ('h2h-graph', 'h2h-graph', false)
on conflict (id) do nothing;

select id, public from storage.buckets where id = 'h2h-graph';
