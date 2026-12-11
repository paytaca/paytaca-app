/*
Copyright (c) 2023 XULU.TECH LLC. All Rights Reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS “AS IS” AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/
// Routing adapted from @cashlab/cauldron 1.0.2, copyright Hossein Zoda.
/*
MIT License

Copyright (c) Hossein Zoda

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
/* eslint-disable no-param-reassign, no-continue */
// Keep the trade search math in its direct, iterative form.
import { bigIntToCompactUint, encodeTransactionInput, encodeTransactionOutput, getDustThreshold, hexToBin } from 'bitauth-libauth-v3'
import type { PoolV0, TradeSummary } from '@cashlab/cauldron'
import type { Fraction } from '@cashlab/common'
import { poolUnlock, protocolOutput, retainedFee, maximumGuanacoWithdrawal } from './api'

export type LiquidityPool = PoolV0 | (Omit<PoolV0, 'version'> & { version: 'guanaco-v1'; feeLevel: number })
export type PoolTrade = { pool: LiquidityPool; supply_token_id: string; demand_token_id: string; supply: bigint; demand: bigint; trade_fee: bigint }
export type TradeResult = { entries: PoolTrade[]; summary: TradeSummary }
type CauldronTradeRequest = { supplyCategory: string; demandCategory: string; amount: bigint; target: 'supply' | 'demand' }
const POOL_V0_FEE_NUMERATOR = 3n
const POOL_V0_FEE_DENOMINATOR = 1000n
const DUST_RELAY_FEE = 1000n
const RATE_DENOMINATOR = 10_000_000_000_000n;
// V0 pool input plus replacement output, with the largest token encoding.
const POOL_SIZE = 197n;
const BCH = "BCH";

export class InsufficientCapitalInPools extends Error {
  override name = "InsufficientCapitalInPools";
}
class TradeMathError extends Error {}

type Pair = {
  a: bigint;
  b: bigint;
  aMin: bigint;
  bMin: bigint;
  feeInA: boolean;
  pool: LiquidityPool;
};
type PairTrade = { demand: bigint; supply: bigint; fee: bigint };
type RouteEntry = { pair: Pair; trade: PairTrade };
type RouteMode = CauldronTradeRequest["target"];

const ceilDiv = (a: bigint, b: bigint) => a / b + (a % b === 0n ? 0n : 1n);
const max = (...values: bigint[]) => values.reduce((a, b) => (a > b ? a : b));

function includeFee(target: bigint, initial: bigint, pool: LiquidityPool) {
  if (pool.version === "guanaco-v1") {
    const net = target - initial;
    let gross = net;
    for (;;) {
      const needed = net + retainedFee(pool, gross);
      if (needed === gross) {
        return initial + gross;
      }
      gross = needed;
    }
  }
  const amount = target - initial;
  // Smallest gross increase whose value after the rounded fee meets amount.
  return (
    initial +
    (amount * POOL_V0_FEE_DENOMINATOR - POOL_V0_FEE_NUMERATOR) /
      (POOL_V0_FEE_DENOMINATOR - POOL_V0_FEE_NUMERATOR)
  );
}

function leaveFee(target: bigint, initial: bigint, pool: LiquidityPool) {
  if (pool.version === "guanaco-v1") {
    const withdrawn = maximumGuanacoWithdrawal(pool, initial - target);
    return { value: initial - withdrawn, fee: retainedFee(pool, withdrawn) };
  }
  const amount = initial - target;
  // Largest withdrawal whose value plus the rounded fee fits within amount.
  const withdrawn =
    (amount * POOL_V0_FEE_DENOMINATOR + POOL_V0_FEE_DENOMINATOR - 1n) /
    (POOL_V0_FEE_DENOMINATOR + POOL_V0_FEE_NUMERATOR);
  return { value: initial - withdrawn, fee: retainedFee(pool, withdrawn) };
}

function assertTrade(
  pair: Pair,
  nextA: bigint,
  nextB: bigint,
  tradeFee: bigint
) {
  const invariant = pair.a * pair.b;
  if (nextB > pair.b || nextA * nextB < invariant) {
    throw new TradeMathError("invalid constant-product trade");
  }
  if (pair.feeInA) {
    if (
      (nextA - tradeFee) * nextB < invariant ||
      (nextA - 1n - tradeFee) * nextB >= invariant
    ) {
      throw new TradeMathError("invalid input fee");
    }
  } else if (
    nextA * (nextB - tradeFee) < invariant ||
    (nextA - 1n) * (nextB - tradeFee) >= invariant
  ) {
    throw new TradeMathError("invalid output fee");
  }
  if (!pair.feeInA) {
    const nextFee = retainedFee(pair.pool, pair.b - (nextB - 1n));
    if (nextB > pair.bMin && nextA * (nextB - 1n - nextFee) >= invariant) {
      throw new TradeMathError("invalid output rounding");
    }
  }
  if (
    nextA < pair.aMin ||
    nextB < pair.bMin ||
    nextA <= pair.a ||
    nextB >= pair.b
  ) {
    throw new TradeMathError("invalid trade bounds");
  }
}

