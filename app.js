const DEFAULTS = {
  age: 30, retireAge: 65, pensionAge: 65, endAge: 95,
  income: 450, raise: 1, severance: 1500,
  gender: "", pensionMode: "auto", job: "employee", startAge: 22, kouseiEnd: 0, avgGross: 600, pension: 180,
  livingItems: [
    { name: "食費", monthly: 6 }, { name: "水道光熱費", monthly: 2 }, { name: "通信費", monthly: 1 },
    { name: "日用品", monthly: 1 }, { name: "被服・美容", monthly: 1 }, { name: "交際・娯楽", monthly: 3 },
    { name: "保険・医療", monthly: 2 }, { name: "その他", monthly: 1 },
  ],
  retireLivingRatio: 80, inflation: 1, pensionNetMode: "auto", pensionNetRate: 90,
  assets: [
    { name: "預貯金", type: "cash", amount: 200, rate: 0.1, monthly: 0, until: 0 },
    { name: "投資信託・株式", type: "invest", amount: 100, rate: 4, monthly: 3, until: 0 },
  ],
  debts: [],
  spouse: { enabled: false, age: 30, income: 300, raise: 1, retireAge: 65, pensionAge: 65, severance: 800,
    gender: "", pensionMode: "auto", job: "employee", startAge: 22, kouseiEnd: 0, avgGross: 400, pension: 120 },
  childCost: 80, childFood: 30, childFoodInLiving: false, childAllowance: false, childLeaveCut: 0,
  children: [],
  housing: { type: "rent", rent: 100, parking: 0, buyParking: 0, buyAge: 35, price: 4000, down: 400, closing: 200, rate: 1.5, years: 35, upkeep: 30,
    ownMode: "auto", ownBorrow: 3000, ownBorrowYear: new Date().getFullYear() - 5, ownTerm: 35,
    ownLoan: 2500, ownRate: 1.2, ownYears: 25, ownMgmt: 2, ownTax: 12, ownRepair: 20,
    ownPair: false, ownBorrow2: 2000, ownBorrowYear2: new Date().getFullYear() - 5, ownTerm2: 35, ownRate2: 1.2, ownLoan2: 1500, ownYears2: 25,
    pair: false, pairRatio: 50, hlc: "", hlcKid: "", ownHlc: "", ownHlcKid: "", ownHlcEra: "" },
  policies: [],
  protection: { funeral: 200, livingRatio: 75, disabilityLossRate: 100, disabilityMedical: 10, disabilityYears: 0, disabilityPension: true, dankin: true, loanHolder: "me" },
  riskView: { who: "me", type: "death", age: 0, ageSp: 0 }, // age=本人、ageSp=配偶者(0=現在の年齢)
  incomeChanges: [],
  cars: [],
  moves: [],
  events: [{ name: "車の購入", age: 35, amount: 250 }, { name: "車の買い替え", age: 45, amount: 250 }],
};
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString("ja-JP");
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function merge(s) {
  const d = structuredClone(DEFAULTS);
  if (!s || typeof s !== "object") { d.living = d.livingItems.reduce((t, it) => t + it.monthly, 0) * 12; return d; }
  const out = { ...d, ...s, spouse: { ...d.spouse, ...s.spouse }, housing: { ...d.housing, ...s.housing }, protection: { ...d.protection, ...s.protection }, riskView: { ...d.riskView, ...s.riskView } };
  // 旧形式(年金額を手入力のみ)からの移行: 保存済みの年金額があれば手入力のままにする
  if (!s.pensionMode && typeof s.pension === "number") out.pensionMode = "manual";
  if (s.spouse && !s.spouse.pensionMode && typeof s.spouse.pension === "number") out.spouse.pensionMode = "manual";
  // 旧形式(savings 1項目)からの移行
  if (!Array.isArray(s.assets)) out.assets = typeof s.savings === "number" ? [{ name: "貯蓄", type: "cash", amount: s.savings, rate: s.returnRate ?? 2 }] : d.assets;
  // 旧形式(年間生活費 living)からの移行
  if (!Array.isArray(s.livingItems)) out.livingItems = typeof s.living === "number" ? [{ name: "生活費", monthly: Math.round(s.living / 12 * 10) / 10 }] : d.livingItems;
  // 資産の種類・積立の項目がない旧データを補う(利回りが低ければ預貯金、そうでなければ投資とみなす)
  out.assets = out.assets.map(a => ({ monthly: 0, until: 0, ...a, type: a.type || (a.rate < 1 ? "cash" : "invest") }));
  // 旧形式(ローン残高・残り年数を直接入力)は、そのまま「残高を直接入力」として引き継ぐ
  if (s.housing && !s.housing.ownMode) out.housing.ownMode = "balance";
  out.debts = (Array.isArray(s.debts) ? s.debts : []).map(d => ({ mode: "balance", ...d }));
  out.children = Array.isArray(s.children) ? s.children : [];
  out.policies = (Array.isArray(s.policies) ? s.policies : []).map(x => ({ premiumUntil: 0, inLiving: "", ...x }));
  out.incomeChanges = (Array.isArray(s.incomeChanges) ? s.incomeChanges : []).map(c => ({ kind: "", months: 12, ...c }));
  out.cars = Array.isArray(s.cars) ? s.cars : [];
  out.moves = Array.isArray(s.moves) ? s.moves : [];
  out.events = (Array.isArray(s.events) ? s.events : d.events).map(e => ({ repeat: "", until: 0, ...e }));
  out.living = out.livingItems.reduce((t, it) => t + it.monthly, 0) * 12; // 年間生活費は月額の合計から算出
  return out;
}

// ---- 受講生ごとのプラン保存(この端末のブラウザ内) ----
const STORE_KEY = "lifeplan.profiles.v1", LEGACY_KEY = "lifeplan.v2";
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// dirty: まだサーバーに送っていない変更がある / syncedMs: サーバーと最後にそろった時点の更新時刻
function newProfile(name, data) { return { id: uid(), name, memo: "", createdAt: Date.now(), updatedAt: Date.now(), data: data || merge(null), dirty: true, syncedMs: 0 }; }
// 名前・メモなどを変えたとき: 更新日時を進めて、同期の対象にする
function touchProfile(p) { p.updatedAt = Math.max(Date.now(), (p.syncedMs || 0) + 1); p.dirty = true; persist(); if (typeof scheduleSync === "function") scheduleSync(); }
function loadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && Array.isArray(s.profiles) && s.profiles.length) {
      if (!s.profiles.some(p => p.id === s.currentId)) s.currentId = s.profiles[0].id;
      s.deleted = Array.isArray(s.deleted) ? s.deleted : [];
      return s;
    }
  } catch (e) {}
  // 旧形式(プランが1つだけ)からの移行
  let legacy = null;
  try { legacy = JSON.parse(localStorage.getItem(LEGACY_KEY)); } catch (e) {}
  const p = newProfile((legacy && legacy.reportName) || "受講生 1", legacy ? merge(legacy) : null);
  return { currentId: p.id, profiles: [p], deleted: [], owner: null };
}
let store = loadStore();
const currentProfile = () => store.profiles.find(p => p.id === store.currentId);
let state = merge(currentProfile().data);
let lastSig = JSON.stringify(state), quietSave = true; // 開いただけでは「最終更新」を変えない
function persist() { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {} }
function save() {
  const p = currentProfile(), sig = JSON.stringify(state);
  let changed = false;
  if (sig !== lastSig) { if (!quietSave) { p.updatedAt = Math.max(Date.now(), (p.syncedMs || 0) + 1); p.dirty = true; changed = true; } lastSig = sig; }
  p.data = state;
  persist();
  if (changed && typeof scheduleSync === "function") scheduleSync();
}

