<p align="center">
  <img src="icons/icon-192.png" alt="Yuki Yen app icon" width="96" height="96">
</p>

<h1 align="center">Yuki Yen ゆき</h1>

<p align="center"><b>Japan price tags in Singapore dollars, instantly.</b><br>
A free, offline shopping companion for Singaporeans travelling in Japan.</p>

<p align="center"><a href="https://lleyz.github.io/yuki-yen/"><b>Open the app → lleyz.github.io/yuki-yen</b></a></p>

---

## Why

Mental maths at the till is the hardest part of shopping in Japan. Is ¥5,980 a good deal? Have I spent enough at this shop to get the tax back? Yuki Yen (*yuki* means snow) answers both as you tap.

## What it does

- **Type the price, see S$.** Tap in the yen on the tag and the Singapore-dollar price shows as you type. ¥5,980 is S$48.04 at the default rate.
- **Use your own rate.** Tap the rate at the top and enter the yen you actually got for S$1 from your card or money changer.
- **Handles before-tax tags.** Most Japanese tags include tax (税込). For the few that show the price before tax (税抜), tap **Add 10%**.
- **Tracks tax-free shopping.** Add each item to a shop and see how close you are to the **¥5,000 before-tax minimum** for a tax refund, plus the refund you're owed in S$.
- **Refund checklist.** Eleven steps from the shop to the airport kiosk, for Japan's refund system for purchases from 1 November 2026.
- **Works offline.** Open it once with internet and it keeps working in airplane mode.

## Install it like an app

There's nothing to download from a store. Open the link once, then:

| Phone | Steps |
|---|---|
| **Android (Chrome)** | Open the link › tap **⋮** › **Add to Home screen** › **Install** |
| **iPhone (Safari)** | Open the link in **Safari** › tap **Share** › **Add to Home Screen** |

It then opens full screen from its own icon. The app also shows these steps in a banner the first time you open it.

## Privacy

Your prices, shops, rate and checklist are saved **only on your phone**. The app has no sign-up, no analytics and no trackers, and it never sends your data anywhere. The only network requests are to load the app's own files from this site.

Because nothing syncs, deleting the app or clearing your browser data also erases your saved shops.

## Good to know

- Rates and refunds are **estimates**. The default rate is a mid-market rate from 14 December 2026; your card or money changer will usually give less, so set your own. Some shops charge a handling fee on refunds.
- The tax-refund rules summarised here come from Japan's tourism agency. Check the latest official rules before you fly.
- Each phone keeps its own data, so travel companions each track their own shops.

## How it's built

Plain HTML, CSS and JavaScript, with no frameworks and no build step. It's hosted on GitHub Pages and works offline through a service worker.

| File | What it holds |
|---|---|
| `index.html` | The three screens: Convert, Receipts and Checklist |
| `styles.css` | The snowy theme and the layouts for different phone sizes |
| `app.js` | Screens, keypad and saving to the phone |
| `calc.js` | The money maths: tax, conversion and refunds |
| `sw.js` | Offline support |
| `tests/calc.test.mjs` | 11 checks on the maths |

To run the tests (Node.js 18 or later):

```
node --test tests/calc.test.mjs
```

The first version was built by a local AI model (LM Studio's Bionic, running on a MacBook) from a written brief, with Claude reviewing the code and running the tests.
