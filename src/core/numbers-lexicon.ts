// Spellings for 0–99 as a Hindi-codemix ASR would write Hindi, Bhojpuri and
// Maithili numerals. The first Devanagari entry is the canonical spoken form.
// Keys are normalised (see numbers.ts) so nukta, anusvara, long/short vowel and
// doubled-consonant variants need not be listed separately.

export const DEVANAGARI_UNITS: readonly (readonly string[])[] = [
  ["शून्य", "सुन्न", "जीरो"],
  ["एक", "एगो", "इक"],
  ["दो", "दू", "दुइ", "दुई"],
  ["तीन", "तिन"],
  ["चार"],
  ["पाँच", "पांच", "पाच"],
  ["छह", "छः", "छ", "छै", "छव", "छौ", "छे", "छेह"],
  ["सात"],
  ["आठ"],
  ["नौ"],
  ["दस"],
  ["ग्यारह", "एगारह", "इग्यारह", "ग्यारा", "एगारा"],
  ["बारह", "बारा"],
  ["तेरह"],
  ["चौदह", "चौदा"],
  ["पंद्रह", "पन्द्रह", "पनरह", "पंदरह", "पन्द्रा"],
  ["सोलह", "सोरह", "सोला"],
  ["सत्रह", "सतरह", "सत्तरह"],
  ["अठारह", "अट्ठारह", "अठारा"],
  ["उन्नीस", "उनीस"],
  ["बीस"],
  ["इक्कीस", "एक्कीस"],
  ["बाईस"],
  ["तेईस"],
  ["चौबीस"],
  ["पच्चीस", "पचीस"],
  ["छब्बीस"],
  ["सत्ताईस"],
  ["अट्ठाईस", "अठाईस", "अठ्ठाईस"],
  ["उनतीस", "उन्तीस"],
  ["तीस"],
  ["इकतीस", "एकतीस", "इकत्तीस"],
  ["बत्तीस"],
  ["तैंतीस", "तेंतीस"],
  ["चौंतीस"],
  ["पैंतीस", "पेंतीस"],
  ["छत्तीस"],
  ["सैंतीस", "सेंतीस"],
  ["अड़तीस", "अरतीस", "अठतीस"],
  ["उनतालीस", "उन्तालीस", "उनचालीस"],
  ["चालीस"],
  ["इकतालीस", "एकतालीस"],
  ["बयालीस", "बियालीस", "बेयालीस"],
  ["तैंतालीस", "तेंतालीस"],
  ["चवालीस", "चौवालीस", "चौआलीस"],
  ["पैंतालीस", "पेंतालीस"],
  ["छियालीस", "छयालीस"],
  ["सैंतालीस", "सेंतालीस"],
  ["अड़तालीस", "अरतालीस"],
  ["उनचास", "उन्चास"],
  ["पचास"],
  ["इक्यावन", "इक्कावन", "एकावन"],
  ["बावन", "बाउन"],
  ["तिरपन", "तिरेपन"],
  ["चौवन", "चउवन", "चौअन"],
  ["पचपन"],
  ["छप्पन"],
  ["सत्तावन"],
  ["अट्ठावन", "अठावन"],
  ["उनसठ", "उनसाठ"],
  ["साठ"],
  ["इकसठ", "एकसठ"],
  ["बासठ"],
  ["तिरसठ", "तिरेसठ"],
  ["चौंसठ"],
  ["पैंसठ"],
  ["छियासठ", "छाछठ"],
  ["सड़सठ", "सरसठ"],
  ["अड़सठ", "अरसठ"],
  ["उनहत्तर"],
  ["सत्तर", "सत्तरि"],
  ["इकहत्तर"],
  ["बहत्तर"],
  ["तिहत्तर"],
  ["चौहत्तर"],
  ["पचहत्तर", "पचत्तर"],
  ["छिहत्तर", "छियत्तर"],
  ["सतहत्तर", "सतत्तर"],
  ["अठहत्तर", "अठत्तर"],
  ["उन्यासी", "उनासी", "उनयासी"],
  ["अस्सी"],
  ["इक्यासी", "इकासी"],
  ["बयासी", "बेयासी"],
  ["तिरासी"],
  ["चौरासी"],
  ["पचासी"],
  ["छियासी"],
  ["सत्तासी"],
  ["अट्ठासी", "अठासी"],
  ["नवासी"],
  ["नब्बे"],
  ["इक्यानवे", "इक्यानबे"],
  ["बानवे", "बानबे"],
  ["तिरानवे", "तिरानबे"],
  ["चौरानवे", "चौरानबे"],
  ["पचानवे", "पंचानवे", "पचानबे"],
  ["छियानवे", "छियानबे"],
  ["सत्तानवे", "सत्तानबे"],
  ["अट्ठानवे", "अठानवे"],
  ["निन्यानवे", "निन्यानबे"],
];