// data-k="spouse.income" のようなパスで state を読み書きする
const inputs = [...document.querySelectorAll("[data-k]")];
function getPath(k) { return k.split(".").reduce((o, key) => o[key], state); }
function setPath(k, v) { const ks = k.split("."), last = ks.pop(); ks.reduce((o, key) => o[key], state)[last] = v; }
// state → 画面の入力欄。質問画面と詳細設定で同じ項目を共有するため、入力中の欄以外をそろえる。
function writeInputs(skipActive = false) {
  for (const el of inputs) {
    if (skipActive && el === document.activeElement) continue;
    const v = getPath(el.dataset.k);
    if (el.type === "checkbox") el.checked = !!v;
    else el.value = v === 0 && el.placeholder ? "" : v; // 空欄に意味がある欄(0=未設定)は空欄に戻す
  }
}
function readInput(el) {
  if (el.type === "checkbox") setPath(el.dataset.k, el.checked);
  else if (el.type === "number") { const v = parseFloat(el.value); setPath(el.dataset.k, Number.isFinite(v) ? v : 0); }
  else setPath(el.dataset.k, el.value);
}

// 編集できる一覧。入力中のフォーカスを保つため、追加・削除・並べ替えのときだけ作り直す。
function renderEditable(box, items, fields, onResort) {
  box.innerHTML = "";
  items.forEach((item, i) => {
    const card = document.createElement("div"); card.className = "item-card";
    const head = document.createElement("div"); head.className = "item-head";
    const grid = document.createElement("div"); grid.className = "item-grid";
    fields.forEach((f, fi) => {
      if (f.show && !f.show(item)) return; // 条件に合わない項目は表示しない
      let el;
      if (f.type === "select") {
        el = document.createElement("select");
        f.options.forEach(([v, l]) => { const o = document.createElement("option"); o.value = v; o.textContent = l; el.append(o); });
        el.value = item[f.key];
      } else {
        el = document.createElement("input");
        el.type = f.type === "text" ? "text" : "number";
        if (f.step) el.step = f.step;
        if (f.min !== undefined) el.min = f.min;
        if (f.placeholder) el.placeholder = f.placeholder;
        if (f.type === "number" && !f.signed) el.inputMode = /\./.test(f.step || "") ? "decimal" : "numeric";
        el.value = f.blank && !item[f.key] ? "" : item[f.key];
      }
      el.setAttribute("aria-label", f.label || "名称");
      el.addEventListener("input", () => {
        item[f.key] = f.type === "number" ? (parseFloat(el.value) || 0) : el.value;
        update();
      });
      if (f.resort) el.addEventListener("change", () => {
        // 並び順が変わらないときは作り直さない(次の欄をタップした直後に、入力欄が消えてしまうのを防ぐ)。選択肢の切り替えは、表示項目が変わるので作り直す
        if (f.type !== "select" && items.every((it, i) => i === 0 || items[i - 1][f.key] <= it[f.key])) return;
        onResort();
      });
      if (fi === 0) { el.placeholder = "名称"; head.append(el); return; }
      const lab = document.createElement("label"); if (f.full) lab.className = "full"; lab.append(f.label, el); grid.append(lab);
    });
    const del = document.createElement("button"); del.type = "button"; del.textContent = "削除"; del.className = "del";
    del.onclick = () => { items.splice(i, 1); refresh(); };
    head.append(del); card.append(head, grid); box.append(card);
  });
}
const ASSET_FIELDS = [
  { key: "name", type: "text" },
  { key: "type", type: "select", label: "種類", options: [["cash", "預貯金"], ["invest", "投資"]] },
  { key: "amount", type: "number", label: "現在の金額(万円)", step: "10", min: 0 },
  { key: "rate", type: "number", label: "想定利回り(%/年)", step: "0.1" },
  { key: "monthly", type: "number", label: "毎月の積立(万円)", step: "0.5", min: 0 },
  { key: "until", type: "number", label: "積立を続ける年齢", placeholder: "空欄=退職まで", blank: true, min: 0, full: true },
];
const DEBT_FIELDS = [
  { key: "name", type: "text" },
  { key: "mode", type: "select", label: "入力方法", full: true, resort: true, options: [["auto", "借入時の条件から自動計算"], ["balance", "いまの残高を直接入力"]] },
  { key: "borrow", type: "number", label: "借入額(万円)", step: "10", min: 0, show: d => d.mode === "auto" },
  { key: "borrowYear", type: "number", label: "借入した年(西暦)", min: 1980, show: d => d.mode === "auto" },
  { key: "term", type: "number", label: "返済期間(総年数)", min: 1, show: d => d.mode === "auto" },
  { key: "rate", type: "number", label: "金利(%/年)", step: "0.1" },
  { key: "balance", type: "number", label: "いまの残高(万円)", step: "10", min: 0, show: d => d.mode !== "auto" },
  { key: "years", type: "number", label: "残り年数", min: 0, show: d => d.mode !== "auto" },
];
const CHILD_FIELDS = [
  { key: "name", type: "text" },
  { key: "age", type: "number", label: "年齢(生まれる前は負の数)", signed: true },
  { key: "course", type: "select", label: "進路", full: true, options: Object.entries(LifePlan.EDU_COURSES).map(([k, v]) => [k, v.label]) },
  { key: "aloneFrom", type: "number", label: "一人暮らしを始める年齢", placeholder: "空欄=しない", blank: true, min: 0 },
  { key: "aloneUntil", type: "number", label: "終わる年齢", placeholder: "空欄=21歳まで", blank: true, min: 0 },
  { key: "aloneMonthly", type: "number", label: "仕送り・家賃など(月額・万円)", placeholder: "例: 8", blank: true, step: "0.5", min: 0 },
  { key: "aloneInit", type: "number", label: "始めるときの費用(敷金・家具家電など)", placeholder: "例: 30", blank: true, step: "5", min: 0 },
];
const CAR_FIELDS = [
  { key: "name", type: "text" },
  { key: "age", type: "number", label: "最初に買う年齢", min: 0 },
  { key: "price", type: "number", label: "車の価格(いまの価格・万円)", step: "10", min: 0 },
  { key: "trade", type: "number", label: "下取り・売却額(万円)", step: "10", min: 0, show: c => c.trade > 0 }, // 以前に入力した人だけ表示
  { key: "useLoan", type: "select", label: "支払い方法", resort: true, options: [["cash", "一括(現金)"], ["loan", "ローン"]] },
  { key: "down", type: "number", label: "頭金(万円)", step: "10", min: 0, show: c => c.useLoan === "loan" },
  { key: "loanYears", type: "number", label: "ローンの返済年数", min: 1, show: c => c.useLoan === "loan" },
  { key: "rate", type: "number", label: "ローンの金利(%/年)", step: "0.1", show: c => c.useLoan === "loan" },
  { key: "cycle", type: "number", label: "買い替えの周期(年・0=1回だけ)", min: 0 },
  { key: "until", type: "number", label: "乗るのをやめる年齢", min: 0, show: c => c.until > 0 },
  { key: "upkeep", type: "number", label: "維持費(年額・車検/税/保険など)", step: "5", min: 0, full: true, show: c => c.upkeep > 0 },
];
const POLICY_FIELDS = [
  { key: "name", type: "text" },
  { key: "who", type: "select", label: "被保険者", full: true, options: [["me", "本人"], ["spouse", "配偶者"]] },
  { key: "death", type: "number", label: "死亡保険金(一時金・万円)", step: "100", min: 0 },
  { key: "incomeProtect", type: "number", label: "収入保障保険(月額・万円)", step: "1", min: 0 },
  { key: "incomeUntil", type: "number", label: "収入保障の満了年齢", min: 0 },
  { key: "disabilityBenefit", type: "number", label: "就業不能保険(月額・万円)", step: "1", min: 0 },
  { key: "premium", type: "number", label: "保険料(月額・万円)", step: "0.1", min: 0 },
  { key: "premiumUntil", type: "number", label: "保険料を払い終える年齢", placeholder: "空欄=収入保障の満了/退職まで", blank: true, min: 0 },
  { key: "inLiving", type: "select", label: "この保険料は、生活費の項目に含めていますか?", full: true, options: [["", "含めていない(支出に足す)"], ["1", "含めている(足さない)"]] },
];
const INCOME_FIELDS = [
  { key: "name", type: "text" },
  { key: "who", type: "select", label: "対象", options: [["me", "本人"], ["spouse", "配偶者"]] },
  { key: "kind", type: "select", label: "種類", full: true, resort: true, options: [["", "年収の変化(手取りを直接入力)"], ["leave", "育児休業(給付金を自動で計算)"]] },
  { key: "from", type: "number", label: "開始年齢", min: 0, resort: true },
  { key: "months", type: "number", label: "育休の期間(月数)", min: 1, max: 36, show: c => c.kind === "leave" },
  { key: "to", type: "number", label: "終了年齢(空欄=退職まで)", placeholder: "空欄", blank: true, min: 0, show: c => c.kind !== "leave" },
  { key: "income", type: "number", label: "変化後の年間手取り(万円)", step: "10", min: 0, show: c => c.kind !== "leave" },
  { key: "raise", type: "number", label: "その後の昇給率(%/年)", step: "0.1", signed: true, show: c => c.kind !== "leave" },
];
const HLC_OPTIONS = [["", "使わない"], ["cert", "新築・認定住宅(長期優良・低炭素)"], ["zeh", "新築・ZEH水準"], ["eco", "新築・省エネ基準適合"], ["used", "中古(10年)"]];
const MOVE_FIELDS = [
  { key: "name", type: "text" },
  { key: "age", type: "number", label: "住み替える年齢", min: 0, resort: true },
  { key: "type", type: "select", label: "新しい住まい", resort: true, options: [["buy", "購入する(買い替え)"], ["rent", "賃貸に引っ越す"]] },
  { key: "rent", type: "number", label: "新居の家賃(年額)", step: "10", min: 0, show: m => m.type === "rent" },
  { key: "loanKind", type: "select", label: "ローン", resort: true, show: m => m.type === "buy" && state.spouse.enabled, options: [["single", "単独のローン"], ["pair", "ペアローン"]] },
  { key: "pairRatio", type: "number", label: "1本目の借入割合(%)", step: "5", min: 0, show: m => m.type === "buy" && m.loanKind === "pair" && state.spouse.enabled },
  { key: "price", type: "number", label: "物件価格", show: m => m.type === "buy", step: "100", min: 0 },
  { key: "down", type: "number", label: "頭金", show: m => m.type === "buy", step: "50", min: 0 },
  { key: "closing", type: "number", label: "諸費用", show: m => m.type === "buy", step: "10", min: 0 },
  { key: "rate", type: "number", label: "ローン金利(%/年)", step: "0.1", show: m => m.type === "buy" },
  { key: "years", type: "number", label: "返済年数", min: 1, show: m => m.type === "buy" },
  { key: "upkeep", type: "number", label: "管理・修繕・税(年額)", step: "5", min: 0, show: m => m.type === "buy" },
  { key: "hlc", type: "select", label: "住宅ローン控除", show: m => m.type === "buy", options: HLC_OPTIONS },
  { key: "hlcKid", type: "select", label: "子育て・若者夫婦世帯(控除の限度額が上がる)", show: m => m.type === "buy" && m.hlc, options: [["", "いいえ"], ["1", "はい"]] },
  { key: "parking", type: "number", label: "新居の駐車場代(月額)", step: "0.5", min: 0, full: true },
  { key: "salePrice", type: "number", label: "旧居の売却価格(いま持ち家の場合)", step: "100", min: 0, full: true },
  { key: "sellCost", type: "number", label: "売却にかかる費用(仲介手数料など)", step: "10", min: 0, full: true },
];
const EVENT_FIELDS = [
  { key: "name", type: "text" },
  { key: "age", type: "number", label: "年齢", min: 0, resort: true },
  { key: "amount", type: "number", label: "金額(万円・収入は負の数)", signed: true },
  { key: "repeat", type: "select", label: "回数", resort: true, options: [["", "1回だけ"], ["yearly", "毎年(旅行・帰省など)"]] },
  { key: "until", type: "number", label: "終わる年齢(空欄=退職まで)", placeholder: "空欄", blank: true, min: 0, show: e => e.repeat === "yearly" },
];
function refresh() { renderLiving(); renderLists(); update(); }