function tradeForDemand(pair: Pair, amount: bigint): PairTrade | null {
  const invariant = pair.a * pair.b;
  const minimumB = pair.feeInA
    ? pair.bMin
    : pair.bMin - retainedFee(pair.pool, pair.b - pair.bMin);
  const preB = max(minimumB, pair.b - amount);
  const firstA = ceilDiv(invariant, preB);
  const nextB = max(minimumB, ceilDiv(invariant, firstA));
  if (nextB > preB) {
    throw new TradeMathError("demand exceeds pool capacity");
  }
  let nextA: bigint;
  let finalB: bigint;
  let tradeFee: bigint;
  if (pair.feeInA) {
    nextA = includeFee(firstA, pair.a, pair.pool);
    finalB = nextB;
    tradeFee = retainedFee(pair.pool, nextA - pair.a);
  } else {
    const reserved = leaveFee(nextB, pair.b, pair.pool);
    finalB = reserved.value;
    tradeFee = reserved.fee;
    nextA = ceilDiv(invariant, finalB - tradeFee);
  }
  assertTrade(pair, nextA, finalB, tradeFee);
  const supply = nextA - pair.a;
  const demand = pair.b - finalB;
  return demand > 0n && supply > 0n ? { demand, supply, fee: tradeFee } : null;
}

function tradeForSupply(pair: Pair, amount: bigint): PairTrade | null {
  const invariant = pair.a * pair.b;
  let nextA: bigint;
  let nextB: bigint;
  let tradeFee: bigint;
  if (pair.feeInA) {
    const preA = pair.a + amount - retainedFee(pair.pool, amount);
    nextB = ceilDiv(invariant, preA);
    const exactA = ceilDiv(invariant, nextB);
    if (exactA <= pair.a || nextB >= pair.b || nextB < pair.bMin) {
      return null;
    }
    nextA = includeFee(exactA, pair.a, pair.pool);
    tradeFee = retainedFee(pair.pool, nextA - pair.a);
  } else {
    const preA = pair.a + amount;
    const minimumB = pair.bMin - retainedFee(pair.pool, pair.b - pair.bMin);
    const preB = max(minimumB, ceilDiv(invariant, preA));
    const exactA = ceilDiv(invariant, preB);
    const exactB = max(minimumB, ceilDiv(invariant, exactA));
    const reserved = leaveFee(exactB, pair.b, pair.pool);
    nextB = reserved.value;
    tradeFee = reserved.fee;
    nextA = ceilDiv(invariant, nextB - tradeFee);
    if (pair.b - nextB <= 0n || nextB < pair.bMin) {
      return null;
    }
  }
  assertTrade(pair, nextA, nextB, tradeFee);
  const supply = nextA - pair.a;
  const demand = pair.b - nextB;
  if (supply > amount) {
    throw new TradeMathError("supply exceeds target");
  }
  return demand > 0n && supply > 0n ? { demand, supply, fee: tradeFee } : null;
}

type PoolSet = { pair: Pair; lower: bigint; upper: bigint };
type RatedTrade = PairTrade & { rate: Fraction };
type TradeCandidate = { pair: Pair; trade: PairTrade; bestGuess: bigint };

function averageRate(trade: PairTrade): Fraction {
  return {
    numerator: (trade.supply * RATE_DENOMINATOR) / trade.demand,
    denominator: RATE_DENOMINATOR,
  };
}

// Respect the integer reserve step when measuring the marginal price.
function tradeRate(pair: Pair, nextB: bigint) {
  const invariant = pair.a * pair.b;
  const nextA = ceilDiv(invariant, nextB);
  let priorA: bigint;
  let priorB: bigint;
  if (nextA - pair.a > pair.b - nextB) {
    priorB = nextB + 1n;
    priorA = ceilDiv(invariant, priorB);
  } else {
    priorA = nextA - 1n;
    priorB = ceilDiv(invariant, priorA);
  }
  const tipRate = ((nextA - priorA) * RATE_DENOMINATOR) / (priorB - nextB);
  const currentRate = (invariant * RATE_DENOMINATOR) / (nextB * nextB);
  const previousRate = max(
    tipRate,
    (invariant * RATE_DENOMINATOR) / (priorB * priorB)
  );
  return currentRate < previousRate ? currentRate : previousRate;
}

function sumTrades(trades: PairTrade[]) {
  const demand = trades.reduce((total, trade) => total + trade.demand, 0n);
  const supply = trades.reduce((total, trade) => total + trade.supply, 0n);
  return supply > 0n && demand > 0n
    ? {
        demand,
        supply,
        fee: trades.reduce((total, trade) => total + trade.fee, 0n),
      }
    : null;
}

