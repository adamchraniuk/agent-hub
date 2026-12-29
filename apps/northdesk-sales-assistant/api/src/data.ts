import customersJson from "../../data/customers.json";
import orderArchiveJson from "../../data/order-archive.json";
import ordersJson from "../../data/orders.json";
import goldenRulesJson from "../../data/golden-rules.json";
import productsJson from "../../data/products.json";
import sampleConversationsPlJson from "../../data/sample-conversations-pl.json";
import stockJson from "../../data/stock.json";
import substitutesJson from "../../data/substitutes.json";
import supplyJson from "../../data/supply.json";
import type { SampleConversation } from "./quality/store.ts";
import type {
  Customer,
  GoldenRule,
  Order,
  Product,
  StockRecord,
  SupplyTerms,
} from "../../shared/types.ts";

export const PRODUCTS = productsJson as Product[];
export const STOCK = stockJson as StockRecord[];
export const SUPPLY = supplyJson as SupplyTerms[];
export const SUBSTITUTES = substitutesJson as Record<string, string[]>;
export const CUSTOMERS = customersJson as Customer[];
export const ORDERS = ordersJson as Order[];
export const ORDER_ARCHIVE = orderArchiveJson as Order[];
export const QUALITY = {
  rules: goldenRulesJson as GoldenRule[],
  samples: sampleConversationsPlJson as SampleConversation[],
};
