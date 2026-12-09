// Monthly in-hand pay from annual CTC, India, new tax regime (FY 2025-26 slabs).
// This is a rough, transparent calculation, not tax advice. Assumptions:
//  - Basic pay = 50% of CTC (the Labour Codes floor for "wages").
//  - Employer PF and employee PF = 12% of basic, capped at the statutory
//    Rs 15,000/month wage ceiling (Rs 1,800/month each), the most common setup.
//  - Gratuity = 4.81% of basic, counted inside CTC.
//  - Standard deduction Rs 75,000. Section 87A rebate up to Rs 12 lakh taxable,
//    with marginal relief. Surcharge above Rs 50 lakh, 4% health and education cess.
//  - Professional tax Rs 2,400/year (varies by state).

const SLABS = [
  [400000, 0],
  [800000, 0.05],
  [1200000, 0.10],
  [1600000, 0.15],
  [2000000, 0.20],
  [2400000, 0.25],
  [Infinity, 0.30]
];

function slabTax(taxable) {
  let tax = 0;
  let prev = 0;
  for (const [limit, rate] of SLABS) {
    if (taxable <= prev) break;
    tax += (Math.min(taxable, limit) - prev) * rate;
    prev = limit;
  }
  return tax;
}

function incomeTax(taxable) {
  if (taxable <= 0) return 0;
  let tax = slabTax(taxable);
  // 87A rebate: no tax up to Rs 12 lakh taxable; marginal relief just above it.
  if (taxable <= 1200000) tax = 0;
  else tax = Math.min(tax, taxable - 1200000);

  let surchargeRate = 0;
  if (taxable > 20000000) surchargeRate = 0.25;      // capped at 25% in the new regime
  else if (taxable > 10000000) surchargeRate = 0.15;
  else if (taxable > 5000000) surchargeRate = 0.10;
  tax += tax * surchargeRate;

  return tax * 1.04; // cess
}

/** @param {number} ctcLpa annual CTC in lakhs @returns {number|null} rupees per month */
export function monthlyInHand(ctcLpa) {
  if (!Number.isFinite(ctcLpa) || ctcLpa <= 0) return null;
  const ctc = ctcLpa * 100000;
  const basic = ctc * 0.5;
  const pf = Math.min(basic, 180000) * 0.12;   // per side, per year
  const gratuity = basic * 0.0481;
  const gross = ctc - pf - gratuity;
  const professionalTax = 2400;
  const tax = incomeTax(gross - 75000);
  const net = gross - pf - professionalTax - tax;
  return Math.max(0, Math.round(net / 12 / 100) * 100);
}
