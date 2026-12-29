# Course & Node Design Rubric (`Yggdrasil of Systems`)

Every skill node and Realm capstone in this repository should satisfy these **10 characteristics** and **7-step lesson structure** so learners transition from guided exercises to solving unfamiliar production problems independently — without creating AI dependency.

## 1. The 7-Step Node / Lesson Template (Reference Implementation: `r1-dns` → `DnsResolutionGame.tsx`)
1. **01 · Introduction (Context & Motivation):** Realistic `BeaconCRM` outage or problem statement, explicit requirements/constraints, and a time budget (`15 / 20 / 40 / 25` split).
2. **02 · Explanation (Concept Breakdown):** Interactive visualizers (packet hops, TTL decay, lock contention, pool math) showing *why* the rule exists.
3. **03 · Demonstration (Worked Example):** Line-by-line annotated artifact explaining every design trade-off and failure mode.
4. **04 · Practice (Progressive 4-Level Drills — Fading Help):**
   - Level 1 Basic (guided single-line fix)
   - Level 2 Intermediate (reduced hints / constraint conflict)
   - Level 3 Applied (interactive time-machine / failure simulator)
   - Level 4 Challenging (unassisted outage triage across 3 scenarios)
5. **05 · Challenge (Independent Problem):** Zero hand-holding executable CodeMirror 6 Bronze Trial + timed Hardcore Gold Challenge.
6. **06 · Review (Solutions & Reasoning):** Explicit rookie mistakes vs. senior mental models and why alternatives fail.
7. **07 · Application (Real-World Integration):** Real CLI/repo drill (`dig +trace`, `psql EXPLAIN`, `go test -race`) + curated community-vetted resources.

## 2. Evaluation Rubric (100%)
| Criterion | Weight |
| :--- | ---: |
| Gradual progression and curriculum structure | 15% |
| Hands-on coding and practice | 20% |
| Real-world relevance and examples | 15% |
| Clarity of explanations and problem context | 15% |
| Exercise quality and increasing difficulty | 10% |
| Feedback and solution explanations | 10% |
| Independent problem-solving development | 10% |
| Cumulative projects and integration | 5% |
| **Total** | **100%** |

## 3. Teaching Without Creating Dependency
- Early nodes give worked examples and clear guardrails.
- Deeper tiers fade hints (using hints increases **Vibe-Rot Corruption**, accelerating Boss SLA HP bleed).
- Keystones and Apex Bosses require blind execution + real-world `Gold Skill Labour` verification.
