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
  return text.toLowerCase().replace(/\s+/g, " ");
}

async function detectStock(page, store) {
  const body = normalize(
    await page.locator("body").innerText({ timeout: 15000 })
  );

  // Very strong unavailable signals
  const unavailable = [
    "out of stock",
    "currently unavailable",
    "sold out",
    "notify me",
    "coming soon"
  ];

  // Strong purchase signals
  const purchaseSignals = [
    "add to cart",
    "add to bag",
    "buy now",
    "proceed to buy",
    "available for delivery"
  ];

  // First check for obvious unavailable states.
  const hasUnavailable = unavailable.some(x => body.includes(x));

  // Look at actual visible buttons as well.
  let buttons = [];

  try {
    buttons = await page.locator("button").allInnerTexts();
  } catch {}

  const buttonText = normalize(buttons.join(" "));

  const hasPurchaseButton =
    purchaseSignals.some(x => buttonText.includes(x));

  const hasPurchaseText =
    purchaseSignals.some(x => body.includes(x));

  // Amazon often has a specific availability area.
  if (store.name === "Amazon India") {
    const amazonAvailable =
      body.includes("in stock") ||
      body.includes("add to cart") ||
      body.includes("buy now");

    const amazonUnavailable =
      body.includes("currently unavailable") ||
      body.includes("temporarily out of stock");

    if (amazonAvailable && !amazonUnavailable) {
      return "IN_STOCK";
    }

    if (amazonUnavailable) {
      return "OUT_OF_STOCK";
    }
  }

  // Sony / ShopAtSC has particularly useful wording.
  if (store.name === "Sony / ShopAtSC") {
    if (
      body.includes("add to cart") ||
      body.includes("buy now") ||
      buttonText.includes("add to cart") ||
      buttonText.includes("buy now")
    ) {
      return "IN_STOCK";
    }

    if (
      body.includes("notify me") ||
      body.includes("out of stock")
    ) {
      return "OUT_OF_STOCK";
    }
  }

  // Strong purchase signal wins if there isn't a conflicting
  // unavailable signal.
  if ((hasPurchaseButton || hasPurchaseText) && !hasUnavailable) {
    return "IN_STOCK";
  }

  if (hasUnavailable && !hasPurchaseButton && !hasPurchaseText) {
    return "OUT_OF_STOCK";
  }

  return "UNKNOWN";
}

async function checkStore(browser, store) {
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    const page = await browser.newPage({
      locale: "en-IN"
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
    console.log("❌ NTFY_TOPIC is not configured.");
    return;
  }

  const message =
    `🎮 PS5 SLIM DISC STOCK ALERT\n\n` +
    `Store: ${store.name}\n` +
    `Model: PS5 Slim Disc 1TB\n` +
    `Reference MRP: ₹69,990\n\n` +
    `⚠️ Possible stock detected.\n` +
    `Open the store and verify immediately:\n` +
    `${store.url}`;

  try {
    const response = await fetch(
      `https://ntfy.sh/${encodeURIComponent(topic)}`,
      {
        method: "POST",
        headers: {
          "Title": "🎮 PS5 STOCK ALERT",
          "Priority": "urgent",
          "Tags": "video_game,ps5"
        },
        body: message
      }
    );

    if (response.ok) {
      console.log(`🔔 Notification sent: ${store.name}`);
    } else {
      console.log(
        `❌ Notification failed: HTTP ${response.status}`
      );
    }

  } catch (error) {
    console.log(
      `❌ Notification error: ${error.message}`
    );
  }
}

const browser = await chromium.launch({
  headless: true
});

console.log("======================================");
console.log("🎮 PS5 SLIM DISC STOCK WATCHER");
console.log("======================================");

for (const store of stores) {

  const result = await checkStore(browser, store);

  if (result.state === "IN_STOCK") {
    console.log(`🚨 POSSIBLE STOCK: ${result.store}`);
    await sendAlert(store);
  }

  else if (result.state === "OUT_OF_STOCK") {
    console.log(`❌ No stock: ${result.store}`);
  }

  else if (result.state === "UNKNOWN") {
    console.log(`🟡 Unclear availability: ${result.store}`);
  }

  else if (result.state === "CHECK_FAILED") {
    console.log(`⚠️ Could not check: ${result.store}`);
  }
}

await browser.close();

console.log("======================================");
console.log("✅ Stock check finished");
console.log("======================================");
