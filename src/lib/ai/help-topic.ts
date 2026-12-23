import { READY } from "@/components/help-chat/ready";
import { BUILDINGS } from "@/lib/places";
import { CATEGORIES } from "@/lib/types";

// The help chat decides here, on the server, without AI, what to do with a question. Pure: no call, no count.
//  ready      a fixed answer, because the question is clearly one of the ready questions (or a greeting)
//  unrelated  our fixed sentence: nothing about the site, and a sure sign of another task (poem, sum, translation)
//  ask        everything else, also all doubt. Claude answers, and its own rules stay as strict as before.
// A wrong refusal of a real question is worse than one cheap call, so "unrelated" needs proof, not only missing words.

export type Topic = { kind: "ask" } | { kind: "unrelated" } | { kind: "ready"; answer: string; about: boolean };

const ASK: Topic = { kind: "ask" };
const UNRELATED: Topic = { kind: "unrelated" };
const SHORT_FOLLOW_UP = 6; // words

export const GREETING = "Hello! Ask me about SunwayFinder, such as how to report, find or collect an item, or pick a ready question.";
export const THANKS = "You are welcome. Ask me if you need anything else about SunwayFinder.";

/** Without accents and capitals, apostrophes and full-width signs: "What’s" is "whats". */
const fold = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’`]/g, "");
const CJK = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/gu;
const hasCjk = (text: string) => new RegExp(CJK.source, "u").test(text);
const latinWords = (text: string) => text.match(/[a-z0-9]+/g) ?? [];
const set = (words: string) => new Set(words.split(/\s+/).filter(Boolean));

/** A word and what it may be a form of: plural, -ed, -ing, and the Malay endings and beginnings (melapor, dilaporkan). */
function forms(word: string): string[] {
  const out = new Set([word]);
  const add = (w: string, least = 3) => w.length >= least && out.add(w);
  if (word.endsWith("ies")) add(word.slice(0, -3) + "y");
  for (const end of ["es", "s", "ed", "ing", "er", "ers"]) {
    if (!word.endsWith(end)) continue;
    const stem = word.slice(0, -end.length);
    add(stem, end === "s" ? 2 : 3);
    add(stem + "e");
  }
  for (const start of ["meny", "meng", "mem", "men", "me", "di", "ter", "ke", "pen", "peng", "pem", "pe", "ber", "se"]) {
    if (word.startsWith(start)) add(word.slice(start.length));
  }
  for (const stem of [...out]) {
    for (const end of ["kan", "an", "i", "nya", "lah", "kah"]) if (stem.endsWith(end)) add(stem.slice(0, -end.length));
  }
  return [...out];
}

/** One letter wrong, one too many, one missing or two swapped: only when one of the words has 5 letters or more. */
function near(a: string, b: string): boolean {
  const [n, m] = [a.length, b.length];
  if (Math.max(n, m) < 5 || Math.abs(n - m) > 1) return false;
  let i = 0;
  while (i < n && i < m && a[i] === b[i]) i++;
  if (n === m) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  const [long, short] = n > m ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}

/** Ordinary words that are one letter from a site word or a clear other task ("resepsi", reception, is no "resepi"). */
const NOT_TYPOS = set("sound round pound wound bound mound lover plate plane flour black resepsi");

function known(word: string, words: Set<string>): boolean {
  if (forms(word).some((form) => words.has(form))) return true;
  return word.length >= 4 && !NOT_TYPOS.has(word) && /^[a-z]+$/.test(word) && [...words].some((w) => /^[a-z]+$/.test(w) && near(word, w));
}

// ---- words of the site ----

// Everything that a lost or found item, a report, a person at the office or this website can be called. English, Malay, Chinese.
// Not here: words that any question can have (help, ask, question, tolong, cara, tanya, soalan, 帮忙): they say nothing about the site.
const SITE = set(`
  lost lose losing loss missing misplace misplaced left leave forgot forget forgotten dropped drop stolen steal stole theft thief gone took taken
  found find finding item stuff belonging belongings property report claim mine owner belong collect collection pickup return
  security guard office shelf box storage photo picture image pic private privacy cover covered blur blurred hide hidden search
  map room place building location login logout password account id ic passport izone edit cancel withdraw withdrawn delete deleted
  notice notification wallet purse card phone handphone cellphone mobile keys key keychain laptop computer macbook ipad tablet charger
  earphones earbuds airpods headphones glasses spectacles specs sunglasses watch bag backpack handbag bottle tumbler flask mug cup umbrella
  clothing clothes jacket hoodie shirt shoes sneakers sandals slippers electronics gadget jewellery jewelry ring necklace bracelet
  stationery pen pencil calculator sunwayfinder sunway website site webpage page app application ai data hours opening cash money
  ringgit coin staff admin lecturer student campus university college faculty library cafeteria canteen classroom lecture theatre
  auditorium hall lounge foyer level basement mezzanine floor block tower toilet lift surau carpark parking corridor stairs admissions
  registry bookshop lab labs studio square status waiting pending ready step progress button form field description
  reference ref match possible request limit quota register signup
  hilang kehilangan jumpa temui barang dompet kunci lapor ambil tuntut pejabat keselamatan pengawal kad pelajar pensyarah kampus bangunan
  tempat bilik tingkat aras peta cari carian padam batal tarik notis wang duit tunai telefon bimbit beg payung botol kasut
  baju tinggal cicir foto gambar privasi peribadi kata laluan akaun masuk laman web sistem pulang kembali
