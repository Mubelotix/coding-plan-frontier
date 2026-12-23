import { budgetFrontier } from "./budget.mjs";

self.onmessage = ({ data: { points, budget, twice } }) => {
  self.postMessage(budgetFrontier(points, budget, twice));
};
