// Where a product's status may go next. The database decides (0172,
// product_status_path); this copy only keeps the dropdown from offering a move
// the save would refuse. If the two ever disagree, the database wins and the
// refusal says why — engine/product-status.test.ts pins the list to 0172's.
import type { ProductStatus } from "@ccos/shared";

const PATHS: Record<ProductStatus, readonly ProductStatus[]> = {
  // Not yet checked: as the workbook import creates them.
  PENDING: ["ACTIVE", "DISCONTINUED"],
  ACTIVE: ["INACTIVE", "DISCONTINUED"],
  INACTIVE: ["ACTIVE", "DISCONTINUED"],
  DISCONTINUED: ["ACTIVE"],
};

/** The current status first, then every status it may move to. */
export function productStatusOptions(current: ProductStatus): ProductStatus[] {
  return [current, ...PATHS[current]];
}