function requiredSupplyToMaxOut(pair: Pair) {
  if (pair.bMin >= pair.b) {
    return 0n;
  }
  const nextA = ceilDiv(pair.a * pair.b, pair.bMin);
  if (nextA <= pair.a) {
    throw new TradeMathError("pool has no available supply");
  }
  return nextA - pair.a;
}

function sqrt(value: bigint) {
  if (value < 2n) {
    return value;
  }
  let root = 1n << BigInt(Math.ceil(value.toString(2).length / 2));
  let next = (root + value / root) / 2n;
  while (next < root) {
    root = next;
    next = (root + value / root) / 2n;
  }
  return root;
}

// Continuous price is K / B². Align its boundary to integer reserve steps,
// leaving the rounding interval for the exact search below.
function reserveBounds(pair: Pair, targetRate: bigint) {
  const invariant = pair.a * pair.b;
  const reserve = sqrt((invariant * RATE_DENOMINATOR) / (targetRate + 1n)) + 1n;
  const acceptedReserve = max(reserve, pair.bMin + 1n);
  const acceptedInput = (invariant - 1n) / (acceptedReserve - 1n);
  const accepted =
    acceptedInput > 0n ? ceilDiv(invariant, acceptedInput) : pair.b + 1n;
  // Rejection requires both possible preceding reserve steps below the boundary.
  const rejectedInput =
    reserve > 2n
      ? max(
          ceilDiv(invariant, reserve - 2n),
          ceilDiv(invariant, reserve - 1n) + 1n
        )
      : null;
  const rejected =
    rejectedInput === null ? 0n : (invariant - 1n) / (rejectedInput - 1n);
  return { accepted, rejected };
}

function approxDemand(
  pair: Pair,
  targetRate: bigint,
  lower: bigint,
  upper: bigint
) {
  if (lower < upper) {
    const bounds = reserveBounds(pair, targetRate);
    const accepted = pair.b - bounds.accepted;
    const rejected = pair.b - bounds.rejected;
    lower = max(lower, accepted < upper ? accepted : upper - 1n);
    upper = rejected < upper ? rejected : upper;
  }
  let best: bigint | null = null;
  const invariant = pair.a * pair.b;
  while (lower < upper) {
    const guess = lower + (upper - lower) / 2n;
    const preB = pair.b - guess;
    const nextA = ceilDiv(invariant, preB);
    const nextB = ceilDiv(invariant, nextA);
    if (nextB < pair.bMin) {
      throw new TradeMathError("demand route crossed reserve");
    }
    const rate = tradeRate(pair, nextB);
    if (rate > targetRate) {
      upper = guess;
    } else {
      lower = guess + 1n;
      best = guess;
    }
  }
  return best;
}

function minDemandTrade(pair: Pair, amount: bigint): PairTrade {
  const invariant = pair.a * pair.b;
  if (pair.b - amount < pair.bMin) {
    throw new TradeMathError("demand exceeds pool reserve");
  }
  let nextA: bigint;
  let nextB: bigint;
  let tradeFee: bigint;
  if (pair.feeInA) {
    const preB = pair.b - amount;
    const firstA = ceilDiv(invariant, preB);
    const exactB = ceilDiv(invariant, firstA);
    if (exactB > preB || exactB < pair.bMin) {
      throw new TradeMathError("invalid minimum demand trade");
    }
    nextA = includeFee(firstA, pair.a, pair.pool);
    nextB = exactB;
    tradeFee = retainedFee(pair.pool, nextA - pair.a);
  } else {
    const firstA = ceilDiv(
      invariant,
      pair.b - amount - retainedFee(pair.pool, amount)
    );
    const minimumB = pair.bMin - retainedFee(pair.pool, pair.b - pair.bMin);
    const exactB = max(minimumB, ceilDiv(invariant, firstA));
    const reserved = leaveFee(exactB, pair.b, pair.pool);
    nextB = reserved.value;
    tradeFee = reserved.fee;
    nextA = ceilDiv(invariant, nextB - tradeFee);
    if (nextB < pair.bMin || pair.b - nextB < amount) {
      throw new TradeMathError("demand exceeds pool reserve");
    }
  }
  assertTrade(pair, nextA, nextB, tradeFee);
  const demand = pair.b - nextB;
  if (demand < amount) {
    throw new TradeMathError("minimum demand was not met");
  }
  return { demand, supply: nextA - pair.a, fee: tradeFee };
}

type WorkingEntry = { pair: Pair; trade: PairTrade | null };
type StepEntry = WorkingEntry & { next: RatedTrade | null };

// Only one entry is consumed per step. A scan preserves the original
// first-pool tie break without sorting the entire market after each fill.
function bestNextStep(entries: StepEntry[], mode: RouteMode) {
  let best: { entry: StepEntry; next: RatedTrade } | null = null;
  for (const entry of entries) {
    const next = entry.next;
    if (next === null || next[mode] <= (entry.trade?.[mode] ?? 0n)) {
      continue;
    }
    if (best === null || next.rate.numerator < best.next.rate.numerator) {
      best = { entry, next };
    }
  }
  return best;
}