// 生活費の項目行。入力中のフォーカスを保つため、追加・削除時だけ作り直す。
function renderLiving() {
  const box = $("livingRows");
  box.innerHTML = "";
  state.livingItems.forEach((it, i) => {
    const row = document.createElement("div"); row.className = "living-row";
    const name = document.createElement("input"); name.value = it.name; name.placeholder = "項目名";
    name.oninput = () => { it.name = name.value; save(); };
    const amt = document.createElement("input"); amt.type = "number"; amt.inputMode = "decimal"; amt.step = "0.1"; amt.min = "0";
    amt.value = it.monthly; amt.setAttribute("aria-label", it.name + "の月額(万円)");
    amt.oninput = () => { it.monthly = parseFloat(amt.value) || 0; update(); };
    const del = document.createElement("button"); del.type = "button"; del.textContent = "削除";
    del.onclick = () => { state.livingItems.splice(i, 1); refresh(); };
    row.append(name, amt, del); box.append(row);
  });
}

function renderLists() {
  state.events.sort((x, y) => x.age - y.age);
  renderEditable($("carList"), state.cars, CAR_FIELDS, renderLists);
  renderEditable($("policyList"), state.policies, POLICY_FIELDS);
  state.incomeChanges.sort((x, y) => x.from - y.from);
  renderEditable($("incomeList"), state.incomeChanges, INCOME_FIELDS, renderLists);
  state.moves.sort((x, y) => x.age - y.age);
  renderEditable($("moveList"), state.moves, MOVE_FIELDS, renderLists);
  renderEditable($("eventList"), state.events, EVENT_FIELDS, renderLists);
  renderEditable($("assetList"), state.assets, ASSET_FIELDS);
  renderEditable($("debtList"), state.debts, DEBT_FIELDS, renderLists);
  renderEditable($("childList"), state.children, CHILD_FIELDS);
}

