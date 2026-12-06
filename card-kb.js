/* card-kb.js - draft card knowledge base + adapter to the card engine model.
   GENERATED from docs/card-knowledge-base-sample.json by tools/build_card_kb.py (raw data below).
   Everything here is DRAFT: unverified, taken from public bank pages, shown with source and confidence.
   Plain script, no libraries, ASCII only. Exposes window.CARD_KB (list) and window.CardKB.adapt(raw, today). */
(function () {
  'use strict';
  var RAW = {
 "schemaVersion": "0.1",
 "purpose": "Proof of the knowledge-base format for Card Compass. Every fact carries a source, a confidence level and a review status so a person can approve it before it goes live.",
 "extractedOn": "2026-12-06",
 "method": "First pass used search excerpts. Second pass (verificationPass) read the full documents named in each fact. Every card stays at reviewStatus draft until a person approves it.",
 "confidenceScale": {
  "high": "Stated plainly in a current issuer document; no conflict found",
  "medium": "Stated in an older document, or only partly visible, or two documents differ slightly",
  "low": "Inferred, ambiguous wording, or not found; needs a person to check"
 },
 "cards": [
  {
   "id": "hdfc-bizblack-metal",
   "issuer": "HDFC Bank",
   "name": "BizBlack Metal Edition",
   "reviewStatus": "draft",
   "sources": [
    {
     "id": "s1",
     "title": "BizBlack FAQ (Apr 2025)",
     "url": "https://v.hdfc.bank.in/content/dam/hdfc-aem-microsites/biz-cards/faq/faq-biz-black-apr25.pdf",
     "docDate": "2025-04"
    },
    {
     "id": "s2",
     "title": "BizBlack reward points T&C",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/business-credit-cards/biz-black/pdfs/biz-black-rp-t-and-c-updated.pdf",
     "docDate": "unknown (2024 versions also exist)"
    },
    {
     "id": "s3",
     "title": "BizBlack fees and charges page",
     "url": "https://www.hdfc.bank.in/business-credit-cards/biz-black-credit-card/fees-and-charges",
     "docDate": "current page"
    },
    {
     "id": "s4",
     "title": "HDFC card T&C bundle (grocery and utility caps)",
     "url": "https://www.hdfc.bank.in/telugu/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/business-credit-cards/best-price-save-smart-credit-card/pdfs/terms-and-conditions.pdf",
     "docDate": "2024-11"
    },
    {
     "id": "s5",
     "title": "BizBlack customer communication: changes effective 21 Dec 2026",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/business-credit-cards/biz-black/pdfs/biz-black-customer-communication-3-nov-2026.pdf",
     "docDate": "2026-11-03 (from file name; page itself undated)"
    },
    {
     "id": "s6",
     "title": "HDFC combined MITC (all cards), Version 4.2",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/credit-cards/diners-club-black-metal-edition-credit-card/part-i-key-fact-statement-cum-most-important-terms-and-conditions-for-credit-cards.pdf",
     "docDate": "April 2026, page header updated 2026-05-27"
    },
    {
     "id": "s7",
     "title": "BizBlack revised terms effective 21 Dec 2026",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/business-credit-cards/biz-black/pdfs/biz-black-t-and-c.pdf",
     "docDate": "2026-11"
    }
   ],
   "earnType": "points",
   "facts": [
    {
     "field": "baseRate",
     "value": "5 points per Rs 150 spent",
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "baseExclusions",
     "value": [
      "fuel",
      "wallet loads",
      "rent",
      "education",
      "EMI"
     ],
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "bonusRule",
     "value": "5X points (25 per Rs 150) on SmartPay and PayZapp bills, income tax and GST payments, MMT MyBiz hotel and flights, SmartBuy BizDeals software",
     "confidence": "high",
     "source": "s2"
    },
    {
     "field": "bonusThreshold",
     "value": "From the billing cycle starting 21 Dec 2026: 5X needs at least Rs 50,000 of qualifying retail spend in the cycle, not counting income tax and GST. Once that is met, eligible tax payments can also earn 5X.",
     "confidence": "medium",
     "source": "s5",
     "effectiveFrom": "2026-12-21",
     "docDate": "2026-11-03",
     "evidence": "The Nov 2026 letter changes the condition to qualifying retail spend excluding income tax and GST. The older FAQ and T&C word it as spend above Rs 50,000 and give a worked example that contradicts itself.",
     "needsHuman": true
    },
    {
     "field": "bonusCap",
     "value": "7,500 accelerated points per statement cycle, wallet loads excluded. The Nov 2026 letter does not mention the cap, so it is assumed unchanged.",
     "confidence": "medium",
     "source": "s1, s2",
     "docDate": "FAQ 2025; T&C revision 2025-07-01"
    },
    {
     "field": "bonusThresholdMeaning",
     "value": "PARTLY RESOLVED: the threshold is a separate Rs 50,000 retail-spend test per cycle (tax and GST excluded), not a slice of the 5X spend. Still unclear: whether other 5X categories (bill payments, MMT, software) count towards the Rs 50,000, and whether 5X then applies to all eligible spend in the cycle. Ask HDFC or read the rewards programme terms the letter links to.",
     "confidence": "low",
     "source": "s5, s1, s2",
     "needsHuman": true
    },
    {
     "field": "annualFee",
     "value": "Rs 10,000 plus taxes (joining and renewal)",
     "confidence": "high",
     "source": "s3"
    },
    {
     "field": "feeWaiver",
     "value": "Spend Rs 7.5 lakh in 12 billing cycles of the card year to waive next year's renewal fee",
     "confidence": "high",
     "source": "s3"
    },
    {
     "field": "welcomeCondition",
     "value": "Rs 1.5 lakh spend in first 90 days waives first-year fee (2025 FAQ); newer page ties Accor+ membership to the same spend for cards set up from 15 Sep 2026",
     "confidence": "medium",
     "source": "s1, s3"
    },
    {
     "field": "groceryCap",
     "value": "2,000 points per calendar month",
     "confidence": "high",
     "source": "s6",
     "note": "2024 document",
     "docDate": "2026-05-27"
    },
    {
     "field": "platformFeeCap",
     "value": "CONFLICT: BizBlack T&C mentions a cap of Rs 3,000 per transaction on third-party payment fees; the MITC gives Rs 4,999 for rent. They may be different fees.",
     "confidence": "low",
     "source": "s2, s6",
     "needsHuman": true
    },
    {
     "field": "pointValue",
     "value": "Rs 1 per point is NOT stated in the BizBlack documents read. Treat as an assumption.",
     "confidence": "low",
     "source": "s1, s2, s6",
     "needsHuman": true
    },
    {
     "field": "pointExpiry",
     "value": "3 years",
     "confidence": "medium",
     "source": "HDFC MITC"
    },
    {
     "field": "taxPayments",
     "value": "From 21 Dec 2026, eligible income tax and GST payments earn 4 points per Rs 200 (and can earn 5X once the retail-spend condition is met).",
     "confidence": "medium",
     "source": "s5",
     "effectiveFrom": "2026-12-21",
     "docDate": "2026-11-03",
     "evidence": "Stated in the customer letter only."
    },
    {
     "field": "quarterlyMilestone",
     "value": "From the Jan to Mar 2027 quarter: Rs 5,000 voucher for each quarter with Rs 4 lakh eligible spend (was Rs 5 lakh), up to 4 vouchers (Rs 20,000) a year. Income tax, GST, fuel, rent and EMI do not count.",
     "confidence": "high",
     "source": "s5",
     "effectiveFrom": "2027-01-01",
     "docDate": "2026-11-03",
     "evidence": "Letter states the threshold drop from Rs 5 lakh to Rs 4 lakh and the exclusions."
    },
    {
     "field": "cycleCeiling",
     "value": "1,50,000 points per statement cycle (HDFC BizBlack revised terms: the maximum reward points that can be accrued in a single statement cycle)",
     "confidence": "high",
     "source": "s7"
    },
    {
     "field": "insuranceCap",
     "value": "5,000 points per month (Rs 10,000 for Infinia). Before 1 Jul 2025 the cap was per day.",
     "confidence": "high",
     "source": "s6",
     "docDate": "2026-05-27",
     "effectiveFrom": "2025-07-01"
    },
    {
     "field": "governmentPayments",
     "value": "BizBlack Metal is on the list of cards that still earn points on government payments (most cards earn none).",
     "confidence": "medium",
     "source": "s6",
     "docDate": "2026-05-27",
     "evidence": "Extract of the MITC; the full list should be read once more."
    },
    {
     "field": "rentPayments",
     "value": "No points on rent. Since 1 Jul 2025 rent payments carry a 1% fee capped at Rs 4,999 per transaction.",
     "confidence": "high",
     "source": "s6",
     "docDate": "2026-05-27"
    },
    {
     "field": "smartBuyRedemption",
     "value": "BizBlack FAQ says up to 70% of a SmartBuy flight or hotel booking can be paid in points. No value per point is stated. A separate 70% rule since 1 Feb 2023 covers selected vouchers and products. Monthly cap on SmartBuy flights and hotels: 75,000 points in the BizBlack T&C (2025) but the Apr 2026 MITC lists 75,000 only for Diners cards and 50,000 for others.",
     "confidence": "low",
     "source": "s1, s2, s6",
     "needsHuman": true,
     "evidence": "70% on travel is confirmed for BizBlack by its own FAQ; the Rs 1 per point value and the monthly cap are not settled."
    }
   ],
   "openQuestions": [
    "Does the Rs 50,000 retail-spend test count other 5X categories, and does 5X apply to all eligible spend once met?",
    "Is the SmartBuy monthly redemption cap for BizBlack 75,000 or 50,000?",
    "Rs 1 per point value for BizBlack redemptions is unconfirmed.",
    "The letter links to rewards programme terms that were not readable here; read them for the full 21 Dec 2026 rules."
   ]
  },
  {
   "id": "hdfc-infinia-metal",
   "issuer": "HDFC Bank",
   "name": "Infinia Metal Edition",
   "reviewStatus": "draft",
   "sources": [
    {
     "id": "s1",
     "title": "Infinia card page",
     "url": "https://www.hdfc.bank.in/credit-cards/infinia-credit-card",
     "docDate": "current page"
    },
    {
     "id": "s2",
     "title": "Infinia reward points T&C",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/credit-cards/infinia-credit-card/rewards-points-program-terms-and-conditions.pdf",
     "docDate": "2025 (mentions changes from 1 Jul 2025)"
    },
    {
     "id": "s3",
     "title": "HDFC co-branded MITC",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/credit-cards/co-branded-most-important-terms-and-conditions-for-credit-cards.pdf",
     "docDate": "2026-05-08"
    },
    {
     "id": "s4",
     "title": "Infinia older T&C (superseded in part)",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/credit-cards/infinia-credit-card/infinia2.pdf",
     "docDate": "older"
    },
    {
     "id": "s6",
     "title": "HDFC combined MITC (all cards), Version 4.2",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/credit-cards/diners-club-black-metal-edition-credit-card/part-i-key-fact-statement-cum-most-important-terms-and-conditions-for-credit-cards.pdf",
     "docDate": "April 2026, page header updated 2026-05-27"
    },
    {
     "id": "s7",
     "title": "HDFC SmartBuy accelerated earn rules",
     "url": "https://offers.smartbuy.hdfc.bank.in/v2/accelerated-earn-rules",
     "docDate": "2026-12"
    }
   ],
   "earnType": "points",
   "facts": [
    {
     "field": "baseRate",
     "value": "5 points per Rs 150 on eligible retail spend, including insurance, utilities and education",
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "smartBuyBonus",
     "value": "Up to 10X on SmartBuy",
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "smartBuyCap",
     "value": "SmartBuy accelerated points capped at 15,000 per calendar month (Diners Black Metal and BizBlack Metal: 10,000). Brand vouchers: 3,000 accelerated points per month from 1 Jul 2026.",
     "confidence": "high",
     "source": "s7"
    },
    {
     "field": "noPoints",
     "value": [
      "fuel",
      "EasyEMI",
      "wallet loads",
      "rent",
      "government transactions"
     ],
     "confidence": "high",
     "source": "s2",
     "note": "Rent and government transactions: quoted from the Infinia rewards terms by the second review (clause 12a); not re-read by Kharcha."
    },
    {
     "field": "insuranceCap",
     "value": "10,000 points per month from 1 Jul 2025 (before that, per day)",
     "confidence": "high",
     "source": "s6",
     "note": "An older document says 5,000 per day. The newer dated rule is used.",
     "docDate": "2026-05-27"
    },
    {
     "field": "utilityCap",
     "value": "2,000 points per calendar month",
     "confidence": "high",
     "source": "s6",
     "docDate": "2026-05-27"
    },
    {
     "field": "groceryCap",
     "value": "2,000 points per calendar month",
     "confidence": "high",
     "source": "s6",
     "docDate": "2026-05-27"
    },
    {
     "field": "cycleCeiling",
     "value": "2,00,000 points per statement cycle (carried over from the earlier pass; not re-read in the part of the MITC covered)",
     "confidence": "medium",
     "source": "s3"
    },
    {
     "field": "annualFee",
     "value": "Rs 12,500 (Metal Edition), waived at Rs 10 lakh annual spend; the older non-Metal Infinia is Rs 10,000 waived at Rs 8 lakh",
     "confidence": "high",
     "source": "s6, s1",
     "docDate": "2026-05-27"
    },
    {
     "field": "renewalBenefit",
     "value": "12,500 points after fee payment and activation",
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "redemptionCaps",
     "value": "Flights and hotels: 1,50,000 points per calendar month; statement-balance cashback: 50,000 points per calendar month",
     "confidence": "high",
     "source": "s6",
     "docDate": "2026-05-27"
    },
    {
     "field": "travelRedemption",
     "value": "Up to 70% of a travel booking can be paid in points",
     "confidence": "high",
     "source": "s2"
    },
    {
     "field": "pointExpiry",
     "value": "3 years from accumulation",
     "confidence": "high",
     "source": "s4, s3"
    }
   ],
   "openQuestions": [
    "Whether unused-card rule (points void after 365 days of no use) still applies: it appears only in an older document."
   ]
  },
  {
   "id": "hdfc-diners-black-metal",
   "issuer": "HDFC Bank",
   "name": "Diners Club Black Metal Edition",
   "reviewStatus": "draft",
   "sources": [
    {
     "id": "s1",
     "title": "Diners Black Metal card page",
     "url": "https://www.hdfc.bank.in/credit-cards/diners-club-black-metal-edition-credit-card",
     "docDate": "current page"
    },
    {
     "id": "s2",
     "title": "Diners Black Metal fees page",
     "url": "https://www.hdfcbank.com/personal/pay/cards/credit-cards/diners-club-black-metal-edition/fees-and-charges",
     "docDate": "current page"
    },
    {
     "id": "s3",
     "title": "Diners Black Metal rewards T&C",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/credit-cards/diners-club-black-metal-edition-credit-card/diners6.pdf",
     "docDate": "unknown"
    },
    {
     "id": "s4",
     "title": "Diners Black Metal quarterly milestone T&C",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/credit-cards/diners-club-black-metal-edition-credit-card/diners-club-metal-tandc.pdf",
     "docDate": "2026-06-01"
    },
    {
     "id": "s5",
     "title": "Diners Black Metal MITC",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/credit-cards/diners-club-black-metal-edition-credit-card/part-i-key-fact-statement-cum-most-important-terms-and-conditions-for-credit-cards.pdf",
     "docDate": "2026-05-27"
    },
    {
     "id": "s6",
     "title": "HDFC combined MITC (all cards), Version 4.2",
     "url": "https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/discover-products/cards/credit-cards/diners-club-black-metal-edition-credit-card/part-i-key-fact-statement-cum-most-important-terms-and-conditions-for-credit-cards.pdf",
     "docDate": "April 2026, page header updated 2026-05-27"
    }
   ],
   "earnType": "points",
   "facts": [
    {
     "field": "baseRate",
     "value": "5 points per Rs 150 on retail spend",
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "smartBuyBonus",
     "value": "Up to 10X on SmartBuy; redemption there up to 1:1",
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "weekendDining",
     "value": "2X on weekend dining at standalone restaurants, capped at 1,000 points per day",
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "quarterlyMilestone",
     "value": "10,000 bonus points when spend in a calendar quarter reaches Rs 4 lakh; posted within 7 working days",
     "confidence": "high",
     "source": "s4"
    },
    {
     "field": "cycleCeiling",
     "value": "75,000 points per statement cycle",
     "confidence": "high",
     "source": "s5"
    },
    {
     "field": "utilityTelecomGroceryCap",
     "value": "2,000 points per calendar month each for utility, telecom and grocery",
     "confidence": "high",
     "source": "s6",
     "docDate": "2026-05-27"
    },
    {
     "field": "insuranceCap",
     "value": "RESOLVED: 5,000 points per month from 1 Jul 2025. The per-day cap is from older documents (for example one dated 19 Aug 2024) and applied until 30 Jun 2025.",
     "confidence": "high",
     "source": "s6",
     "needsHuman": false,
     "docDate": "2026-05-27",
     "effectiveFrom": "2025-07-01",
     "evidence": "The Apr 2026 MITC states both the old per-day and the new per-month caps with dates, so it is the newest."
    },
    {
     "field": "noPoints",
     "value": [
      "fuel",
      "EasyEMI",
      "wallet loads",
      "certain education merchants"
     ],
     "confidence": "high",
     "source": "s3"
    },
    {
     "field": "annualFee",
     "value": "Rs 10,000 plus taxes, waived on Rs 8 lakh spend in the 12 months before renewal",
     "confidence": "high",
     "source": "s2"
    },
    {
     "field": "redemptionCaps",
     "value": "Flights and hotels via SmartBuy: 75,000 points per calendar month; cashback against statement: 50,000",
     "confidence": "high",
     "source": "s6",
     "docDate": "2026-05-27"
    },
    {
     "field": "pointExpiry",
     "value": "3 years",
     "confidence": "high",
     "source": "s3"
    },
    {
     "field": "rentPayments",
     "value": "No points on rent. Since 1 Jul 2025 rent carries a 1% fee capped at Rs 4,999 per transaction.",
     "confidence": "high",
     "source": "s6",
     "docDate": "2026-05-27"
    },
    {
     "field": "governmentPayments",
     "value": "No points on government payments (Diners Black Metal is not on the list of exceptions).",
     "confidence": "high",
     "source": "s6",
     "docDate": "2026-05-27"
    }
   ],
   "openQuestions": [
    "Weekend dining 2X and the quarterly milestone were not re-read in this pass (dated 2026-06-01 document); re-check before use."
   ]
  },
  {
   "id": "axis-magnus-burgundy",
   "issuer": "Axis Bank",
   "name": "Magnus for Burgundy",
   "reviewStatus": "draft",
   "sources": [
    {
     "id": "s1",
     "title": "Magnus for Burgundy revision notice (2025)",
     "url": "https://www.axis.bank.in/docs/default-source/default-document-library/credit-card-tnc/terms-and-conditions-for-magnus-burgundy-credit-card.pdf",
     "docDate": "2025-06-20"
    },
    {
     "id": "s2",
     "title": "Magnus for Burgundy updates from 2027",
     "url": "https://www.axis.bank.in/docs/default-source/default-document-library/terms-and-conditions-for-revision-of-magnus-burgundy-credit-card.pdf",
     "docDate": "recent"
    },
    {
     "id": "s3",
     "title": "Axis Magnus card page",
     "url": "https://www.axis.bank.in/cards/credit-card/axis-bank-magnus-credit-card",
     "docDate": "recent"
    },
    {
     "id": "s4",
     "title": "Axis MITC",
     "url": "https://www.axisbank.com/docs/default-source/ld/soc/credit-cards/mitc-credit-cards",
     "docDate": "recent"
    },
    {
     "id": "s5",
     "title": "Axis Magnus Burgundy T&C (revision 20 Jun 2025, 1 Oct 2025)",
     "url": "https://www.axis.bank.in/docs/default-source/default-document-library/credit-card-tnc/terms-and-conditions-for-magnus-burgundy-credit-card.pdf",
     "docDate": "2025-06-20 and 2025-10-01"
    }
   ],
   "earnType": "points",
   "facts": [
    {
     "field": "currentEarn",
     "value": "12 EDGE points per Rs 200 up to Rs 1.5 lakh a calendar month; 35 per Rs 200 above that, up to credit limit plus Rs 1.5 lakh; 12 beyond",
     "confidence": "high",
     "source": "s1, s3"
    },
    {
     "field": "earnFrom2027-01-01",
     "value": "Accelerated rate falls to 24 per Rs 200 above Rs 1.5 lakh; accelerated points capped at 40,000 a month or credit limit plus Rs 1.5 lakh, whichever is lower",
     "confidence": "high",
     "source": "s2",
     "effectiveFrom": "2027-01-01"
    },
    {
     "field": "travelEdge",
     "value": "From 1 Jan 2027: 60 points per Rs 200 (5X) up to Rs 1 lakh cumulative per month, then 12 per Rs 200. The limit before 2027 was not found in any full document read (an older page said Rs 2 lakh).",
     "confidence": "medium",
     "source": "s2",
     "effectiveFrom": "2027-01-01",
     "needsHuman": true
    },
    {
     "field": "annualFee",
     "value": "Current fee and waiver condition NOT confirmed from a full document this pass (the 2025 T&C is silent on fees; the card page is truncated). Earlier reading: Rs 30,000 plus taxes, waived at Rs 30 lakh spend.",
     "confidence": "low",
     "source": "s3",
     "note": "Marketing page; the MITC lists Rs 30,000 for Burgundy",
     "needsHuman": true
    },
    {
     "field": "annualFeeFrom2027-07-01",
     "value": "Rs 40,000 plus taxes from 1 Jul 2027, for all cardholders including those on a zero fee. Waiver from then: Total Relationship Value of Rs 75 lakh or more with Axis Bank for at least 9 of the 12 preceding months of the membership year. The Rs 30 lakh spend waiver therefore ends.",
     "confidence": "high",
     "source": "s2",
     "effectiveFrom": "2027-07-01",
     "newThisRound": true,
     "docDate": "undated page, retrieved 2026-12-05",
     "evidence": "Page states fee, waiver and applicability to all cardholders."
    },
    {
     "field": "transfer",
     "value": "From 1 Jan 2027: Group A at 5 points to 2 miles with an annual limit of 1.5 lakh points; Group B at 5 points to 3 miles with an annual limit of 6 lakh points. Which airline partner is in which group is not stated in the document.",
     "confidence": "high",
     "source": "s2",
     "effectiveFrom": "2027-01-01",
     "needsHuman": true,
     "evidence": "Earlier figures (4 miles per 5 points; 2 lakh and 8 lakh limits) are the pre-2027 position."
    },
    {
     "field": "conditions",
     "value": "Burgundy relationship must be maintained, otherwise the card is replaced with the plain Magnus card (Rs 12,500 fee)",
     "confidence": "high",
     "source": "s4"
    },
    {
     "field": "noPoints",
     "value": [
      "bridge fees",
      "road fees",
      "tolls"
     ],
     "confidence": "high",
     "source": "Axis 'more benefits' page"
    },
    {
     "field": "giftCardsFrom2026-08-28",
     "value": "Gift card purchases move to their own category instead of wallet",
     "confidence": "medium",
     "source": "Axis 'more benefits' page"
    },
    {
     "field": "pooling",
     "value": "From 1 Apr 2027 points on this card can no longer be pooled with points from other Axis Bank cards for redemption or transfer.",
     "confidence": "high",
     "source": "s2",
     "effectiveFrom": "2027-04-01"
    },
    {
     "field": "excludedSpend",
     "value": "No rewards or fee-waiver credit on utility, telecom, wallet, government, insurance, gold and jewellery, fuel, cash advances. Rent earns only up to Rs 50,000 a month.",
     "confidence": "high",
     "source": "s5",
     "docDate": "2025-10-01"
    },
    {
     "field": "forfeiture",
     "value": "From 1 Oct 2025 unredeemed points can be forfeited 30 days after card closure, or if the minimum due stays unpaid for more than 90 days.",
     "confidence": "high",
     "source": "s5",
     "docDate": "2025-10-01"
    }
   ],
   "openQuestions": [
    "Which airline partners are in transfer Group A and Group B.",
    "Current annual fee and waiver before 1 Jul 2027.",
    "Travel EDGE limit before 1 Jan 2027.",
    "The plain Magnus card has different caps; never mix the two."
   ]
  },
  {
   "id": "icici-amazon-pay",
   "issuer": "ICICI Bank",
   "name": "Amazon Pay ICICI Bank Credit Card",
   "reviewStatus": "draft",
   "earnType": "cashback",
   "sources": [
    {
     "id": "s1",
     "title": "ICICI Amazon Pay FAQs",
     "url": "https://www.icici.bank.in/personal-banking/cards/credit-card/amazon-pay-credit-card/faqs",
     "docDate": "current page"
    },
    {
     "id": "s2",
     "title": "Amazon.in help: About the card",
     "url": "https://www.amazon.in/gp/help/customer/display.html?nodeId=TBrdZKM30gkoQZDW4B",
     "docDate": "current page"
    }
   ],
   "facts": [
    {
     "field": "rates",
     "value": "5% on Amazon.in for Prime members; 3% for non-Prime (2% on digital products and gift cards); 2% at 100+ Amazon Pay partner merchants; 1% on other payments",
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "fees",
     "value": "No joining or annual fee",
     "confidence": "high",
     "source": "s1, s2"
    },
    {
     "field": "earningsLimit",
     "value": "No cap on earnings and no minimum redemption",
     "confidence": "high",
     "source": "s1"
    },
    {
     "field": "fuelSurchargeWaiver",
     "value": "1% across eligible fuel outlets in India",
     "confidence": "high",
     "source": "s2"
    },
    {
     "field": "forex",
     "value": "1.99% markup plus taxes",
     "confidence": "high",
     "source": "s2"
    },
    {
     "field": "exclusions",
     "value": "No rewards on gold, silver or other precious metals, tax-related payments, Amazon EMI purchases, rent, or fuel. Bill payments, mobile and DTH recharges, and Amazon Pay balance loads earn 2% regardless of Prime. Insurance and education are not mentioned.",
     "confidence": "medium",
     "source": "s1",
     "needsHuman": true,
     "docDate": "undated page, footer 2026",
     "evidence": "FAQ page. Categories not mentioned are unknown, so insurance and education still need checking."
    }
   ],
   "openQuestions": [
    "Insurance, education, utilities and wallet loads: only some are named. Confirm with ICICI.",
    "The original icicibank.com address redirects to icici.bank.in; the new address is used."
   ]
  }
 ],
 "proposedLifecycle": [
  "ingest: fetch the issuer document and store it with its date and hash",
  "extract: AI produces facts in this format, each with a source and confidence",
  "flag: conflicts, ambiguous wording and missing fields go to needsHuman",
  "review: a person approves the card, reviewStatus becomes 'reviewed' with a date and reviewer",
  "monitor: when a source changes, the card goes back to 'draft' and users see a 'rules changed' notice"
 ],
 "verificationPass": {
  "date": "2026-12-06",
  "method": "Full-page reads of issuer PDFs and pages where available (long PDFs read in parts); remaining gaps are listed in each card openQuestions.",
  "report": "rule-verification-report.md"
 }
};

  function F(card, field) { for (var i = 0; i < card.facts.length; i++) if (card.facts[i].field === field) return card.facts[i]; return null; }
  function txt(f) { return f ? String(f.value) : ''; }
  function num(s) { return parseFloat(String(s).replace(/,/g, '')); }
  function money(t) {
    var m = /Rs\.?\s*([\d,]+(?:\.\d+)?)\s*(lakh|crore)?/i.exec(t || '');
    if (!m) return null;
    var n = num(m[1]); if (m[2]) n *= m[2].toLowerCase() === 'lakh' ? 1e5 : 1e7; return n;
  }
  function perRs(t) { // "5 points per Rs 150" or "12 EDGE points per Rs 200" -> points per Rs 100
    var m = /(\d+(?:\.\d+)?)\s*(?:[A-Za-z]+\s+)?points?\s+per\s+Rs\s*(\d+)/i.exec(t || '');
    return m ? num(m[1]) / num(m[2]) * 100 : null;
  }
  function pts(t) { var m = /([\d,]+)\s*(?:bonus\s+|accelerated\s+)?points/i.exec(t || ''); return m ? num(m[1]) : null; }
  function pct(t, re) { var m = re.exec(t || ''); return m ? num(m[1]) : null; }

  /* How a point can be redeemed, and what it is worth. PROPOSED values from the second AI review, NOT yet
     checked against the issuer pages by Kharcha. Every route is shown as unverified until Ravi approves a route.
     rs = rupees per point. from/till (YYYY-MM-DD) limit a route to a date range. */
  var NV = 'Per the second review, not checked by Kharcha';
  var HDFC_ROUTES = [
    { id: 'travel', label: 'SmartBuy flights and hotels', rs: 1.0, note: 'SmartBuy rules page: 1 RP = Rs 1, up to 70% of booking, monthly caps apply. Checked.' },
    { id: 'voucher', label: 'Catalogue and vouchers', rs: 0.5, note: NV },
    { id: 'cash', label: 'Statement cash credit', rs: 0.3, note: NV }
  ];
  var INFINIA_ROUTES = [
    { id: 'travel', label: 'SmartBuy flights and hotels', rs: 1.0, note: 'SmartBuy rules page: 1 RP = Rs 1, up to 70% of booking. Checked.' },
    { id: 'applet', label: 'Apple and Tanishq on SmartBuy', rs: 1.0, note: 'Rs 1 per point; quarterly limits apply. Quoted by the second review from the Infinia SmartBuy page, but Kharcha could not find it on that page. Confirm before approving.' },
    { id: 'voucher', label: 'Catalogue and vouchers (up to)', rs: 0.5, note: NV },
    { id: 'cash', label: 'Statement cash credit', rs: 0.3, note: 'HDFC rewards redemption form: 1 point = Re 0.30 for Diners Black / Infinia Metal. Checked.' }
  ];
  var ROUTES = {
    'hdfc-bizblack-metal': HDFC_ROUTES, 'hdfc-infinia-metal': INFINIA_ROUTES, 'hdfc-diners-black-metal': HDFC_ROUTES,
    'axis-magnus-burgundy': [
      { id: 'miles26', label: 'Partner miles (until 31 Dec 2026)', rs: 0.8, till: '2026-12-31', note: 'Assumes Rs 1 per mile, editable. ' + NV },
      { id: 'miles27b', label: 'Group B miles (from 1 Jan 2027)', rs: 0.6, from: '2027-01-01', note: 'Assumes Rs 1 per mile. ' + NV },
      { id: 'miles27a', label: 'Group A miles (from 1 Jan 2027)', rs: 0.4, from: '2027-01-01', note: 'Assumes Rs 1 per mile. ' + NV },
      { id: 'catalogue', label: 'Catalogue / pay with points', rs: 0.2, note: NV }
    ]
  };

  var CONF = { high: 3, medium: 2, low: 1 };
  function lowest(fs) { var c = 'high'; fs.forEach(function (f) { if (f && CONF[f.confidence] < CONF[c]) c = f.confidence; }); return c; }

  function adapt(raw, today) {
    today = today || new Date().toISOString().slice(0, 10);
    var srcById = {}; (raw.sources || []).forEach(function (s) { srcById[s.id] = s; });
    var out = { id: raw.id, name: raw.name, issuer: raw.issuer, reviewStatus: 'draft', asOf: today,
      facts: [], rules: [], openQuestions: (raw.openQuestions || []).slice(), notModelled: [], assumptions: [], missing: [], aliases: [], card: null };
    raw.facts.forEach(function (f) {
      var ids = String(f.source || '').split(/[\s,]+/).filter(Boolean);
      out.facts.push({ field: f.field, value: f.value, confidence: f.confidence, needsHuman: !!f.needsHuman, effectiveFrom: f.effectiveFrom || '', note: f.note || '',
        sources: ids.map(function (i) { return srcById[i] || { id: i, title: i, url: '' }; }) });
    });
    function prov(fields) { // source + lowest confidence for a rule
      var fs = fields.map(function (n) { return F(raw, n); }).filter(Boolean), seen = {}, srcs = [];
      fs.forEach(function (f) { String(f.source || '').split(/[\s,]+/).forEach(function (i) { if (i && !seen[i]) { seen[i] = 1; srcs.push(srcById[i] || { id: i, title: i, url: '' }); } }); });
      return { fields: fields, confidence: fs.length ? lowest(fs) : 'low', sources: srcs };
    }
    var card = { id: raw.id, name: raw.name, issuer: raw.issuer, earnType: raw.earnType, baseRate: null, pointValue: null,
      rules: [], excludedCats: [], catCaps: [], milestones: [], cycleCapPoints: null, annualFee: null, waiverSpend: null, waiverNote: '', renewalBenefit: null, statementDay: null, renewalMonth: null, limit: null };
    var ruleSeq = 0;
    function addRule(o, fields, label) {
      o.id = raw.id + '_r' + (++ruleSeq); o.cap = o.cap || null; o.minCycle = o.minCycle || 0; o.maxCycle = o.maxCycle || null;
      card.rules.push(o); var p = prov(fields); p.ruleId = o.id; p.label = label; out.rules.push(p);
    }
    function baseFrom(field) { var r = perRs(txt(F(raw, field))); if (r != null) card.baseRate = r; else out.missing.push('Base earn rate could not be read from "' + field + '".'); out.rules.push(Object.assign(prov([field]), { ruleId: 'base', label: 'Base earn' })); }
    function feeFrom(field, wfield) {
      var f = F(raw, field), t = txt(f);
      if (/no joining or annual fee/i.test(t)) { card.annualFee = 0; return; }
      card.annualFee = money(t);
      var wt = wfield && F(raw, wfield) ? txt(F(raw, wfield)) : (/waived\s+(at|on)/i.test(t) ? t.slice(t.search(/waived\s+(at|on)/i)) : '');
      if (/not confirmed/i.test(t)) out.missing.push('Annual fee and waiver are not confirmed by a full document; the figures used are an earlier reading.');
      var w = money(wt); if (w) card.waiverSpend = w; card.waiverNote = wt || '';
      out.rules.push(Object.assign(prov([field].concat(wfield ? [wfield] : [])), { ruleId: 'fee', label: 'Annual fee and waiver' }));
    }
    function catCap(field, cats, period) { var f = F(raw, field); var n = pts(txt(f)); if (n) { card.catCaps.push({ cats: cats, points: n, period: period || 'month', field: field }); out.rules.push(Object.assign(prov([field]), { ruleId: 'cc_' + field, label: 'Cap: ' + cats.join('/') + ' ' + n + ' points a ' + (period || 'month') })); } }
    function future(field, note) { if (F(raw, field)) out.notModelled.push(note); }

    if (raw.id === 'hdfc-bizblack-metal') {
      baseFrom('baseRate');
      card.excludedCats = ['fuel', 'rent', 'education'];
      out.assumptions.push('Excluded categories fuel, rent and education come from the base-exclusion list. Wallet loads and EMI are not Kharcha categories, so they are ignored.');
      var th = money(txt(F(raw, 'bonusThreshold'))), capB = pts(txt(F(raw, 'bonusCap'))), baseB = card.baseRate;
      addRule({ cats: ['tax', 'utilities'], rate: baseB * 5, name: '5X on bills, tax and GST', minCycle: th, cap: { kind: 'bonus', amount: capB, period: 'cycle' } }, ['bonusRule', 'bonusThreshold', 'bonusCap'], '5X on tax and bills');
      out.assumptions.push('The Rs 50,000 threshold is an unlock gate: once reached in a billing cycle, 5X applies to all eligible 5X spend in that cycle (HDFC revised terms, worked example). Income Tax and GST payments do not count towards the gate, for cycles starting 21 Dec 2026 or later.');
      out.assumptions.push('From 21 Dec 2026 the core rate on Income Tax and GST drops to 4 points per Rs 200 (HDFC revised terms, by payment date); 5X on tax is then 20 points per Rs 200 (10.0%), with the 7,500 bonus cap reached at Rs 93,750. The Rs 50,000 gate follows the billing cycle start (cycles from 21 Dec 2026).');
      out.assumptions.push('Kharcha categories "Utilities & bills" and "Tax & government" are used as a stand-in for SmartPay/PayZapp bills and tax payments. Only some bills may qualify.');
      card.cycleCapPoints = pts(txt(F(raw, 'cycleCeiling')));
      catCap('groceryCap', ['groceries']);
      var pvT = txt(F(raw, 'pointValue'));
      if (/not stated|not in the sources/i.test(pvT)) { card.pointValue = null; out.missing.push('Point value is not stated by the bank. Pick how you redeem on the card (the app shows a range until you do).'); }
      else { card.pointValue = money(pvT); out.assumptions.push('Point value Rs ' + card.pointValue + ' is the "up to" figure; real value depends on how you redeem.'); }
      feeFrom('annualFee', 'feeWaiver');
      future('welcomeCondition', 'First-year fee waiver (Rs 1.5 lakh in 90 days) is not tracked.');
      out.notModelled.push('5X on MMT MyBiz travel and SmartBuy BizDeals is portal-only and not modelled.');
      out.aliases = ['bizblack', 'biz black', 'hdfc bizblack'];
    } else if (raw.id === 'hdfc-infinia-metal') {
      baseFrom('baseRate');
      card.excludedCats = ['fuel', 'rent', 'tax'];
      out.assumptions.push('Rent and government/tax payments earn nothing on Infinia, as on Diners (Infinia rewards terms clause 12a, quoted by the second review).');
      card.cycleCapPoints = pts(txt(F(raw, 'cycleCeiling')));
      catCap('insuranceCap', ['insurance']); catCap('utilityCap', ['utilities']); catCap('groceryCap', ['groceries']);
      feeFrom('annualFee');
      card.renewalBenefit = pts(txt(F(raw, 'renewalBenefit')));
      out.notModelled.push('SmartBuy up to 10X is portal-only and not modelled.');
      out.missing.push('Point value is not in the sources.');
      out.aliases = ['infinia', 'hdfc infinia'];
    } else if (raw.id === 'hdfc-diners-black-metal') {
      baseFrom('baseRate');
      card.excludedCats = ['fuel', 'rent', 'tax'];
      card.cycleCapPoints = pts(txt(F(raw, 'cycleCeiling')));
      catCap('utilityTelecomGroceryCap', ['utilities', 'groceries']);
      var q = F(raw, 'quarterlyMilestone');
      if (q) { card.milestones.push({ id: 'ms_q', name: 'Quarterly spend bonus', target: money(txt(q)), period: 'quarter', points: pts(txt(q)) }); out.rules.push(Object.assign(prov(['quarterlyMilestone']), { ruleId: 'ms_q', label: 'Quarterly milestone' })); }
      feeFrom('annualFee');
      out.notModelled.push('Weekend dining 2X (daily cap) and SmartBuy 10X are not modelled.');
      catCap('insuranceCap', ['insurance']);
      out.missing.push('Point value is not in the sources.');
      out.aliases = ['diners', 'diners black', 'diners club black', 'hdfc diners'];
    } else if (raw.id === 'axis-magnus-burgundy') {
      card.excludedCats = ['utilities', 'insurance', 'fuel', 'tax'];
      out.assumptions.push('No rewards on utilities, insurance, fuel and government/tax payments (Axis T&C). Rent earns up to Rs 50,000 a month, which is not modelled.');
      var ce = txt(F(raw, 'currentEarn')), e27 = txt(F(raw, 'earnFrom2027-01-01'));
      card.baseRate = perRs(ce);
      var m2 = /;\s*(\d+)\s+per\s+Rs\s*(\d+)/.exec(ce), accel = m2 ? num(m2[1]) / num(m2[2]) * 100 : null, thr = money(ce.slice(ce.search(/up to/i)));
      var m3 = /to\s+(\d+)\s+per\s+Rs\s*(\d+)/i.exec(e27), accel27 = m3 ? num(m3[1]) / num(m3[2]) * 100 : null;
      var after = today >= '2027-01-01' && accel27 != null;
      var rate = after ? accel27 : accel, cap = null;
      // Axis worked example: 40,000 is the accelerated cap alone, not base plus accelerated
      if (after) { var cm = /capped at ([\d,]+)/i.exec(e27), lim = cm ? num(cm[1]) : null; if (lim) cap = { kind: 'bonus', amount: lim, period: 'month' }; }
      if (rate != null && thr != null) addRule({ cats: ['*'], rate: rate, name: (after ? 'Accelerated (from 1 Jan 2027)' : 'Accelerated above Rs 1.5 lakh'), minCycle: thr, cap: cap }, after ? ['currentEarn', 'earnFrom2027-01-01'] : ['currentEarn'], 'Accelerated earn above the monthly threshold');
      out.assumptions.push('The Rs 1.5 lakh threshold is a calendar-month limit on the bank page; here it is applied to your statement cycle, which is only close if your cycle matches the month.');
      out.assumptions.push(after ? 'Using the 1 Jan 2027 rates (24 per Rs 200 above the threshold).' : 'Using today\'s rates. They change on 1 Jan 2027 (24 per Rs 200 above the threshold).');
      out.missing.push('Accelerated cap before 2027 depends on your credit limit (not entered).');
      out.missing.push('Point value is not in the sources.');
      feeFrom('annualFee');
      var f27 = F(raw, 'annualFeeFrom2027-07-01');
      if (f27 && today >= '2027-07-01') { var nf = money(txt(f27)); if (nf) card.annualFee = nf; card.waiverSpend = null; card.waiverNote = 'From 1 Jul 2027 the waiver is based on total relationship value with Axis, not card spend, so spend progress is not shown.'; } else if (f27) out.notModelled.push('Annual fee rises to Rs 40,000 from 1 Jul 2027.');
      out.notModelled.push('Travel EDGE 60 per Rs 200 and partner transfers are portal-only and not modelled.');
      out.aliases = ['magnus', 'axis magnus', 'burgundy'];
    } else if (raw.id === 'icici-amazon-pay') {
      card.excludedCats = ['tax', 'rent', 'fuel'];
      var rt = txt(F(raw, 'rates'));
      card.baseRate = pct(rt, /(\d+(?:\.\d+)?)%\s+on other payments/i);
      var pr = pct(rt, /(\d+(?:\.\d+)?)%\s+on Amazon\.in for Prime/i), np = pct(rt, /(\d+(?:\.\d+)?)%\s+for non-Prime/i), pa = pct(rt, /(\d+(?:\.\d+)?)%\s+at\s+100\+/i);
      if (pr != null) addRule({ cats: ['*'], rate: pr, name: 'Amazon.in (Prime)', req: { merchant: 'amazon', prime: true } }, ['rates'], 'Amazon.in, Prime member');
      if (np != null) addRule({ cats: ['*'], rate: np, name: 'Amazon.in (non-Prime)', req: { merchant: 'amazon', prime: false } }, ['rates'], 'Amazon.in, not Prime');
      if (pa != null) addRule({ cats: ['*'], rate: pa, name: 'Amazon Pay partner merchants', req: { merchant: 'partner' } }, ['rates'], 'Amazon Pay partners');
      out.rules.push(Object.assign(prov(['rates']), { ruleId: 'base', label: 'Other payments' }));
      feeFrom('fees');
      out.missing.push('ICICI FAQ (medium confidence): no rewards on tax, rent, fuel, gold or Amazon EMI. Insurance and education are not mentioned, so they are assumed to earn.');
      out.notModelled.push('2% on digital products and gift cards on Amazon is not modelled.');
      out.aliases = ['amazon pay', 'amazon', 'amazon pay icici', 'icici amazon'];
    }
    // earn type and point value defaults are the module's job (shown as assumptions); keep the raw value here
    card.earnType = raw.earnType;
    card.redemptionRoutes = ROUTES[raw.id] || [];
    var hs = JSON.stringify([card.rules, card.baseRate, card.redemptionRoutes, card.excludedCats]), h = 5381;
    for (var hi = 0; hi < hs.length; hi++) h = ((h * 33) ^ hs.charCodeAt(hi)) >>> 0;
    card.kbHash = h.toString(36);
    if (raw.earnType === 'cashback') card.pointValue = 1;
    raw.openQuestions && raw.openQuestions.forEach(function () { });
    out.card = card;
    return out;
  }

  window.CardKB = { adapt: adapt, raw: RAW };
  window.CARD_KB = RAW.cards.map(function (c) { return adapt(c); });
  window.CARD_KB_META = { schemaVersion: RAW.schemaVersion, extractedOn: RAW.extractedOn, confidenceScale: RAW.confidenceScale };
})();
