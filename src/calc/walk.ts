export interface WalkInput {
  durationS: number
  distanceKm: number
  weightKg: number
  /** Total climb in metres. Spread over the whole distance as an average grade. */
  elevationGainM?: number
}

export interface WalkResult {
  speedKmh: number
  /** Seconds per kilometre. */
  paceS: number
  grade: number
  /** Gross VO2 in ml/kg/min from the ACSM walking equation. */
  vo2: number
  met: number
  kcalGross: number
  /** Gross minus the 3.5 ml/kg/min resting term. */
  kcalActive: number
  /** The ACSM equation is validated for 50–100 m/min (3–6 km/h). */
  inAcsmRange: boolean
  compendiumMet: number
  compendiumKcal: number
}

// 2024 Adult Compendium, walking on a level, firm surface. [upper mph bound, MET]
const COMPENDIUM: [number, number][] = [
  [2.0, 2.3], // 17151 under 2.0 mph
  [2.5, 2.8], // 17152 2.0–2.4 mph
  [2.8, 3.0], // 17170 2.5 mph
  [3.5, 3.8], // 17190 2.8–3.4 mph
  [4.0, 4.8], // 17200 3.5–3.9 mph
  [4.5, 5.5], // 17220 4.0–4.4 mph
  [5.0, 7.0], // 17230 4.5–4.9 mph
  [Infinity, 8.5], // 17231 5.0–5.5 mph
]

export function compendiumWalkMet(speedKmh: number): number {
  const mph = speedKmh / 1.609344
  return COMPENDIUM.find(([limit]) => mph < limit)![1]
}

/**
 * ACSM walking equation:
 * VO2 = 3.5 + 0.1 × S + 1.8 × S × G   (S in m/min, G as a fraction)
 * kcal = VO2 × kg × minutes × 5 ÷ 1000
 *
 * On a loop the climb happens on part of the route; costing it as gain ÷ distance
 * over the whole walk gives the same total, with descents treated as level.
 */
export function walk(input: WalkInput): WalkResult | null {
  const { durationS, distanceKm, weightKg } = input
  if (!(durationS > 0) || !(distanceKm > 0) || !(weightKg > 0)) return null
  const minutes = durationS / 60
  const metresPerMin = (distanceKm * 1000) / minutes
  const grade = Math.max(0, (input.elevationGainM ?? 0) / (distanceKm * 1000))

  const vo2 = 3.5 + 0.1 * metresPerMin + 1.8 * metresPerMin * grade
  const toKcal = (v: number) => (v * weightKg * minutes * 5) / 1000
  const speedKmh = distanceKm / (durationS / 3600)
  const compendiumMet = compendiumWalkMet(speedKmh)

  return {
    speedKmh,
    paceS: durationS / distanceKm,
    grade,
    vo2,
    met: vo2 / 3.5,
    kcalGross: toKcal(vo2),
    kcalActive: toKcal(vo2 - 3.5),
    inAcsmRange: metresPerMin >= 50 && metresPerMin <= 100,
    compendiumMet,
    compendiumKcal: compendiumMet * weightKg * (durationS / 3600),
  }
}
