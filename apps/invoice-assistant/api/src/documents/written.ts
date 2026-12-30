/** In any form of the word, and also when it says that there is none: then a difference is only not told. */
export const namesDiscount = (text: string) => /rabat|upust|opust|bonifikat|zniż[kc]|discount/i.test(text);
