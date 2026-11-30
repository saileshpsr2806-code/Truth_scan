# TruthScan methodology

## Input
A single text-based BRSR PDF supplied by the analyst.

## Processing
1. Extract text page by page and retain page numbers.
2. Apply deterministic phrase and numeric patterns to identify an initial set of ESG metrics.
3. Run disclosure-presence checks for selected Environmental, Social and Governance topics.
4. Send the same page-labelled text and deterministic summary independently to Gemini and Grok when API keys are configured.
5. Display each model's findings separately and surface potential cross-model agreement.

## Interpretation
A finding is a screening prompt. It is not proof of non-compliance, poor performance, fraud or greenwashing. Missing terms can result from different terminology, PDF extraction failures or reporting boundaries.

## Evaluation plan
Create a manually labelled sample of BRSR report passages. Measure:
- Metric extraction precision and recall
- ESG topic classification precision, recall and F1
- Finding precision on manually verified test cases
- Page-reference correctness
- Inter-reviewer agreement for human labels

Do not publish model accuracy claims until measured on a held-out test set.
