# Data handling policy for the prototype

- Uploaded PDF is handled by the analysis API in memory.
- The application does not intentionally persist uploaded report files.
- When AI providers are configured, extracted report text is transmitted to Google Gemini and xAI Grok for analysis.
- Do not upload confidential or restricted reports unless authorised.
- Review Google and xAI API terms, data handling and retention settings before using sensitive documents.
- API keys must be stored in local environment variables and Vercel environment settings, never in source code.