function fillDemand(
  initial: WorkingEntry[],
  requested: bigint,
  stepSize: bigint
): RouteEntry[] | null {
  if (stepSize <= 0n) {
    throw new TradeMathError("step size must be positive");
  }
  const entries: StepEntry[] = initial.map((entry) => ({
    ...entry,
    next: null,
  }));
  const totalAvailable = entries.reduce(
    (total, entry) =>
      total +
      max(
        0n,
        entry.pair.b -
          entry.pair.bMin -
          retainedFee(entry.pair.pool, entry.pair.b - entry.pair.bMin)
      ),
    0n
  );
  if (totalAvailable <= 0n) {
    return null;
  }
  let acquired = entries.reduce(
    (total, entry) => total + (entry.trade?.demand ?? 0n),
    0n
  );
  while (acquired < requested) {
    entries.forEach((entry) => {
      if (entry.next !== null) {
        return;
      }
      const step = max(
        1n,
        ((entry.pair.b - entry.pair.bMin) * stepSize) / totalAvailable
      );
      const nextDemand =
        (entry.trade?.demand ?? 0n) +
        (!entry.pair.feeInA ? (entry.trade?.fee ?? 0n) : 0n) +
        step;
      try {
        const trade = tradeForDemand(entry.pair, nextDemand);
        entry.next =
          trade === null ? null : { ...trade, rate: averageRate(trade) };
      } catch (error) {
        if (!(error instanceof TradeMathError)) {
          throw error;
        }
        entry.next = null;
      }
    });
    const candidate = bestNextStep(entries, "demand");
    if (candidate === null) {
      return null;
    }
    const { entry, next } = candidate;
    const addition = next.demand - (entry.trade?.demand ?? 0n);
    if (addition > requested - acquired) {
      const required = requested - acquired + (entry.trade?.demand ?? 0n);
      try {
        const trade = minDemandTrade(entry.pair, required);
        acquired += trade.demand - (entry.trade?.demand ?? 0n);
        entry.trade = trade;
      } catch (error) {
        if (error instanceof TradeMathError) {
          return null;
        }
        throw error;
      }
    } else {
      entry.trade = next;
      acquired += addition;
    }
    entry.next = null;
  }
  return entries.flatMap(({ pair, trade }) =>
    trade === null ? [] : [{ pair, trade }]
  );
}

function fillSupply(
  initial: WorkingEntry[],
  requested: bigint,
  stepSize: bigint
): RouteEntry[] | null {
  if (stepSize <= 0n) {
    throw new TradeMathError("step size must be positive");
  }
  const entries: StepEntry[] = initial.map((entry) => ({
    ...entry,
    next: null,
  }));
  const totalAvailable = entries.reduce(
    (total, entry) => total + requiredSupplyToMaxOut(entry.pair),
    0n
  );
  if (totalAvailable === 0n) {
    return null;
  }
  let acquired = entries.reduce(
    (total, entry) => total + (entry.trade?.supply ?? 0n),
    0n
  );
  while (acquired < requested) {
    entries.forEach((entry) => {
      if (entry.next !== null) {
        return;
      }
      const step =
        (requiredSupplyToMaxOut(entry.pair) * stepSize) / totalAvailable;
      let trade: PairTrade | null = null;
      if (step > 0n) {
        trade = tradeForSupply(entry.pair, (entry.trade?.supply ?? 0n) + step);
      }
      if (
        trade === null ||
        (entry.trade !== null && trade.demand === entry.trade.demand)
      ) {
        try {
          trade = minDemandTrade(entry.pair, (entry.trade?.demand ?? 0n) + 1n);
        } catch (error) {
          if (!(error instanceof TradeMathError)) {
            throw error;
          }
          trade = null;
        }
      }
      entry.next =
        trade === null ? null : { ...trade, rate: averageRate(trade) };
    });
    const candidate = bestNextStep(entries, "supply");
    if (candidate === null) {
      return null;
    }
    const { entry, next } = candidate;
    const addition = next.supply - (entry.trade?.supply ?? 0n);
    if (addition >= requested - acquired) {
      const required = requested - acquired + (entry.trade?.supply ?? 0n);
      const trade = tradeForSupply(entry.pair, required);
      if (
        trade !== null &&
        (entry.trade === null || trade.supply > entry.trade.supply)
      ) {
        acquired += trade.supply - (entry.trade?.supply ?? 0n);
        entry.trade = trade;
      }
      break;
    }
    entry.trade = next;
    acquired += addition;
    entry.next = null;
  }
  if (acquired > requested) {
    return null;
  }
  return entries.flatMap(({ pair, trade }) =>
    trade === null ? [] : [{ pair, trade }]
  );
}

