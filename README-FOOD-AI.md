# Liftly

Liftly is a personal training app that runs in the browser. Workouts, food, bodyweight and your Build setup are saved in that browser's local storage. There is no account, server database or paid API.

## Run it

1. Double-click `start-liftly.bat` (or run `node server.js` in this folder) and leave the window open.
2. Open http://127.0.0.1:4173 on this computer.

To open it on a phone on the same private Wi-Fi:

1. Find the computer's Wi-Fi IPv4 address with `ipconfig`.
2. On the phone, open `http://<computer-ip>:4173`. Don't use `localhost` on the phone.
3. If Windows asks, allow Node through Windows Firewall on **Private networks only**.

Use this only on a trusted private network, and don't port-forward it to the internet. The phone and the computer keep separate logs, because each browser has its own storage.

## Your own Liftly website (installable app)

To publish Liftly as your own website that friends can sign up on and install on their phones, follow **SETUP-WEBSITE.md**. It needs free Supabase and Netlify accounts; the Coach optionally uses your own Anthropic API key, with a daily limit per person.

## Liftly online (claude.ai version)

Liftly is also published as a page on claude.ai: https://claude.ai/artifact/HrHzK4u5umbXiUp6UjPVB5

- **Sign-in and sync:** you're signed in with your claude.ai account. Your data is saved to a private store that only your account can read, and it syncs to every device where you open the page.
- **Coach:** asks Claude questions about your own logs, with no API key needed.
- **Food estimates:** Claude can estimate a food that isn't in the catalog, from its name or from a photo. Check the values before adding.
- **Moving local data online:** in this local app, open Progress, choose **Export backup (.json)**, then use **Import backup** in the online one.

The online page is private to you until you share it from its page on claude.ai. Anyone you share it with gets their own separate data.

## Project files

| File | Purpose |
| --- | --- |
| `index.html` | Landing page, app layout and all styles |
| `liftly-app.js` | The app: state, rendering and every interaction (one script, one set of listeners) |
| `liftly-research.js` | Pure calculations: Build targets, maintenance learning, weight trend, strength estimates |
| `science.html` | Methods and sources behind the estimates |
| `liftly-ai-worker.js` | Web worker for the optional on-device AI food estimate |
| `service-worker.js` | Offline cache (network-first, so updates show immediately) |
| `server.js`, `start-liftly.bat` | Small local web server |

Saved data uses these browser storage keys: `liftly-functional-v1` (profile, food, weight, activity, Build), `liftly-hevy-v1` (workouts, sessions, history) and `liftly-research-v1` (confirmed food days, training block).

## Food macro estimates

1. Open **Food & fuel** and type a food, for example `paneer`, `150 g rice` or `2 eggs`, or pick one from **Find a food**.
2. Set the amount and unit (grams, milliliters, pieces, cups, tablespoons, teaspoons or servings). Catalog foods scale to the portion.
3. Check the macros. Every value is editable, and a value you type is saved exactly as typed.
4. For a food that isn't in the catalog, enter its values from the label.
5. To change a saved entry, use **Edit**. Changing the amount rescales its macros, unless you've typed over them. Use **×** to remove an entry.

The catalog is broad, but it can't cover every brand or recipe. Mixed dishes and household measures are approximate. Use the product label or [USDA FoodData Central](https://fdc.nal.usda.gov/) for a closer reference. These estimates are for food logging, not medical advice.

### Optional free on-device AI

For food names that aren't in the catalog, **Estimate an unlisted food with AI** runs a small open model in a browser worker on your device. There's no API key, subscription or server inference. Review the values before saving, because AI nutrition values are estimates and can be wrong.

The first use downloads several hundred MB. The AI feature needs an HTTPS site (such as a Netlify deployment) and a browser with WebGPU. Once the model is cached it can run offline. The local server's plain-HTTP address and `file://` both support the catalog, but not the AI model.
