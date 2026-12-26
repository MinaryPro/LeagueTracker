import type { Game } from './model.ts'

export function parseText(input: string, champions: string[] = []) {
  const text = input.replace(/\u00a0/g, ' ').replace(/(\d),(\d)/g, '$1.$2')
  const values: Partial<Game> = {}
  const kdas = Array.from(text.matchAll(/\b(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,3})\b/g))
  if (kdas.length === 1) [values.k, values.d, values.a] = kdas[0].slice(1).map(Number)
  const wins = /\b(victoire|victory|win)\b/i.test(text),
    losses = /\b(d[ée]faite|defeat|loss)\b/i.test(text)
  if (wins !== losses) values.result = wins ? 'win' : 'loss'
  const lp = text.match(/([+-]\s*\d+)\s*(?:LP|PL)\b/i)
  if (lp) values.lp = Number(lp[1].replace(/\s/g, ''))
  const duration = text.match(/\b(\d{1,2}):([0-5]\d)\b/)
  if (duration) values.duration = +duration[1] * 60 + +duration[2]
  const label = text.match(/\bchampion\s*[:=]\s*([\p{L}'’. -]+?)(?=\s+\d|[,;\n]|$)/iu)
  const normalized = ' ' + text.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' '
  const names = champions.filter((n) => normalized.includes(' ' + n.toLowerCase() + ' '))
  if (names.length === 1) values.champion = names[0]
  else if (label) values.champion = label[1].trim()
  else {
    const leading = text.match(
      /^\s*([\p{L}'’.-]+(?: [\p{L}’'-]+)?)\s*[·|]\s*(?:victoire|victory|win|d[ée]faite|loss|defeat)\b/iu,
    )
    if (leading) values.champion = leading[1]
  }
  const fields = [
    ['csm', /(\d+(?:\.\d+)?)\s*cs\s*\/\s*min|cs\s*\/\s*min\s*[:=]?\s*(\d+(?:\.\d+)?)/i],
    ['vision', /vision(?: score)?\s*[:=]?\s*(\d+)|(\d+)\s*vision/i],
    ['gold', /gold\s*[:=]?\s*(\d+)\b(?![.k])|(\d+)\s*gold/i],
    [
      'dmg',
      /(?:damage|dmg|d[ée]g[âa]ts)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*k|(\d+(?:\.\d+)?)\s*k\s*(?:damage|dmg|d[ée]g[âa]ts)/i,
    ],
    ['cs', /\b(\d+)\s*cs\b(?!\s*\/)|\bcs\s*[:=]\s*(\d+)/i],
  ] as const
  for (const [field, regex] of fields) {
    const m = text.match(regex)
    if (m) values[field] = Number(m[1] ?? m[2])
  }
  return values
}
