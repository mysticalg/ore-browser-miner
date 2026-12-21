# Third-party software and data

- RandomX Bonanza 0.3.0, commit `25741e126a687e39d715f3b921192e6125f450f2`: https://github.com/aa022/RandomX-bonanza. The unchanged distribution is in `public/miner/`. Complete notices are in `public/miner/LICENSE` and `public/miner/RandomX.LICENSE`.
- Geist font: https://github.com/vercel/geist-font, SIL Open Font License, delivered locally through `@fontsource-variable/geist`.
- React, Vite, ws, viem, bs58, Cheerio and their dependencies: see package-lock.json and their package license files.
- Electricity reference data: Ofgem, US EIA, and Eurostat. Each data record contains its direct source link and observation/retrieval dates.
- Market spot prices: Coinbase public API.
- Mining yield and payout metadata: unMineable public APIs. No account credentials are required for the metadata/simulator endpoints used here.
- Optional approximate location: ipwho.is. No precise geolocation permission is requested.

The HTML parsers use only fixed application selectors. A css-what override selects patched 8.1.x; parser tests verify the data extraction after the override.
