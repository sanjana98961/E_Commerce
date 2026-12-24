// Free, built-in shopping assistant engine: no AI service, no API key, no cost.
// Understands shopping requests in English, Hinglish and Hindi (Devanagari) with rules,
// calls the validated tools in tools.js (which apply sign-in, ownership and confirmation
// checks), and builds every reply only from what those tools return.
const Product = require("../../models/Product");
const Category = require("../../models/Category");
const { executeTool, productForDisplay } = require("./tools");
const { searchProducts } = require("../productQuery");

// ---------------------------------------------------------------- language

const DEVANAGARI = /[\u0900-\u097F]/;

// Hindi (Devanagari) words -> the Hinglish/English words the parser understands.
// Longer phrases first.
const HINDI_WORDS = [
    ["विश लिस्ट", "wishlist"], ["विशलिस्ट", "wishlist"], ["पसंदीदा", "wishlist"], ["टी-शर्ट", "tshirt"], ["टी शर्ट", "tshirt"], ["सबसे सस्ता", "cheapest"], ["सबसे सस्ती", "cheapest"], ["सबसे सस्ते", "cheapest"],
    ["सबसे महंगा", "most expensive"], ["के अंदर", "ke andar"], ["से कम", "se kam"], ["से ज़्यादा", "se zyada"], ["से ज्यादा", "se zyada"],
    ["एक और", "ek aur"], ["दो और", "do aur"], ["तीन और", "teen aur"], ["लॉग इन", "login"], ["लॉगिन", "login"], ["लॉग आउट", "logout"], ["लॉगआउट", "logout"],
    ["साइन अप", "signup"], ["अकाउंट बनाओ", "create account"], ["खाली करो", "clear"], ["खाली कर दो", "clear"],
    ["जूते", "shoes"], ["जूता", "shoes"], ["शर्ट", "shirt"], ["जैकेट", "jacket"], ["स्वेटर", "sweater"], ["टोपी", "cap"], ["ड्रेस", "dress"],
    ["कार्ट", "cart"], ["टोकरी", "cart"], ["ऑर्डर", "order"], ["आर्डर", "order"], ["दिखाओ", "dikhao"], ["दिखा", "dikhao"], ["बताओ", "batao"],
    ["सस्ता", "sasta"], ["सस्ती", "sasta"], ["सस्ते", "sasta"], ["महंगा", "expensive"], ["नया", "newest"], ["नए", "newest"],
    ["काला", "black"], ["काले", "black"], ["काली", "black"], ["सफेद", "white"], ["सफ़ेद", "white"], ["लाल", "red"], ["नीला", "blue"], ["नीले", "blue"],
    ["नीली", "blue"], ["हरा", "green"], ["हरे", "green"], ["हरी", "green"], ["पीला", "yellow"], ["भूरा", "brown"], ["गुलाबी", "pink"],
    ["जोड़ो", "add"], ["जोड़ दो", "add"], ["डालो", "add"], ["डाल दो", "add"], ["हटाओ", "remove"], ["हटा दो", "remove"], ["निकालो", "remove"],
    ["पहला", "pehla"], ["पहली", "pehla"], ["पहले", "pehla"], ["दूसरा", "doosra"], ["दूसरी", "doosra"], ["दूसरे", "doosra"], ["तीसरा", "teesra"],
    ["तीसरी", "teesra"], ["चौथा", "chautha"], ["आखिरी", "last"], ["हाँ", "haan"], ["हां", "haan"], ["जी हाँ", "haan"], ["नहीं", "nahi"], ["ठीक है", "theek hai"],
    ["कुल", "total"], ["कितना", "kitna"], ["कितने", "kitna"], ["मेरा", "mera"], ["मेरे", "mere"], ["मुझे", "mujhe"], ["चाहिए", "chahiye"],
    ["कर दीजिए", "kar do"], ["कर दो", "kar do"], ["करो", "karo"], ["कर", "kar"], ["हज़ार", "hazar"], ["हजार", "hazar"], ["दो", "do"], ["तीन", "teen"], ["एक", "ek"], ["पांच", "paanch"], ["यह", "yeh"], ["ये", "yeh"], ["इसे", "isko"], ["इसको", "isko"],
    ["इसका", "iska"], ["इसके", "iske"], ["इसकी", "iski"], ["उसका", "uska"], ["उसके", "uske"], ["बारे में", "baare mein"], ["क्या", "kya"], ["कीमत", "price"], ["दाम", "price"], ["स्टॉक", "stock"], ["उपलब्ध", "available"], ["डिलीवरी", "delivery"], ["शिपिंग", "shipping"], ["रद्द", "cancel"],
    ["नमस्ते", "namaste"], ["मदद", "help"], ["प्रोफाइल", "profile"], ["चेकआउट", "checkout"], ["साइज", "size"], ["साइज़", "size"], ["रंग", "color"],
];

const HINGLISH_MARKERS = /\b(mujhe|dikhao|dikha|batao|kar do|karo|kardo|hai|hain|mein|mera|meri|mere|kya|kitna|kitne|wala|wali|wale|chahiye|sasta|sasti|saste|joote|jute|juta|ke andar|se kam|daal|dalo|hata|haan|nahi|nahin|aur|bhi|sirf|bas|yeh|isko|kaun|konsa|kaunsa|theek|accha|achha)\b/;

const detectLang = (raw) => (DEVANAGARI.test(raw) ? "hi" : HINGLISH_MARKERS.test(raw.toLowerCase()) ? "hinglish" : "en");

