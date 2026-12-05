# Ranking methodology

| Method | Score |
| --- | --- |
| Cumulative marks | Sum of included marks |
| Normalized overall | Sum of included marks divided by the sum of their maximums, multiplied by 100 |
| Equal weight | Mean of included contest percentages |
| Custom weighted | Sum of contest percentage times configured weight, divided by the sum of included weights |

A course contest is included when selected, not cancelled, complete, and applicable to the student. An eligible confirmed absence contributes zero. Unavailable, pending, and unknown records never contribute zero. A partial or pending contest is withheld from current scoring while source records are incomplete. Cumulative marks can use recorded marks without a maximum, and scorable records without a maximum are excluded from percentage methods. Any unresolved included record marks the cohort ranking as provisional. Showing provisional scores makes data gaps visible while preserving the exact calculation on available results. The normalized denominator only includes the maxima whose scored or confirmed-absent records actually enter the numerator.

The **Known eligible maximum** in CSV includes known maxima for all confirmed eligible contests in scope. The **Maximum for observed marks** and the in-table `marks / maximum` display only the maxima matched to current observed results. Participation counts scored contests. Average is the mean of available scored and confirmed-absent contest percentages. A best individual contest rank is shown only when the source supplies it.

Scores use integer-backed rational arithmetic. Ordering and ties use exact scores. Identical scores share a competition rank, while names and stable IDs determine the display order inside a tie. Display formatting may round. Every displayed score can be explained with exact contribution fractions generated from the same ranking pass.

Historical movement compares the latest preceding immutable dataset snapshot under the same contest IDs, method, current weights, and cohort settings. If a selected contest did not exist in the preceding snapshot, movement is unavailable. A comparison attributes each student's score to their counted contests and subtracts the exact per-contest contributions. Zero contribution on the other side is an algebraic convention for reconciliation and does not replace a missing grade in the underlying data.
