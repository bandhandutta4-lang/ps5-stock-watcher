import { chromium } from "playwright";

const stores = [
  {
    name: "Amazon India",
    url: "https://www.amazon.in/s?k=PlayStation+5+Slim+Disc+Edition+1TB"
  },
  {
    name: "Flipkart",
    url: "https://www.flipkart.com/search?q=PS5%20Slim%20Disc"
  },
  {
    name: "Croma",
    url: "https://www.croma.com/searchB?q=PS5%20Slim%20Disc"
  },
  {
    name: "Reliance Digital",
    url: "https://www.reliancedigital.in/product/sony-playstation-ps5-slim-console-luh1rv-7537998"
  },
  {
    name: "Vijay Sales",
    url: "https://www.vijaysales.com/search/PS5%20Slim%20Disc"
  },
  {
    name: "Sony / ShopAtSC",
    url: "https://shopatsc.com/products/ps5-standard-e-chassis-arv"
  }
];

const RETRIES = 2;
const TIMEOUT = 45000;

function normalize(text) {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function hasAny(text, phrases) {
  return phrases.some(phrase => text.includes(phrase));
}

async function detectStock(page, store) {
  const body = normalize(
    await page.locator("body").innerText({
      timeout: 15000
    })
  );

  let buttons = [];

  try {
    buttons = await page.locator("button").allInnerTexts();
  } catch {}

  const buttonText = normalize(buttons.join(" "));

  /*
   * IMPORTANT:
   * We deliberately use conservative signals.
   * UNKNOWN is better than sending a false stock alert.
   */

  const strongOutOfStock = [
    "out of stock",
    "currently unavailable",
    "temporarily out of stock",
    "sold out",
    "notify me",
    "coming soon"
  ];

  const strongPurchaseSignals = [
    "add to cart",
    "add to bag",
    "buy now",
    "proceed to buy",
    "available for delivery"
  ];

  /*
   * Sony / ShopAtSC
   */
  if (store.name === "Sony / ShopAtSC") {
    if (hasAny(body, strongOutOfStock)) {
      return "OUT_OF_STOCK";
    }

    if (
      buttonText.includes("add to cart") ||
      buttonText.includes("buy now")
    ) {
      return "IN_STOCK";
    }

    return "UNKNOWN";
  }

  /*
   * Amazon
   */
  if (store.name === "Amazon India") {
    const amazonOut = [
      "currently unavailable",
      "temporarily out of stock",
      "out of stock"
    ];

    if (hasAny(body, amazonOut)) {
      return "OUT_OF_STOCK";
    }

    /*
     * Amazon search pages can contain many products.
     * Therefore don't call the whole page IN_STOCK merely
     * because "in stock" appears somewhere.
     */
    if (
      body.includes("add to cart") &&
      body.includes("ps5")
    ) {
      return "IN_STOCK";
    }

    return "UNKNOWN";
  }

  /*
   * Flipkart
   */
  if (store.name === "Flipkart") {
    if (
      body.includes("sold out") ||
      body.includes("out of stock")
    ) {
      return "OUT_OF_STOCK";
    }

    if (
      buttonText.includes("add to cart") ||
      buttonText.includes("buy now")
    ) {
      return "IN_STOCK";
    }

    return "UNKNOWN";
  }

  /*
   * Croma
   */
  if (store.name === "Croma") {
    if (
      body.includes("out of stock") ||
      body.includes("notify me") ||
      body.includes("sold out")
    ) {
      return "OUT_OF_STOCK";
    }

    if (
      buttonText.includes("add to cart") ||
      buttonText.includes("buy now")
    ) {
      return "IN_STOCK";
    }

    return "UNKNOWN";
  }

  /*
   * Reliance Digital
   */
  if (store.name === "Reliance Digital") {
    if (
      body.includes("out of stock") ||
      body.includes("notify me") ||
      body.includes("sold out")
    ) {
      return "OUT_OF_STOCK";
    }

    if (
      buttonText.includes("add to cart") ||
      buttonText.includes("buy now")
    ) {
      return "IN_STOCK";
    }

    return "UNKNOWN";
  }

  /*
   * Vijay Sales
   */
  if (store.name === "Vijay Sales") {
    if (
      body.includes("out of stock") ||
      body.includes("notify me") ||
      body.includes("sold out")
    ) {
      return "OUT_OF_STOCK";
    }

    if (
      buttonText.includes("add to cart") ||
      buttonText.includes("buy now")
    ) {
      return "IN_STOCK";
    }

    return "UNKNOWN";
  }

  return "UNKNOWN";
}

async function checkStore(browser, store) {
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    const page = await browser.newPage({
      locale: "en-IN",
      viewport: {
        width: 1366,
        height: 768
      }
    });

    try {
      console.log(
        `Checking ${store.name} (attempt ${attempt}/${RETRIES})...`
      );

      await page.goto(store.url, {
        waitUntil: "domcontentloaded",
        timeout: TIMEOUT
      });

      await page.waitForTimeout(4000);

      const state = await detectStock(page, store);

      console.log(`${store.name}: ${state}`);

      return {
        store: store.name,
        state
      };

    } catch (error) {
      console.log(
        `${store.name}: CHECK_FAILED - ${error.message}`
      );

      if (attempt === RETRIES) {
        return {
          store: store.name,
          state: "CHECK_FAILED"
        };
      }

    } finally {
      await page.close();
    }
  }
}

async function sendAlert(store) {
  const topic = process.env.NTFY_TOPIC;

  if (!topic) {
    console.log("NTFY_TOPIC is not configured.");
    return;
  }

  /*
   * Keep HTTP headers ASCII-only.
   * Emoji are safe in the message body.
   */
  const message =
    "PS5 SLIM DISC STOCK ALERT\n\n" +
    "Store: " + store.name + "\n" +
    "Model: PS5 Slim Disc 1TB\n" +
    "Reference MRP: Rs 69,990\n\n" +
    "Possible stock detected.\n" +
    "Open the store and verify availability immediately:\n" +
    store.url;

  try {
    const response = await fetch(
      `https://ntfy.sh/${encodeURIComponent(topic)}`,
      {
        method: "POST",

        headers: {
          "Title": "PS5 STOCK ALERT",
          "Priority": "urgent",
          "Tags": "video_game,ps5"
        },

        body: message
      }
    );

    if (response.ok) {
      console.log(
        `Notification sent successfully: ${store.name}`
      );
    } else {
      console.log(
        `Notification failed: HTTP ${response.status}`
      );
    }

  } catch (error) {
    console.log(
      `Notification error: ${error.message}`
    );
  }
}

const browser = await chromium.launch({
  headless: true
});

console.log("======================================");
console.log("PS5 SLIM DISC STOCK WATCHER");
console.log("======================================");

for (const store of stores) {
  const result = await checkStore(browser, store);

  switch (result.state) {

    case "IN_STOCK":
      console.log(
        `POSSIBLE STOCK: ${result.store}`
      );

      await sendAlert(store);
      break;

    case "OUT_OF_STOCK":
      console.log(
        `No stock: ${result.store}`
      );
      break;

    case "UNKNOWN":
      console.log(
        `Unclear availability: ${result.store}`
      );
      break;

    case "CHECK_FAILED":
      console.log(
        `Could not check: ${result.store}`
      );
      break;
  }
}

await browser.close();

console.log("======================================");
console.log("Stock check finished");
console.log("======================================");
