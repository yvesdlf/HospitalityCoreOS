# @hcos/cost-engine

The costing arithmetic behind Hospitality Core OS, without the database or
the screens: what a recipe line weighs before trim, what it costs, what the
dish costs with a security margin, and what share of its price that is.

Every figure is a [decimal.js](https://mikemcl.github.io/decimal.js/)
`Decimal`, never a float. Money in binary floating point drifts in the
fourth decimal, and a costing that disagrees with a calculator by one rupiah
is a costing nobody trusts.

## Install

```bash
npm install @hcos/cost-engine
```

## Use

```js
import { calculateLineCost, calculateCostWithMargin, calculateFoodCostPercent,
         calculatePriceExclVat } from "@hcos/cost-engine";

// 250 g of mushrooms after trim, 12 % trim waste, 90 per gram.
const { grossQty, lineCost } = calculateLineCost(250, 12, 90);
// grossQty 284.09 g: you buy more than you serve.

const cost = calculateCostWithMargin(lineCost, 5);
const foodCost = calculateFoodCostPercent(cost, calculatePriceExclVat(120000, 10));
```

[`examples/cost-a-dish.mjs`](examples/cost-a-dish.mjs) costs a whole dish. Run
it the way a user would, against the packed and installed package:

```bash
pnpm --filter @hcos/cost-engine example
```

## The rules

| | |
|---|---|
| Gross quantity | 100 × nett ÷ (100 − trim %) |
| Line cost | gross quantity × cost per unit |
| With margin | total × (1 + margin %) |
| Food cost % | cost with margin ÷ price excluding VAT × 100 |

A trim of 100 % or more gives a gross quantity of zero, not infinity. A price
of zero gives a food cost of zero, not a division error. Both are stated in
the tests.

Unit conversion (`convertQuantity`) converts mass to mass and volume to
volume. It refuses mass to volume unless you give a density. A wrong
conversion is worse than none.

## How a cost travels

Each box below is a function this package exports. The arrows are the order
the app calls them in when a supplier's price changes. The test
`readme-diagram.test.ts` fails if a box names a function the package does not
export, so the picture cannot quietly drift from the code.

```mermaid
flowchart LR
  price["Supplier pack price"] --> cpg["calculateCostPerGrossUnit()"]
  cpg --> cpn["calculateCostPerNettUnit()"]
  yield["calculateYieldPercent()"] --> cpn
  units["convertQuantity()"] --> line
  cpn --> line["calculateLineCost()"]
  line --> total["calculateRecipeTotalCost()"]
  total --> sub["calculateSubRecipeCostPerUnit()"]
  sub -->|"a sub-recipe is a line in the next recipe"| line
  margin["resolveSecurityMargin()"] --> withm["calculateCostWithMargin()"]
  total --> withm
  vat["calculatePriceExclVat()"] --> fc["calculateFoodCostPercent()"]
  withm --> fc
  withm --> cm["calculateContributionMargin()"]
  vat --> cm
```

What the app adds around it, and why it is not here yet:

```mermaid
flowchart TB
  change["A product's price changes"] --> deps["getDependents(): every sub-recipe and recipe that uses it, directly or through others"]
  deps --> recost["recalculateSubRecipe() then recalculateRecipe(), deepest first"]
  recost --> preview["previewPriceCascade(): what moves, before anybody saves"]
  recost --> allergens["allergens and nutrition ride the same edges"]
```

## Not in this package yet

The dependency graph and cascade (which recipes need recosting when a price
moves) still live in the app, because they walk the app's own catalogue
types. Moving them here is the next step.

## Tests

```bash
pnpm --filter @hcos/cost-engine test
```