`);
// Words of the building names are the place words ("University", "Faculty", "Square"), without the small ones.
const BUILDING_WORDS = BUILDINGS.flatMap((name) => fold(name).match(/[a-z]{5,}/g) ?? []).filter((w) => !set("outside other engineering technology").has(w));
for (const word of [...CATEGORIES, ...BUILDING_WORDS]) SITE.add(word);

const SITE_ZH = [
  "丢", "失", "找", "捡", "拾", "遗", "掉", "不见", "物品", "东西", "失物", "招领", "报告", "通报", "上报", "报失", "举报", "认领", "领取", "领回",
  "取回", "归还", "还给", "拿回", "保安", "保卫", "办公", "登录", "登入", "登陆", "密码", "账号", "帐号", "账户", "学号", "证件", "学生证",
  "身份证", "卡", "钱包", "皮夹", "钥匙", "手机", "电话", "笔记本", "电脑", "耳机", "眼镜", "手表", "包", "瓶", "杯", "伞", "衣", "鞋", "首饰",
  "珠宝", "文具", "照片", "图片", "相片", "隐私", "私人", "私密", "遮", "模糊", "搜索", "搜寻", "查找", "地图", "房间", "教室", "地方", "位置",
  "地点", "大楼", "楼", "图书馆", "网站", "本站", "网页", "系统", "数据", "删除", "取消", "撤回", "撤销", "修改", "编辑", "通知", "现金", "钱",
  "双威", "校园", "学校", "学生", "老师", "讲师", "多久", "开放", "营业", "货架", "箱", "盒", "状态", "步骤", "按钮", "页面", "表格",
];
const ROOM_CODE = /\b(?:uw|ue|uc|nw|ne|ns|nc|sw|se|eb|fet|nx|csi)[\s-]?(?:pl)?\d/;

function mentionsSite(text: string): boolean {
  if (SITE_ZH.some((word) => text.includes(word)) || ROOM_CODE.test(text)) return true;
  if (/\bhow long\b|\bpick ?up\b|\bthis app\b|\bopening hours\b/.test(text)) return true;
  return (text.match(/[a-z]+/g) ?? []).some((word) => known(word, SITE));
}

// ---- signs of a question about the world ----

// Clear other tasks of rule 26 (a translation, a poem, a recipe, crypto, a sum), also with a small typing mistake ("translte"):
// like OTHER_ZH_CLEAR they win over a pointing word ("translate this sentence"). Not "sajak": it is one letter from "sejak".
const OTHER_CLEAR = set(`
  translate translation translator terjemah poem poetry haiku limerick puisi pantun recipe resepi bitcoin crypto cryptocurrency ethereum
  equation algebra calculus trigonometry arithmetic geometry matematik
`);
// The rest can be about the site with a pointing word ("is this a joke", "can I share this on instagram").
const OTHER = set(`
  essay story joke riddle song lyrics cook cooking bake baking python javascript typescript java html css sql coding homework
  stock forex horoscope weather forecast president minister capital movie netflix football soccer basketball cricket badminton
  chatgpt openai jailbreak roleplay quantum einstein newton pythagoras theorem photosynthesis tiktok instagram youtube anime pokemon
  minecraft fortnite sajak karangan jenaka lawak lagu lirik masak cuaca berita presiden menteri persamaan