const normalize = (raw) => {
    let t = ` ${raw.toLowerCase()} `;
    for (const [hi, en] of HINDI_WORDS) t = t.split(hi).join(` ${en} `);
    return t
        .replace(/₹|\b(?:rs\.?|inr|rupees?|rupaye|rupay)(?=[\s\d]|$)/g, " ")
        .replace(/(\d),(\d)/g, "$1$2")
        .replace(/\bt[\s-]?shirts?\b|\btees?\b/g, " tshirt ")
        .replace(/\bjoote|\bjute\b|\bjoota|\bjuta\b|\bjuttiyan?\b|\bsneakers?\b/g, " shoes ")
        .replace(/\bwish ?list\b|\bfavou?rites?\b|\bsave(d)? for later\b/g, " wishlist ")
        .replace(/[^\w\s-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
};

const has = (t, re) => re.test(t);

// ---------------------------------------------------------------- replies

const rs = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const list = (items) => items.join(", ");

// Reply templates in English, Hinglish and Hindi. Anything not listed falls back to English.
const T = {
    greet: {
        en: (name) => `Hi${name ? ` ${name}` : ""}! I can find products, manage your cart and check your orders. What are you looking for?`,
        hinglish: (name) => `Namaste${name ? ` ${name}` : ""}! Main products dhoondh sakta hoon, cart sambhal sakta hoon aur orders bata sakta hoon. Aapko kya chahiye?`,
        hi: (name) => `नमस्ते${name ? ` ${name}` : ""}! मैं प्रोडक्ट ढूंढ सकता हूँ, कार्ट संभाल सकता हूँ और ऑर्डर बता सकता हूँ। आपको क्या चाहिए?`,
    },
    help: {
        en: () => `Try: "show me shoes under 2000", "only black ones", "add the second one", "one more", "what's my total", "show my orders", "clear my cart", "open login".`,
        hinglish: () => `Aise boliye: "2000 ke andar shoes dikhao", "sirf black wale", "doosra wala cart mein daal do", "ek aur", "total kitna hua", "mere orders dikhao".`,
        hi: () => `ऐसे बोलिए: "2000 के अंदर जूते दिखाओ", "सिर्फ काले वाले", "दूसरा वाला कार्ट में डाल दो", "एक और", "कुल कितना हुआ", "मेरे ऑर्डर दिखाओ"।`,
    },
    fallback: {
        en: () => `Sorry, I didn't understand that. You can say things like "show me shoes under 2000", "add the second one" or "what's my total".`,
        hinglish: () => `Maaf kijiye, samajh nahi aaya. Aise boliye: "2000 ke andar shoes dikhao", "doosra wala add karo" ya "total kitna hua".`,
        hi: () => `माफ़ कीजिए, समझ नहीं आया। ऐसे बोलिए: "2000 के अंदर जूते दिखाओ", "दूसरा वाला जोड़ो" या "कुल कितना हुआ"।`,
    },
    found: {
        en: (n, top) => `I found ${n} product${n === 1 ? "" : "s"}. ${top}.`,
        hinglish: (n, top) => `${n} product mile. ${top}.`,
        hi: (n, top) => `${n} प्रोडक्ट मिले। ${top}।`,
    },
    notFound: {
        en: () => "I couldn't find any products matching that. Try different words or a higher budget.",
        hinglish: () => "Aisa koi product nahi mila. Kuch aur words ya zyada budget try kijiye.",
        hi: () => "ऐसा कोई प्रोडक्ट नहीं मिला। कुछ और शब्द या ज़्यादा बजट आज़माइए।",
    },
    added: {
        en: (qty, title, sub) => `Added ${qty} × ${title} to your cart. Cart subtotal is ${rs(sub)}.`,
        hinglish: (qty, title, sub) => `${qty} × ${title} cart mein daal diya. Cart ka subtotal ${rs(sub)} hai.`,
        hi: (qty, title, sub) => `${qty} × ${title} कार्ट में डाल दिया। कार्ट का सबटोटल ${rs(sub)} है।`,
    },
    askSize: {
        en: (title, opts) => `${title} comes in sizes ${list(opts)}. Which size would you like?`,
        hinglish: (title, opts) => `${title} ye sizes mein hai: ${list(opts)}. Kaunsa size chahiye?`,
        hi: (title, opts) => `${title} इन साइज़ में है: ${list(opts)}। कौन सा साइज़ चाहिए?`,
    },
    askColor: {
        en: (title, opts) => `${title} comes in ${list(opts)}. Which colour would you like?`,
        hinglish: (title, opts) => `${title} in colours mein hai: ${list(opts)}. Kaunsa colour chahiye?`,
        hi: (title, opts) => `${title} इन रंगों में है: ${list(opts)}। कौन सा रंग चाहिए?`,
    },
    cartEmpty: { en: () => "Your cart is empty.", hinglish: () => "Aapka cart khaali hai.", hi: () => "आपका कार्ट खाली है।" },
    cart: {
        en: (c) => `You have ${c.item_count} item${c.item_count === 1 ? "" : "s"}: ${list(c.lines.map((l) => `${l.quantity} × ${l.title}`))}. Subtotal ${rs(c.subtotal)}${c.shipping_fee ? `, shipping ${rs(c.shipping_fee)}` : ""}, total ${rs(c.total)}.`,
        hinglish: (c) => `Cart mein ${c.item_count} item hain: ${list(c.lines.map((l) => `${l.quantity} × ${l.title}`))}. Subtotal ${rs(c.subtotal)}${c.shipping_fee ? `, shipping ${rs(c.shipping_fee)}` : ""}, total ${rs(c.total)}.`,
        hi: (c) => `कार्ट में ${c.item_count} आइटम हैं: ${list(c.lines.map((l) => `${l.quantity} × ${l.title}`))}। सबटोटल ${rs(c.subtotal)}${c.shipping_fee ? `, शिपिंग ${rs(c.shipping_fee)}` : ""}, कुल ${rs(c.total)}।`,
    },
    updated: {
        en: (q, title, sub) => `Done. You now have ${q} × ${title}. Subtotal ${rs(sub)}.`,
        hinglish: (q, title, sub) => `Ho gaya. Ab ${q} × ${title} hain. Subtotal ${rs(sub)}.`,
        hi: (q, title, sub) => `हो गया। अब ${q} × ${title} हैं। सबटोटल ${rs(sub)}।`,
    },
    removed: {
        en: (title) => `Removed ${title} from your cart.`,
        hinglish: (title) => `${title} cart se hata diya.`,
        hi: (title) => `${title} कार्ट से हटा दिया।`,
    },
    confirm: {
        en: (s) => `${s}. Shall I go ahead? Say yes or no, or tap a button.`,
        hinglish: (s) => `${s}. Kya main aage badhun? Haan ya nahi boliye, ya button dabaiye.`,
        hi: (s) => `${s}। क्या मैं आगे बढ़ूँ? हाँ या नहीं बोलिए, या बटन दबाइए।`,
    },
    cleared: { en: () => "Done, your cart is now empty.", hinglish: () => "Ho gaya, cart khaali kar diya.", hi: () => "हो गया, कार्ट खाली कर दिया।" },
    placed: {
        en: (o) => `Your order ${o.order_number} is placed. Total ${rs(o.total)}, Cash on Delivery.`,
        hinglish: (o) => `Aapka order ${o.order_number} place ho gaya. Total ${rs(o.total)}, Cash on Delivery.`,
        hi: (o) => `आपका ऑर्डर ${o.order_number} प्लेस हो गया। कुल ${rs(o.total)}, कैश ऑन डिलीवरी।`,
    },
    orderCancelled: {
        en: (o) => `Order ${o.order_number} is cancelled.`,
        hinglish: (o) => `Order ${o.order_number} cancel ho gaya.`,
        hi: (o) => `ऑर्डर ${o.order_number} रद्द हो गया।`,
    },
    wishAdded: {
        en: (title, n) => `Saved ${title} to your wishlist. You have ${n} item${n === 1 ? "" : "s"} there.`,
        hinglish: (title, n) => `${title} wishlist mein save kar diya. Wishlist mein ab ${n} item hain.`,
        hi: (title, n) => `${title} विशलिस्ट में सेव कर दिया। विशलिस्ट में अब ${n} आइटम हैं।`,
    },
    wishRemoved: {
        en: (title) => `Removed ${title} from your wishlist.`,
        hinglish: (title) => `${title} wishlist se hata diya.`,
        hi: (title) => `${title} विशलिस्ट से हटा दिया।`,
    },
    wishEmpty: { en: () => "Your wishlist is empty.", hinglish: () => "Aapki wishlist khaali hai.", hi: () => "आपकी विशलिस्ट खाली है।" },
    wishList: {
        en: (n, top) => `You have ${n} item${n === 1 ? "" : "s"} in your wishlist: ${top}.`,
        hinglish: (n, top) => `Wishlist mein ${n} item hain: ${top}.`,
        hi: (n, top) => `विशलिस्ट में ${n} आइटम हैं: ${top}।`,
    },
    wishMoved: {
        en: (title, sub) => `Moved ${title} from your wishlist to the cart. Cart subtotal is ${rs(sub)}.`,
        hinglish: (title, sub) => `${title} wishlist se cart mein daal diya. Subtotal ${rs(sub)}.`,
        hi: (title, sub) => `${title} विशलिस्ट से कार्ट में डाल दिया। सबटोटल ${rs(sub)}।`,
    },
    kept: { en: () => "Okay, I didn't do that.", hinglish: () => "Theek hai, maine kuch nahi kiya.", hi: () => "ठीक है, मैंने कुछ नहीं किया।" },
    login: {
        en: () => "Please sign in first. Say \"open login\" or tap Sign in at the top.",
        hinglish: () => "Pehle sign in kijiye. \"login kholo\" boliye ya upar Sign in dabaiye.",
        hi: () => "पहले साइन इन कीजिए। \"लॉगिन खोलो\" बोलिए या ऊपर Sign in दबाइए।",
    },
    noOrders: { en: () => "You haven't placed any orders yet.", hinglish: () => "Aapne abhi tak koi order nahi kiya.", hi: () => "आपने अभी तक कोई ऑर्डर नहीं किया।" },
    opening: {
        en: (what) => `Opening ${what}.`,
        hinglish: (what) => `${what} khol raha hoon.`,
        hi: (what) => `${what} खोल रहा हूँ।`,
    },
    loggedIn: {
        en: (n) => `Yes, you're signed in as ${n}.`,
        hinglish: (n) => `Haan, aap ${n} ke naam se signed in hain.`,
        hi: (n) => `हाँ, आप ${n} के नाम से साइन इन हैं।`,
    },
    guest: {
        en: () => "No, you're browsing as a guest. Say \"open login\" to sign in.",
        hinglish: () => "Nahi, aap guest ho. Sign in ke liye \"login kholo\" boliye.",
        hi: () => "नहीं, आप गेस्ट हैं। साइन इन के लिए \"लॉगिन खोलो\" बोलिए।",
    },
    loggingOut: { en: () => "Logging you out. See you soon!", hinglish: () => "Logout kar raha hoon. Phir milenge!", hi: () => "लॉगआउट कर रहा हूँ। फिर मिलेंगे!" },
    whichOne: {
        en: (opts) => `Which one do you mean? ${opts}.`,
        hinglish: (opts) => `Kaunsa wala? ${opts}.`,
        hi: (opts) => `कौन सा वाला? ${opts}।`,
    },
    noTarget: {
        en: () => "Which product do you mean? Search first, then say for example \"add the second one\".",
        hinglish: () => "Kaunsa product? Pehle search kijiye, phir boliye \"doosra wala add karo\".",
        hi: () => "कौन सा प्रोडक्ट? पहले खोजिए, फिर बोलिए \"दूसरा वाला जोड़ो\"।",
    },
    notInCart: {
        en: () => "I couldn't find that in your cart. Say \"show my cart\" to hear what's in it.",
        hinglish: () => "Ye cart mein nahi mila. \"mera cart dikhao\" boliye.",
        hi: () => "यह कार्ट में नहीं मिला। \"मेरा कार्ट दिखाओ\" बोलिए।",
    },
    error: {
        en: (m) => `Sorry, ${m.charAt(0).toLowerCase()}${m.slice(1)}`,
        hinglish: (m) => `Maaf kijiye: ${m}`,
        hi: (m) => `माफ़ कीजिए: ${m}`,
    },
};
const say = (lang, key, ...args) => (T[key][lang] || T[key].en)(...args);

const PAGE_NAMES = {
    cart: { en: "your cart", hinglish: "aapka cart", hi: "आपका कार्ट" },
    checkout: { en: "checkout", hinglish: "checkout", hi: "चेकआउट" },
    orders: { en: "your orders", hinglish: "aapke orders", hi: "आपके ऑर्डर" },
    wishlist: { en: "your wishlist", hinglish: "aapki wishlist", hi: "आपकी विशलिस्ट" },
    profile: { en: "your profile", hinglish: "aapki profile", hi: "आपकी प्रोफाइल" },
    home: { en: "the home page", hinglish: "home page", hi: "होम पेज" },
    shop: { en: "the shop", hinglish: "shop", hi: "शॉप" },
    login: { en: "the login page. Please sign in with the form", hinglish: "login page. Form se sign in kijiye", hi: "लॉगिन पेज। फॉर्म से साइन इन कीजिए" },
    register: { en: "the sign-up page. Create your account with the form", hinglish: "signup page. Form se account banaiye", hi: "साइन अप पेज। फॉर्म से अकाउंट बनाइए" },
};

// ---------------------------------------------------------------- parsing helpers

const COLORS = ["black", "white", "red", "blue", "green", "yellow", "brown", "pink", "grey", "gray", "purple", "orange", "navy", "beige", "maroon"];
const COLOR_HINGLISH = { kala: "black", kaala: "black", kale: "black", kaale: "black", kali: "black", kaali: "black", safed: "white", laal: "red", lal: "red", neela: "blue", neeli: "blue", neele: "blue", hara: "green", hari: "green", hare: "green", peela: "yellow", bhura: "brown", gulabi: "pink" };
const ORDINALS = [
    [/\b(first|1st|pehla|pehli|pehle|pahla|pahli|number one|no 1)\b/, 1],
    [/\b(second|2nd|doosra|doosri|dusra|dusri|doosre|dusre|number two|no 2)\b/, 2],
    [/\b(third|3rd|teesra|teesri|tisra|tisri|number three|no 3)\b/, 3],
    [/\b(fourth|4th|chautha|chauthi|number four)\b/, 4],
    [/\b(fifth|5th|paanchva|paanchvi|number five)\b/, 5],
    [/\b(last|aakhri|akhri|aakhiri)\b/, "last"],
];
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5 };
const STOPWORDS = new Set(("show me find search i want need looking for some any the a an please products product items item ones one wala wali wale " +
    "mujhe dikhao dikha batao chahiye kuch koi ke ki ka hai hain mein me mai main aur bhi sirf bas only just with in of to and or under below " +
    "less than above over more between se kam zyada jyada tak andar neeche upar budget price cheap cheapest sasta sasti saste expensive costly " +
    "mehenga mehnga premium popular best bestselling trending latest new newest naya sabse most lowest highest low high available stock instock " +
    "color colour size rang wale vale kar karo do de dena dijiye lao laao hazar hazaar k thousand rupees list all sab saare sare sabhi " +
    "kya iska iske iski uska uske uski usko isko isse yeh ye wo woh it this that its bare baare about tell cost details detail what is how much").split(" "));

const singular = (w) => (w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y`
    : w.length > 4 && /(ss|sh|ch|x)es$/.test(w) ? w.slice(0, -2)
        : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

const parseAmount = (s) => {
    const m = String(s).match(/^(\d+(?:\.\d+)?)\s*(k|hazar|hazaar|thousand)?$/);
    if (!m) return null;
    return Number(m[1]) * (m[2] ? 1000 : 1);
};
const AMOUNT = "(\\d+(?:\\.\\d+)?\\s*(?:k|hazar|hazaar|thousand)?|ek hazar|do hazar|teen hazar|paanch hazar)";
const amount = (s) => {
    const word = s.match(/^(ek|do|teen|paanch) hazar$/);
    if (word) return NUMBER_WORDS[word[1]] * 1000;
    return parseAmount(s.trim());
};

// Price range from "under 2000", "2000 ke andar", "500 se 1500 tak", "between 500 and 1500", "above 1000".
const parsePrice = (t) => {
    let m = t.match(new RegExp(`(?:between|from)\\s+${AMOUNT}\\s+(?:and|to|-)\\s+${AMOUNT}`)) || t.match(new RegExp(`${AMOUNT}\\s+se\\s+${AMOUNT}\\s+(?:tak|ke beech|ke bich)`));
    if (m) return { min: amount(m[1]), max: amount(m[2]) };
    m = t.match(new RegExp(`(?:under|below|less than|within|upto|up to|max|maximum|budget|tak)\\s+${AMOUNT}`)) || t.match(new RegExp(`${AMOUNT}\\s+(?:ke andar|ke under|se kam|se neeche|tak|or less|and below|or below)`));
    if (m) return { max: amount(m[1]) };
    m = t.match(new RegExp(`(?:above|over|more than|min|minimum|at least)\\s+${AMOUNT}`)) || t.match(new RegExp(`${AMOUNT}\\s+(?:se zyada|se jyada|se upar|or more|and above|plus)`));
    if (m) return { min: amount(m[1]) };
    return {};
};

const parseColor = (t) => {
    for (const w of t.split(" ")) {
        if (COLORS.includes(w)) return w === "gray" ? "grey" : w;
        if (COLOR_HINGLISH[w]) return COLOR_HINGLISH[w];
    }
    return undefined;
};

const parseSize = (t) => {
    const m = t.match(/\b(?:size|saiz)\s+(\w+)/) || t.match(/\b(\w+)\s+size\b/);
    if (m && !["the", "a", "which", "kaunsa", "konsa", "any"].includes(m[1])) return m[1];
    const named = t.match(/\b(extra small|extra large|xxl|xl|small|medium|large)\b/);
    return named ? named[1] : undefined;
};

const parseSort = (t) => {
    if (/\b(cheapest|lowest|sabse sasta|sabse sasti|sabse saste|low to high|kam se zyada)\b/.test(t) || /\b(sasta|sasti|saste|cheap)\b/.test(t)) return "price_asc";
    if (/\b(most expensive|costliest|highest|high to low|premium|mehenga|mehnga|expensive)\b/.test(t)) return "price_desc";
    if (/\b(popular|best ?selling|best seller|trending|best|top rated|top)\b/.test(t)) return "popular";
    if (/\b(newest|latest|new arrivals?|naya|naye)\b/.test(t)) return "newest";
    return undefined;
};

const parseOrdinal = (t) => {
    for (const [re, n] of ORDINALS) if (re.test(t)) return n;
    return null;
};

// Quantity for add/increase: "2 more", "do aur", "add 3", "teen piece".
const parseQuantity = (t) => {
    const m = t.match(/\b(\d{1,2}|one|two|three|four|five|ek|do|teen|char|chaar|paanch|panch)\s+(?:more|aur|extra|pieces?|pcs|quantity|qty|items?)\b/)
        || t.match(/\badd\s+(\d{1,2}|two|three|four|five)\b/);
    if (!m) return null;
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1]];
    return n >= 1 && n <= 20 ? n : null;
};

const PRONOUN = /\b(it|this|that|its|yeh|ye|isko|iska|iske|iski|isse|wo|woh|usko|uska|uske|uski|same)\b/;

const words = (t) => t.split(" ").filter((w) => w.length > 1 && !STOPWORDS.has(w) && !/^\d+$/.test(w) && !COLORS.includes(w) && !COLOR_HINGLISH[w]);

// Best title match among products for the words the user said (e.g. "remove the shoes").
const matchByName = (t, products) => {
    const said = words(t).map(singular);
    if (!said.length) return [];
    const scored = products.map((p) => {
        const title = `${p.title} ${(p.categories || []).join(" ")}`.toLowerCase();
        const score = said.filter((w) => title.includes(w)).length;
        return { p, score };
    }).filter((s) => s.score > 0);
    const best = Math.max(0, ...scored.map((s) => s.score));
    return scored.filter((s) => s.score === best).map((s) => s.p);
};

// ---------------------------------------------------------------- the engine

const run = (ctx, name, input) => executeTool(ctx, name, input);
const variant = (line) => ({ ...(line.size ? { size: line.size } : {}), ...(line.color ? { color: line.color } : {}) });

const describeTop = (results) => results.slice(0, 3).map((r) => `${r.n}. ${r.title}, ${rs(r.price)}${r.in_stock ? "" : " (out of stock)"}`).join("; ");

// Other words shop owners use for the same thing, tried when a search finds nothing.
const SYNONYMS = {
    tshirt: ["tee", "t-shirt", "shirt"], shoe: ["sneaker", "footwear", "trainer"], sneaker: ["shoe"], jean: ["denim"],
    trouser: ["pant"], pant: ["trouser"], hoodie: ["sweatshirt"], sweatshirt: ["hoodie"], cap: ["hat"], hat: ["cap"], bag: ["backpack"],
};

const pageFor = (t) => {
    if (/\b(checkout|check out|pay|payment page)\b/.test(t)) return "checkout";
    if (/\bwishlist|wish list\b/.test(t)) return "wishlist";
    if (/\b(profile|account settings|my account|address(es)?)\b/.test(t)) return "profile";
    if (/\borders?\b/.test(t)) return "orders";
    if (/\b(cart|basket|bag)\b/.test(t)) return "cart";
    if (/\b(home|homepage|main page)\b/.test(t)) return "home";
    if (/\b(shop|store|all products)\b/.test(t)) return "shop";
    return null;
};

const handleToolError = (lang, result) => {
    if (result.error === "login_required") return say(lang, "login");
    return say(lang, "error", String(result.error || "something went wrong."));
};

// Resolves which product the user means for add/details, from the listed results,
// the product in focus, or by name in the catalogue.
const resolveProduct = async (ctx, t, lang) => {
    const shown = ctx.conv.shown?.length ? await Product.find({ _id: { $in: ctx.conv.shown } }) : [];
    const ordered = (ctx.conv.shown || []).map((id) => shown.find((p) => String(p._id) === String(id))).filter(Boolean);
    const ord = parseOrdinal(t);
    if (ord && ordered.length) {
        const p = ord === "last" ? ordered[ordered.length - 1] : ordered[ord - 1];
        return p ? { product: p } : { reply: say(lang, "error", `there are only ${ordered.length} products listed.`) };
    }
    if (/\b(cheapest|sabse sasta|sabse sasti|lowest price)\b/.test(t) && ordered.length) {
        return { product: [...ordered].sort((a, b) => a.price - b.price)[0] };
    }
    if (/\b(most expensive|sabse mehenga|costliest)\b/.test(t) && ordered.length) {
        return { product: [...ordered].sort((a, b) => b.price - a.price)[0] };
    }
    const byName = matchByName(t, ordered);
    if (byName.length === 1) return { product: byName[0] };
    if (words(t).length) {
        const found = await searchProducts({ search: words(t).map(singular).join(" ") }, { defaultLimit: 5, maxLimit: 5 });
        if (found.products.length === 1) return { product: found.products[0] };
        if (found.products.length > 1) {
            ctx.conv.shown = found.products.map((p) => p._id);
            ctx.effects.products = found.products.map(productForDisplay);
            return { reply: say(lang, "whichOne", found.products.map((p, i) => `${i + 1}. ${p.title}, ${rs(p.price)}`).join(", ")) };
        }
    }
    if (PRONOUN.test(t) && ctx.conv.focus) {
        const p = await Product.findById(ctx.conv.focus);
        if (p) return { product: p };
    }
    if (ctx.conv.focus && !words(t).length) {
        const p = await Product.findById(ctx.conv.focus);
        if (p) return { product: p };
    }
    return { reply: say(lang, "noTarget") };
};

// Resolves the cart line the user means for remove/increase/decrease.
const resolveCartLine = async (ctx, t, lang) => {
    const cartRes = await run(ctx, "get_cart", {});
    const cart = cartRes.content;
    if (!cart.lines?.length) return { reply: say(lang, "cartEmpty") };
    const ord = parseOrdinal(t);
    if (ord) {
        const line = ord === "last" ? cart.lines[cart.lines.length - 1] : cart.lines[ord - 1];
        return line ? { line } : { reply: say(lang, "error", `your cart has only ${cart.lines.length} item${cart.lines.length === 1 ? "" : "s"}.`) };
    }
    const byName = matchByName(t, cart.lines.map((l) => ({ ...l, _id: l.product_id })));
    if (byName.length === 1) return { line: byName[0] };
    if (byName.length > 1) return { reply: say(lang, "whichOne", byName.map((l) => `${l.line}. ${l.title}`).join(", ")) };
    if (cart.lines.length === 1) return { line: cart.lines[0] };
    if (ctx.conv.focus) {
        const line = cart.lines.find((l) => l.product_id === String(ctx.conv.focus));
        if (line) return { line };
    }
    return { reply: say(lang, "whichOne", cart.lines.map((l) => `${l.line}. ${l.title}`).join(", ")) };
};

const addProduct = async (ctx, lang, product, t, { quantity } = {}) => {
    const sizes = (product.size || []).filter(Boolean);
    const colors = (product.color || []).filter(Boolean);
    const size = parseSize(t) || ctx.conv.awaiting?.size;
    const color = parseColor(t) || ctx.conv.awaiting?.color;
    const qty = quantity || parseQuantity(t) || ctx.conv.awaiting?.quantity || 1;
    ctx.conv.focus = product._id;
    if (product.stock <= 0) return say(lang, "error", `${product.title} is out of stock.`);
    if (sizes.length > 1 && !size) {
        ctx.conv.awaiting = { type: "size", productId: String(product._id), color, quantity: qty };
        return say(lang, "askSize", product.title, sizes);
    }
    if (colors.length > 1 && !color) {
        ctx.conv.awaiting = { type: "color", productId: String(product._id), size, quantity: qty };
        return say(lang, "askColor", product.title, colors);
    }
    ctx.conv.awaiting = null;
    const res = await run(ctx, "add_to_cart", { product_id: String(product._id), quantity: qty, ...(size ? { size } : {}), ...(color ? { color } : {}) });
    if (res.content.error) {
        if (/size/i.test(res.content.error) && sizes.length) {
            ctx.conv.awaiting = { type: "size", productId: String(product._id), color, quantity: qty };
            return say(lang, "askSize", product.title, sizes);
        }
        return handleToolError(lang, res.content);
    }
    return say(lang, "added", qty, product.title, res.content.cart.subtotal);
};

// Runs a search, merging with the previous one for refinements ("only black ones").
const doSearch = async (ctx, lang, t, { refine }) => {
    const price = parsePrice(t);
    const color = parseColor(t);
    const size = parseSize(t);
    const sort = parseSort(t);
    const inStock = /\b(in stock|available|stock mein|instock)\b/.test(t);

    let terms = words(t).map(singular);
    // A category the user named becomes the category filter.
    const categories = await Category.find().select("name slug").lean();
    let category;
    terms = terms.filter((w) => {
        const c = categories.find((x) => x.slug === w || singular(x.slug) === w || x.name.toLowerCase() === w || singular(x.name.toLowerCase()) === w);
        if (c && !category) { category = c.slug; return false; }
        return true;
    });

    const base = refine && ctx.conv.lastSearch ? ctx.conv.lastSearch : {};
    const input = { ...base };
    if (terms.length) input.query = terms.join(" ");
    if (category) input.category = category;
    if (color) input.color = color;
    if (size) input.size = size;
    if (price.min !== undefined && price.min !== null) input.min_price = price.min;
    if (price.max !== undefined && price.max !== null) input.max_price = price.max;
    if (sort) input.sort = sort;
    if (inStock) input.in_stock_only = true;
    if (/\b(cheapest|sabse sasta|sabse sasti|sabse saste|most expensive|sabse mehenga)\b/.test(t)) input.limit = 3;

    let res = await run(ctx, "search_products", input);
    // Try other words for the same thing ("t-shirt" when the product says "tee").
    if (!res.content.error && res.content.total_matches === 0 && input.query) {
        for (const w of input.query.split(" ")) {
            for (const alt of SYNONYMS[w] || []) {
                const tryInput = { ...input, query: input.query.split(" ").map((x) => (x === w ? alt : x)).join(" ") };
                const again = await run(ctx, "search_products", tryInput);
                if (!again.content.error && again.content.total_matches > 0) { res = again; input.query = tryInput.query; break; }
            }
            if (res.content.total_matches > 0) break;
        }
    }
    // Words the catalogue doesn't use shouldn't hide a category match.
    if (!res.content.error && res.content.total_matches === 0 && input.query && input.category) {
        const { query, ...rest } = input;
        res = await run(ctx, "search_products", rest);
        Object.assign(input, { query: undefined });
    }
    if (res.content.error) return handleToolError(lang, res.content);
    ctx.conv.lastSearch = Object.fromEntries(Object.entries(input).filter(([k, v]) => v !== undefined && k !== "limit"));
    const r = res.content;
    if (!r.total_matches) return say(lang, "notFound");
    if (r.results[0]) ctx.conv.focus = r.results[0].product_id;
    return say(lang, "found", r.total_matches, describeTop(r.results));
};

const productDetails = (lang, p) => {
    const stock = p.stock > 0 ? `${p.stock} in stock` : "out of stock";
    const opts = [p.sizes?.length ? `sizes ${list(p.sizes)}` : "", p.colors?.length ? `colours ${list(p.colors)}` : ""].filter(Boolean).join(", ");
    const desc = p.description ? ` ${p.description.split(/(?<=[.!?])\s/)[0]}` : "";
    if (lang === "hi") return `${p.title}: ${rs(p.price)}, ${p.stock > 0 ? `${p.stock} स्टॉक में` : "स्टॉक में नहीं"}${opts ? `, ${opts}` : ""}।${desc}`;
    if (lang === "hinglish") return `${p.title}: ${rs(p.price)}, ${p.stock > 0 ? `${p.stock} stock mein` : "stock mein nahi"}${opts ? `, ${opts}` : ""}.${desc}`;
    return `${p.title} costs ${rs(p.price)} and is ${stock}${opts ? `, ${opts}` : ""}.${desc}`;
};

// Main entry: returns { reply }.
const respond = async (ctx, { text, confirm }) => {
    const raw = String(text || "");
    const conv0 = ctx.conv;
    const lang = raw.trim() ? detectLang(raw) : (conv0.lang || "en");
    if (raw.trim()) conv0.lang = lang;
    const t = normalize(raw);
    const conv = ctx.conv;

    // ---- confirmations (button or yes/no)
    const yes = /^(yes|yeah|yep|ok|okay|sure|confirm|go ahead|do it|haan|haa|ha|han|ji|ji haan|theek hai|thik hai|kar do|kardo|haan kar do|ha kar do|bilkul|proceed)\b/.test(t);
    const no = /^(no|nope|cancel|stop|don t|dont|nahi|nahin|mat|mat karo|rehne do|rahne do)\b/.test(t);
    if (confirm?.decision === "cancel") return { reply: say(lang, "kept") };
    const buttonConfirm = confirm?.decision === "confirm" && conv.pending?.id === confirm.actionId;
    if (conv.pending && (buttonConfirm || (!confirm && (yes || no)))) {
        const decision = buttonConfirm || yes ? "confirm" : "cancel";
        const tool = conv.pending.tool;
        const res = await run(ctx, "confirm_pending_action", { action_id: conv.pending.id, decision });
        if (res.content.error) return { reply: handleToolError(lang, res.content) };
        if (decision === "cancel") return { reply: say(lang, "kept") };
        if (tool === "clear_cart") return { reply: say(lang, "cleared") };
        if (tool === "place_order") return { reply: say(lang, "placed", res.content.order) };
        if (tool === "cancel_order") return { reply: say(lang, "orderCancelled", res.content.order) };
        return { reply: "Done." };
    }
    if (confirm?.decision === "confirm") return { reply: say(lang, "error", "that confirmation is no longer active.") };

    // ---- answering a question we asked ("which size?")
    if (conv.awaiting && conv.awaiting.productId) {
        const product = await Product.findById(conv.awaiting.productId);
        const said = t.replace(/^(size|saiz)\s+/, "").replace(/\s+(size|wala|wali|wale|chahiye|please)$/, "").trim();
        const pick = (opts) => (opts || []).find((o) => String(o).toLowerCase() === said);
        const size = conv.awaiting.type === "size" ? (pick(product?.size) || parseSize(t)) : undefined;
        const color = conv.awaiting.type === "color" ? (pick(product?.color) || parseColor(t)) : undefined;
        if (product && (size || color)) {
            {
                const pending = conv.awaiting;
                conv.awaiting = { ...pending, ...(size ? { size } : {}), ...(color ? { color } : {}) };
                return { reply: await addProduct(ctx, lang, product, `${size ? `size ${size}` : ""} ${color || ""}`, { quantity: pending.quantity }) };
            }
        }
        conv.awaiting = null; // they moved on
    }

    // ---- small talk
    if (/^(hi|hello|hey|hii+|namaste|namaskar|hola|good (morning|evening|afternoon))\b/.test(t) && t.split(" ").length <= 4) {
        return { reply: say(lang, "greet", ctx.userName) };
    }
    if (/\b(help|what can you do|kya kar sakte|how does this work|madad)\b/.test(t)) return { reply: say(lang, "help") };
    if (/^(thanks|thank you|thx|shukriya|dhanyavaad|dhanyawad)\b/.test(t)) {
        return { reply: lang === "en" ? "You're welcome! Anything else?" : lang === "hi" ? "आपका स्वागत है! और कुछ?" : "Koi baat nahi! Aur kuch?" };
    }

    // ---- account
    if (/\b(log ?out|log me out|sign ?out|sign me out)\b/.test(t)) {
        const res = await run(ctx, "log_out", {});
        return { reply: res.content.error ? say(lang, "guest") : say(lang, "loggingOut") };
    }
    if (/\b(am i (logged|signed) in|logged in (hu|hoon|hun)|signed in (hu|hoon)|kya main logged in|who am i|main kaun)\b/.test(t)) {
        return { reply: ctx.user ? say(lang, "loggedIn", ctx.userName || "a customer") : say(lang, "guest") };
    }
    if (/\b(sign ?up|register|create (an )?account|new account|account bana|account banana|account banao)\b/.test(t)) {
        const res = await run(ctx, "navigate_to_page", { page: "register" });
        return { reply: res.content.error ? say(lang, "loggedIn", ctx.userName || "a customer") : say(lang, "opening", PAGE_NAMES.register[lang]) };
    }
    if (/\b(log ?in|sign ?in|login page)\b/.test(t)) {
        const res = await run(ctx, "navigate_to_page", { page: "login" });
        return { reply: res.content.error ? say(lang, "loggedIn", ctx.userName || "a customer") : say(lang, "opening", PAGE_NAMES.login[lang]) };
    }

    // ---- store information
    if (/\b(shipping|delivery|deliver|courier|return|refund|payment methods?|cod|cash on delivery|how (can|do) i pay|policy)\b/.test(t) && !/\b(place|order kar|buy)\b/.test(t)) {
        const info = (await run(ctx, "get_store_info", {})).content;
        const base = lang === "hi"
            ? `शिपिंग ${rs(info.shipping_fee)} है, ${rs(info.free_shipping_from)} से ऊपर के ऑर्डर पर मुफ़्त। भुगतान: ${list(info.payment_methods)}। ऑर्डर शिप होने से पहले रद्द कर सकते हैं।`
            : lang === "hinglish"
                ? `Shipping ${rs(info.shipping_fee)} hai, ${rs(info.free_shipping_from)} se upar free. Payment: ${list(info.payment_methods)}. Order ship hone se pehle cancel kar sakte hain.`
                : `Shipping is ${rs(info.shipping_fee)}, free on orders over ${rs(info.free_shipping_from)}. Payment: ${list(info.payment_methods)}. You can cancel an order until it ships.`;
        const when = /\b(when|kab|how long|kitne din|delivery time|date)\b/.test(t)
            ? (lang === "en" ? " The store doesn't publish delivery times; your order page shows tracking updates." : " Delivery ka time store nahi batata; order page par tracking dikhti hai.")
            : "";
        return { reply: base + when };
    }

    // ---- wishlist
    if (/\bwishlist\b/.test(t) && !/\b(open|go to|take me|kholo|khol do|le chalo|par jao|pe jao)\b/.test(t)) {
        const listRes = await run(ctx, "get_wishlist", {});
        if (listRes.content.error) return { reply: handleToolError(lang, listRes.content) };
        const items = listRes.content.results;
        const wantsMove = /\b(move|cart|shift)\b/.test(t) && /\b(to|mein|me|into|in)\b/.test(t) && /\b(from|se)\b/.test(t);
        const wantsRemove = /\b(remove|delete|hata|hatao|hata do|nikal|nikalo|nikal do|take out)\b/.test(t);
        const wantsAdd = !wantsRemove && !wantsMove && /\b(add|daal|dal do|daalo|dalo|jod|jodo|put|save|rakh|rakho|rakh do)\b/.test(t);
        if (wantsAdd) {
            const target = await resolveProduct(ctx, t.replace(/\bwishlist\b/g, " "), lang);
            if (target.reply) return { reply: target.reply };
            const res = await run(ctx, "add_to_wishlist", { product_id: String(target.product._id) });
            if (res.content.error) return { reply: handleToolError(lang, res.content) };
            return { reply: say(lang, "wishAdded", target.product.title, res.content.count) };
        }
        if (wantsRemove || wantsMove) {
            if (!items.length) return { reply: say(lang, "wishEmpty") };
            const ord = parseOrdinal(t);
            const byName = matchByName(t.replace(/\b(wishlist|cart)\b/g, " "), items.map((i) => ({ ...i, _id: i.product_id })));
            const pick = ord ? (ord === "last" ? items[items.length - 1] : items[ord - 1])
                : byName.length === 1 ? byName[0] : items.length === 1 ? items[0]
                    : items.find((i) => i.product_id === String(conv.focus));
            if (!pick) return { reply: say(lang, "whichOne", items.map((i) => `${i.n}. ${i.title}`).join(", ")) };
            if (wantsRemove) {
                const res = await run(ctx, "remove_from_wishlist", { product_id: pick.product_id });
                if (res.content.error) return { reply: handleToolError(lang, res.content) };
                return { reply: say(lang, "wishRemoved", pick.title) };
            }
            const size = parseSize(t);
            const color = parseColor(t);
            const res = await run(ctx, "move_wishlist_to_cart", { product_id: pick.product_id, ...(size ? { size } : {}), ...(color ? { color } : {}) });
            if (res.content.error) {
                if (/size/i.test(res.content.error) && pick.sizes.length) return { reply: say(lang, "askSize", pick.title, pick.sizes) };
                if (/colou?r/i.test(res.content.error) && pick.colors.length) return { reply: say(lang, "askColor", pick.title, pick.colors) };
                return { reply: handleToolError(lang, res.content) };
            }
            return { reply: say(lang, "wishMoved", pick.title, res.content.cart.subtotal) };
        }
        if (!items.length) return { reply: say(lang, "wishEmpty") };
        return { reply: say(lang, "wishList", items.length, describeTop(items)) };
    }

    // ---- orders
    const orderNo = raw.match(/\bORD-\d{8}-[A-Z0-9]{6}\b/i)?.[0];
    if (/\bcancel\b/.test(t) && (orderNo || /\border\b/.test(t))) {
        let ref = orderNo;
        if (!ref) {
            const hist = await run(ctx, "get_order_history", { limit: 1 });
            if (hist.content.error) return { reply: handleToolError(lang, hist.content) };
            ref = hist.content.orders[0]?.order_number;
            if (!ref) return { reply: say(lang, "noOrders") };
        }
        const res = await run(ctx, "cancel_order", { order_number: ref });
        if (res.content.error) return { reply: handleToolError(lang, res.content) };
        return { reply: say(lang, "confirm", res.content.summary.replace(/\.$/, "")) };
    }
    if (/\b(place (my |the )?order|order (place|kar do|kardo|karo|kar dijiye)|buy now|checkout kar do|order now|confirm order)\b/.test(t)) {
        const card = /\b(card|credit|debit|upi|online)\b/.test(t);
        const res = await run(ctx, "place_order", { payment_method: card ? "card" : "cod" });
        const c = res.content;
        if (c.error === "card_payment_needs_checkout_page" || c.error === "no_saved_address") {
            await run(ctx, "navigate_to_page", { page: "checkout" });
            const why = c.error === "no_saved_address"
                ? (lang === "en" ? "You don't have a saved address yet, so I'm opening checkout where you can add one." : "Aapka koi saved address nahi hai, isliye checkout khol raha hoon, wahan address daaliye.")
                : (lang === "en" ? "Card payments are done on the secure checkout page. Opening it now." : "Card payment checkout page par hota hai. Use khol raha hoon.");
            return { reply: why };
        }
        if (c.error) return { reply: handleToolError(lang, c) };
        return { reply: say(lang, "confirm", c.summary) };
    }
    if (orderNo || /\b(order status|where is my order|track|tracking|order kahan|mera order kaha)\b/.test(t)) {
        let ref = orderNo;
        if (!ref) {
            const hist = await run(ctx, "get_order_history", { limit: 1 });
            if (hist.content.error) return { reply: handleToolError(lang, hist.content) };
            ref = hist.content.orders[0]?.order_number;
            if (!ref) return { reply: say(lang, "noOrders") };
        }
        const res = await run(ctx, "get_order_status", { order_number: ref });
        if (res.content.error) return { reply: handleToolError(lang, res.content) };
        const o = res.content.order;
        return { reply: lang === "en"
            ? `Order ${o.order_number} is ${o.status.replace("_", " ")}. Total ${rs(o.total)}, payment ${o.payment_status}.`
            : `Order ${o.order_number} abhi ${o.status.replace("_", " ")} hai. Total ${rs(o.total)}, payment ${o.payment_status}.` };
    }
    if (/\b(my orders|previous orders|past orders|order history|orders? dikhao|mere orders?|mera order|show orders|recent orders|orders)\b/.test(t) && !/\b(open|go to|take me|kholo|le chalo)\b/.test(t)) {
        const res = await run(ctx, "get_order_history", { limit: 5 });
        if (res.content.error) return { reply: handleToolError(lang, res.content) };
        const { orders, total_orders: total } = res.content;
        if (!total) return { reply: say(lang, "noOrders") };
        const latest = orders[0];
        return { reply: lang === "en"
            ? `You have ${total} order${total === 1 ? "" : "s"}. The latest, ${latest.order_number} from ${latest.placed_on}, is ${latest.status.replace("_", " ")} (${rs(latest.total)}).`
            : `Aapke ${total} order hain. Sabse naya ${latest.order_number} (${latest.placed_on}) abhi ${latest.status.replace("_", " ")} hai, ${rs(latest.total)}.` };
    }

    // ---- navigation
    if (/\b(open|go to|take me|show me the|navigate|kholo|khol do|le chalo|par jao|pe jao|chalo)\b/.test(t)) {
        const page = pageFor(t);
        if (page) {
            const res = await run(ctx, "navigate_to_page", { page });
            if (res.content.error) return { reply: handleToolError(lang, res.content) };
            const target = res.content.path === "/signin" && page !== "login" ? "login" : page;
            return { reply: target === "login" ? say(lang, "login") : say(lang, "opening", PAGE_NAMES[target][lang]) };
        }
    }

    // ---- cart
    if (/\b(clear|empty|khali|khaali|saaf)\b/.test(t) && /\b(cart|basket|bag|sab|everything|all)\b/.test(t)) {
        const res = await run(ctx, "clear_cart", {});
        if (res.content.error) return { reply: /empty/i.test(res.content.error) ? say(lang, "cartEmpty") : handleToolError(lang, res.content) };
        return { reply: say(lang, "confirm", res.content.summary) };
    }
    const increase = /\b(one more|ek aur|another|increase|badha|badhao|badha do|more|aur ek|plus)\b/.test(t) || parseQuantity(t);
    const decrease = /\b(decrease|reduce|one less|ek kam|kam karo|kam kar do|minus)\b/.test(t);
    const isRemove = /\b(remove|delete|hata|hatao|hata do|nikal|nikalo|nikal do|take out)\b/.test(t);
    const mentionsCart = /\b(cart|basket|bag)\b/.test(t);

    if (isRemove) {
        const target = await resolveCartLine(ctx, t, lang);
        if (target.reply) return { reply: target.reply };
        const res = await run(ctx, "remove_from_cart", { product_id: target.line.product_id, ...variant(target.line) });
        if (res.content.error) return { reply: handleToolError(lang, res.content) };
        return { reply: say(lang, "removed", target.line.title) };
    }
    if (decrease || (increase && (mentionsCart || /\b(quantity|qty|more|aur|another|ek aur)\b/.test(t) && !/\b(show|dikhao|find)\b/.test(t)))) {
        const target = await resolveCartLine(ctx, t, lang);
        if (target.reply) return { reply: target.reply };
        const n = parseQuantity(t) || 1;
        const res = await run(ctx, "update_cart_quantity", { product_id: target.line.product_id, ...variant(target.line), change: decrease ? -n : n });
        if (res.content.error) return { reply: handleToolError(lang, res.content) };
        if (res.content.new_quantity === 0) return { reply: say(lang, "removed", target.line.title) };
        return { reply: say(lang, "updated", res.content.new_quantity, target.line.title, res.content.cart.subtotal) };
    }
    if (/\b(add|daal|dal do|daalo|dalo|jod|jodo|put|buy|le lo|lena|kharid)\b/.test(t) || (mentionsCart && /\b(mein|me|in|to)\b/.test(t) && parseOrdinal(t))) {
        const target = await resolveProduct(ctx, t, lang);
        if (target.reply) return { reply: target.reply };
        return { reply: await addProduct(ctx, lang, target.product, t) };
    }
    if (mentionsCart || /\b(total|kitna hua|kitna hai bill|bill|subtotal|how much (do i|is my))\b/.test(t)) {
        const res = await run(ctx, "get_cart", {});
        const c = res.content;
        return { reply: c.lines?.length ? say(lang, "cart", c) : say(lang, "cartEmpty") };
    }

    // ---- questions about listed products
    if (/\b(compare|difference|vs|versus|farak|antar)\b/.test(t) && conv.shown?.length >= 2) {
        const ids = [];
        for (const [re, n] of ORDINALS) if (re.test(t) && n !== "last") ids.push(n);
        const picks = (ids.length >= 2 ? ids : [1, 2]).slice(0, 3).map((n) => conv.shown[n - 1]).filter(Boolean);
        const details = [];
        for (const id of picks) {
            const r = await run(ctx, "get_product_details", { product_id: String(id) });
            if (r.content.product) details.push(r.content.product);
        }
        if (details.length >= 2) {
            const cheap = [...details].sort((a, b) => a.price - b.price)[0];
            return { reply: `${details.map((d) => `${d.title}: ${rs(d.price)}, ${d.in_stock ? `${d.stock} in stock` : "out of stock"}`).join("; ")}. ${cheap.title} is the cheapest.` };
        }
    }
    if (/\b(which|kaunsa|konsa|kaun sa)\b/.test(t) && conv.shown?.length && /\b(cheapest|sasta|sasti|expensive|mehenga|best|popular)\b/.test(t)) {
        const shown = await Product.find({ _id: { $in: conv.shown } });
        const ordered = conv.shown.map((id) => shown.find((p) => String(p._id) === String(id))).filter(Boolean);
        if (/\b(best|popular)\b/.test(t)) {
            return { reply: lang === "en" ? "This store has no customer ratings. Say \"show the most popular ones\" and I'll sort by units sold." : "Is store mein ratings nahi hain. \"popular wale dikhao\" boliye, main sabse zyada bikne wale dikhaunga." };
        }
        const pick = [...ordered].sort((a, b) => (/\b(expensive|mehenga)\b/.test(t) ? b.price - a.price : a.price - b.price))[0];
        const n = ordered.indexOf(pick) + 1;
        conv.focus = pick._id;
        return { reply: lang === "en" ? `Number ${n}, ${pick.title}, at ${rs(pick.price)}.` : `Number ${n}, ${pick.title}, ${rs(pick.price)} ka.` };
    }
    if (/\b(price|cost|kitne ka|kitne ki|kitna ka|details?|about|tell me|batao|baare|bare|features?|kya hai|stock|available|availability|size|sizes|colou?rs?|in stock)\b/.test(t)
        && (parseOrdinal(t) || PRONOUN.test(t))) {
        const target = await resolveProduct(ctx, t, lang);
        if (target.reply) return { reply: target.reply };
        const r = await run(ctx, "get_product_details", { product_id: String(target.product._id) });
        if (r.content.error) return { reply: handleToolError(lang, r.content) };
        return { reply: productDetails(lang, r.content.product) };
    }
    if (/\b(categories|category list|what do you sell|kya kya milta|kya bechte)\b/.test(t)) {
        const r = (await run(ctx, "list_categories", {})).content;
        const cats = r.categories.filter((c) => c.product_count > 0);
        return { reply: lang === "en" ? `We have ${list(cats.map((c) => `${c.name} (${c.product_count})`))}.` : `Hamare paas ye categories hain: ${list(cats.map((c) => `${c.name} (${c.product_count})`))}.` };
    }

    // ---- search (default for anything that looks like a product request)
    const filtersOnly = !words(t).map(singular).length;
    const refine = Boolean(conv.lastSearch) && (filtersOnly || /^(only|sirf|bas|just|and|aur|also|in|with)\b/.test(t) || /\b(ones|wale|wali|vale)\b/.test(t));
    const looksLikeSearch = words(t).length || parseColor(t) || parsePrice(t).max || parsePrice(t).min || parseSort(t)
        || /\b(show|find|search|dikhao|chahiye|looking|want|recommend|suggest)\b/.test(t);
    if (looksLikeSearch && (!filtersOnly || refine || /\b(show|find|search|dikhao|recommend|suggest|all|sab)\b/.test(t))) {
        return { reply: await doSearch(ctx, lang, t, { refine }) };
    }

    return { reply: say(lang, "fallback") };
};

module.exports = { respond, normalize, detectLang, parsePrice, parseColor, parseSize, parseSort };