export const LATIN_UNITS: readonly (readonly string[])[] = [
  ["shunya", "shoonya", "sunya"],
  ["ek", "ego"],
  ["do", "du", "dui"],
  ["teen", "tin"],
  ["char", "chaar"],
  ["paanch", "panch", "paach"],
  ["chhah", "chhe", "chha", "chhav", "chhau", "che", "chheh", "chah"],
  ["saat", "sat"],
  ["aath", "aat", "ath"],
  ["nau", "nao", "nou"],
  ["das", "dus"],
  ["gyarah", "gyara", "egarah", "egara"],
  ["barah", "bara", "bareh"],
  ["terah", "tehra"],
  ["chaudah", "chauda", "chodah"],
  ["pandrah", "pandra", "pandarah", "pandhrah"],
  ["solah", "sola", "soleh"],
  ["satrah", "satra", "satarah"],
  ["atharah", "athara", "attharah"],
  ["unnees", "unnis", "unis"],
  ["bees", "bis"],
  ["ikkees", "ikkis", "ekkis"],
  ["baees", "bais", "bayis"],
  ["teis", "teyis"],
  ["chaubees", "chaubis", "chobis"],
  ["pachchees", "pachees", "pachis", "pachchis"],
  ["chhabbees", "chhabbis", "chabbis"],
  ["sattaees", "sattais", "satais"],
  ["atthaees", "atthais", "athais"],
  ["untees", "untis", "unatis"],
  ["tees", "tis"],
  ["iktees", "iktis", "ekatis"],
  ["battees", "battis", "batis"],
  ["taintees", "taintis", "tentis", "tetis"],
  ["chauntees", "chauntis", "chontis", "chautis"],
  ["paintees", "paintis", "pentis"],
  ["chhattees", "chhattis", "chattis"],
  ["saintees", "saintis", "sentis"],
  ["adtees", "adtis", "artis", "artees", "adatis", "athtis"],
  ["untalees", "untalis", "unchalis"],
  ["chalees", "chalis", "chaalis"],
  ["iktalees", "iktalis", "ektalis"],
  ["bayalees", "bayalis", "biyalis"],
  ["taintalees", "taintalis", "tetalis"],
  ["chavalees", "chavalis", "chauvalis", "chawalis"],
  ["paintalees", "paintalis", "pentalis"],
  ["chhiyalees", "chhiyalis", "chiyalis"],
  ["saintalees", "saintalis", "sentalis"],
  ["adtalees", "adtalis", "artalis"],
  ["unchaas", "unchas"],
  ["pachaas", "pachas"],
  ["ikyavan", "ikyawan", "ekyavan"],
  ["baawan", "bavan", "bawan", "baavan"],
  ["tirpan", "tirepan"],
  ["chauvan", "chauwan", "chovan"],
  ["pachpan", "pachapan"],
  ["chhappan", "chappan"],
  ["sattavan", "sattawan", "satavan"],
  ["atthavan", "athavan"],
  ["unsath", "unsaath"],
  ["saath", "sath"],
  ["iksath", "eksath"],
  ["baasath", "basath"],
  ["tirsath", "tiresath"],
  ["chaunsath", "chausath"],
  ["painsath", "paisath"],
  ["chhiyasath", "chiyasath"],
  ["sadsath", "sarsath"],
  ["adsath", "arsath"],
  ["unhattar", "unahattar"],
  ["sattar", "sattari", "sattara"],
  ["ikhattar", "ikahattar"],
  ["bahattar", "bahatar"],
  ["tihattar", "tihatar"],
  ["chauhattar", "chauhatar"],
  ["pachhattar", "pachattar"],
  ["chhihattar", "chhiyattar"],
  ["sathattar", "satahattar"],
  ["athhattar", "athattar"],
  ["unasi", "unyasi"],
  ["assi", "asi"],
  ["ikyasi", "ikasi"],
  ["bayasi", "biyasi"],
  ["tirasi"],
  ["chaurasi", "chorasi"],
  ["pachasi"],
  ["chhiyasi", "chiyasi"],
  ["sattasi", "satasi"],
  ["atthasi", "athasi"],
  ["navasi", "nawasi"],
  ["nabbe", "navve", "nabe"],
  ["ikyanave", "ikyanve"],
  ["baanave", "banve"],
  ["tiranave", "tiranve"],
  ["chauranave", "chauranve"],
  ["pachanave", "pachanve"],
  ["chhiyanave", "chhiyanve"],
  ["sattanave", "sattanve"],
  ["atthanave", "atthanve"],
  ["ninyanave", "ninyanve"],
];

