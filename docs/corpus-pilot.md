# Corpus Pilot Workflow

## Starting point

- 20 PCOS research papers
- mostly PDFs
- some pages include images and tables

## Intake workflow

1. Upload each PDF to object storage.
2. Parse with `LlamaParse`.
3. Save parser output as markdown plus structured JSON.
4. Extract required metadata:
   - title
   - DOI
   - authors
   - year
   - journal
   - study type
   - topic tags
5. Split into citation-ready chunks with page references.
6. Manually review the parser output.
7. Embed only approved chunks into the vector index.

## Review checklist

- Are the section boundaries reasonable?
- Were tables preserved well enough for retrieval?
- Are page references accurate on important claims?
- Are OCR failures or figure captions introducing bad text?
- Is the study type labeled correctly?

## Publish rule

No paper can be searchable in production until review status is `approved`.
