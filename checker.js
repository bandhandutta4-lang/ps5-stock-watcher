import { chromium } from "playwright";

const stores = [
  {
    name: "Amazon India",
    url: "https://www.amazon.in/s?k=PS5+Slim+Disc+Edition+1TB"
  },
  {
    name: "Flipkart",
    url: "https://www.flipkart.com/search?q=ps5%20slim%20disc"
  },
  {
    name: "Croma",
    url: "https://www.croma.com/searchB?q=ps5%20slim%20disc"
  },
  {
    name: "Reliance Digital",
    url: "https://www.reliancedigital.in/search?q=ps5%20slim%20disc"
  },
  {
    name: "Vijay Sales",
    url: "https://www.vijaysales.com/search/ps5%20slim%20disc"
  },
  {
    name: "Sony / ShopAtSC",
    url: "https://shopatsc.com/collections/playstation-5-console"
  }
];

function detectStock(text) {
  const t = text.toLowerCase();

  const available = [
    "add to cart",
    "buy now",
    "add to bag",
    "in stock",
    "available for delivery"
  ];

  const unavailable = [
    "out of stock",
    "sold out",
    "currently unavailable",
    "notify me",
    "coming soon"
  ];

  const positive = available.some(x => t.includes(x));
  const negative = unavailable.some(x => t.includes(x));

  if (positive && !negative) return true;
  return false;
}

async function sendAlert(store) {
  const topic = process.env.NTFY_TOPIC;

  if (!topic) {
    console.log("NTFY_TOPIC is not configured.");
    return;
  }

  const message =
    `🎮 PS5 Slim Disc may be IN STOCK!\n\n` +
    `${store.name}\n` +
    `Check immediately: ${store.url}`;

  await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
    method: "POST",
    headers: {
      "Title": "PS5 STOCK ALERT",
      "Priority": "urgent",
      "Tags": "video_game"
    },
    body: message
  });

  console.log("Alert sent:", store.name);
}

const browser = await chromium.launch({
  headless: true
});

for (const store of stores) {
  const page = await browser.newPage();

  try {
    console.log(`Checking ${store.name}...`);

    await page.goto(store.url, {
      waitUntil: "domcontentloaded",
      timeout: 30000
    });

    await page.waitForTimeout(2500);

    const text = await page.locator("body").innerText();

    if (detectStock(text)) {
      console.log(`⚠️ POSSIBLE STOCK: ${store.name}`);
      await sendAlert(store);
    } else {
      console.log(`❌ No stock detected: ${store.name}`);
    }

  } catch (error) {
    console.log(`Error checking ${store.name}: ${error.message}`);
  }

  await page.close();
}

await browser.close();
