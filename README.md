# Subscription Pareto

**How far does $20 a month go when you code with AI?**

Subscription Pareto compares AI coding plans by **cost per task** and **coding score**. See how far your monthly allowance stretches, spot cheaper alternatives, and decide when a higher score is worth paying for.

![Subscription Pareto comparing AI coding plans, with a green staircase connecting the best scores at each price](docs/screenshots/overview.png)

## Would you trade 245 tasks for 0.05 more points?

Take Opus 5.6 on Claude Pro. In this example, turning the effort up from **xhigh** to **max** nudges the coding score from 59.75 to 59.80. Your $20 now covers an estimated **98 tasks a month instead of 343**.

<p align="center">
  <img src="docs/screenshots/opus-xhigh.png" width="392" alt="Claude Pro with Opus 5.6 at xhigh effort: 5.84¢ per task, 343 monthly tasks, coding score 59.75">
  <img src="docs/screenshots/opus-max.png" width="392" alt="Claude Pro with Opus 5.6 at max effort: 20.5¢ per task, 98 monthly tasks, coding score 59.80">
</p>

If you regularly hit your limit, that’s a reason to try a different setting before paying for an upgrade.

## Find your sweet spot

1. **Start with your budget.** Choose **Individual ≤ $20** or open a provider and pick the plans you’re considering.
2. **Follow the green staircase.** Each dot is a plan, model, and effort setting. Further left costs less per task. Higher up scores better. The staircase traces the best score you can get at each price among your choices. That’s the *Pareto frontier*.
3. **Check your favorite.** Select its dot to see if you can get the same score for less or a higher score without spending more. Use the arrows to move along the staircase.

Want a second opinion? **Share** gives you a link to the same plans, filters, and highlighted setting.

## A note on the numbers

One task means one attempt at a coding problem, including unsuccessful attempts. The estimates assume you use your full monthly allowance. If you use only part of it, each task costs you more.

Plan data comes from [Subvalue](https://subvalue.app/). Coding scores come from the [Artificial Analysis Coding Agent Index](https://artificialanalysis.ai/agents/coding-agents). Subscription Pareto is independent of both.
