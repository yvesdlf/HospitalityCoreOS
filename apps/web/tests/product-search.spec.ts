import { expect, test } from "@playwright/test";

// PRD-006: a typo still finds the product, a barcode finds exactly one, and
// the camera reads a barcode through the bundled WebAssembly decoder.
const product = { id: "92bec33a-4fc5-5025-abc3-94fb59392e55", name: "Seafood item 042" };
const CODE = "5012345678900";

// EAN-13, drawn by hand so the test does not trust the library to make the
// thing it is meant to read.
function ean13Modules(code: string): string {
  const L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
  const G = ["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"];
  const R = ["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"];
  const parity = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"][+code[0]];
  let m = "101";
  for (let i = 1; i <= 6; i++) m += (parity[i - 1] === "L" ? L : G)[+code[i]];
  m += "01010";
  for (let i = 7; i <= 12; i++) m += R[+code[i]];
  return m + "101";
}

test.beforeEach(async ({ page }) => {
  await page.route(/\/rest\/v1\/product_barcodes/, (route) =>
    route.fulfill({ json: [{ barcode: CODE, product_id: product.id }] }));
});

test("a typo finds the product, and a barcode finds exactly one", async ({ page }) => {
  await page.goto("/products");
  const search = page.getByLabel("Search products");
  await search.fill("seafod item 042");
  await expect(page.locator("tbody").getByText(product.name)).toBeVisible();

  await search.fill(CODE);
  await expect(page.locator("tbody").getByText(product.name)).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);

  await search.fill("5012345678901");
  await expect(page.getByText("No product carries barcode 5012345678901")).toBeVisible();
});

test("the camera reads a barcode, decoded on our own origin", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (r) => { if (/jsdelivr|unpkg|cdn/.test(r.url())) external.push(r.url()); });
  await page.addInitScript((modules: string) => {
    // A camera that films a printed barcode: a canvas stream in place of
    // getUserMedia, which headless Chromium cannot give a real picture for.
    navigator.mediaDevices.getUserMedia = async () => {
      const c = document.createElement("canvas");
      c.width = 640; c.height = 240;
      const g = c.getContext("2d")!;
      const draw = () => {
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = "#000";
        const w = 4, x0 = (c.width - modules.length * w) / 2;
        for (let i = 0; i < modules.length; i++) if (modules[i] === "1") g.fillRect(x0 + i * w, 30, w, 180);
      };
      draw();
      setInterval(draw, 100);
      return c.captureStream(10);
    };
  }, ean13Modules(CODE));

  await page.goto("/products");
  await page.getByRole("button", { name: "Scan a barcode" }).click();
  await expect(page.getByLabel("Search products")).toHaveValue(CODE, { timeout: 15_000 });
  await expect(page.locator("tbody").getByText(product.name)).toBeVisible();
  expect(external).toEqual([]);
});
