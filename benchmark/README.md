# Food AI benchmark

Compares AI models on 30 representative Indian meal entries (home-style dishes, Telugu / Kannada / Tamil names, oil and portion variations, explicit grams, and deliberately ambiguous entries), plus 15 South Indian homemade vegetarian meals (`cases-south-veg.json`), reported separately as well.

It uses the same prompt the app sends (`LiftlyResearch.mealPrompt`) and the same post-processing (`normalizeMealParse`, which recalculates calories from Liftly's ingredient table). It scores:

| Measure | What it checks |
|---|---|
| Dish ID | the returned item matches the dish (accepted regional names count) |
| Ingredient recall | the key ingredients are listed (oil excluded) |
| Portion ±25% | grams within 25% of the reference |
| kcal ±20% | calories within 20% of the reference, both after Liftly's recompute and as the model stated them |
| Regional names | dish ID on the Telugu / Kannada / Tamil entries only |
| Valid structure | JSON parses and has the fields the app needs |
| Flags ambiguity / false alarms | on ambiguous entries, does it say "low confidence" or ask a question; on clear ones, does it cry wolf |
| Median kcal error, whole-meal kcal ±20% | how far off the calories are per food, and for the whole meal as it lands in the day's total |
| p50 / p95 latency, tokens, cost | from the provider's own usage numbers and the price table at the top of the script |

**The reference values are Liftly's own ingredient-table calculation for a typical home recipe.** They are a shared yardstick, not laboratory measurements.

## Run it

GitHub: add `ANTHROPIC_API_KEY` and/or `GEMINI_API_KEY` under *Settings → Secrets and variables → Actions*, then *Actions → Benchmark food AI → Run workflow*. The report is attached to the run as an artifact.

Locally: `ANTHROPIC_API_KEY=… GEMINI_API_KEY=… node benchmark/food-ai-benchmark.mjs --repeat 3`.

`claude-sonnet-5-5` (larger, about 20× the price of Haiku) runs only when named with `--models`, to show whether a bigger model is worth it. `--mock` runs the scoring with fake providers to check the harness. Its numbers mean nothing.

## Choosing the default

Nothing is locked in. The Edge Function reads `AI_PROVIDER` (and `AI_PROVIDER_MEAL`, `CLAUDE_MODEL`, `GEMINI_MODEL`), so switching is a repository variable plus a re-run of "Set up Supabase", not a code change. Pick from the table; prices and model IDs are in `PRICES` at the top of the script and should be re-checked on the provider pages before you rely on them.
