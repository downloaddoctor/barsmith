import type { SeriesData } from '@barsmith/lang'
import type { Params, ScoreKey, Summary } from '../../../barsmith-backtester/src/experiments'

/** One unit of work for an optimizer worker. Every task carries the data it needs. */
export type WorkerTask =
  | {
      kind: 'eval'
      source: string
      data: SeriesData
      combos: Params[]
      by: ScoreKey
      minTrades: number
    }
  | { kind: 'once'; source: string; data: SeriesData; inputs: Params }
  | {
      kind: 'window'
      source: string
      data: SeriesData
      trainBars: number
      combos: Params[]
      by: ScoreKey
      minTrades: number
    }

export interface OnceResult {
  metrics: Summary
}

export interface WindowResult {
  inputs: Params
  train: Summary
  test: Summary
}
