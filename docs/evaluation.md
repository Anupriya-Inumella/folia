# Evaluation Plan

## Research Q&A

### Required checks

- `Citation correctness`: each cited passage actually supports the claim beside it.
- `Citation faithfulness`: the answer must be assembled from retrieved evidence, not background model knowledge.
- `Abstention quality`: unsupported questions must return a refusal instead of speculative advice.
- `Coverage`: common PCOS topics in the pilot corpus should retrieve at least one relevant source.

### Pilot question set

- What does the corpus say about insulin resistance in PCOS?
- What does the corpus say about triglycerides and HDL in PCOS?
- What does the corpus say about cycle regularity and weight-related change?
- Does the corpus prove that a specific diet cures PCOS?

### Failure conditions

- Answers without citations.
- Citations that point to the wrong page or wrong claim.
- Overstated certainty when the source is observational or limited.
- Answers that merge multiple papers into a stronger claim than the evidence supports.

## Insights

### Required checks

- Correct extraction of structured metrics from uploaded text.
- Correct mapping from metric to insight theme.
- Correct citations for each insight card.
- Safe abstention when uploads are incomplete or ambiguous.

### Example edge cases

- Only symptoms provided, no lab values.
- Image-heavy or low-quality PDFs that fail extraction.
- Conflicting papers in the corpus.
- User uploads mentioning medications not covered by the pilot papers.

## Human review loop

- Review every parser output for the first 20 papers.
- Review all citations on pilot insight cards before external release.
- Store reviewer status and parser version with every paper record.
