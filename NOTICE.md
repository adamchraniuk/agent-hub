# Data sources

| What | Source | Licence |
|---|---|---|
| Prices in `catalog/parts.json`, except coolers | [Pricify](https://pricify.ai), [pc-hardware-prices](https://github.com/pricify-ai/pc-hardware-prices) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Exchange rate in `catalog/prices.json` | [National Bank of Poland](https://api.nbp.pl) | public data |

Changes made to the Pricify data: a small selection of products, names shortened, prices converted from USD to PLN with 23% VAT. The prices in this repository are samples, rounded to 50 or 100 zł; `bun run prices` downloads current ones to your computer.

Specifications are facts read from manufacturers' pages or shop listings. Each part links to its source. Performance grades are our own judgement, based on published reviews by Tom's Hardware, Gamers Nexus and Puget Systems.

Product names and trademarks belong to their owners. This project is not connected with any manufacturer or shop.
