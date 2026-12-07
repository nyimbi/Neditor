# G: Retrieval, grounding, citations (M5)

Layout: `src-tauri/src/ai/index/{mod,schema,chunk,ingest,embed,search}.rs`.

## G01 Store

`<appData>/index/<sha256(workspace root)[..16]>.sqlite`, WAL, `PRAGMA user_version` for migrations (a version change drops and rebuilds: the index is a cache).

```sql
CREATE TABLE files(path TEXT PRIMARY KEY, mtime INTEGER, size INTEGER, hash TEXT NOT NULL, title TEXT);
CREATE TABLE chunks(id INTEGER PRIMARY KEY, path TEXT NOT NULL REFERENCES files(path) ON DELETE CASCADE,
  chunk_hash TEXT NOT NULL, heading_path TEXT NOT NULL, start_line INTEGER, end_line INTEGER, text TEXT NOT NULL);
CREATE INDEX chunks_path ON chunks(path);
CREATE VIRTUAL TABLE chunks_fts USING fts5(title, heading_path, text, content='', contentless_delete=1,
  tokenize="unicode61 remove_diacritics 2");
CREATE TABLE vectors(chunk_hash TEXT, model TEXT, dim INTEGER, v BLOB, PRIMARY KEY(chunk_hash, model));
```

`chunks_fts.rowid = chunks.id`. Vectors key on content hash, so moved or unchanged text is never re-embedded.

## G02 Chunking

Input: Markdown parsed with pulldown-cmark offsets.

1. A **unit** is a heading's own body: from the heading to the next heading of any level. Nothing is nested in two units.
2. Within a unit, pack whole blocks greedily to a target of 400 tokens, hard maximum 600 **[tunable]**, minimum 80.
3. A block over the maximum splits by sentence (paragraphs), by item (lists), by row with the header row repeated (tables), by blank line then line (code).
4. A unit under 80 tokens merges forward into the next sibling or child unit of the same file.
5. No overlap. Instead the embedded and indexed text is prefixed with `title > heading > path` (a deterministic form of contextual retrieval).
6. `chunk_hash = sha256(prefix + "\n" + text)`.

Front matter is not chunked; its title feeds the prefix. `ai-source` fences and redacted spans (S01) are excluded.

**Tests:** no headings, deep nesting, one huge table, fenced `#`, CJK, concatenated chunk texts cover the source with no duplication.

## G03 Ingest and embeddings

- Scope: `*.md`, `*.txt`, imported source notes and annotation files under the workspace. Skip dot directories, `node_modules`, `target`, files over 2 MB, symlinks leaving the root.
- Incremental: if `(mtime, size)` are unchanged skip; else hash; if the hash is unchanged update stat only; else replace that file's chunks in one transaction. Feed from the existing watcher; full reconcile on workspace open.
- Runs on a background thread, cancellable, progress through a Channel. Never blocks editing.
- Embeddings are optional. Default model `qwen3-embedding:0.6b` through Ollama `/api/embed`, batches of 32. Keep the first 512 dimensions and L2-normalise (the model supports truncated dimensions). Documents are embedded raw; **queries** are embedded as `Instruct: Given a writing task, retrieve passages that support it\nQuery:{query}`.
- If Ollama or the model is absent, retrieval is lexical only and the sources panel says so with a `Download model` button (existing pull command). Remote embedding providers are not supported in this version: it would send the whole workspace off the device.

## G04 Search

`ai_search(query, currentPath, headingPath, limit = 8)`.

1. **Lexical list:** tokenise the query with the same rules, drop stopwords, quote each term, join with `OR`; `ORDER BY bm25(chunks_fts, 4.0, 2.0, 1.0)` ascending, top 50.
2. **Vector list:** dot product of normalised vectors, exhaustive, top 50.
3. **Link list:** chunks from files the current document includes or wiki-links, ordered by their lexical score.
4. **Fuse** with Reciprocal Rank Fusion: `score = Σ 1/(60 + rank)` over the lists containing the chunk (Cormack et al., 2009).
5. **Diversify:** at most 3 chunks per file; skip a chunk from the current section (already in context).
6. Return `{id, path, title, headingPath, startLine, endLine, text, ranks}`.

**Reranker:** not in this version. Add one only if Q02 shows recall@8 under 0.85 after tuning chunk size and stopwords, and only if it reranks 20 candidates in under 1.5 s p95 on the CI Mac.

**Latency requirement:** p95 under 150 ms at 50,000 chunks, excluding query embedding. A failing benchmark is the only reason to revisit A7.

## G05 Sources panel

Sources are explicit objects: retrieved chunks, pinned files, pasted notes, citation entries, imported annotations, RFP requirements. Each has `kind, title, locator, text, hash, trusted: false`. The user pins and excludes; pinned sources go first. Every source used appears in the run record. Web fetch is a separate user action that saves a snapshot file into the workspace `sources/` folder; a run never fetches by itself.

## G06 Grounded writing

| Mode | Retrieval | No relevant source | Validation |
| --- | --- | --- | --- |
| free | pinned only | proceed | URL and citation-key checks |
| prefer | pinned and retrieved | proceed, banner `No sources found` | plus support report |
| strict | pinned and retrieved | do not call the model; show `No approved sources found. Add sources or switch off strict grounded mode.` | proposal blocked until every claim is supported or marked |

**Citation capture.**

- Anthropic: send sources as `search_result` blocks (R02). `Citation` events give the source and exact cited text.
- Other providers: sources are `<data-NONCE kind="source" id="S1">`; the system prompt adds `After each sentence that relies on a source, write [[S1]]. Use only ids given to you.`

**Verification** (deterministic, all providers):

1. Unknown source id: remove the tag, flag `blocker`.
2. For API citations, `cited_text` must occur in that source.
3. For tag citations, take each tagged sentence and require that every number, date, quoted string and capitalised multiword name in it occurs in the cited source (case and whitespace insensitive). Failures are `unsupported detail`.
4. In `strict`, a sentence with a number, date or quotation and no citation is replaced in the proposal by the sentence followed by `{{todo: source needed}}`.

This checks attribution of surface details, not logical entailment; the UI label is `Sources attached`, never `Verified true`. An optional second pass (setting) asks the fast model, one claim and passage pair at a time, `supported | partial | not` with structured output, and shows the answer as advice.

**Rendering into Markdown:** a source with a bibliography key becomes `[@key]`; a workspace chunk becomes a footnote `[^ne-S1]` whose definition is a Markdown link with the chunk title as text and the workspace-relative path plus heading slug as target. The model never writes the key itself: code maps source id to key.

**Tests:** fabricated id, altered number, quotation not in source, strict with an empty index, footnote id collision.

## G07 Citations and research (v2 Phase 14)

- Formatting moves to `hayagriva` (CSL processor): `src-tauri/src/citations_csl.rs` converts the entries `bibliography.rs` already parses into hayagriva entries and renders with a bundled or user `.csl` file. Keep the old formatter behind a setting for one release; golden-compare 20 entries across APA, Chicago, IEEE, MLA and Vancouver and review every difference.
- Front matter key stays `cslStyle`.
- Citation picker (`components/citations/CitationPicker.vue`, command `insert.citation`, also on typing `[@`): CodeMirror autocomplete source ranking by prefix match on key, then author, title, year. Shows the formatted preview.
- Bibliography panel: cited, uncited, missing. Missing key diagnostic offers `Search sources` (existing `search_citation_sources`, `lookup_doi`).
- Imports: BibTeX, CSL-JSON, Zotero CSV; PDF annotations from exported JSON or Markdown, each stored as a source note with `source`, `path`, `page`, `importedAt`.
