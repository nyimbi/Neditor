interface TransformCard { name: string; label: string; icon: string; group: string; starter: string; external?: boolean; }

export const TRANSFORM_CARDS: TransformCard[] = [
  // ── Calculate ────────────────────────────────────────────────────────────────
  { name: 'calc',       label: 'Calc',      icon: '∑',  group: 'Calculate', starter: '\n```calc\nvalue = 100\nresult = value * 1.2\n```\n{{=result}}\n' },
  // ── Charts ───────────────────────────────────────────────────────────────────
  { name: 'waterfall', label: 'Waterfall',  icon: '⊢',  group: 'Charts', starter: '\n```chart\ntype: waterfall\ndata:\n  - label: Revenue\n    value: 500\n  - label: Costs\n    value: -180\n  - label: Tax\n    value: -60\n  - label: Net\n    value: 260\nvaluePrefix: "$"\n```\n' },
  { name: 'stacked',   label: 'Stacked bar',icon: '⊟',  group: 'Charts', starter: '\n```chart\ntype: stacked\ndata:\n  - label: Q1\n    Product A: 120\n    Product B: 80\n  - label: Q2\n    Product A: 145\n    Product B: 95\n```\n' },
  { name: 'donut',     label: 'Donut',      icon: '◎',  group: 'Charts', starter: '\n```chart\ntype: donut\ndata:\n  - label: Category A\n    value: 42\n  - label: Category B\n    value: 28\n  - label: Category C\n    value: 30\n```\n' },
  { name: 'funnel',    label: 'Funnel',     icon: '▽',  group: 'Charts', starter: '\n```chart\ntype: funnel\ndata:\n  - label: Leads\n    value: 1000\n  - label: Qualified\n    value: 400\n  - label: Proposals\n    value: 180\n  - label: Won\n    value: 72\n```\n' },
  { name: 'scatter',   label: 'Scatter',    icon: '⋮',  group: 'Charts', starter: '\n```chart\ntype: scatter\ndata:\n  - label: "10"\n    value: 28\n  - label: "20"\n    value: 45\n  - label: "30"\n    value: 38\n```\n' },
  // ── Data ─────────────────────────────────────────────────────────────────────
  { name: 'csv',        label: 'CSV',        icon: '⊞',  group: 'Data',      starter: '\n```csv\nName,Value\nItem A,100\nItem B,200\n```\n' },
  { name: 'tsv',        label: 'TSV',        icon: '⊟',  group: 'Data',      starter: '\n```tsv\nName\tValue\nItem A\t100\nItem B\t200\n```\n' },
  { name: 'sql',        label: 'SQL',        icon: '⛁',  group: 'Data',      starter: '\n```sql db=data.db\nSELECT * FROM table LIMIT 10;\n```\n' },
  { name: 'json',       label: 'JSON',       icon: '{ }', group: 'Data',     starter: '\n```json\n{\n  "key": "value"\n}\n```\n' },
  { name: 'yaml',       label: 'YAML',       icon: '—:',  group: 'Data',     starter: '\n```yaml\nkey: value\nitems:\n  - a\n  - b\n```\n' },
  // ── Visualize ────────────────────────────────────────────────────────────────
  { name: 'chart',      label: 'Chart',      icon: '▤',  group: 'Visualize', starter: '\n```chart\ntype: bar\ndata:\n  labels: [Q1, Q2, Q3]\n  values: [120, 145, 98]\n```\n' },
  { name: 'vega-lite',  label: 'Vega-Lite',  icon: '📈', group: 'Visualize', starter: '\n```vega-lite\n{"$schema":"https://vega.github.io/schema/vega-lite/v5.json","data":{"values":[{"x":"A","y":10},{"x":"B","y":20}]},"mark":"bar","encoding":{"x":{"field":"x","type":"ordinal"},"y":{"field":"y","type":"quantitative"}}}\n```\n' },
  { name: 'geojson',    label: 'GeoJSON',    icon: '🗺', group: 'Visualize', starter: '\n```geojson\n{"type":"FeatureCollection","features":[]}\n```\n' },
  { name: 'stl',        label: 'STL',        icon: '⬡',  group: 'Visualize', starter: '\n```stl\n# Paste base64-encoded STL binary here\n```\n' },
  { name: 'gauge',     label: 'Gauge',      icon: '◔',  group: 'Visualize', starter: '\n```chart\ntype: gauge\ndata:\n  - label: Revenue\n    value: 73\ntarget: 100\ntargetLabel: Goal\nvalueSuffix: "%"\n```\n' },
  { name: 'heatmap',   label: 'Heatmap',    icon: '⊡',  group: 'Visualize', starter: '\n```chart\ntype: heatmap\ndata:\n  - label: Q1\n    series1: 45\n    series2: 78\n  - label: Q2\n    series1: 62\n    series2: 41\n```\n' },
  // ── Diagram ──────────────────────────────────────────────────────────────────
  { name: 'mermaid',    label: 'Mermaid',    icon: '⬡',  group: 'Diagram',   starter: '\n```mermaid\ngraph LR\n    A --> B --> C\n```\n' },
  { name: 'dot',        label: 'Graphviz',   icon: '○',  group: 'Diagram',   starter: '\n```dot\ndigraph G {\n    A -> B -> C;\n}\n```\n', external: true },
  { name: 'plantuml',   label: 'PlantUML',   icon: '⊷',  group: 'Diagram',   starter: '\n```plantuml\n@startuml\nA -> B : message\n@enduml\n```\n', external: true },
  { name: 'pikchr',     label: 'Pikchr',     icon: '✎',  group: 'Diagram',   starter: '\n```pikchr\nbox "A" -> box "B"\n```\n', external: true },
  { name: 'd2',         label: 'D2',         icon: '⟶',  group: 'Diagram',   starter: '\n```d2\na -> b -> c\n```\n', external: true },
  // ── Structure ────────────────────────────────────────────────────────────────
  { name: 'raci',           label: 'RACI',          icon: '⊞', group: 'Structure', starter: '\n```raci\nTask | Responsible | Accountable | Consulted | Informed\nRequirements | BA | PM | Legal | Exec\nDevelopment | Dev | TechLead | QA | PM\nRelease | DevOps | PM | Dev | Exec\n```\n' },
  { name: 'comparison',     label: 'Comparison',    icon: '⊨', group: 'Structure', starter: '\n```comparison\nfeatures:\n  - Real-time sync\n  - Offline mode\n  - API access\nproducts:\n  - name: Our Product\n    values: [yes, yes, yes]\n  - name: Competitor A\n    values: [yes, no, partial]\n  - name: Competitor B\n    values: [no, yes, no]\n```\n' },
  { name: 'status-table',   label: 'Status (RAG)',  icon: '🔴', group: 'Structure', starter: '\n```status-table\n- item: Budget\n  status: green\n  note: On track — $12k under budget\n- item: Timeline\n  status: amber\n  note: 2-week slip in phase 2\n- item: Scope\n  status: red\n  note: Requirements expanding — escalated\n```\n' },
  { name: 'decision-table', label: 'Decision table',icon: '⊡', group: 'Structure', starter: '\n```decision-table\nconditions:\n  - Revenue > 1M\n  - Customer type: Enterprise\nactions:\n  - Apply 20% discount\n  - Assign account manager\nrules:\n  - [Y, Y, Y, Y]\n  - [Y, N, N, N]\n  - [N, -, Y, N]\n```\n' },
  // ── Document ─────────────────────────────────────────────────────────────────
  { name: 'timeline',   label: 'Timeline',   icon: '⏱',  group: 'Document',  starter: '\n```timeline\n2024-Q1: Phase 1\n2024-Q2: Beta\n2024-Q4: GA\n```\n' },
  { name: 'roadmap',    label: 'Roadmap',    icon: '▶',  group: 'Document',  starter: '\n```roadmap\nFeature A | Q1 | Done\nFeature B | Q2 | In Progress\nFeature C | Q3 | Planned\n```\n' },
  { name: 'diff',       label: 'Diff',       icon: '⊕',  group: 'Document',  starter: '\n```diff\n- Old text\n+ New text\n```\n' },
  { name: 'qr',         label: 'QR Code',    icon: '⊟',  group: 'Document',  starter: '\n```qr\nhttps://example.com\n```\n' },
  { name: 'glossary',   label: 'Glossary',   icon: 'Aa', group: 'Document',  starter: '\n```glossary\nTerm: Definition of the term.\n```\n' },
  { name: 'adr',        label: 'ADR',        icon: '📋', group: 'Document',  starter: '\n```adr\ntitle: Decision title\nstatus: proposed\ncontext: |\n  Context here.\ndecision: |\n  Decision here.\nconsequences: |\n  Consequences here.\n```\n' },
  { name: 'gantt',    label: 'Gantt',    icon: '⊪', group: 'Document', starter: '\n```gantt\nPhase 1: Planning | 0 | 20\nPhase 2: Design | 20 | 45\nPhase 3: Build | 40 | 80 | Engineering\nPhase 4: Test | 75 | 90 | QA\nPhase 5: Launch | 90 | 100 | All\n```\n' },
  { name: 'kanban',   label: 'Kanban',   icon: '▦', group: 'Document', starter: '\n```kanban\ncolumns:\n  - name: Backlog\n    items: [Define requirements, Stakeholder review]\n  - name: In Progress\n    items: [Build feature X, Write tests]\n  - name: Review\n    items: [PR #42]\n  - name: Done\n    items: [Deploy to staging]\n```\n' },
  { name: 'changelog', label: 'Changelog', icon: '📦', group: 'Document', starter: '\n```changelog\n## v1.2.0 — 2024-06-01\n### Added\n- Feature X with full API support\n- Dark mode support\n### Fixed\n- Crash on empty input\n### Changed\n- Improved load time by 40%\n## v1.1.0 — 2024-04-15\n### Added\n- Initial release\n```\n' },
  { name: 'process',  label: 'Process',  icon: '⟳', group: 'Document', starter: '\n```process\n1. Receive RFP | Owner: BD | Duration: 1d\n2. Internal review | Owner: Leadership | Duration: 3d\n3. Draft response | Owner: Team | Duration: 7d\n4. Legal review | Owner: Legal | Duration: 2d\n5. Submit | Owner: BD | Duration: 1d\n```\n' },
  { name: 'org',      label: 'Org chart', icon: '⊟', group: 'Document', starter: '\n```org\nCEO\n  VP Engineering\n    Lead Engineer\n    Lead QA\n  VP Sales\n    Account Manager\n  CFO\n```\n' },
  // ── Reference ────────────────────────────────────────────────────────────────
  { name: 'openapi',    label: 'OpenAPI',    icon: '↔',  group: 'Reference', starter: '\n```openapi\nopenapi: "3.0.0"\ninfo:\n  title: API\n  version: "1.0"\npaths: {}\n```\n' },
  { name: 'json-schema', label: 'Schema',   icon: '{}', group: 'Reference', starter: '\n```json-schema\n{"type":"object","properties":{"name":{"type":"string"}}}\n```\n' },
  { name: 'bibtex',     label: 'BibTeX',     icon: '📖', group: 'Reference', starter: '\n```bibtex\n@article{key2024,\n  title = {Article Title},\n  author = {Author, A.},\n  year = {2024}\n}\n```\n' },
  { name: 'toml', label: 'TOML', icon: '⚙', group: 'Reference', starter: '\n```toml\n[package]\nname = "my-project"\nversion = "0.1.0"\n\n[dependencies]\nserde = "1.0"\n```\n' },
  // ── External ─────────────────────────────────────────────────────────────────
  { name: 'python',  label: 'Python',   icon: '🐍', group: 'External', starter: '\n```python\nimport sys\n# Output SVG or HTML to stdout\nprint(\'<div class=\"transform\">Python output here</div>\')\n```\n', external: true },
  { name: 'r',       label: 'R',        icon: 'R',  group: 'External', starter: '\n```r\n# R code — output SVG to stdout\ncat(\'<div>R output</div>\')\n```\n', external: true },
  { name: 'ditaa',   label: 'Ditaa',    icon: '⊞',  group: 'External', starter: '\n```ditaa\n+--------+   +-------+\n| Client |-->| Server|\n+--------+   +-------+\n```\n', external: true },
  { name: 'gnuplot', label: 'Gnuplot',  icon: '〜', group: 'External', starter: '\n```gnuplot\nset terminal svg\nplot sin(x)\n```\n', external: true },
];
export type { TransformCard };
