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
    url: "https://www.reliancedigital.in/search?q=PS5%20Slim%20Disc"
  },
  {
    name: "Vijay Sales",
    url: "https://www.vijaysales.com/search/PS5%20Slim%20Disc"
  },
  {
    name: "Sony / ShopAtSC",
    url: "https://shopatsc.com/collections/playstation-5-console"
  }
];

const RETRIES = 2;
const TIMEOUT = 45000;

function detectStock(text) {
  const t = text.toLowerCase();

  // Strong "out of stock" signals
  const unavailable = [
    "out of stock",
    "sold out",
    "currently unavailable",
    "notify me",
    "coming soon"
  ];

  // Strong purchase signals
  const available = [
    "add to cart",
    "buy now",
    "add to bag",
    "in stock",
    "available for delivery"
  ];

  const hasUnavailable = unavailable.some(x => t.includes(x));
  const hasAvailable = available.some(x => t.includes(x));

  if (hasAvailable && !hasUnavailable) {
    return "IN_STOCK";
  }

  if (hasUnavailable && !hasAvailable) {
    return "OUT_OF_STOCK";
  }

  return "UNKNOWN";
}

async function checkStore(browser, store) {
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    const page = await browser.newPage();

    try {
      console.log(`Checking ${store.name} (attempt ${attempt}/${RETRIES})...`);

      await page.goto(store.url, {
        waitUntil: "domcontentloaded",
        timeout: TIMEOUT
      });

      await page.waitForTimeout(3000);

      const text = await page.locator("body").innerText({
        timeout: 15000
      });

      const state = detectStock(text);

      console.log(`${store.name}: ${state}`);

      return {
        store: store.name,
        state
      };

    } catch (error) {
      console.log(
        `${store.name}: CHECK FAILED - ${error.message}`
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

  const message =
    `🎮 PS5 Slim Disc stock may be available!\n\n` +
    `Store: ${store.name}\n\n` +
    `Open the store and verify availability immediately:\n` +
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
      console.log(`🔔 Notification sent for ${store.name}`);
    } else {
      console.log(
        `Notification failed: HTTP ${response.status}`
      );
    }

  } catch (error) {
    console.log(`Notification error: ${error.message}`);
  }
}

const browser = await chromium.launch({
  headless: true
});

console.log("=================================");
console.log("🎮 PS5 SLIM DISC STOCK CHECK");
console.log("=================================");

for (const store of stores) {
  const result = await checkStore(browser, store);

  if (result.state === "IN_STOCK") {
    console.log(`🚨 POSSIBLE STOCK: ${result.store}`);
    await sendAlert(store);
  }

  if (result.state === "OUT_OF_STOCK") {
    console.log(`❌ No stock: ${result.store}`);
  }

  if (result.state === "UNKNOWN") {
    console.log(`⚠️ Unclear availability: ${result.store}`);
  }

  if (result.state === "CHECK_FAILED") {
    console.log(`⚠️ Could not check: ${result.store}`);
  }
}

await browser.close();

console.log("=================================");
console.log("✅ Stock check finished");
console.log("=================================");
