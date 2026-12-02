// Bank / card brand lookup for the account, investment and credit card cards:
// brand colour plus a logo (icons/banks), a short text badge, or an icon.
window.BankBrand = {
  // First match wins. Latin tokens match a word of the name (or the start of one, e.g. GSB11M, SCBM; not for rules marked exact),
  // Thai tokens match anywhere.
  rules: [
    { key: 'TMRW', tokens: ['tmrw'], badge: 'tmrw', color: '#F9599A' },
    { key: 'UOB', tokens: ['uob', 'ยูโอบี'], logo: 'UOB', color: '#0F3A7A' },
    { key: 'KKP', tokens: ['kkp'], logo: 'KKP', color: '#645E9C' },
    { key: 'CIMB', tokens: ['cimb'], logo: 'CIMB', color: '#E30505' },
    { key: 'CITI', tokens: ['citi', 'ซิตี้'], logo: 'CITI', color: '#215AE4' },
    { key: 'ICBC', tokens: ['icbc', 'ไอซีบีซี'], logo: 'ICBC', color: '#D70418' },
    { key: 'HSBC', tokens: ['hsbc'], logo: 'HSBC', color: '#DB0011' },
    { key: 'KBANK', tokens: ['kbank', 'tfb', 'กสิกร'], logo: 'KBANK', color: '#138B2E' },
    { key: 'SCB', tokens: ['scb', 'ไทยพาณิชย์'], logo: 'SCB', color: '#4E2E7F' },
    { key: 'BBL', tokens: ['bbl', 'bangkok', 'กรุงเทพ'], logo: 'BBL', color: '#1E4598' },
    { key: 'KTB', tokens: ['ktb', 'กรุงไทย'], logo: 'KTB', color: '#00AEEF' },
    { key: 'BAY', tokens: ['bay', 'krungsri', 'กรุงศรี'], logo: 'BAY', color: '#FFCC00' },
    { key: 'TTB', tokens: ['ttb', 'tmb', 'ทหารไทย', 'ธนชาต'], logo: 'TTB', color: '#004C92' },
    { key: 'GSB', tokens: ['gsb', 'ออมสิน'], logo: 'GSB', color: '#EC008C' },
    { key: 'GHB', tokens: ['ghb', 'อาคารสงเคราะห์'], logo: 'GHB', color: '#F36F21' },
    { key: 'TISCO', tokens: ['tisco', 'ทิสโก้'], logo: 'TISCO', color: '#1F4E9C' },
    { key: 'LHB', tokens: ['lhb'], logo: 'LHB', color: '#6B7280' },
    { key: 'TCRB', tokens: ['tcrb'], logo: 'TCRB', color: '#7A1F2B' },
    { key: 'IBANK', tokens: ['ibank'], logo: 'IBANK', color: '#0F5132' },
    { key: 'BAAC', tokens: ['baac', 'ธกส'], logo: 'BAAC', color: '#00814A' },
    { key: 'PromptPay', tokens: ['promptpay', 'พร้อมเพย์'], logo: 'PromptPay', color: '#1E3A5F' },
    { key: 'TrueMoney', tokens: ['truemoney', 'truewallet'], logo: 'TrueMoney', color: '#F26B21' },
    // Card brands without a logo file: coloured badge with a short label
    { key: 'AEON', tokens: ['aeon', 'อิออน'], badge: 'AEON', color: '#7564CC' },
    { key: 'KTC', tokens: ['ktc'], badge: 'KTC', color: '#F26522' },
    { key: 'CENTRAL', tokens: ['central', 'the1'], badge: 'The 1', color: '#1C1C1C' },
    { key: 'AMEX', tokens: ['amex', 'american'], badge: 'AMEX', color: '#016FD0' },
    { key: 'HOMEPRO', tokens: ['homepro'], badge: 'HP', color: '#2B2B2B' },
    { key: 'FIRSTCHOICE', tokens: ['firstchoice', 'fc'], badge: 'FC', color: '#1B75BB' },
    { key: 'LOTUS', tokens: ['tesco', 'lotus', 'lotuss'], badge: 'Lotus', color: '#1BA352' },
    { key: 'UMAY', tokens: ['umay'], badge: 'Umay+', color: '#0B4569' },
    { key: 'BOC', tokens: ['boc'], badge: 'BOC', color: '#B5002E' },
    // Not banks
    { key: 'GOLD', exact: true, tokens: ['gold', 'ทองคำ'], icon: 'coins', color: '#fdc921' },
    { key: 'STOCK', exact: true, tokens: ['set', 'st', 'หุ้น'], icon: 'line-chart', color: '#55a630' }
  ],

  // Mutual funds are named by fund code, so map them to the company behind them (same colours as FUND_ACCOUNTS)
  funds: {
    'SCBS&P500A': 'SCB', 'SCBS&P500E': 'SCB', 'SCBRMS&P500': 'SCB', 'PVDWORLD': 'SCB',
    KFGTECHRMF: 'BAY', TMBGQGRMF: 'TTB',
    'B-INNOTECHRMF': 'BBL', 'B-USAlpha-RMF': 'BBL', BFIXED: 'BBL'
  },

  resolve(name, fundCode = null) {
    const byKey = key => this.rules.find(r => r.key === key) || null;
    if (fundCode && this.funds[fundCode]) return byKey(this.funds[fundCode]);
    const lower = String(name || '').toLowerCase();
    const words = lower.split(/[^a-z0-9฀-๿]+/).filter(Boolean);
    return this.rules.find(r => r.tokens.some(t => /[฀-๿]/.test(t) ? lower.includes(t) : words.some(w => w === t || (!r.exact && t.length >= 3 && w.startsWith(t))))) || null;
  },

  // Round badge for a card header: logo image, text badge, or icon on a translucent circle
  badge(name, { fundCode = null, size = 'w-8 h-8', icon = 'landmark' } = {}) {
    const brand = this.resolve(name, fundCode);
    if (brand?.logo) {
      return `<img src="/icons/banks/${brand.logo}.png" alt="${brand.key}" loading="lazy" class="${size} rounded-full shrink-0 bg-white shadow-sm">`;
    }
    if (brand?.badge) {
      const tone = window.cardTone ? cardTone(brand.color) : { text: 'text-white' };
      return `<span class="${size} rounded-full shrink-0 flex items-center justify-center text-[9px] font-black leading-none shadow-sm ${tone.text}"
                style="background:${brand.color};box-shadow:inset 0 0 0 2px rgba(255,255,255,.55)">${brand.badge}</span>`;
    }
    return `<span class="${size} rounded-full shrink-0 flex items-center justify-center bg-white/25">
              <i data-lucide="${brand?.icon || icon}" class="w-4 h-4"></i></span>`;
  }
};
