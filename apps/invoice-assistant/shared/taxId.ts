const WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7];

export const bareTaxId = (taxId: string) => taxId.replace(/^PL(?=[\d\s-])|[\s-]/g, "");
/** A Polish tax number, without spaces and dashes, whose last digit agrees with the others. */
export const isPolishTaxId = (digits: string) => /^\d{10}$/.test(digits) && WEIGHTS.reduce((sum, weight, at) => sum + weight * Number(digits[at]), 0) % 11 === Number(digits[9]);
