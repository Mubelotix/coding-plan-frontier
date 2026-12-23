# Subscription Pareto

An independent interactive Pareto chart based on [Subvalue](https://subvalue.app/)
and the [Artificial Analysis Coding Agent Index](https://artificialanalysis.ai/agents/coding-agents).
The website is the `site/` directory. Serve it as static files over HTTP, with `.mjs`
served as JavaScript. No build, database, external scripts, or API key is needed.

## Comparing plans

All plans are selected by default. **Reset** restores all plans and clears filters.
Open a provider to select individual tiers, ordered by monthly cost. Closing a
folder keeps those tiers selected. Search by plan, provider or included model,
or filter by price, billing and provider. Matching folders open automatically.
Use **Compare matches** to replace the selection or **Select all** to add
matches. Click the selected count to see just those plans.
Chart filters separately limit models, reasoning
efforts, scores, costs and evidence. The frontier is recalculated on those
points. Select the model in the detail panel to search all visible setups.

**Share** copies a URL with the plan IDs, chart filters and selected setup in
its fragment. It reopens against the current snapshot at the same host. A local
preview link only works for someone with access to that preview.

Inter, Lucide UI icons and LobeHub provider marks are served locally. Their
license notices are under `site/assets/`.

## Data and interpretation

`site/plans.json` holds the source date and normalized inputs, one configuration per
line. Git history retains previous snapshots. The chart uses Subvalue's eligible
model settings, including estimates where coding measurements are missing. It
does not apply Subvalue's score weighting. For a given model we keep measured
settings when available; otherwise we take the estimate nearest high effort.

Following [Subvalue's methodology](https://subvalue.app/method/#cpi), the effective
allowance is the geometric midpoint of the model's API-equivalent range, or the
lower estimate for assumed rates and anecdotal claims. For each configuration:

    tasks per month = allowance / API cost per coding task
    effective cost per task = subscription fee / tasks per month
    subsidy = API cost per task / effective cost per task

Each setting uses its available quota for a normal month. Settings on one plan
are alternatives. Task counts include unsuccessful runs. Each
efficient point has no option offering an equal or higher score at an equal or
lower cost with at least one strict improvement. Identical coordinates share a step.

## Refresh

Run `python3 scripts/refresh.py` with Python 3.10+ and then `node --test tests/*.test.mjs`
with Node 22+. Run the importer tests with `python3 -m unittest discover -s tests`.
The GitHub Actions workflow runs every six hours (00:37, 06:37, 12:37 and 18:37 UTC)
and can also be started manually.
It commits only changed data, using the repository's built-in token. It needs write
access to the default branch. The snapshot date is Subvalue's check date.

The importer reads the embedded catalog on Subvalue's public homepage. This is
an undocumented page format and may change. It parses JSON without executing
downloaded code. Each refresh excludes the discontinued Mistral Vibe Student
plan (`mistral-vibe-student`) if Subvalue still lists it.
It rejects invalid values, conflicting duplicates, dates that
go backwards or fall outside seven days ago through tomorrow (UTC),
missing default plans or major coverage losses. If a run fails, check the Actions
log and compare Subvalue's current layout and methodology before updating the
importer or accepting a large change. The last committed snapshot stays available.

Credit links appear on the website. No data redistribution license was identified
on Subvalue's methodology page. Confirm applicable permissions before public hosting.
