"""
What the public assistant knows about the site itself, in short passages. Each has an answer in both languages, so a
question still gets a useful reply when the language model is not available. Keep these true: they are shown as facts.
"""

GUIDE = [
    {"id": "hello", "link": "/", "keys": ["hello", "hi", "hey", "salam", "assalamu", "who are you", "help me", "হ্যালো", "সালাম", "কে তুমি", "আপনি কে"],
     "en": "Hello! I am the Rokkha assistant. Ask me about floods, rain, rivers, your district, shelters, or how to use this site.",
     "bn": "স্বাগতম! আমি রক্ষা সহকারী। বন্যা, বৃষ্টি, নদী, আপনার জেলা, আশ্রয়কেন্দ্র বা এই সাইট ব্যবহার নিয়ে জিজ্ঞাসা করুন।"},
    {"id": "about", "link": "/about", "keys": ["what is rokkha", "about rokkha", "rokkha do", "this site", "this website", "purpose", "who made", "who built", "official", "রক্ষা কী", "রক্ষা কি", "সাইট"],
     "en": "Rokkha is a public flood-safety service for Bangladesh in Bangla and English. It shows flood risk for each district, rain, rivers and past floods on a map, gives alerts, lists shelters and lets people ask for help. It is an independent service, not part of the government, and its alerts are not official warnings.",
     "bn": "রক্ষা বাংলাদেশের জন্য একটি বন্যা-নিরাপত্তা সেবা, বাংলা ও ইংরেজিতে। এতে মানচিত্রে প্রতিটি জেলার বন্যার ঝুঁকি, বৃষ্টি, নদী ও অতীতের বন্যা, সতর্কতা, আশ্রয়কেন্দ্র এবং সাহায্য চাওয়ার সুযোগ আছে। এটি সরকারি সেবা নয় এবং এর সতর্কতা সরকারি সতর্কবার্তা নয়।"},
    {"id": "colours", "link": "/map", "keys": ["colour", "color", "red", "orange", "green", "danger mean", "get ready mean", "legend", "level mean", "রঙ", "রং", "লাল", "কমলা", "সবুজ", "মাত্রা"],
     "en": "Flood risk colours: red is Danger, flooding is likely, be ready to move. Orange is Get ready, flooding is possible, prepare now. Green is Low risk, which does not mean zero risk. Cream is No data, which does not mean safe. On the rain picture, darker blue is more rain and purple is very heavy rain.",
     "bn": "বন্যার ঝুঁকির রঙ: লাল মানে বিপদ, বন্যার আশঙ্কা বেশি, সরে যেতে প্রস্তুত থাকুন। কমলা মানে প্রস্তুত থাকুন, বন্যা হতে পারে। সবুজ মানে কম ঝুঁকি, তবে শূন্য নয়। ক্রিম মানে তথ্য নেই, নিরাপদ নয়। বৃষ্টির ছবিতে গাঢ় নীল মানে বেশি বৃষ্টি, বেগুনি মানে অতি ভারী বৃষ্টি।"},
    {"id": "map", "link": "/map", "keys": ["map", "use the site", "how to use", "play", "animation", "past flood", "flood water", "মানচিত্র", "ব্যবহার", "অতীতের বন্যা"],
     "en": "The Flood map has five pictures: Flood risk, Rain, Rivers, Flood water and Watch a flood. Press Play to watch the days change, tap a district or river to see its details, and use Full screen to make it bigger. Rain and Rivers can also play a real past flood, such as July 2020. Flood water shows where satellites really saw water in past floods, not today's water.",
     "bn": "বন্যা মানচিত্রে পাঁচটি ছবি আছে: বন্যার ঝুঁকি, বৃষ্টি, নদী, বন্যার পানি ও একটি বন্যা দেখুন। দিন বদলাতে দেখতে চালান চাপুন, বিস্তারিত দেখতে জেলা বা নদীতে চাপ দিন, বড় করতে পূর্ণ পর্দা ব্যবহার করুন। বৃষ্টি ও নদীতে জুলাই ২০২০-এর মতো প্রকৃত অতীতের বন্যাও চালানো যায়। বন্যার পানি দেখায় অতীতে স্যাটেলাইট কোথায় সত্যিই পানি দেখেছে, আজকের পানি নয়।"},
    {"id": "watch_flood", "link": "/map?view=story", "keys": ["watch a flood", "past flood", "old flood", "big flood", "flood of 20", "2017", "2020", "2022", "2024", "flood history", "আগের বন্যা", "অতীতের বন্যা", "২০১৭", "২০২০", "২০২২", "২০২৪"],
     "en": "To see a real past flood, open the Flood map, choose Watch a flood, pick a flood such as July 2020 and press Play. The map then shows the rain, the rivers and the flood level of every district, day by day. The Flood water picture shows where satellites saw water.",
     "bn": "প্রকৃত অতীতের বন্যা দেখতে বন্যা মানচিত্র খুলুন, একটি বন্যা দেখুন বেছে নিন, জুলাই ২০২০-এর মতো একটি বন্যা বাছুন এবং চালান চাপুন। মানচিত্রে দিনে দিনে বৃষ্টি, নদী ও প্রতিটি জেলার বন্যার মাত্রা দেখা যায়। বন্যার পানি ছবিতে দেখা যায় স্যাটেলাইট কোথায় পানি দেখেছে।"},
    {"id": "rivers", "link": "/map?view=rivers", "keys": ["river", "rivers", "নদী", "নদীর"],
     "en": "The Rivers picture on the Flood map shows moving water. An orange arrow up means the river is rising, a blue arrow means steady, and a green arrow down means going down. The arrows come from a river computer model. Coloured pins are water levels measured by FFWC.",
     "bn": "বন্যা মানচিত্রের নদী ছবিতে চলমান পানি দেখা যায়। কমলা ওপরের তীর মানে নদীর পানি বাড়ছে, নীল তীর মানে স্থির, সবুজ নিচের তীর মানে কমছে। তীরগুলো নদীর কম্পিউটার মডেল থেকে। রঙিন পিন এফএফডব্লিউসির মাপা পানির উচ্চতা।"},
    {"id": "safety", "link": "/safety", "keys": ["am i safe", "is it safe", "my area", "check my", "my district", "my home", "নিরাপদ", "আমার এলাকা", "আমার জেলা"],
     "en": "Open Check your safety and choose your district or use your location. It shows today's flood level, coming rain and what to do. Low risk or no data never means there is no danger, so also follow local authorities.",
     "bn": "আপনার এলাকার ঝুঁকি দেখুন পাতায় গিয়ে জেলা বেছে নিন বা আপনার অবস্থান দিন। সেখানে আজকের বন্যার মাত্রা, সামনের বৃষ্টি ও করণীয় দেখা যায়। কম ঝুঁকি বা তথ্য নেই মানে বিপদ নেই, তা নয়; স্থানীয় প্রশাসনের নির্দেশও মানুন।"},
    {"id": "prepare", "link": "/safety", "keys": ["what should i do", "what to do", "prepare", "before a flood", "during a flood", "after a flood", "bag", "tips", "কী করব", "কী করা", "প্রস্তুতি", "করণীয়"],
     "en": "Before water rises: move papers, medicine, phone and valuables up high, charge your phone, keep a torch and clean drinking water ready, and know the way to your nearest shelter. Never walk or drive through flood water. Switch off electricity if water may enter. If life is in danger, call 999.",
     "bn": "পানি বাড়ার আগে: কাগজপত্র, ওষুধ, ফোন ও দামি জিনিস উঁচুতে রাখুন, ফোন চার্জ দিন, টর্চ ও বিশুদ্ধ পানি রাখুন, কাছের আশ্রয়কেন্দ্রের পথ জেনে নিন। বন্যার পানিতে হাঁটবেন না বা গাড়ি চালাবেন না। ঘরে পানি ঢোকার আশঙ্কা থাকলে বিদ্যুৎ বন্ধ করুন। জীবন বিপন্ন হলে ৯৯৯ নম্বরে কল করুন।"},
    {"id": "water_inside", "link": "/contacts", "keys": ["water is coming in", "water is entering", "water entered", "water in my", "stuck", "trapped", "drowning", "পানি ঢুকছে", "পানি ঢুকেছে", "ঘরে পানি", "আটকে", "ডুবে"],
     "en": "Call 999 now if you are in danger. Go to the highest safe place, take your phone, medicine and papers, and keep children close. Switch off electricity only if you can reach it without touching water. Do not walk through moving water. You can also press Request help on this site.",
     "bn": "বিপদে থাকলে এখনই ৯৯৯ নম্বরে কল করুন। সবচেয়ে উঁচু নিরাপদ জায়গায় যান, ফোন, ওষুধ ও কাগজপত্র সঙ্গে নিন, শিশুদের কাছে রাখুন। পানি না ছুঁয়ে পারলে তবেই বিদ্যুৎ বন্ধ করুন। স্রোতের পানিতে হাঁটবেন না। এই সাইটে সাহায্য চান বোতামও চাপতে পারেন।"},
    {"id": "emergency", "link": "/contacts", "keys": ["999", "1090", "emergency", "phone number", "helpline", "contact", "call", "drowning", "trapped", "জরুরি", "নম্বর", "ফোন", "যোগাযোগ", "আটকে"],
     "en": "If a life is in danger, call 999 now. For recorded flood warnings call 1090 and press 5. More checked numbers are on the Emergency contacts page.",
     "bn": "জীবন বিপন্ন হলে এখনই ৯৯৯ নম্বরে কল করুন। রেকর্ড করা বন্যা সতর্কবার্তার জন্য ১০৯০ নম্বরে কল করে ৫ চাপুন। আরও যাচাই করা নম্বর জরুরি যোগাযোগ পাতায় আছে।"},
    {"id": "sos", "link": "/map", "keys": ["request help", "ask for help", "sos", "rescue team", "send help", "track my request", "সাহায্য চাই", "সাহায্য চাও", "উদ্ধার", "সাহায্যের অনুরোধ"],
     "en": "Press Request help at the top of any page. Share your location or choose your district, answer up to five quick questions and send. It is saved on your phone first, so a lost connection does not lose it. A moderator can then assign a rescue team, but Rokkha cannot promise that a team will arrive. If life is in danger, call 999 first.",
     "bn": "যেকোনো পাতার ওপরে সাহায্য চান চাপুন। অবস্থান দিন বা জেলা বাছুন, পাঁচটি পর্যন্ত ছোট প্রশ্নের উত্তর দিয়ে পাঠান। অনুরোধ আগে আপনার ফোনে সংরক্ষিত হয়। একজন মডারেটর উদ্ধারকারী দল নিয়োগ করতে পারেন, তবে দল পৌঁছাবেই এমন নিশ্চয়তা রক্ষা দিতে পারে না। জীবন বিপন্ন হলে আগে ৯৯৯-এ কল করুন।"},
    {"id": "shelters", "link": "/shelters", "keys": ["shelter", "where can i go", "safe place", "school", "hospital", "আশ্রয়", "কোথায় যাব"],
     "en": "The Shelters page finds government shelters near you, from the records of the Department of Disaster Management. The records do not say whether a shelter is open or full now, so call before you travel.",
     "bn": "আশ্রয়কেন্দ্র পাতায় দুর্যোগ ব্যবস্থাপনা অধিদপ্তরের তালিকা থেকে আপনার কাছের সরকারি আশ্রয়কেন্দ্র পাওয়া যায়। সেটি এখন খোলা বা খালি আছে কি না তালিকায় নেই, তাই যাওয়ার আগে ফোন করুন।"},
    {"id": "alerts", "link": "/alerts", "keys": ["alert", "warning", "notification", "bell", "notify", "সতর্কতা", "সতর্কবার্তা", "নোটিফিকেশন"],
     "en": "The Alerts page and the bell check for new danger every minute while Rokkha is open. They use three sources: Rokkha's flood model, measured river levels from FFWC, and heavy rain in the forecast. Model alerts are published only from April to November. Rokkha does not send SMS.",
     "bn": "রক্ষা খোলা থাকলে সতর্কতা পাতা ও ঘণ্টা প্রতি মিনিটে নতুন বিপদ খোঁজে। উৎস তিনটি: রক্ষার বন্যা মডেল, এফএফডব্লিউসির মাপা নদীর পানি এবং পূর্বাভাসের ভারী বৃষ্টি। মডেলের সতর্কতা শুধু এপ্রিল থেকে নভেম্বর প্রকাশ হয়। রক্ষা এসএমএস পাঠায় না।"},
    {"id": "model", "link": "/intelligence?tab=design", "keys": ["how does", "how do you predict", "how it works", "ai work", "model", "machine learning", "xgboost", "algorithm", "system design", "train", "মডেল", "কীভাবে কাজ", "এআই"],
     "en": "Rokkha's flood model is XGBoost, a set of small decision trees. Every day it looks at recent rain, river flow, the land and the latest satellite radar pictures, and gives each district the chance that a satellite will see unusual flood water that day. It learned from 2016 to 2021 and covers 56 of 64 districts. It works for the day it is issued, not for several days ahead.",
     "bn": "রক্ষার বন্যা মডেল XGBoost, অর্থাৎ অনেক ছোট সিদ্ধান্ত-গাছের সমষ্টি। প্রতিদিন এটি সাম্প্রতিক বৃষ্টি, নদীর প্রবাহ, ভূমি ও সর্বশেষ স্যাটেলাইট রাডার ছবি দেখে প্রতিটি জেলায় সেদিন অস্বাভাবিক বন্যার পানি দেখা যাওয়ার সম্ভাবনা দেয়। এটি ২০১৬ থেকে ২০২১ সালের তথ্য থেকে শিখেছে এবং ৬৪ জেলার ৫৬টিতে কাজ করে। এটি যেদিন দেওয়া হয় সেদিনের জন্য, কয়েক দিন আগের পূর্বাভাস নয়।"},
    {"id": "accuracy", "link": "/intelligence", "keys": ["accura", "how good", "reliable", "trust", "correct", "miss", "false alarm", "precision", "recall", "নির্ভুল", "বিশ্বাস", "সঠিক", "ভুল"],
     "en": "We tested the model on 2025, a year it had never seen. At the Get ready level it caught 54 of 83 floods, about 65%, and missed 29. When it said Danger it was right about 75% of the time. It is weaker at the very first day of a new flood: 10 of 38 were caught. So use it as an early sign, not a promise.",
     "bn": "মডেলটি আগে কখনো না দেখা ২০২৫ সালে পরীক্ষা করা হয়েছে। প্রস্তুত থাকুন মাত্রায় ৮৩টি বন্যার ৫৪টি, প্রায় ৬৫%, ধরেছে এবং ২৯টি ধরতে পারেনি। বিপদ বললে প্রায় ৭৫% ক্ষেত্রে ঠিক ছিল। নতুন বন্যার প্রথম দিনে এটি দুর্বল: ৩৮টির ১০টি ধরেছে। তাই এটিকে আগাম ইঙ্গিত হিসেবে নিন, নিশ্চয়তা নয়।"},
    {"id": "data", "link": "/hydro?section=sources", "keys": ["data come", "source", "satellite", "sentinel", "era5", "glofas", "gfs", "ffwc", "dataset", "how often", "update", "তথ্য কোথা", "উৎস", "স্যাটেলাইট", "হালনাগাদ"],
     "en": "Rain comes from weather models (GFS, ECMWF, ERA5) through Open-Meteo. River flow comes from GloFAS, a European river model. Measured river levels come from FFWC, Bangladesh's flood forecasting centre. Flood water comes from Sentinel-1 radar satellites and UNOSAT maps. Shelters come from the Department of Disaster Management. The flood model runs once a day; the rain forecast is refreshed every hour.",
     "bn": "বৃষ্টির তথ্য আবহাওয়া মডেল (GFS, ECMWF, ERA5) থেকে, Open-Meteo-র মাধ্যমে। নদীর প্রবাহ ইউরোপের নদী মডেল GloFAS থেকে। মাপা পানির উচ্চতা এফএফডব্লিউসি থেকে। বন্যার পানি সেন্টিনেল-১ রাডার স্যাটেলাইট ও UNOSAT মানচিত্র থেকে। আশ্রয়কেন্দ্র দুর্যোগ ব্যবস্থাপনা অধিদপ্তর থেকে। বন্যা মডেল দিনে একবার চলে; বৃষ্টির পূর্বাভাস প্রতি ঘণ্টায় হালনাগাদ হয়।"},
    {"id": "forecast", "link": "/map?view=rain", "keys": ["next week", "5 day", "five day", "tomorrow", "coming days", "will it rain", "will it flood", "future", "forecast", "আগামীকাল", "সামনের", "বৃষ্টি হবে", "বন্যা হবে", "পূর্বাভাস"],
     "en": "Rokkha gives a flood chance for today only. For the next 5 days it shows the rain forecast and which way rivers are moving, and says Keep watch or Stay alert when a lot of rain is coming. That is a rain signal, not a flood chance.",
     "bn": "রক্ষা শুধু আজকের বন্যার সম্ভাবনা দেয়। সামনের ৫ দিনের জন্য বৃষ্টির পূর্বাভাস ও নদী কোন দিকে যাচ্ছে তা দেখায়, আর অনেক বৃষ্টি এলে নজর রাখুন বা সতর্ক থাকুন বলে। এটি বৃষ্টির সংকেত, বন্যার সম্ভাবনা নয়।"},
    {"id": "season", "link": "/alerts", "keys": ["winter", "december", "dry season", "april", "november", "why no alert", "out of season", "শীত", "ডিসেম্বর", "মৌসুম"],
     "en": "The model is tested for April to November, when Bangladesh floods. In winter the model still runs every day, but its alerts are not published. You can still watch rain, rivers and past floods.",
     "bn": "মডেলটি এপ্রিল থেকে নভেম্বর, অর্থাৎ বন্যার মৌসুমের জন্য পরীক্ষিত। শীতেও এটি চলে, কিন্তু মডেলের সতর্কতা প্রকাশ হয় না। তবু বৃষ্টি, নদী ও অতীতের বন্যা দেখা যায়।"},
    {"id": "limits", "link": "/about", "keys": ["limit", "cannot", "can't", "official", "government", "village", "my house", "road", "সীমাবদ্ধ", "সরকারি", "গ্রাম", "রাস্তা"],
     "en": "Rokkha works for whole districts, not for a single house, road or village. It cannot see short floods between satellite passes or city waterlogging, does not know which roads are blocked, and is not an official warning.",
     "bn": "রক্ষা পুরো জেলার জন্য কাজ করে, একটি বাড়ি, রাস্তা বা গ্রামের জন্য নয়। স্যাটেলাইট পাসের মাঝের ছোট বন্যা বা শহরের জলাবদ্ধতা এটি দেখতে পায় না, কোন রাস্তা বন্ধ তা জানে না এবং এটি সরকারি সতর্কবার্তা নয়।"},
    {"id": "language", "link": None, "keys": ["bangla", "bengali", "english", "language", "translate", "ভাষা", "বাংলায়", "ইংরেজি"],
     "en": "Use the button at the top right to switch the whole site between English and Bangla. You can ask me in either language.",
     "bn": "ওপরের ডান দিকের বোতাম দিয়ে পুরো সাইট বাংলা ও ইংরেজিতে বদলানো যায়। আমাকে যেকোনো ভাষায় প্রশ্ন করতে পারেন।"},
    {"id": "account", "link": "/login", "keys": ["log in", "login", "sign up", "account", "volunteer", "password", "register", "লগইন", "অ্যাকাউন্ট", "স্বেচ্ছাসেবক"],
     "en": "You do not need an account to see the map, alerts or shelters, or to ask for help. Rescue teams and moderators sign in with Rescue login.",
     "bn": "মানচিত্র, সতর্কতা, আশ্রয়কেন্দ্র দেখতে বা সাহায্য চাইতে অ্যাকাউন্ট লাগে না। উদ্ধারকারী দল ও মডারেটররা উদ্ধার লগইন দিয়ে ঢোকেন।"},
    {"id": "mission", "link": "/rescue", "keys": ["mission board", "rescue panel", "moderator", "assign team", "send teams", "team zone", "mission", "3d map", "মিশন", "মডারেটর", "উদ্ধার প্যানেল", "দল পাঠান"],
     "en": "The Mission board is for moderators: open Rescue login. Every flooded district is a zone. Drag a team onto a zone (or tap the team, then the zone) and it works only there. Open the zone to see who goes where, with the routes on the map, then press Send. You can switch the map between 2D and 3D. The teams and people in the demo are simulated, and road safety is not checked.",
     "bn": "মিশন বোর্ড মডারেটরদের জন্য: উদ্ধার লগইন খুলুন। প্রতিটি বন্যাকবলিত জেলা একটি এলাকা। একটি দলকে টেনে এলাকায় দিন (অথবা দল, তারপর এলাকা চাপুন), দলটি শুধু সেখানেই কাজ করবে। কে কোথায় যাবে ও পথ মানচিত্রে দেখে পাঠান চাপুন। মানচিত্র টুডি বা থ্রিডিতে দেখা যায়। ডেমোর দল ও মানুষ সিমুলেটেড, আর পথের নিরাপত্তা যাচাই করা হয় না।"},
]


def ranked(question: str) -> list[tuple[int, dict]]:
    """Passages that match the question, best first. A longer matching phrase counts more."""

    q = f" {' '.join(question.lower().split())} "
    scored = []
    for passage in GUIDE:
        score = 0
        for key in passage["keys"]:
            hit = f" {key} " in q.replace("?", " ").replace(",", " ").replace(".", " ").replace("!", " ") if len(key) <= 3 and key.isascii() else key in q
            score += len(key) if hit else 0
        if score:
            scored.append((score, passage))
    return sorted(scored, key=lambda s: -s[0])
