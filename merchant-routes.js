/* Kharcha: merchant routes (ASCII only). How a payment to a named merchant can earn more than a plain card swipe.
   Everything here is a DRAFT taken from public bank pages (see `src`); offers expire, so `till` is shown to the user.
   kind:
     'points'     = base points x mult (HDFC 5X = 5x base earn) minus optional processing feePct
     'instadeals' = HDFC GyFTR Insta Deals (0% fee, upfront discPct + 1X base points, does not use voucher sub-cap)
     'cashback'   = flat pct of the bill
     'direct'     = evaluates the card's normal direct-swipe engine rate (respecting slabs/caps/milestones)
   Optional flags honored by module-cards.js:
     feePct, discPct, discCap, brandCap, usesVoucherSubCap, usesSmartBuyCap, sharesBizCap, reqPrime
   conf: high / medium / low. Anything not confirmed is listed in `unknown`, never guessed. */
(function () {
  'use strict';
  window.MERCHANT_ROUTES = [
    {
      id: 'swiggy',
      label: 'Swiggy',
      cat: 'Dining & delivery',
      match: /swiggy(?!\s*(instamart|dineout))/i,
      type: 'delivery',
      routes: [
        { card: 'hdfc-infinia-metal', via: 'Buy a Swiggy gift voucher on HDFC SmartBuy (0% fee), then pay in the Swiggy app', kind: 'points', mult: 5, feePct: 0, usesVoucherSubCap: true, till: '2026-12-31', conf: 'medium', src: 'hdfc.bank.in SmartBuy offer "Swiggy 5X reward points on e-voucher purchase"' },
        { card: 'hdfc-diners-black-metal', via: 'Buy a Swiggy gift voucher on HDFC SmartBuy (0% fee), then pay in the Swiggy app', kind: 'points', mult: 3, feePct: 0, usesVoucherSubCap: true, till: '2026-12-31', conf: 'medium', src: 'hdfc.bank.in SmartBuy offer "Swiggy 3X reward points on e-voucher purchase"' },
        { card: 'hdfc-bizblack-metal', via: 'Buy a Swiggy gift voucher on HDFC SmartBuy (0% fee), then pay in the Swiggy app', kind: 'points', mult: 3, feePct: 0, usesVoucherSubCap: true, till: '2026-12-31', conf: 'medium', src: 'hdfc.bank.in SmartBuy 3X e-voucher tier for BizBlack' },
        { card: 'icici-amazon-pay', via: 'Choose Amazon Pay as the payment option inside the Swiggy app (not a plain card swipe)', kind: 'cashback', pct: 2, feePct: 0, conf: 'medium', src: 'ICICI and Amazon press notes name Swiggy as a 2% Amazon Pay partner' }
      ],
      unknown: ['Whether the Axis Magnus for Burgundy earns extra on Swiggy vouchers (Axis GYFTR offers were not read; Axis excluded gift cards from Aug 28, 2026).']
    },
    {
      id: 'instamart',
      label: 'Swiggy Instamart',
      cat: 'Groceries',
      match: /instamart/i,
      type: 'grocery',
      routes: [
        { card: 'hdfc-infinia-metal', via: 'Buy a Swiggy Instamart gift voucher on HDFC SmartBuy (0% fee)', kind: 'points', mult: 5, feePct: 0, usesVoucherSubCap: true, till: '2027-06-30', conf: 'medium', src: 'hdfc.bank.in SmartBuy offer "Swiggy InstaMart 5X"' },
        { card: 'hdfc-diners-black-metal', via: 'Buy a Swiggy Instamart gift voucher on HDFC SmartBuy (0% fee)', kind: 'points', mult: 3, feePct: 0, usesVoucherSubCap: true, till: '2027-06-30', conf: 'medium', src: 'hdfc.bank.in SmartBuy offer "Swiggy InstaMart"' },
        { card: 'hdfc-bizblack-metal', via: 'Buy a Swiggy Instamart gift voucher on HDFC SmartBuy (0% fee)', kind: 'points', mult: 3, feePct: 0, usesVoucherSubCap: true, till: '2027-06-30', conf: 'medium', src: 'hdfc.bank.in SmartBuy 3X e-voucher tier for BizBlack' }
      ],
      unknown: ['Whether voucher purchases count towards the 2,000 points a month grocery cap on Infinia, Diners and BizBlack.']
    },
    {
      id: 'dineout',
      label: 'Swiggy Dineout',
      cat: 'Dining & delivery',
      match: /dineout/i,
      type: 'dining',
      routes: [
        { card: 'hdfc-infinia-metal', via: 'Buy a Swiggy Dineout gift voucher on HDFC SmartBuy (0% fee)', kind: 'points', mult: 5, feePct: 0, usesVoucherSubCap: true, till: '2026-12-31', conf: 'medium', src: 'hdfc.bank.in SmartBuy offer "Swiggy Dineout 5X"' },
        { card: 'hdfc-diners-black-metal', via: 'Buy a Swiggy Dineout gift voucher on HDFC SmartBuy (0% fee)', kind: 'points', mult: 3, feePct: 0, usesVoucherSubCap: true, till: '2026-12-31', conf: 'medium', src: 'hdfc.bank.in SmartBuy offer "Swiggy Dineout 3X"' },
        { card: 'hdfc-bizblack-metal', via: 'Buy a Swiggy Dineout gift voucher on HDFC SmartBuy (0% fee) or pay directly for flat 10% Swiggy Dineout offer', kind: 'points', mult: 3, feePct: 0, usesVoucherSubCap: true, till: '2026-12-31', conf: 'medium', src: 'BizBlack FAQ + SmartBuy 3X e-voucher tier' }
      ],
      unknown: []
    },
    {
      id: 'zomato',
      label: 'Zomato',
      cat: 'Dining & delivery',
      match: /zomato/i,
      type: 'delivery',
      routes: [
        { card: 'icici-amazon-pay', via: 'Choose Amazon Pay as the payment option in the Zomato app', kind: 'cashback', pct: 2, feePct: 0, conf: 'low', src: 'third-party lists only; not on the ICICI pages read' }
      ],
      unknown: ['SmartBuy Zomato voucher offers were not checked.']
    },
    {
      id: 'uber',
      label: 'Uber',
      cat: 'Transport',
      match: /\buber\b/i,
      type: 'taxi',
      routes: [
        { card: 'icici-amazon-pay', via: 'Choose Amazon Pay as the payment option in the Uber app', kind: 'cashback', pct: 2, feePct: 0, conf: 'low', src: 'third-party card sites list Uber; ICICI and Amazon pages name only Swiggy, BookMyShow and Yatra' }
      ],
      unknown: ['No SmartBuy Uber voucher offer was found on the HDFC offers pages read.', 'Taxi rides are normal retail spend on all five cards. No special rule was found.']
    },
    {
      id: 'cafe',
      label: 'Cafe / restaurant (in person)',
      cat: 'Dining & delivery',
      match: /(cafe|caf\u00e9|coffee|starbucks|chaayos|blue tokai|third wave|barista|ccd|restaurant|dhaba)/i,
      type: 'dining',
      routes: [],
      unknown: ['Diners Black Metal 2X applies to standalone restaurants on weekends. Whether a cafe outlet counts is not stated in the documents read.']
    },
    {
      id: 'amazon-business',
      label: 'Amazon Business',
      cat: 'Shopping',
      match: /amazon\s*(biz|business)|\bamz\s*biz\b/i,
      type: 'b2b',
      warn: 'Amazon Shopping Vouchers (ASV) are BLOCKED on Amazon Business. Use direct card checkout or Amazon Pay Gift Cards only.',
      routes: [
        { card: 'axis-magnus-burgundy', via: 'Swipe directly on Amazon Business checkout (0% fee, no Rs 10,000 cap). Never buy gift cards on Axis (excluded from Aug 28, 2026)', kind: 'direct', feePct: 0, conf: 'high', src: 'Axis Magnus Burgundy T&C (direct retail earns Tier-1 / Tier-2 EDGE points)' },
        { card: 'hdfc-diners-black-metal', via: 'Buy Amazon Pay Gift Card via SmartBuy GyFTR Insta Deals (0% fee, 1% upfront off + 1X base; counts toward Rs 4L quarterly milestone, Rs 10,000/month cap)', kind: 'instadeals', mult: 1, discPct: 1, feePct: 0, brandCap: 10000, conf: 'medium', src: 'HDFC SmartBuy GyFTR Insta Deals restructuring (Aug/Sep 2026)' },
        { card: 'hdfc-infinia-metal', via: 'Buy Amazon Pay Gift Card via SmartBuy GyFTR Insta Deals (0% fee, 1% upfront off + 1X base only, Rs 10,000/month cap; does not use 3k voucher sub-cap)', kind: 'instadeals', mult: 1, discPct: 1, feePct: 0, brandCap: 10000, conf: 'medium', src: 'HDFC SmartBuy GyFTR Insta Deals restructuring (Aug/Sep 2026)' },
        { card: 'hdfc-bizblack-metal', via: 'Buy Amazon Pay Gift Card via SmartBuy GyFTR Insta Deals (0% fee, 1% upfront off + 1X base only, Rs 10,000/month cap per primary card)', kind: 'instadeals', mult: 1, discPct: 1, feePct: 0, brandCap: 10000, conf: 'medium', src: 'HDFC SmartBuy GyFTR Insta Deals restructuring (Aug/Sep 2026)' },
        { card: 'icici-amazon-pay', via: 'Buy Amazon Pay Gift Card directly on Amazon.in (2% cashback) rather than direct B2B checkout (Amazon Business orders earn 1% only, excluded from 5% Prime)', kind: 'cashback', pct: 2, feePct: 0, conf: 'medium', src: 'ICICI Amazon Pay FAQ (2% on gift cards; B2B excluded from 5%)' }
      ],
      unknown: ['Verify current Rs 10,000 monthly Insta Deals cap per card/mobile at SmartBuy GyFTR checkout.']
    },
    {
      id: 'amazon-personal',
      label: 'Amazon.in (personal)',
      cat: 'Shopping',
      match: /\bamazon(?:\.in)?\b(?!\s*(biz|business))/i,
      type: 'ecommerce',
      routes: [
        { card: 'hdfc-infinia-metal', via: 'Buy Amazon Shopping Voucher (ASV) on SmartBuy GyFTR Accelerated (3.5% + GST = 4.13% fee, Rs 10,000/month cap; personal Amazon.in only)', kind: 'points', mult: 5, feePct: 4.13, brandCap: 10000, usesVoucherSubCap: true, conf: 'medium', src: 'HDFC SmartBuy GyFTR Accelerated Rewards (4.13% processing fee + 3,000 RP monthly voucher sub-cap)' },
        { card: 'hdfc-diners-black-metal', via: 'Buy Amazon Shopping Voucher (ASV) on SmartBuy GyFTR Accelerated (4.13% fee, Rs 10,000/month cap; personal Amazon.in only)', kind: 'points', mult: 3, feePct: 4.13, brandCap: 10000, usesVoucherSubCap: true, conf: 'medium', src: 'HDFC SmartBuy GyFTR Accelerated Rewards (3X + 4.13% fee)' },
        { card: 'hdfc-bizblack-metal', via: 'Buy Amazon Shopping Voucher (ASV) on SmartBuy GyFTR Accelerated (4.13% fee, Rs 10,000/month cap; personal Amazon.in only)', kind: 'points', mult: 3, feePct: 4.13, brandCap: 10000, usesVoucherSubCap: true, conf: 'medium', src: 'HDFC SmartBuy GyFTR Accelerated Rewards (3X + 4.13% fee)' },
        { card: 'icici-amazon-pay', via: 'Pay directly on Amazon.in with ICICI Amazon Pay (5% Prime cashback, 0% fee, unlimited)', kind: 'cashback', pct: 5, feePct: 0, reqPrime: true, conf: 'high', src: 'ICICI Amazon Pay FAQ' }
      ],
      unknown: ['Do not buy ASV once your 3,000 RP monthly SmartBuy voucher sub-cap is full (1X base 3.33% loses money against the 4.13% fee).']
    },
    {
      id: 'flipkart',
      label: 'Flipkart',
      cat: 'Shopping',
      match: /\bflipkart\b/i,
      type: 'ecommerce',
      routes: [
        { card: 'hdfc-infinia-metal', via: 'Buy Flipkart voucher on SmartBuy GyFTR Accelerated (2.5% + GST = 2.95% fee, Rs 10,000/month cap)', kind: 'points', mult: 5, feePct: 2.95, brandCap: 10000, usesVoucherSubCap: true, conf: 'medium', src: 'HDFC SmartBuy GyFTR Accelerated Rewards (2.95% processing fee)' },
        { card: 'hdfc-diners-black-metal', via: 'Buy Flipkart voucher on SmartBuy GyFTR Accelerated (2.95% fee, Rs 10,000/month cap)', kind: 'points', mult: 3, feePct: 2.95, brandCap: 10000, usesVoucherSubCap: true, conf: 'medium', src: 'HDFC SmartBuy GyFTR Accelerated Rewards (3X + 2.95% fee)' },
        { card: 'hdfc-bizblack-metal', via: 'Buy Flipkart voucher on SmartBuy GyFTR Accelerated (2.95% fee, Rs 10,000/month cap)', kind: 'points', mult: 3, feePct: 2.95, brandCap: 10000, usesVoucherSubCap: true, conf: 'medium', src: 'HDFC SmartBuy GyFTR Accelerated Rewards (3X + 2.95% fee)' }
      ],
      unknown: []
    },
    {
      id: 'flights-travel',
      label: 'Flights / MMT MyBiz',
      cat: 'Travel',
      match: /\b(flight|flights|airline|indigo|air india|vistara|akasa|mybiz|mmt|makemytrip|smartbuy)\b/i,
      type: 'travel',
      warn: 'For assured B2B GST invoices (GSTR-2B), avoid regular consumer SmartBuy OTAs: use MMT MyBiz on BizBlack or book directly on the airline website with Axis Magnus Burgundy.',
      routes: [
        { card: 'hdfc-bizblack-metal', via: 'Book business flights via SmartBuy BizDeals (MMT MyBiz): assured GST invoice + up to 3% off (max Rs 500 dom / Rs 750 intl) + 5X RP (shares 7,500 bonus RP/cycle cap with GST/Tax)', kind: 'points', mult: 5, discPct: 3, discCap: 500, feePct: 0, sharesBizCap: true, conf: 'high', src: 'BizBlack FAQ (Apr 2025) Q1 & Q20' },
        { card: 'hdfc-infinia-metal', via: 'Book personal flights via regular SmartBuy (5X up to 15,000 bonus RP/month; avoid recurring GST-billed business travel on personal Infinia)', kind: 'points', mult: 5, feePct: 0, usesSmartBuyCap: true, conf: 'high', src: 'Infinia Rewards T&C' },
        { card: 'hdfc-diners-black-metal', via: 'Book personal flights via regular SmartBuy (5X up to 10,000 bonus RP/month + 2.5% quarterly milestone if under Rs 4L)', kind: 'points', mult: 5, feePct: 0, usesSmartBuyCap: true, conf: 'high', src: 'Diners Black Metal Rewards T&C' },
        { card: 'axis-magnus-burgundy', via: 'Book directly on the airline website for guaranteed direct GST invoice + Tier-1/Tier-2 earn (or Travel EDGE 5X up to monthly cap)', kind: 'direct', feePct: 0, conf: 'high', src: 'Axis Magnus Burgundy T&C' }
      ],
      unknown: ['MMT MyBiz cannot burn Reward Points directly at checkout; use regular SmartBuy to redeem points (up to 70% of booking value).']
    }
  ];
})();
