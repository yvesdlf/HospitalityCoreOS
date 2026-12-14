// ---------------------------------------------------------------------------
// From a forecast of covers to dishes to prepare (PRO-001)
// ---------------------------------------------------------------------------
// The forecast (0107) says how many guests; the prep list needs how many of
// each dish. The bridge is the menu mix: each dish's share of what sold over
// recent weeks, times how many dishes a guest orders. With no covers on record
// for those weeks a guest is taken to order one dish, and the screen says so,
// because "one each" is an assumption and not a measurement.
//
// Rounded up per dish: a prep list one portion short is a dish taken off the
// board at eight o'clock; one portion over is a staff meal.
// ---------------------------------------------------------------------------

export interface MixLine {
  recipeId: string;
  units: number;
}

export interface DishesFromForecast {
  dishes: Record<string, number>;
  dishesPerCover: number;
  /** True when no covers were on record, so one dish a guest was assumed. */
  assumedOnePerCover: boolean;
}

export function dishesFromForecast(
  forecastCovers: number,
  mix: MixLine[],
  historyCovers: number | null,
): DishesFromForecast {
  const byRecipe = new Map<string, number>();
  for (const l of mix) if (l.units > 0) byRecipe.set(l.recipeId, (byRecipe.get(l.recipeId) ?? 0) + l.units);
  const total = [...byRecipe.values()].reduce((a, b) => a + b, 0);
  const assumed = !historyCovers || historyCovers <= 0;
  const perCover = assumed ? 1 : total / historyCovers!;
  const dishes: Record<string, number> = {};
  if (total === 0 || forecastCovers <= 0) return { dishes, dishesPerCover: perCover, assumedOnePerCover: assumed };
  for (const [id, units] of byRecipe) {
    // Shares are fractions of a fraction; the epsilon stops 12.000000001 becoming 13.
    const n = Math.ceil(forecastCovers * perCover * (units / total) - 1e-9);
    if (n > 0) dishes[id] = n;
  }
  return { dishes, dishesPerCover: perCover, assumedOnePerCover: assumed };
}