function renderCards(r) {
  const card = (label, val, cls = "") => `<div class="card"><small>${label}</small><strong class="${cls}">${val}</strong></div>`;
  $("cards").innerHTML =
    card("退職時の資産", r.retireBalance === null ? "-" : fmt(r.retireBalance) + "万円", r.retireBalance < 0 ? "bad" : "") +
    card("最終資産", fmt(r.finalBalance) + "万円", r.finalBalance < 0 ? "bad" : "good") +
    card("資産枯渇年齢", r.depletedAge === null ? "尽きない" : r.depletedAge + "歳", r.depletedAge === null ? "good" : "bad");
}

function renderChart(rows) {
  const W = 700, H = 320, m = { l: 56, r: 14, t: 18, b: 30 };
  let max = Math.max(0, ...rows.map(r => r.balance)), min = Math.min(0, ...rows.map(r => r.balance));
  if (max === min) max = min + 1;
  const x = i => m.l + (W - m.l - m.r) * (rows.length > 1 ? i / (rows.length - 1) : 0);
  const y = v => m.t + (H - m.t - m.b) * (1 - (v - min) / (max - min));
  const pts = rows.map((r, i) => `${x(i).toFixed(1)},${y(r.balance).toFixed(1)}`);
  const line = "M" + pts.join("L");
  const hasInvest = rows.some(r => r.investBal > 1);
  const investLine = hasInvest ? "M" + rows.map((r, i) => `${x(i).toFixed(1)},${y(Math.max(r.investBal, 0)).toFixed(1)}`).join("L") : "";
  const area = `${line}L${x(rows.length - 1).toFixed(1)},${y(0).toFixed(1)}L${x(0).toFixed(1)},${y(0).toFixed(1)}Z`;
  let g = "";
  for (let k = 0; k <= 4; k++) {
    const v = min + (max - min) * k / 4;
    g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/>` +
         `<text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" class="axis">${fmt(v)}</text>`;
  }
  const step = Math.max(1, Math.ceil(rows.length / 7));
  rows.forEach((r, i) => { if (i % step === 0) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="axis">${r.age}歳</text>`; });
  const marks = rows.map((r, i) => r.eventNames ?
    `<circle cx="${x(i)}" cy="${y(r.balance)}" r="5" class="mark"><title>${r.age}歳 ${esc(r.eventNames)}</title></circle>` : "").join("");
  $("chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="areaG" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" style="stop-color:var(--accent);stop-opacity:.28"/><stop offset="1" style="stop-color:var(--accent);stop-opacity:0"/></linearGradient></defs>
    ${g}<line x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}" class="zero-line"/>
    <path d="${area}" fill="url(#areaG)"/>${hasInvest ? `<path d="${investLine}" class="series2"/>` : ""}<path d="${line}" class="series"/>${marks}
    <text x="${m.l}" y="10" class="axis">資産残高(万円)${hasInvest ? "  ―合計  ┄うち投資" : ""}</text></svg>`;
}

function renderVerdict(r) {
  const el = $("verdict");
  if (r.depletedAge === null) {
    el.className = "verdict ok";
    el.innerHTML = `<div class="verdict-icon">🎉</div><div><strong>${state.endAge}歳まで、資産は尽きない見込みです</strong><span>退職時の資産は約${fmt(r.retireBalance ?? r.finalBalance)}万円。条件を変えると、結果がすぐに変わります。</span></div>`;
  } else {
    el.className = "verdict ng";
    el.innerHTML = `<div class="verdict-icon">⚠️</div><div><strong>${r.depletedAge}歳ごろに、資産が尽きる見込みです</strong><span>生活費や住居費の見直し、働く期間を延ばす、運用を増やす、などで変わります。条件を変えて試してみましょう。</span></div>`;
  }
}

const COLS = [
  ["年齢", r => r.age], ["配偶者年齢", r => r.spouseAge ?? ""],
  ["本人給与", r => r.salary], ["配偶者給与", r => r.spouseSalary], ["年金(手取り)", r => r.pension], ["遺族・障害年金", r => r.benefit, true], ["保険の給付", r => r.insIncome, true], ["児童手当", r => r.allowance, true], ["住宅ローン控除", r => r.hlc, true],
  ["退職金", r => r.severance], ["収入合計", r => r.incomeTotal],
  ["生活費", r => r.living], ["住居費", r => r.housing], ["子ども費用", r => r.child], ["ローン返済", r => r.debt],
  ["イベント等", r => r.eventCost], ["車の費用", r => r.car, true], ["保険料", r => r.insurance, true], ["支出合計", r => r.outgoTotal],
  ["年間収支(現金)", r => r.net], ["運用益(含み益)", r => r.invest], ["資産の増減", r => r.assetChange], ["積立額", r => r.contrib], ["資産残高", r => r.balance], ["預貯金残高", r => r.cashBal], ["投資残高", r => r.investBal], ["イベント名", r => r.eventNames],
];
const num = v => typeof v === "number" ? Math.round(v) : v;

const activeCols = rows => COLS.filter(c => !c[2] || rows.some(r => c[1](r) > 0.5)); // 万が一のときの列は、値があるときだけ出す
function renderTable(rows) {
  const cols = activeCols(rows);
  $("table").innerHTML =
    "<tr>" + cols.map(c => `<th>${c[0]}</th>`).join("") + "</tr>" +
    rows.map(r => "<tr>" + cols.map(([name, f]) => {
      const v = f(r), cls = (name === "資産残高" || name === "年間収支(現金)" || name === "資産の増減") && v < 0 ? ' class="bad"' : "";
      return `<td${cls}>${typeof v === "number" ? fmt(v) : esc(v)}</td>`;
    }).join("") + "</tr>").join("");
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function toCsv(rows) {
  const q = v => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cols = activeCols(rows), lines = [cols.map(c => c[0]).join(",")].concat(rows.map(r => cols.map(c => q(num(c[1](r)))).join(",")));
  return "﻿" + lines.join("\r\n") + "\r\n"; // BOM付きでExcelでも文字化けしない
}

// ---- 万が一のとき ----
const whoName = w => (w === "me" ? "本人" : "配偶者");
// 万が一が起きる年齢(本人・配偶者それぞれ。未設定または現在より若い場合は、現在の年齢)
function riskAgeOf(who) {
  const cur = who === "me" ? state.age : state.spouse.age, a = who === "me" ? state.riskView.age : state.riskView.ageSp;
  return a > cur ? a : cur;
}
function riskCaseAt(who, type, age) { return LifePlan.riskSummary(state, { type, who, age: age > 0 ? age : riskAgeOf(who) }); }
function lineChart(rows, series, w = 700, h = 240) {
  const m = { l: 56, r: 14, t: 16, b: 28 };
  const all = series.flatMap(sr => sr.vals);
  let max = Math.max(0, ...all), min = Math.min(0, ...all); if (max === min) max = min + 1;
  const x = i => m.l + (w - m.l - m.r) * (rows.length > 1 ? i / (rows.length - 1) : 0);
  const y = v => m.t + (h - m.t - m.b) * (1 - (v - min) / (max - min));
  let g = "";
  for (let k = 0; k <= 4; k++) { const v = min + (max - min) * k / 4; g += `<line x1="${m.l}" x2="${w - m.r}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" class="axis">${fmt(v)}</text>`; }
  const step = Math.max(1, Math.ceil(rows.length / 7));
  rows.forEach((r, i) => { if (i % step === 0) g += `<text x="${x(i)}" y="${h - 8}" text-anchor="middle" class="axis">${r.age}歳</text>`; });
  const paths = series.map(sr => `<path d="M${sr.vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("L")}" class="${sr.cls}"/>`).join("");
  return `<svg viewBox="0 0 ${w} ${h}">${g}<line x1="${m.l}" x2="${w - m.r}" y1="${y(0)}" y2="${y(0)}" class="zero-line"/>${paths}</svg>`;
}
function renderRisk() {
  const box = $("riskBox");
  if (!box.open) return; // 開いているときだけ計算する(入力のたびに何十回も試算するため)
  const rv = state.riskView, out = $("riskOut");
  const personAge = rv.who === "me" ? state.age : state.spouse.age;
  const rvAge = rv.who === "me" ? rv.age : rv.ageSp, age = rvAge > 0 ? rvAge : personAge;
  const card = (label, val, cls = "", sub = "") => `<div class="card"><small>${label}</small><strong class="${cls}">${val}</strong>${sub ? `<small>${sub}</small>` : ""}</div>`;
  let html = "";
  if ((rv.who === "spouse" || rv.type === "death") && !state.spouse.enabled) {
    out.innerHTML = `<p class="hint">配偶者を含める設定にすると、この場合を確認できます(「💑 配偶者」で「配偶者を含める」にチェックしてください)。</p>`; return;
  }
  if (age < personAge) { out.innerHTML = `<p class="hint">発生時の年齢は、現在の年齢(${personAge}歳)以上にしてください。</p>`; return; }
  const rs = LifePlan.riskSummary(state, { type: rv.type, who: rv.who, age });
  if (!rs.valid) { out.innerHTML = `<p class="hint">この条件では、万が一の試算ができません(発生時の年齢と、退職年齢・シミュレーション終了年齢を確認してください)。</p>`; return; }
  const info = rs.info, scn = rs.scn, base = rs.base;
  const okAll = scn.depletedAge === null;
  const label = `${whoName(rv.who)}が${age}歳で${rv.type === "death" ? "亡くなった" : "長期の就業不能になった"}場合`;
  html += okAll
    ? `<div class="verdict ok"><div class="verdict-icon">🛡️</div><div><strong>現在の保障で、最後まで家計は成り立つ見込みです</strong><span>${label}。${state.endAge}歳時点の資産は約${fmt(scn.finalBalance)}万円(通常は約${fmt(base.finalBalance)}万円)。</span></div></div>`
    : `<div class="verdict ng"><div class="verdict-icon">⚠️</div><div><strong>保障があと約${fmt(rs.shortfall)}万円、足りない見込みです</strong><span>${label}、${scn.depletedAge}歳ごろに資産が尽きます。万が一の発生時に、追加で約${fmt(rs.shortfall)}万円あれば、最後まで足ります。</span></div></div>`;
  if (rv.type === "death") {
    html += `<div class="cards risk-cards">` +
      card("死亡保険金(一時金)", fmt(info.lump) + "万円", "", `葬儀費用 ${fmt(info.funeral)}万円は支出`) +
      card("遺族年金(年額・目安)", fmt(info.survivorBasic + info.survivorKosei) + "万円", "", `基礎${fmt(info.survivorBasic)}(子が18歳になるまで)+厚生${fmt(info.survivorKosei)}` + (info.widowAmount ? `。ほかに中高齢寡婦加算 年${fmt(info.widowAmount)}(40〜64歳で子がいない間)` : "")) +
      card("収入保障保険(年額)", fmt(info.incomeProtect) + "万円", "", "満了年齢まで") +
      card("団信で消えるローン", fmt(info.loanCleared) + "万円") +
      card("追加で必要な保障額", okAll ? "不足なし" : fmt(rs.shortfall) + "万円", okAll ? "good" : "bad") +
      card("資産が尽きる年齢", okAll ? "尽きない" : scn.depletedAge + "歳", okAll ? "good" : "bad", `通常: ${base.depletedAge === null ? "尽きない" : base.depletedAge + "歳"}`) + `</div>`;
  } else {
    const rowEvt = scn.rows.find(r => r.age === info.evtMyAge), rowBase = base.rows.find(r => r.age === info.evtMyAge);
    const loss = (rowBase.salary + rowBase.spouseSalary) - (rowEvt.salary + rowEvt.spouseSalary);
    html += `<div class="cards risk-cards">` +
      card("収入の減少(年額)", "-" + fmt(loss) + "万円", "bad", "世帯の給与の減り方") +
      card("障害年金(年額・目安)", fmt(info.disabilityPension) + "万円", "", state.protection.disabilityPension ? "2級の目安" : "見積もりに含めない設定") +
      card("就業不能保険(年額)", fmt(info.benefit) + "万円") +
      card("追加の医療費(年額)", "-" + fmt(info.medical) + "万円", "bad") +
      card("追加で必要な保障額", okAll ? "不足なし" : fmt(rs.shortfall) + "万円", okAll ? "good" : "bad") +
      card("資産が尽きる年齢", okAll ? "尽きない" : scn.depletedAge + "歳", okAll ? "good" : "bad", `通常: ${base.depletedAge === null ? "尽きない" : base.depletedAge + "歳"}`) + `</div>`;
  }
  const rows = scn.rows;
  html += `<div class="risk-chart">${lineChart(rows, [{ vals: base.rows.map(r => r.balance), cls: "series" }, { vals: scn.rows.map(r => r.balance), cls: "series-risk" }])}
    <div class="legend"><span><i class="lg-main"></i>通常の場合</span><span><i class="lg-risk"></i>${label}</span></div></div>`;
  // 4つのケースの一覧(いま起きた場合)
  const cases = [["me", "death"], ["spouse", "death"], ["me", "disability"], ["spouse", "disability"]].map(([w, t]) => ({ w, t, r: riskCaseAt(w, t, 0) }));
  html += `<h3 class="sub">設定した年齢で起きた場合の、4つのケース</h3><div class="table-wrap"><table class="plain"><tr><th>ケース</th><th>追加で必要な保障額</th><th>資産が尽きる年齢</th></tr>` +
    cases.map(c => c.r.valid ? `<tr><td>${whoName(c.w)}が${c.t === "death" ? "死亡" : "就業不能"}</td><td class="${c.r.shortfall ? "bad" : "good"}">${c.r.shortfall ? fmt(c.r.shortfall) + "万円" : "不足なし"}</td><td>${c.r.scn.depletedAge === null ? "尽きない" : c.r.scn.depletedAge + "歳"}</td></tr>`
      : `<tr><td>${whoName(c.w)}が${c.t === "death" ? "死亡" : "就業不能"}</td><td colspan="2" class="hint">配偶者を含めると確認できます</td></tr>`).join("") + `</table></div>`;
  html += `<details class="inner"><summary>年ごとの収支(この場合)</summary><div class="table-wrap"><table class="plain"><tr><th>年齢</th><th>給与</th><th>年金(手取り)</th><th>遺族・障害年金</th><th>保険の給付</th><th>支出合計</th><th>年間収支</th><th>資産(通常)</th><th>資産(この場合)</th></tr>` +
    rows.filter(r => r.age >= info.evtMyAge - 1).map((r, i) => { const b = base.rows.find(x => x.age === r.age); return `<tr><td>${r.age}</td><td>${fmt(r.salary + r.spouseSalary)}</td><td>${fmt(r.pension)}</td><td>${fmt(r.benefit)}</td><td>${fmt(r.insIncome)}</td><td>${fmt(r.outgoTotal)}</td><td class="${r.net < 0 ? "bad" : ""}">${fmt(r.net)}</td><td>${fmt(b.balance)}</td><td class="${r.balance < 0 ? "bad" : ""}">${fmt(r.balance)}</td></tr>`; }).join("") + `</table></div></details>`;
  html += `<p class="hint">遺族年金・障害年金は、制度にもとづく目安です(配偶者の加給年金、年収による制限、再婚などは含みません。中高齢寡婦加算は、性別を設定した場合だけ含みます)。保険金・年金は、税金がかからない前提で入れています。実際の金額は、年金事務所や加入中の保険会社で確認してください。</p>`;
  out.innerHTML = html;
}

// ---- 表示するケース(通常 / 万が一)。画面上の結果(カード・グラフ・表)だけが切り替わり、PDFは常に通常のプラン ----
let viewMode = "normal";
function viewScenario() {
  if (viewMode !== "risk") return null;
  const rv = state.riskView;
  if ((rv.who === "spouse" || rv.type === "death") && !state.spouse.enabled) return null;
  const pAge = rv.who === "me" ? state.age : state.spouse.age, rvAge = rv.who === "me" ? rv.age : rv.ageSp, age = rvAge > 0 ? rvAge : pAge;
  return age < pAge ? null : { type: rv.type, who: rv.who, age };
}
function renderView() {
  const rv = state.riskView, sc = viewScenario(), active = !!(sc && result.scenarioInfo);
  $("riskAgeMe").style.display = rv.who === "me" ? "" : "none"; $("riskAgeSp").style.display = rv.who === "spouse" ? "" : "none"; // 年齢は、本人と配偶者で別々に持つ
  document.querySelectorAll("#viewSeg button").forEach(b => {
    const v = b.dataset.view;
    b.classList.toggle("on", v === "normal" ? !active : active && rv.type === "death" && ((v === "death-me" && rv.who === "me") || (v === "death-spouse" && rv.who === "spouse")));
    b.disabled = v !== "normal" && !state.spouse.enabled;
    b.title = b.disabled ? "配偶者を含める設定にすると切り替えられます" : "";
  });
  $("riskBox").hidden = viewMode !== "risk"; // 通常のときは、万が一の情報を出さない
  const bn = $("scenarioBanner");
  if (viewMode !== "risk") { bn.hidden = true; return; }
  bn.hidden = false;
  if (!active) bn.innerHTML = `<span>この条件では、万が一の結果を表示できません(配偶者の設定や発生年齢を確認してください)。</span><button type="button" id="scnBack">通常に戻す</button>`;
  else { const i = result.scenarioInfo, ev = rv.type === "death" ? "亡くなった" : "長期の就業不能になった";
    bn.innerHTML = `<span>🛡️ <b>${whoName(rv.who)}が${sc.age}歳で${ev}場合</b>を表示中。下のカード・グラフ・表がこの場合になっています。<small>※ PDFレポートは、通常のプランで出力されます。</small></span><button type="button" id="scnBack">通常に戻す</button>`; }
  $("scnBack").onclick = () => { viewMode = "normal"; update(); };
}
let result, baseResult;
function update() {
  if (state.endAge < state.age) state.endAge = state.age;
  state.living = state.livingItems.reduce((t, it) => t + it.monthly, 0) * 12; // 年間生活費は月額の合計から算出
  $("livingTotal").textContent = `月額合計 ${(state.living / 12).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円 / 年額 ${fmt(state.living)}万円`;
  baseResult = LifePlan.simulate(state);                       // 通常のプラン(PDF・質問画面の見込みなどに使う)
  const vs = viewScenario(), scnRes = vs ? LifePlan.simulate({ ...state, scenario: vs }) : null;
  result = scnRes && scnRes.scenarioInfo ? scnRes : baseResult; // 画面の結果(切り替えたケース)
  renderView();
  renderRisk(); renderVerdict(result); renderCards(result); renderChart(result.rows); renderTable(result.rows);
  const cashSum = state.assets.filter(x => x.type !== "invest").reduce((t, x) => t + x.amount, 0);
  $("assetInfo").textContent = `資産合計 ${fmt(result.assetTotal)}万円(預貯金 ${fmt(cashSum)}万円 / 投資 ${fmt(result.assetTotal - cashSum)}万円)` +
    (result.monthlyContrib ? ` / 毎月の積立 ${result.monthlyContrib.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円` : "") +
    (result.debtTotal ? ` / ローン残高合計 ${fmt(result.debtTotal)}万円(純資産 ${fmt(result.assetTotal - result.debtTotal)}万円)` : "");
  if (result.monthlyContrib > 0) {
    // 積立の効果は、いま表示しているケース(通常 / 万が一)の中で比べる
    const base = LifePlan.simulate({ ...state, assets: state.assets.map(x => ({ ...x, monthly: 0 })), ...(result.scenarioInfo && vs ? { scenario: vs } : {}) });
    const diff = result.finalBalance - base.finalBalance;
    $("effect").innerHTML = `📈 毎月${result.monthlyContrib.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円の積立で、積立をしない場合より<b>最終資産が約${fmt(Math.abs(diff))}万円${diff >= 0 ? "多く" : "少なく"}</b>なる見込みです。`;
  } else {
    $("effect").textContent = "💡 毎月の積立を設定すると、資産形成の効果を確認できます(「現在の資産・負債」から設定)。";
  }
  for (const [key, person, est] of [["Me", state, result.myPension], ["Sp", state.spouse, result.spousePension]]) {
    const auto = person.pensionMode !== "manual";
    $("auto" + key).style.display = auto ? "" : "none"; // 働き方の選択は、常に表示する(会社員以外を選んでも戻せるように)
    $("auto" + key).querySelectorAll(".emp-only").forEach(el => { el.style.display = person.job === "employee" ? "" : "none"; });
    $("manual" + key).style.display = auto ? "none" : "";
    $("pensionInfo" + key).textContent = auto
      ? `見積額: 年${est.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円(月${(est / 12).toFixed(1)}万円)。` +
        (person.job === "employee"
        ? (person.kouseiEnd > 0 && person.kouseiEnd < 65 ? `厚生年金は${person.startAge}〜${person.kouseiEnd}歳の分のみ。以降は国民年金です。` : "")
        : "働き方が会社員・公務員以外のため、国民年金(基礎年金)のみの見積もりです。")
      : "";
  }
  $("pnRateLabel").style.display = state.pensionNetMode === "rate" ? "" : "none";
  {
    const line = (label, gross, net) => `${label} 額面${gross.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円 → 手取り約${net.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円/年`;
    $("pensionNetInfo").textContent = state.pensionNetMode === "none" ? "年金は額面のまま収入に入れています。"
      : "年金の手取り見込み: " + [line("本人", result.myPension, result.myPensionNet), ...(state.spouse.enabled ? [line("配偶者", result.spousePension, result.spousePensionNet)] : [])].join(" / ");
  }
  const ht = state.housing.type;
  $("buyFields").style.display = ht === "buy" ? "" : "none";
  $("hlcKidLabel").style.display = state.housing.hlc ? "" : "none";
  $("ownFields").style.display = ht === "own" ? "" : "none";
  $("rentLabel").style.display = ht === "own" ? "none" : "";
  const h = state.housing;
  const balMode = h.ownMode === "balance", pairOn = !!h.ownPair && state.spouse.enabled;
  $("ownAuto").style.display = balMode ? "none" : "";
  $("ownHlc").style.display = balMode ? "none" : "";
  $("ownHlcHint").style.display = balMode ? "" : "none";
  $("ownHlcEraLabel").style.display = h.ownHlc ? "" : "none";
  $("ownHlcKidLabel").style.display = h.ownHlc && !h.ownHlcEra ? "" : "none";
  $("ownBal").style.display = balMode ? "" : "none";
  $("ownPairCheck").style.display = state.spouse.enabled ? "" : "none";
  $("ownPair2").style.display = pairOn ? "" : "none";
  $("ownAuto2").style.display = balMode ? "none" : "";
  $("ownBal2").style.display = balMode ? "" : "none";
  $("ownHolder2").textContent = whoName(state.protection.loanHolder === "spouse" ? "me" : "spouse");
  const anyPair = pairOn || (h.type === "buy" && h.pair && state.spouse.enabled);
  $("protHolderLabel").style.display = anyPair ? "none" : "";
  $("protHolderPair").hidden = !anyPair;
  $("ownHolderLabel").style.display = state.spouse.enabled ? "" : "none";
  $("ownLoan1Title").textContent = pairOn ? `1本目のローン(債務者: ${whoName(state.protection.loanHolder === "spouse" ? "spouse" : "me")})` : "住宅ローン";
  // 将来購入のペアローンは、「将来購入する」を選んだときだけ表示(持ち家のときは、上の「ペアローン」を使う)
  $("buyPairCheck").style.display = h.type === "buy" && state.spouse.enabled ? "" : "none";
  $("buyPair").style.display = h.type === "buy" && h.pair && state.spouse.enabled ? "" : "none";
  let loanText = "";
  if (h.type === "buy") {
    const L = h.price - h.down, sh = h.pair && state.spouse.enabled ? (h.pairRatio ?? 50) / 100 : 1;
    loanText = `借入額 ${fmt(L)}万円 / 年間返済額 約${fmt(LifePlan.annualPayment(L, h.rate, h.years))}万円` + (sh < 1 ? `(ペアローン: ${whoName(state.protection.loanHolder)} ${fmt(L * sh)}万円 + ${whoName(state.protection.loanHolder === "me" ? "spouse" : "me")} ${fmt(L * (1 - sh))}万円)` : "");
  } else if (h.type === "own") {
    const y = new Date().getFullYear(), mode = balMode ? "balance" : "auto";
    const sts = [LifePlan.loanStatus({ mode, borrow: h.ownBorrow, borrowYear: h.ownBorrowYear, term: h.ownTerm, rate: h.ownRate, balance: h.ownLoan, years: h.ownYears }, y)];
    if (pairOn) sts.push(LifePlan.loanStatus({ mode, borrow: h.ownBorrow2, borrowYear: h.ownBorrowYear2, term: h.ownTerm2, rate: h.ownRate2, balance: h.ownLoan2, years: h.ownYears2 }, y));
    const live = sts.filter(st => st.payment > 0 && st.remaining > 0), bal = live.reduce((t, st) => t + st.balance, 0), pay = live.reduce((t, st) => t + st.payment, 0);
    const upk = fmt(h.ownMgmt * 12 + h.ownTax + h.ownRepair);
    loanText = live.length
      ? `${balMode ? "入力された残高" : "自動計算: いまのローン残高"}${pairOn ? "(2本の合計)" : ""} 約${fmt(bal)}万円 / 年間返済額 約${fmt(pay)}万円(${live.map((st, i) => `${pairOn ? (i === 0 ? "1本目 " : "2本目 ") : ""}あと${st.remaining}年`).join("、")}) / 返済後の年間住居費 約${upk}万円`
      : `ローンは完済済み(返済なし) / 年間住居費 約${upk}万円`;
  }
  $("loanInfo").textContent = loanText;
  $("carInfo").textContent = state.cars.length ? "いまの状況: " + state.cars.map(c => {
    const ages = []; const until = c.until > 0 ? c.until : state.endAge + 1; for (let b = c.age; b < until && b <= state.endAge; b = c.cycle > 0 ? b + c.cycle : Infinity) ages.push(b);
    const f = Math.pow(1 + state.inflation / 100, Math.max(0, c.age - state.age)), need = Math.max(0, (c.price - (c.trade || 0)) * f), pr = c.useLoan === "loan" ? Math.max(0, need - (c.down || 0) * f) : 0;
    return `${c.name || "車"}: ${ages.length ? ages.slice(0, 6).join("・") + (ages.length > 6 ? "…" : "") + "歳に購入" : "購入なし"}` +
      (c.useLoan === "loan" ? `(最初の購入: 借入 約${fmt(pr)}万円・年返済 約${fmt(LifePlan.annualPayment(pr, c.rate, c.loanYears))}万円×${c.loanYears}年)` : "(一括払い)");
  }).join(" / ") : "";
  $("debtInfo").textContent = state.debts.length
    ? "いまの状況: " + state.debts.map((d, i) => { const st = result.debtStates[i]; return st.remaining > 0 ? `${d.name || "ローン"} 残高 約${fmt(st.balance)}万円・年${fmt(st.payment)}万円・あと${st.remaining}年` : `${d.name || "ローン"} 完済済み`; }).join(" / ")
    : "";
  writeInputs(true);
  save();
  if (typeof afterUpdate === "function") afterUpdate();
}

inputs.forEach(el => el.addEventListener("input", () => { readInput(el); update(); }));
$("chCourse").innerHTML = Object.entries(LifePlan.EDU_COURSES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
$("childForm").addEventListener("submit", ev => {
  ev.preventDefault();
  state.children.push({ name: $("chName").value.trim(), age: parseInt($("chAge").value, 10), course: $("chCourse").value });
  ev.target.reset(); refresh();
});
$("addLiving").onclick = () => {
  state.livingItems.push({ name: "", monthly: 0 }); refresh();
  const names = $("livingRows").querySelectorAll("input:not([type])"); names[names.length - 1].focus();
};
$("riskBox").addEventListener("toggle", renderRisk);
$("showRiskMain").onclick = () => { viewMode = "risk"; update(); $("viewSeg").scrollIntoView({ behavior: "smooth", block: "center" }); };
$("viewSeg").addEventListener("click", ev => {
  const b = ev.target.closest("button[data-view]"); if (!b || b.disabled) return;
  const v = b.dataset.view;
  if (v === "normal") viewMode = "normal";
  else { viewMode = "risk"; state.riskView.type = "death"; state.riskView.who = v === "death-me" ? "me" : "spouse"; }
  update();
});
$("addCar").onclick = () => {
  state.cars.push({ name: "車", age: state.age + 5, price: 300, trade: 0, useLoan: "loan", down: 50, loanYears: 5, rate: 3.5, cycle: 10, until: 0, upkeep: 0 });
  refresh();
};
$("addPolicy").onclick = () => {
  state.policies.push({ name: "生命保険", who: "me", death: 3000, incomeProtect: 0, incomeUntil: 60, disabilityBenefit: 0, premium: 0, premiumUntil: 0, inLiving: "" });
  refresh();
};
$("addIncome").onclick = () => {
  state.incomeChanges.push({ name: "収入の変化", who: "me", from: state.age + 5, to: 0, income: Math.round(state.income * 0.8 / 10) * 10, raise: 0 });
  refresh();
};
$("addLeave").onclick = () => {
  const w = state.spouse.enabled ? "spouse" : "me";
  state.incomeChanges.push({ name: "育休", who: w, kind: "leave", from: (w === "me" ? state.age : state.spouse.age) + 1, months: 12, to: 0, income: 0, raise: 0 });
  refresh();
};
$("addMove").onclick = () => {
  state.moves.push({ name: "住み替え", age: state.age + 10, type: "buy", loanKind: "single", pairRatio: 50, rent: 120, parking: state.housing.parking || 0, price: 4000, down: 800, closing: 200, rate: 1.5, years: 30, upkeep: 30, salePrice: 3000, sellCost: 150 });
  refresh();
};
$("assetForm").addEventListener("submit", ev => {
  ev.preventDefault();
  state.assets.push({ name: $("asName").value.trim(), type: $("asType").value, amount: parseFloat($("asAmount").value), rate: parseFloat($("asRate").value), monthly: parseFloat($("asMonthly").value) || 0, until: 0 });
  ev.target.reset(); refresh();
});
$("debtForm").addEventListener("submit", ev => {
  ev.preventDefault();
  state.debts.push({ name: $("dbName").value.trim(), mode: "auto", borrow: parseFloat($("dbBorrow").value), borrowYear: parseInt($("dbYear").value, 10),
    rate: parseFloat($("dbRate").value), term: parseInt($("dbTerm").value, 10), balance: 0, years: 0 });
  ev.target.reset(); refresh();
});
$("eventForm").addEventListener("submit", ev => {
  ev.preventDefault();
  state.events.push({ name: $("evName").value.trim(), age: parseInt($("evAge").value, 10), amount: parseFloat($("evAmount").value), repeat: "", until: 0 });
  ev.target.reset(); refresh();
});
// アプリを最新版にする: 保存済みの古いファイルを消して読み込み直す(入力したプランのデータは消えません)
const verM = (document.querySelector('script[src*="app.js"]') || {}).src?.match(/v=(\d+)/);
$("appVer").textContent = verM ? "バージョン " + verM[1] : "";
$("updateApp").onclick = async () => {
  $("updateApp").disabled = true; $("updateApp").textContent = "更新中…";
  try {
    if ("serviceWorker" in navigator) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
  } catch (e) {}
  location.replace(location.pathname + "?r=" + Date.now());
};
$("reset").onclick = () => { if (confirm("このプランの入力内容を初期値に戻します。よろしいですか?")) { state = merge(null); writeInputs(); refresh(); } };
$("exportCsv").onclick = () => download("lifeplan-cashflow.csv", toCsv(result.rows), "text/csv;charset=utf-8");
$("pdfBtn").onclick = () => exportPdf();
$("exportJson").onclick = () => download("lifeplan-data.json", JSON.stringify(state, null, 2), "application/json");
$("importJson").onclick = () => $("importFile").click();
$("importFile").onchange = async ev => {
  const f = ev.target.files[0]; if (!f) return;
  try { state = merge(JSON.parse(await f.text())); writeInputs(); refresh(); }
  catch (e) { alert("読み込めませんでした。保存したJSONファイルを選んでください。"); }
  ev.target.value = "";
};

// 数字入力欄はスマホで数字キーパッドを出す。小数が要る欄(step が小数)は小数点付き。
// 負の数を入れる欄(子どもの年齢・イベント金額)は iOS の数字キーパッドに「-」が無いので対象外。
document.querySelectorAll('input[type="number"]').forEach(el => {
  if (el.id === "chAge" || el.id === "evAmount") return;
  el.inputMode = /\./.test(el.step) ? "decimal" : "numeric";
});

writeInputs(); refresh(); quietSave = false;
