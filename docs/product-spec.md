# Product Spec

## MVP goals

Build a web-first PCOS app with two user-facing capabilities:

1. `Research Q&A`: answer user questions only from the approved research corpus and show citations.
2. `Insights`: accept uploaded medical history or pasted lab summaries, extract structured metrics, and return evidence-backed focus areas with citations.

## Non-goals

- No diagnosis generation.
- No medication recommendations invented by the model.
- No uncited answers.
- No fully automated corpus publishing without human review.

## Managed-first stack

- PDF parsing: `LlamaParse`
- Citation-aware RAG: `LlamaIndex`
- App shell: `Next.js`
- Core storage: `Postgres`, `pgvector`, object storage

## User stories

### Research Q&A

- As a user, I can ask a PCOS question in plain language.
- As a user, I can see which papers and passages support the answer.
- As a user, I get a refusal instead of a guessed answer when the corpus does not support the claim.

### Insights

- As a user, I can upload or paste medical history and labs.
- As a user, I can see which metrics were detected from my data.
- As a user, I receive educational insight cards tied to cited literature, not diagnosis-level advice.

## Safety requirements

- Every answer must have retrieved support or abstain.
- Insights must require both user-data evidence and paper evidence.
- The UI must label the experience as educational and clinician-supportive, not a substitute for medical care.
- High-risk advice should be blocked behind deterministic rules and review.

## Initial success criteria

- The first 20 papers can be parsed and reviewed successfully.
- At least 90% of pilot QA answers include correct supporting citations during manual review.
- Unsupported or out-of-corpus questions abstain reliably.
- Insight cards correctly reference both detected metrics and literature passages.