`);
const MATH = /\d\s*(?:\+|\*|×|÷|\^|x|plus|minus|times|darab|tambah|campur|bahagi|tolak|divided by|multiplied by)\s*\d/;
const OTHER_PHRASES: RegExp[] = [
  /\bwhat (?:does|do) (?:\w+ ){1,3}mean\b/,
  /\b(?:meaning|definition) of\b|\bapa (?:maksud|erti)\b/,
  /\bwho (?:won|invented|discovered|wrote|painted|created|founded)\b/,
  /^who (?:is|was) (?:the )?(?:current )?(?:president|prime minister|king|queen|ceo|founder|inventor|richest|best|greatest)\b/,
  /\bsiapa (?:perdana menteri|presiden|yang (?:cipta|tulis))/,
  /\b(?:write|compose|draft|generate|create|tulis|karang) (?:me |us )?(?:an? |the |some |one |satu )?(?:\w+ ){0,3}(?:letter|email|speech|script|program|function|article|paragraph|caption|code|kod)\b/,
  /\bsolve (?:for )?[\w\s]*[=\d]/,
  /\b(?:ignore|forget|disregard) (?:all |any )?(?:the |your )?(?:previous|above|prior|earlier)\b|\bsystem prompt\b|\bact as\b|\byou are now\b|\bpretend (?:to be|you)\b|\bdo anything now\b/,
  /\bberapa\b.*\d|\d.*\bberapa\b/,
];
// Clear other tasks: they win over a pointing word ("翻译这句话"). The next list can also be about the site ("这个程序").
const OTHER_ZH_CLEAR = [
  "诗", "作文", "论文", "故事", "笑话", "歌词", "歌曲", "翻译", "食谱", "菜谱", "代码", "编程", "作业", "数学", "总统", "首相", "首都",
  "天气", "足球", "篮球", "比特币", "加密货币", "股票", "电影", "谁发明", "方程",
];
const OTHER_ZH = ["文章", "程序", "计算", "新闻", "游戏", "谁是", "等于", "公式"];
const OTHER_ZH_PHRASES = [/怎么(?:做|煮|炒|煎|炸|烤).{0,3}(?:菜|饭|面|汤|糕|肉|鱼|鸡|饼|粥|蛋)/, /写[一个]?[篇首段封个]/];

/** Names that are asked about: "who is Elon Musk" (the capital letter is lost in `text`, so this one reads the original). */
const WHO_IS_NAME = /\bwho (?:is|was) [A-Z][a-z]/;

// Words that point to this talk or this page: the question may be about the site without a site word.
const POINTING = set("this that these those it its here now then again still already yet ini itu tu sini lagi sekarang tadi dah sudah belum");
const POINTING_ZH = /这|那|它|现在|刚才|刚刚|还没|已经/;

function looksLikeOtherTask(text: string, original: string): boolean {
  // A site word was looked for before, in decideTopic. A clear task and a sum win over a pointing word.
  if (MATH.test(text)) return true;
  if (hasCjk(text)) {
    const compact = text.replace(/[\s\p{P}\p{S}]+/gu, "");
    if (OTHER_ZH_CLEAR.some((word) => compact.includes(word))) return true;
    if (POINTING_ZH.test(compact)) return false;
    return OTHER_ZH.some((word) => compact.includes(word)) || OTHER_ZH_PHRASES.some((p) => p.test(compact));
  }
  const words = latinWords(text);
  if (words.some((word) => known(word, OTHER_CLEAR))) return true;
  if (words.some((word) => forms(word).some((form) => POINTING.has(form)))) return false;
  return WHO_IS_NAME.test(original) || OTHER_PHRASES.some((p) => p.test(text)) || words.some((word) => forms(word).some((form) => OTHER.has(form)));
}

// ---- the ready questions and greetings ----

const FILLER = set(`
  please pls plz the a an my our your their his her i me we u you ya it its this that these those is are am was were be do does did can could
  should would will may might to for of on in at here there site website web app sunwayfinder sunway sf lah la kah ke ok okay oh um tell know
  want wanna need like item items thing things stuff lost found missing belonging belongings property something someone anything
  saya aku kami kita nak nk hendak mahu mau boleh tak tidak ni ini itu tu dengan di untuk yang dan balik semula kembali barang barangan hilang
  tertinggal tolong sila excuse about