export const ENGLISH_ONES: readonly string[] = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen",
];

export const ENGLISH_TENS: Readonly<Record<string, number>> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/**
 * English number words as a Hindi recogniser writes them when she mixes
 * English into her answer: "eight hundred seventy" comes back as "एट हंड्रेड सेवेंटी".
 */
// Zero is already among the Hindi words ("ज़ीरो"), so its slot here is empty.
export const ENGLISH_ONES_DEVANAGARI: readonly (readonly string[])[] = [
  [], ["वन"], ["टू"], ["थ्री"], ["फोर"], ["फाइव"], ["सिक्स"], ["सेवन", "सेवेन"], ["एट", "ऐट"], ["नाइन"],
  ["टेन"], ["इलेवन", "इलेवेन"], ["ट्वेल्व"], ["थर्टीन"], ["फोर्टीन"], ["फिफ्टीन"], ["सिक्सटीन", "सिक्स्टीन"],
  ["सेवंटीन", "सेवेंटीन"], ["एटीन"], ["नाइनटीन", "नाइंटीन"],
];

export const ENGLISH_TENS_DEVANAGARI: Readonly<Record<string, number>> = {
  "ट्वेंटी": 20, "थर्टी": 30, "फोर्टी": 40, "फॉर्टी": 40, "फिफ्टी": 50, "सिक्सटी": 60, "सिक्स्टी": 60,
  "सेवेंटी": 70, "सेवंटी": 70, "एटी": 80, "नाइंटी": 90, "नाइनटी": 90,
};

export const HUNDRED = 100;
export const THOUSAND = 1000;
export const LAKH = 100000;
export const CRORE = 10000000;

export const MULTIPLIER_WORDS: Readonly<Record<number, readonly string[]>> = {
  [HUNDRED]: ["सौ", "सै", "सय", "sau", "sai", "sae", "hundred", "हंड्रेड", "हंडरेड"],
  [THOUSAND]: ["हज़ार", "हजार", "hazaar", "hazar", "hajaar", "hajar", "thousand", "थाउजेंड", "थाउजंड", "थाउसेंड"],
  [LAKH]: ["लाख", "lakh", "lac", "lakhs"],
  [CRORE]: ["करोड़", "crore", "karod", "karor"],
};

export type FractionOp = "saadhe" | "sawa" | "paune";

export const FRACTION_WORDS: Readonly<Record<FractionOp, readonly string[]>> = {
  saadhe: ["साढ़े", "साड़े", "saadhe", "sadhe", "saade", "sarhe"],
  sawa: ["सवा", "sawa", "sava"],
  paune: ["पौने", "पउने", "paune", "pone", "poune"],
};

/** Words that are themselves fractional quantities. */
export const FRACTIONAL_UNITS: Readonly<Record<string, number>> = {
  "डेढ़": 1.5, dedh: 1.5, derh: 1.5, dedhh: 1.5,
  "ढाई": 2.5, "अढ़ाई": 2.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5,
};

/**
 * Common words that are also numerals ("do" = give, "say" = say, and the short
 * English ones in Devanagari: "वन" is a forest, "टू" is "to", "एट" is "at"). They count
 * as numbers only when next to another number word.
 */
export const AMBIGUOUS_WORDS: readonly string[] = [
  "दो", "do", "say", "सो", "वन", "टू", "फोर", "एट", "ऐट",
  // Maithili "छै" is "is", "दूँ" is "shall give", and "saath" is "with" as often as sixty.
  "छै", "दूँ", "दूं", "saath", "sath",
];

/**
 * Spellings of सौ that are also ordinary words: Maithili "say" (English "say")
 * and the ASR misspelling "सो" (also "so"/"sleep").
 */
export const AMBIGUOUS_HUNDRED: readonly string[] = ["say", "सो"];

export const CONNECTOR_WORDS: readonly string[] = ["and", "&"];
