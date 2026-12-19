/** Joules in one kilocalorie. */
export const J_PER_KCAL = 4184

/** Gross efficiency at which 1 kJ of pedal work ≈ 1 kcal burned (4.184 × 0.24 ≈ 1). */
export const DEFAULT_EFFICIENCY = 0.24

export interface BikeInput {
  durationS: number
  /** Console kcal, taken as gross energy burned. */
  consoleKcal: number
  /** Console distance. Optional: a stationary bike's distance is its own estimate. */
  distanceKm?: number
  weightKg?: number
  /** Share of burned energy that reaches the pedals, 0.18–0.26. */
  efficiency?: number
}

export interface BikeResult {
  avgWatts: number
  workKj: number
  kcalGross: number
  /** Gross minus resting (1 MET ≈ 1 kcal per kg per hour). Null without body weight. */
  kcalActive: number | null
  wattsPerKg: number | null
  speedKmh: number | null
  /** ACSM leg-cycling estimate for the same average power, as a cross-check. */
  acsmKcal: number | null
}

/**
 * Average power from the kcal on a bike console.
 * W = kcal × 4184 × efficiency ÷ seconds
 */
export function bike(input: BikeInput): BikeResult | null {
  const { durationS, consoleKcal } = input
  if (!(durationS > 0) || !(consoleKcal > 0)) return null
  const eff = input.efficiency && input.efficiency > 0 ? input.efficiency : DEFAULT_EFFICIENCY
  const kg = input.weightKg && input.weightKg > 0 ? input.weightKg : null
  const hours = durationS / 3600

  const workJ = consoleKcal * J_PER_KCAL * eff
  const avgWatts = workJ / durationS

  let acsmKcal: number | null = null
  if (kg) {
    // ACSM: VO2 (ml/kg/min) = 7 + 10.8 × W/kg; about 5 kcal per litre of O2.
    const vo2 = 7 + (10.8 * avgWatts) / kg
    acsmKcal = ((vo2 * kg * 5) / 1000) * (durationS / 60)
  }

  return {
    avgWatts,
    workKj: workJ / 1000,
    kcalGross: consoleKcal,
    kcalActive: kg ? Math.max(0, consoleKcal - kg * hours) : null,
    wattsPerKg: kg ? avgWatts / kg : null,
    speedKmh: input.distanceKm && input.distanceKm > 0 ? input.distanceKm / hours : null,
    acsmKcal,
  }
}
