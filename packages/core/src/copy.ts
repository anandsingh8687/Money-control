// Every word the check page shows, in Hinglish (Roman script) and English. One place, so the compliance
// review reads one file and the tests can check every string for banned claims.

export type Lang = "hi" | "en";

export const COPY = {
  hi: {
    title: "Loan lene se pehle, apna sahi amount jaaniye",
    sub: "4 sawaal · sirf tap · koi naam, number ya PAN nahi",
    start: "Shuru karein",
    stepOf: (i: number, n: number) => `Sawaal ${i} / ${n}`,
    back: "Peeche",
    q1: "Kitna loan chahiye?",
    q2: "Aap kya karte hain?",
    work: { sal: "Naukri — salary bank mein aati hai", bizF: "Business — GST ya ITR hai", bizI: "Business — GST/ITR nahi", pro: "Doctor / CA / professional", none: "Abhi kaam nahi kar rahe" },
    q3sal: "Har mahine haath mein kitni salary aati hai?",
    q3biz: "Har mahine bank account mein kitna paisa aata hai? (sab credits milakar)",
    q4: "Pichhle 12 mahine mein koi EMI ya card bill late hua?",
    track: { on: "Kabhi late nahi", late1: "1–2 baar", late3: "3 ya zyada baar", ntc: "Kabhi loan/card liya hi nahi" },
    q5: "Abhi har mahine kitni EMI bharte hain?",
    resultTitle: "Aapke liye sahi range",
    estimate: "andaaza",
    rangeNote: (t: number) => `${t} mahine ke loan par, aapki income ke hisaab se. Faisla lender ka hoga.`,
    emiLine: (amount: string, emi: string, t: number) => `${amount} ki EMI lagbhag ${emi}/mahina (${t} mahine)`,
    fitsYes: "Aapka maanga amount is range mein aata hai.",
    fitsNo: (ask: string, start: string) => `${ask} aapki income par bhaari padega. ${start} se shuru karein — EMI aaram se chalegi.`,
    tooSmall: "Is income par abhi koi bhi EMI bhaari padegi. Neeche diye kadam pehle dekhein.",
    readyTitle: "Yeh tayyar rakhein",
    readySal: ["PAN aur Aadhaar", "Salary account ka net banking (statement ke liye)", "Aadhaar se juda mobile number (OTP ke liye)"],
    readyBiz: ["PAN aur Aadhaar", "Business account ke 6–12 mahine ka statement", "GST ya ITR ho to woh bhi"],
    cta: "Aage badhein — partner par apply karein",
    ctaNote: "Agle page par aap hamare partner ki site par apply karenge. Apply karne par credit check hota hai.",
    exitTitle: "Abhi apply karne se pehle yeh dekh lein",
    exitBody: "Aapke jawab dekh kar lagta hai ki abhi lenders ke 'haan' kehne ki sambhavna kam hai. Apply karne par credit check hota hai, aur baar-baar mana hone se aage mushkil badhti hai.",
    exitSteps: {
      late3: "Agle 6 mahine har EMI aur card bill time par bharein — yahi sabse zyada farak daalta hai.",
      none: "Income shuru hone ke baad wapas aayein; tab range sahi dikhegi.",
      lowIncome: "Chhota amount chunein ya ghar ke kisi kamaane wale ko co-applicant banayein.",
      always: "Apni credit report saal mein ek baar free dekh sakte hain — galti ho to theek karwayein.",
    },
    exitContinue: "Fir bhi aage badhna hai",
    restart: "Dobara check karein",
    disclosure: "Hum ek marketing partner hain, lender nahi. Loan RBI-regulated lenders dete hain, hamare partner platform ke through. Apply karne par aapka credit check hota hai. Yahan dikhaye sab amount sirf andaaza hain; loan aur uski sharten lender tay karta hai.",
    dataNote: "Hum aapka naam, number ya PAN nahi maangte. Aapke jawab sirf is check ke liye aur hamari ads behtar karne ke liye, bina naam ke, rakhe jaate hain.",
    privacy: "Privacy", terms: "Sharten", grievance: "Shikayat",
    langSwitch: "English",
  },
  en: {
    title: "Before you take a loan, know your right amount",
    sub: "4 questions · taps only · no name, number or PAN",
    start: "Start",
    stepOf: (i: number, n: number) => `Question ${i} of ${n}`,
    back: "Back",
    q1: "How much do you need?",
    q2: "What do you do?",
    work: { sal: "Job — salary comes into the bank", bizF: "Business — have GST or ITR", bizI: "Business — no GST/ITR", pro: "Doctor / CA / professional", none: "Not working right now" },
    q3sal: "How much salary reaches your hand each month?",
    q3biz: "How much comes into your bank account each month? (all credits)",
    q4: "Any EMI or card bill paid late in the last 12 months?",
    track: { on: "Never late", late1: "1–2 times", late3: "3 or more times", ntc: "Never had a loan or card" },
    q5: "How much EMI do you pay each month now?",
    resultTitle: "Your right range",
    estimate: "estimate",
    rangeNote: (t: number) => `For a ${t}-month loan, based on your income. The lender decides.`,
    emiLine: (amount: string, emi: string, t: number) => `EMI on ${amount} is about ${emi}/month (${t} months)`,
    fitsYes: "The amount you asked for is within this range.",
    fitsNo: (ask: string, start: string) => `${ask} would strain your income. Start with ${start} — the EMI stays comfortable.`,
    tooSmall: "At this income any EMI would strain you right now. See the steps below first.",
    readyTitle: "Keep these ready",
    readySal: ["PAN and Aadhaar", "Net banking for your salary account (for the statement)", "Mobile number linked to Aadhaar (for OTPs)"],
    readyBiz: ["PAN and Aadhaar", "6–12 months' statement of the business account", "GST or ITR, if you have them"],
    cta: "Continue — apply on our partner",
    ctaNote: "Next, you apply on our partner's site. Applying runs a credit check.",
    exitTitle: "Before you apply, look at this",
    exitBody: "From your answers, lenders are unlikely to say yes right now. Applying runs a credit check, and repeated rejections make the next one harder.",
    exitSteps: {
      late3: "Pay every EMI and card bill on time for the next 6 months — nothing moves the needle more.",
      none: "Come back once your income starts; the range will be meaningful then.",
      lowIncome: "Choose a smaller amount, or add an earning family member as co-applicant.",
      always: "You can see your credit report free once a year — get any error corrected.",
    },
    exitContinue: "Continue anyway",
    restart: "Check again",
    disclosure: "We are a marketing partner, not a lender. Loans are given by RBI-regulated lenders through our partner platform. Applying runs a credit check. Every amount shown here is an estimate; the lender decides the loan and its terms.",
    dataNote: "We never ask for your name, number or PAN. Your answers are kept, without a name, only for this check and to improve our ads.",
    privacy: "Privacy", terms: "Terms", grievance: "Grievance",
    langSwitch: "हिंदी / Hinglish",
  },
} as const;

/** Words and claims that must never appear in anything we publish (page copy, ad copy, scripts). */
export const BANNED = [
  /guarantee/i, /pre-?approved/i, /instant/i, /\bturant\b/i, /no cibil/i, /cibil (pe|par) (asar|impact) nahi/i,
  /100%/, /\b\d+\s*(min|minute|minutes|mins)\b/i, /\b\d+\s*\+?\s*lenders?\b/i, /\b\d+\s*(bank|banks)\b/i,
  /paperless/i, /zero (fee|charges?)/i, /lowest (rate|interest)/i, /sabse sasta/i, /moneycontrol/i,
  // the same claims as the voice reads them, in Devanagari
  /तुरंत/, /गारंटी/, /प्री-?अप्रूव/, /पेपरलेस/, /मिनट/, /सबसे सस्ता/, /मनीकंट्रोल/,
];

export function bannedIn(text: string): string[] {
  return BANNED.filter((re) => re.test(text)).map((re) => re.source);
}

/** Every string in the copy, flattened, for the banned-claims test. */
export function allCopyStrings(): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (typeof v === "function") { const s = (v as (...a: unknown[]) => unknown)("₹1 lakh", "₹5,000", 12); if (typeof s === "string") out.push(s); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(COPY);
  return out;
}
