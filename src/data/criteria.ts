export interface Criterion {
  key: string;
  label: string;
}

export const INCLUSION_CRITERIA: Criterion[] = [
  { key: 'age18', label: 'Age ≥18 years' },
  { key: 'newlyDiagnosed', label: 'Newly diagnosed, drug-naïve pulmonary TB' },
  { key: 'hrze', label: 'Prescribed standard first-line fixed-dose HRZE regimen' },
  { key: 'willingAdmission', label: 'Willing to be admitted for 24-h PK intensive sampling at Day 8 (+2)' },
  { key: 'consent', label: 'Written informed consent provided before any study procedure' },
];

/** Other screening checks: each has one answer that allows enrollment. */
export interface OtherCriterion extends Criterion {
  need: 'yes' | 'no';
  /** Also offers "Not done" (stored as is; it does not allow enrollment). */
  allowNotDone?: boolean;
}

export const OTHER_CRITERIA: OtherCriterion[] = [
  { key: 'severeComorbidity', label: 'Any severe comorbidity', need: 'no' },
  { key: 'sputumAfb', label: 'Sputum AFB positive', need: 'yes', allowNotDone: true },
  { key: 'catchment', label: 'Catchment feasible', need: 'yes' },
];

/** The enrollment ID as shown: STB-001, STB-002 … (a serial number given when Module 2 is locked as successfully enrolled). */
export const formatEnrollmentId = (n: number) => `STB-${String(n).padStart(3, '0')}`;
/** The serial number in a typed enrollment ID: "STB-001", "STB001", "001" or "1" → 1; anything else → null. */
export const parseEnrollmentId = (text: string): number | null => {
  const m = /^(?:STB-?)?(\d{1,6})$/i.exec(text.trim());
  return m ? Number(m[1]) : null;
};

export const EXCLUSION_CRITERIA: Criterion[] = [
  { key: 'eptb', label: 'Extra-pulmonary TB' },
  { key: 'hiv', label: 'Known HIV co-infection' },
  { key: 'rifResistance', label: 'Baseline Rifampicin resistance (CBNAAT / TrueNat / LPA)' },
  { key: 'critical', label: 'Critical illness requiring ICU / emergency resuscitation' },
  { key: 'hepatic', label: 'Significant hepatic dysfunction (AST/ALT >3× ULN or total bilirubin >2× ULN)' },
  { key: 'renal', label: 'Significant renal impairment (creatinine >2.0 mg/dL or eGFR <50 mL/min)' },
  { key: 'cardiac', label: 'Serious cardiac arrhythmia or QTc >450 ms (male) / >470 ms (female)' },
];