function findTrade(
  pools: PoolSet[],
  amount: bigint,
  lower: bigint,
  upper: bigint,
  mode: RouteMode
) {
  let candidate: {
    trade: TradeCandidate[];
    summary: PairTrade;
    rate: bigint;
  } | null = null;
  while (lower < upper) {
    const guess = lower + (upper - lower) / 2n;
    const trades = pools.map((entry): TradeCandidate | null => {
      if (mode === "supply") {
        const result = approxSupply(
          entry.pair,
          guess,
          entry.lower,
          entry.upper
        );
        return result === null
          ? null
          : { pair: entry.pair, trade: result.trade, bestGuess: result.guess };
      }
      const bestGuess = approxDemand(
        entry.pair,
        guess,
        entry.lower,
        entry.upper
      );
      if (bestGuess === null) {
        return null;
      }
      const trade = tradeForDemand(entry.pair, bestGuess);
      if (trade === null) {
        throw new TradeMathError("derived demand trade is null");
      }
      return { pair: entry.pair, trade, bestGuess };
    });
    const next = trades.filter(
      (entry): entry is TradeCandidate => entry !== null
    );
    const nextSum = sumTrades(next.map((entry) => entry.trade));
    if (nextSum === null) {
      lower = guess + 1n;
      continue;
    }
    if (
      nextSum[mode] <= amount &&
      (candidate === null ||
        nextSum.demand > candidate.summary.demand ||
        (nextSum.demand === candidate.summary.demand &&
          nextSum.supply < candidate.summary.supply))
    ) {
      candidate = { trade: next, summary: nextSum, rate: guess };
    }
    if (nextSum[mode] < amount) {
      lower = guess + 1n;
      pools = pools.map((entry, index) => {
        const found = trades[index] as TradeCandidate | null;
        return found === null
          ? entry
          : { ...entry, lower: found.bestGuess - 1n };
      });
    } else {
      upper = guess;
      pools = pools.map((entry, index) => {
        const found = trades[index] as TradeCandidate | null;
        if (found === null) {
          return entry;
        }
        const limit =
          mode === "demand" ? entry.pair.b - entry.pair.bMin + 1n : entry.upper;
        const nextUpper =
          found.bestGuess + 1n < limit ? found.bestGuess + 1n : limit;
        return {
          ...entry,
          upper: mode === "demand" ? max(1n, nextUpper) : nextUpper,
        };
      });
    }
  }
  if (candidate === null) {
    return null;
  }
  const entries = candidate.trade.map(({ pair, trade }) => ({ pair, trade }));
  const remainder = amount - candidate.summary[mode];
  const trade =
    remainder > 0n
      ? mode === "demand"
        ? fillDemand(entries, amount, max(1n, remainder / 10n))
        : fillSupply(entries, amount, max(1n, remainder / 10n))
      : entries;
  return trade === null
    ? null
    : {
        trade,
        summary: sumTrades(trade.map((entry) => entry.trade))!,
        rate: candidate.rate,
      };
}

function eliminatePools(
  fixed: { supply: bigint; demand: bigint },
  input: RouteEntry[],
  amount: bigint,
  lowerRate: bigint,
  upperRate: bigint,
  mode: RouteMode
) {
  const change = (trade: PairTrade) => {
    if (trade.demand - fixed.demand <= 0n) {
      return null;
    }
    return (
      ((trade.supply + fixed.supply) * RATE_DENOMINATOR) /
        (trade.demand - fixed.demand) -
      (trade.supply * RATE_DENOMINATOR) / trade.demand
    );
  };
  const entries = input
    .map((item) => ({ item, value: change(item.trade) }))
    .filter(
      (
        entry
      ): entry is {
        item: WorkingEntry & { trade: PairTrade };
        value: bigint;
      } => entry.value !== null
    )
    .sort((left, right) =>
      left.value < right.value ? -1 : left.value > right.value ? 1 : 0
    )
    .map(({ item }) => item);
  const sum = sumTrades(entries.map((entry) => entry.trade));
  if (entries.length === 0 || sum === null) {
    return null;
  }
  const evaluate = (keepCount: number) => {
    const keep = entries.slice(0, keepCount);
    const eliminated = entries.length - keepCount;
    const result = findTrade(
      keep.map((entry) => ({
        pair: entry.pair,
        lower: entry.trade[mode],
        upper:
          mode === "demand"
            ? entry.pair.b - entry.pair.bMin
            : requiredSupplyToMaxOut(entry.pair),
      })),
      amount,
      lowerRate,
      upperRate,
      mode
    );
    if (result === null) {
      return null;
    }
    return {
      trade: result.trade,
      benefit:
        ((result.summary.supply - fixed.supply * BigInt(eliminated)) *
          RATE_DENOMINATOR) /
        (result.summary.demand + fixed.demand * BigInt(eliminated)),
    };
  };
  const average = (sum.supply * RATE_DENOMINATOR) / sum.demand;
  let selected: ReturnType<typeof evaluate> = null;
  // On large markets sample the optional pruning pass. The initial route
  // already considers every pool and meets the requested amount.
  const stride = Math.max(1, Math.ceil(entries.length / 16));
  for (let keep = 1; keep < entries.length; keep += stride) {
    const result = evaluate(keep);
    if (
      result !== null &&
      result.benefit < average &&
      (selected === null || result.benefit < selected.benefit)
    ) {
      selected = result;
    }
  }
  return selected;
}