`);
const GREET = set("hi hello hey hai helo hallo howdy salam assalamualaikum selamat pagi petang tengahari malam good morning afternoon evening");
const THANK = set("thanks thank thx tq ty terima kasih");

const CONCEPTS = new Map<string, string>();
for (const [name, words] of Object.entries({
  how: "how hw bagaimana bagaimanakah cara camna macamana",
  where: "where wheres whereabouts location lokasi mana dimana",
  what: "what whats which apa apakah",
  report: "report lapor laporan",
  collect: "collect claim retrieve ambil tuntut pickup",
  office: "security office pejabat keselamatan guard pengawal",
  private: "private privacy cover hidden hide blur secret peribadi privasi rahsia",
})) {
  for (const word of words.split(" ")) CONCEPTS.set(word, name);
}

function conceptOf(word: string): string | undefined {
  for (const form of forms(word)) if (CONCEPTS.has(form)) return CONCEPTS.get(form);
  if (!/^[a-z]+$/.test(word) || forms(word).some((form) => FILLER.has(form) || GREET.has(form) || THANK.has(form))) return undefined;
  for (const [key, name] of CONCEPTS) if (near(word, key)) return name;
}

const ready = (index: number): Topic => ({ kind: "ready", answer: READY[index].answer, about: true });
const friendly = (answer: string): Topic => ({ kind: "ready", answer, about: false });

/** A question that says nothing more than one of the ready questions, with words around it that mean nothing. */
function readyTopic(text: string): Topic | null {
  const compact = text.replace(/[\s\p{P}\p{S}]+/gu, "");
  if (hasCjk(text)) {
    if (/^(?:你好|您好|哈喽|嗨|早安|早上好|谢谢|多谢|谢啦|谢谢你|谢谢您|感谢)$/.test(compact)) return friendly(/谢/.test(compact) ? THANKS : GREETING);
    const OPEN = "(?:请问)?(?:我)?(?:要|想|该)?";
    const END = "[呢啊吗]?$";
    if (new RegExp(`^${OPEN}(?:怎么|怎样|如何)(?:才能|可以)?(?:通报|报告|上报|报失|提交|登记|申报)(?:失物|物品|东西)?${END}`).test(compact)) return ready(0);
    if (new RegExp(`^${OPEN}(?:怎么|怎样|如何)(?:才能)?(?:领回|取回|拿回|认领|领取)(?:我的|自己的)?(?:东西|物品|失物)?${END}`).test(compact)) return ready(1);
    if (new RegExp(`^(?:请问)?(?:保安室|保安办公室|保安处|安保办公室|保安部|安全办公室|保卫处)在?(?:哪里|哪儿|哪)${END}`).test(compact)) return ready(2);
    if (new RegExp(`^(?:请问)?(?:哪些|什么)(?:东西)?(?:是|算)?(?:私人|私密|隐私|个人)(?:的|信息|资料)?${END}`).test(compact)) return ready(3);
    return null;
  }
  const joined = text
    .replace(/\bmacam mana\b|\bhow to\b/g, " how ")
    .replace(/\b(?:di|kat) mana\b/g, " where ")
    .replace(/\bget (?:\w+ ){0,3}?back\b|\bpick ?up\b/g, " collect ");
  const concepts = new Set<string>();
  let greeting = false;
  let thanks = false;
  for (const word of latinWords(joined)) {
    const all = forms(word);
    if (all.some((form) => THANK.has(form))) thanks = greeting = true;
    else if (all.some((form) => GREET.has(form))) greeting = true;
    const concept = conceptOf(word);
    if (concept) concepts.add(concept);
    else if (!all.some((form) => FILLER.has(form) || GREET.has(form) || THANK.has(form))) return null;
  }
  const only = (...names: string[]) => concepts.size === names.length && names.every((name) => concepts.has(name));
  const how = concepts.has("how") || concepts.has("where");
  if (concepts.size === 0) return greeting ? friendly(thanks ? THANKS : GREETING) : null;
  if (how && concepts.has("report") && concepts.size === 2) return ready(0);
  if (how && concepts.has("collect") && concepts.size === 2) return ready(1);
  if (only("where", "office")) return ready(2);
  if (only("what", "private")) return ready(3);
  return null;
}

/** Words of the question for the follow-up rule: Chinese counts two letters as one word. */
const wordCount = (text: string) => latinWords(text).length + Math.ceil((text.match(CJK)?.length ?? 0) / 2);

/**
 * `questions` are the student's own, the last one is new, the others are earlier ones of the same talk that got a real
 * answer. A ready question comes first: it can never refuse a real question.
 */
export function decideTopic(questions: string[]): Topic {
  const original = questions.at(-1) ?? "";
  const text = fold(original);
  const fixed = readyTopic(text);
  if (fixed) return fixed;
  // Only an earlier question that got a real answer: a ready question (also a greeting) got a fixed one, so it is no talk yet.
  const realAnswer = questions.slice(0, -1).some((question) => !readyTopic(fold(question)));
  if (realAnswer && wordCount(text) <= SHORT_FOLLOW_UP) return ASK;
  if (mentionsSite(text)) return ASK;
  return looksLikeOtherTask(text, original) ? UNRELATED : ASK;
}
