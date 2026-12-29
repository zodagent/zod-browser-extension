// node test/temporal.test.js : the date / time normaliser of chrome/page.js
const fs = require('fs')
const src = fs.readFileSync(__dirname + '/../chrome/page.js', 'utf8')
const m = /const ZOD_MONTHS[\s\S]*?\n}\n\n/.exec(src)
if (!m) throw new Error('zodTemporalValue not found')
const zodTemporalValue = new Function(m[0] + '; return zodTemporalValue')()
const cases = [
  ['date', '2026-01-15', '2026-01-15'], ['date', '15/01/2026', '2026-01-15'], ['date', '01/15/2026', '2026-01-15'], ['date', 'Jan 15, 2026', '2026-01-15'],
  ['date', '15 January 2026', '2026-01-15'], ['date', '3/4/2026', '2026-03-04'], ['date', '2026-02-30', null], ['date', 'tomorrow', null],
  ['time', '15:30', '15:30'], ['time', '3pm', '15:00'], ['time', '3:05 PM', '15:05'], ['time', '12am', '00:00'], ['time', '25:00', null],
  ['datetime-local', '2026-01-15T15:30', '2026-01-15T15:30'], ['datetime-local', '15/01/2026 3pm', '2026-01-15T15:00'], ['datetime-local', 'Jan 15, 2026 at 9:05', '2026-01-15T09:05'],
  ['month', '2026-1', '2026-01'], ['month', 'March 2026', '2026-03'], ['month', 'soon', null], ['week', '2026-W03', '2026-W03'], ['week', '2026-3', null],
]
let bad = 0
for (const [type, input, want] of cases) {
  const r = zodTemporalValue(type, input)
  const got = r.error ? null : r.value
  if (got !== want) { bad++; console.log('FAIL', type, JSON.stringify(input), 'got', got, 'want', want) }
}
console.log(bad ? bad + ' failed' : cases.length + ' ok')
process.exit(bad ? 1 : 0)