function optimizeRoute(
  pairs: Pair[],
  input: RouteEntry[],
  amount: bigint,
  mode: RouteMode,
  feePerByte: bigint | number
) {
  if (pairs.length === 1) {
    return input;
  }
  // Keep the token quantity fixed. Reallocate it only when the BCH result
  // after the serialized pool inputs and outputs improves.
  const numerator = BigInt(feePerByte);
  const denominator = 1n;
  const isBuy = pairs[0]!.feeInA;
  const initialTrades = new Map(input.map(({ pair, trade }) => [pair, trade]));
  const entries = pairs.map((pair) => ({
    pair,
    trade: initialTrades.get(pair) ?? null,
  }));
  const selectedTrades = () =>
    entries.flatMap(({ pair, trade }) =>
      trade === null ? [] : [{ pair, trade }]
    );
  const inputSizes = pairs.map(
    (pair) =>
      encodeTransactionInput({
        outpointTransactionHash: pair.pool.outpoint.txhash,
        outpointIndex: pair.pool.outpoint.index,
        sequenceNumber: 0,
        unlockingBytecode: poolUnlock(pair.pool),
      }).length
  );
  const quantity = (trade: PairTrade | null) =>
    trade === null ? 0n : isBuy ? trade.demand : trade.supply;
  // Only the encoded token amount width changes a pool output's size.
  const outputSizes = pairs.map(() => new Map<number, number>());
  const cost = (index: number, trade: PairTrade | null) => {
    if (trade === null) {
      return 0n;
    }
    const pair = pairs[index]!;
    const tokenAmount = isBuy ? pair.b - trade.demand : pair.a + trade.supply;
    const amountBytes = bigIntToCompactUint(tokenAmount).length;
    let outputBytes = outputSizes[index]!.get(amountBytes);
    if (outputBytes === undefined) {
      outputBytes = encodeTransactionOutput({
        lockingBytecode: pair.pool.output.locking_bytecode,
        valueSatoshis: isBuy ? pair.a + trade.supply : pair.b - trade.demand,
        token: {
          category: hexToBin(pair.pool.output.token.token_id),
          amount: tokenAmount,
        },
      }).length;
      outputSizes[index]!.set(amountBytes, outputBytes);
    }
    return (
      (isBuy ? trade.supply : -trade.demand) * denominator +
      BigInt(inputSizes[index]! + outputBytes) * numerator +
      (pair.pool.version === "guanaco-v1"
        ? protocolOutput(pair.pool, isBuy ? trade.supply : trade.demand)
            .valueSatoshis *
            denominator +
          34n * numerator
        : 0n)
    );
  };
  const quote = (pair: Pair, tokens: bigint) => {
    if (tokens === 0n) {
      return null;
    }
    if (isBuy && tokens > pair.b - pair.bMin) {
      return undefined;
    }
    const trade = isBuy
      ? tradeForDemand(pair, tokens)
      : tradeForSupply(pair, tokens);
    return quantity(trade) === tokens ? trade : undefined;
  };
  const total = input.reduce((sum, entry) => sum + quantity(entry.trade), 0n);
  // Halving the transfer size handles large token balances without walking
  // every raw unit. Endpoints also test eliminating either pool entirely.
  let step = 1n;
  while (step < total) {
    step *= 2n;
  }
  let supply = input.reduce((sum, entry) => sum + entry.trade.supply, 0n);
  let demand = input.reduce((sum, entry) => sum + entry.trade.demand, 0n);
  // A quote runs on the wallet UI thread. Only spend bounded work refining
  // an already valid route, even if discovery returns a large market.
  let comparisonsLeft = 8192;
  while (step > 0n) {
    let hasImproved = true;
    while (hasImproved) {
      hasImproved = false;
      for (let left = 0; left < entries.length; left += 1) {
        for (let right = left + 1; right < entries.length; right += 1) {
          if (comparisonsLeft === 0) {
            return selectedTrades();
          }
          comparisonsLeft -= 1;
          const firstEntry = entries[left]!;
          const secondEntry = entries[right]!;
          const oldQuantity = quantity(firstEntry.trade);
          const combined = oldQuantity + quantity(secondEntry.trade);
          if (combined === 0n) {
            continue;
          }
          const oldDemand =
            (firstEntry.trade?.demand ?? 0n) +
            (secondEntry.trade?.demand ?? 0n);
          const oldSupply =
            (firstEntry.trade?.supply ?? 0n) +
            (secondEntry.trade?.supply ?? 0n);
          let bestCost = cost(left, firstEntry.trade) + cost(right, secondEntry.trade);
          const allocations = [
            0n,
            combined,
            oldQuantity - step,
            oldQuantity + step,
          ];
          for (let index = 0; index < allocations.length; index += 1) {
            const tokens = allocations[index]!;
            if (tokens < 0n || tokens > combined || tokens === oldQuantity) {
              continue;
            }
            const first = quote(firstEntry.pair, tokens);
            const second = quote(secondEntry.pair, combined - tokens);
            if (first === undefined || second === undefined) {
              continue;
            }
            const nextDemand =
              demand -
              oldDemand +
              (first?.demand ?? 0n) +
              (second?.demand ?? 0n);
            if (mode === "demand" && nextDemand < amount) {
              continue;
            }
            if (
              mode === "supply" &&
              supply -
                oldSupply +
                (first?.supply ?? 0n) +
                (second?.supply ?? 0n) >
                amount
            ) {
              continue;
            }
            const nextCost = cost(left, first) + cost(right, second);
            if (nextCost < bestCost) {
              bestCost = nextCost;
              firstEntry.trade = first;
              secondEntry.trade = second;
              hasImproved = true;
            }
          }
          supply +=
            (firstEntry.trade?.supply ?? 0n) +
            (secondEntry.trade?.supply ?? 0n) -
            oldSupply;
          demand +=
            (firstEntry.trade?.demand ?? 0n) +
            (secondEntry.trade?.demand ?? 0n) -
            oldDemand;
        }
      }
    }
    step /= 2n;
  }
  return selectedTrades();
}

