import { say } from "language";
import { zl } from "./rules";
import { BUDGET } from "./types";

/** What to tell a person whose budget the app cannot work with, or null when it can. */
export const budgetProblem = (budget: number): string | null =>
  budget >= BUDGET.min && budget <= BUDGET.max ? null : say(`Budżet musi wynosić od ${zl(BUDGET.min)} do ${zl(BUDGET.max)}, a tu wychodzi ${zl(budget)}. Podaj inną kwotę.`, `The budget must be from ${zl(BUDGET.min)} to ${zl(BUDGET.max)}, and here it is ${zl(budget)}. Give another amount.`);