function route(
  pairs: Pair[],
  target: bigint,
  mode: RouteMode,
  feePerByte: bigint | number,
  feePaidInDemand: boolean
) {
  const upperRate = max(
    ...pairs.map((pair) => {
      const b = pair.bMin;
      return ((pair.a + pair.b - b) * RATE_DENOMINATOR) / b + 1n;
    })
  );
  const poolFee = BigInt(feePerByte) * POOL_SIZE;
  const fixed = {
    supply: feePaidInDemand ? 0n : poolFee,
    demand: feePaidInDemand ? poolFee : 0n,
  };
  let candidate: RouteEntry[] | null = null;
  let lowerRate = 1n;
  if (pairs.length > 1) {
    const pools = pairs.map((pair) => ({
      pair,
      lower: 1n,
      upper:
        mode === "demand"
          ? pair.b - pair.bMin + 1n
          : requiredSupplyToMaxOut(pair),
    }));
    const result = findTrade(pools, target, 1n, upperRate, mode);
    if (result !== null) {
      lowerRate = result.rate;
      candidate = result.trade;
    }
    if (candidate !== null && candidate.length > 1 && feePerByte > 0n) {
      const optimized = eliminatePools(
        fixed,
        candidate,
        target,
        lowerRate,
        upperRate,
        mode
      );
      if (optimized !== null) {
        candidate = optimized.trade;
      }
    }
  }
  if (candidate === null) {
    candidate =
      mode === "demand"
        ? fillDemand(
            pairs.map((pair) => ({ pair, trade: null })),
            target,
            max(1n, target / 10n)
          )
        : fillSupply(
            pairs.map((pair) => ({ pair, trade: null })),
            target,
            max(1n, target / 10n)
          );
  }
  if (candidate === null) {
    throw new InsufficientCapitalInPools(
      "Not enough tokens available in input pools."
    );
  }
  return optimizeRoute(pairs, candidate, target, mode, feePerByte);
}

function approxSupply(
  pair: Pair,
  targetRate: bigint,
  lower: bigint,
  upper: bigint
) {
  if (lower < upper) {
    const bounds = reserveBounds(pair, targetRate);
    // Convert demand reserves to supply using the same fee-rounded trade math.
    const acceptedDemand = pair.b - bounds.accepted + 1n;
    if (
      acceptedDemand > 0n &&
      (pair.feeInA ||
        bounds.accepted - 1n - retainedFee(pair.pool, acceptedDemand) > 0n)
    ) {
      const accepted = minDemandTrade(pair, acceptedDemand).supply - 1n;
      lower = max(lower, accepted < upper ? accepted : upper - 1n);
    }
    const rejectedDemand = pair.b - bounds.rejected;
    if (
      bounds.rejected >= pair.bMin &&
      rejectedDemand > 0n &&
      (pair.feeInA ||
        bounds.rejected - retainedFee(pair.pool, rejectedDemand) > 0n)
    ) {
      const rejected = minDemandTrade(pair, rejectedDemand).supply;
      upper = rejected < upper ? rejected : upper;
    }
  }
  let best: { trade: PairTrade; guess: bigint } | null = null;
  while (lower < upper) {
    const guess = lower + (upper - lower) / 2n;
    const trade = tradeForSupply(pair, guess);
    if (trade === null) {
      lower = guess + 1n;
      continue;
    }
    const nextB = pair.b - trade.demand;
    const rate = tradeRate(pair, nextB);
    if (rate > targetRate) {
      upper = guess;
    } else {
      lower = guess + 1n;
      best = { trade, guess };
    }
  }
  return best;
}

function preparePairs(
  supplyTokenId: string,
  demandTokenId: string,
  pools: LiquidityPool[]
) {
  if (supplyTokenId === BCH && demandTokenId === BCH) {
    throw new TradeMathError("one side of a trade must be BCH");
  }
  return pools.map((pool): Pair => {
    if (demandTokenId === BCH) {
      if (pool.output.token.token_id !== supplyTokenId) {
        throw new TradeMathError("input pools have an unexpected token");
      }
      return {
        a: pool.output.token.amount,
        b: pool.output.amount,
        aMin: 1n,
        bMin: minimumPoolReserve(pool),
        feeInA: false,
        pool,
      };
    }
    if (supplyTokenId !== BCH) {
      throw new TradeMathError("one side of a trade must be BCH");
    }
    if (pool.output.token.token_id !== demandTokenId) {
      throw new TradeMathError("input pools have an unexpected token");
    }
    return {
      a: pool.output.amount,
      b: pool.output.token.amount,
      aMin: minimumPoolReserve(pool),
      bMin: 1n,
      feeInA: true,
      pool,
    };
  });
}

function minimumPoolReserve(pool: LiquidityPool) {
  const output = {
    lockingBytecode: pool.output.locking_bytecode,
    valueSatoshis: pool.output.amount,
    token: {
      category: hexToBin(pool.output.token.token_id),
      amount: pool.output.token.amount,
    },
  };
  const invariant = output.valueSatoshis * output.token.amount;
  let minimum = getDustThreshold(output, DUST_RELAY_FEE);
  const maxTokenAmount = 0x7fffffffffffffffn;
  const reserveForTokenLimit = ceilDiv(invariant, maxTokenAmount);
  let maximum = max(
    getDustThreshold({ ...output, token: { ...output.token, amount: maxTokenAmount } }, DUST_RELAY_FEE),
    reserveForTokenLimit + retainedFee(pool, output.valueSatoshis)
  );
  while (minimum < maximum) {
    const reserve = (minimum + maximum) / 2n;
    const withdrawn = output.valueSatoshis - reserve;
    const outputFee = withdrawn > 0n ? retainedFee(pool, withdrawn) : 0n;
    const effectiveReserve = reserve - outputFee;
    if (effectiveReserve < reserveForTokenLimit) {
      minimum = reserve + 1n;
    } else {
      const tokenAmount = ceilDiv(invariant, effectiveReserve);
      const dust = getDustThreshold(
        { ...output, token: { ...output.token, amount: tokenAmount } },
        DUST_RELAY_FEE
      );
      if (reserve < dust) {
        minimum = reserve + 1n;
      } else {
        maximum = reserve;
      }
    }
  }
  return minimum;
}

function summarize(entries: RouteEntry[]): TradeSummary {
  if (entries.length === 0) {
    throw new InsufficientCapitalInPools();
  }
  const demand = entries.reduce(
    (total, entry) => total + entry.trade.demand,
    0n
  );
  const supply = entries.reduce(
    (total, entry) => total + entry.trade.supply,
    0n
  );
  return {
    demand,
    supply,
    rate: {
      numerator: (supply * RATE_DENOMINATOR) / demand,
      denominator: RATE_DENOMINATOR,
    },
    trade_fee: entries.reduce((total, entry) => total + entry.trade.fee, 0n),
  };
}

export function quoteTrade({
  supplyCategory,
  demandCategory,
  amount,
  target,
  pools,
  feePerByte,
}: CauldronTradeRequest & {
  pools: LiquidityPool[];
  feePerByte: bigint | number;
}): TradeResult {
  if (feePerByte < 0n) {
    throw new TradeMathError("fee must be non-negative");
  }
  if (amount <= 0n) {
    throw new TradeMathError("amount must be greater than zero");
  }
  if (pools.length === 0) {
    throw new InsufficientCapitalInPools("Nothing available to trade.");
  }
  const pairs = preparePairs(supplyCategory, demandCategory, pools)
    .filter(pair => pair.b > pair.bMin && (pair.feeInA || pair.a < 0x7fffffffffffffffn));
  if (!pairs.length) throw new InsufficientCapitalInPools("No usable reserve for this direction.");
  const entries = route(
    pairs,
    amount,
    target,
    feePerByte,
    demandCategory === BCH
  );
  return {
    entries: entries.map(({ pair, trade }) => ({
      pool: pair.pool,
      supply_token_id: supplyCategory,
      demand_token_id: demandCategory,
      supply: trade.supply,
      demand: trade.demand,
      trade_fee: trade.fee,
    })),
    summary: summarize(entries),
  };
}
