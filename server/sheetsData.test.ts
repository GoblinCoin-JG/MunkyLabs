import test from 'node:test'
import assert from 'node:assert/strict'
import {
  readSheet,
  exportRows,
  importRows,
  tableFromSheet,
  guessTypes,
  suggestMatches,
  type Records,
} from '../src/workshop/sheetData.ts'
import { crops, route } from '../tests/fixtures/systems.ts'
const market = crops as Records
const path = route as Records
test('spreadsheet reader handles mixed quoted punctuation, blank lines, escaped quotes, and local lists', () => {
  const sheet = readSheet('\uFEFF\r\n"Crop, name";Price;Notes\r\n"Dan""s";4;"First; second\r\nthird"\r\n')
  assert.equal(sheet.delimiter, ';')
  assert.deepEqual(sheet.headers, ['Crop, name', 'Price', 'Notes'])
  assert.deepEqual(sheet.rows, [['Dan"s', '4', 'First; second\nthird']])
  assert.deepEqual(readSheet('a,b\tc\td\n1\t2\t', 'auto', false).rows, [
    ['a,b', 'c', 'd'],
    ['1', '2', ''],
  ])
  assert.deepEqual(readSheet('\t1\n\t2', 'auto', false).rows, [
    ['', '1'],
    ['', '2'],
  ])
  for (const bad of [
    'a,b\nx',
    'ab,c\n"test" trailing,3',
    'a\n"unfinished',
    '\0name\n2',
    'a\n',
    'a\n' + 'b\n'.repeat(65),
    'a\n' + 'x'.repeat(128 * 1024),
  ])
    assert.throws(() => readSheet(bad))
})
test('CSV export protects spreadsheet-like strings and reopens them as ordinary text', () => {
  const labels = [
    '=sum(1,2)',
    '+hi',
    ' -open',
    '@tea',
    '\n=1',
    '\t0',
    "'hello",
    "'@tea",
    '"Oolong"',
    'Étoile, 3',
    'café\nau lait',
  ]
  const system = { ...market, value: labels.map((name) => ({ ...market.value[0], name })) }
  const csv = exportRows(system)
  assert.ok(csv.includes('"\'=sum(1,2)"'))
  assert.ok(csv.includes('"\' -open"'))
  const sheet = readSheet(csv, ',', true, true)
  assert.deepEqual(importRows(sheet, system, suggestMatches(sheet, market.fields), 'replace'), system.value)
})
test('unique partial updates are exact, typed, atomic and leave other fields unchanged', () => {
  const sheet = readSheet('Available,Crop,Sale price,Ignore\nNO,Squash,21,hi\nyes,Mint,9,skip')
  const columns = suggestMatches(sheet, market.fields)
  assert.deepEqual(columns, [1, 2, -1, -1, 0])
  const rows = importRows(sheet, market, columns, 'match', 'name')
  assert.deepEqual(rows, [{ ...market.value[0], price: 9 }, market.value[1], { ...market.value[2], price: 21 }])
  assert.deepEqual(
    market.value.map((r) => r.price),
    [4, 8, 6],
  )
  for (const bad of ['Mint,4\nMint,5', 'Mint,', 'mint,7', 'Mint,1.5', 'Plum,32', 'Pear,5', 'Mint,0x09']) {
    assert.throws(() => importRows(readSheet('Crop,price\n' + bad), market, [0, 1, -1, -1, -1], 'match', 'name'))
  }
  assert.throws(
    () => importRows(sheet, { ...market, value: [...market.value, market.value[0]] }, columns, 'match', 'name'),
    /unique/,
  )
  assert.throws(() => importRows(sheet, market, [1, 1, -1, -1, -1], 'match', 'name'), /once/)
  assert.throws(() => importRows(sheet, market, columns, 'append'), /every field/)
})
test('append and replace validate all rows and respect the minimum route length', () => {
  const list = readSheet('x,y,name\n15,16,Post')
  assert.throws(() => importRows(list, path, [0, 1, 2], 'replace'), /two points/)
  assert.equal(importRows(list, path, [0, 1, 2], 'append').at(-1)?.name, 'Post')
  const batch = readSheet('Crop,price,season,color,sell\nPear,14,SUMMER,#ffeeaa,true')
  assert.equal(importRows(batch, market, [0, 1, 2, 3, 4], 'replace')[0].season, 'Summer')
  assert.throws(
    () => importRows(batch, { ...market, value: Array(64).fill(market.value[0]) }, [0, 1, 2, 3, 4], 'append'),
    /64 row/,
  )
})
test('inference keeps identifiers and ambiguous data as text, and choice lists respect author overrides', () => {
  const sheet = readSheet(
    'Item ID\tCode\tSort\tWeight\tEnabled\tSwatch\tGrade\tconstructor\n331\t010\t003\t0.25\tYES\t#123abc\tA\t1\n332\t100\t102\t-1.753\tNO\t#420464\tB\t2',
  )
  const types = guessTypes(sheet)
  assert.deepEqual(types, ['text', 'text', 'text', 'number', 'toggle', 'color', 'text', 'number'])
  types[6] = 'choice'
  const table = tableFromSheet(sheet, types, 'Materials', ['materials'])
  assert.equal(table.key, 'materials2')
  assert.notEqual(table.fields.at(-1)?.key, 'constructor')
  assert.equal(table.value[1].weight, -1.753)
  assert.equal(table.value[1].enabled, false)
  assert.equal(table.value[0].sort, '003')
  assert.deepEqual(table.fields[6], { key: 'grade', label: 'Grade', type: 'choice', options: ['A', 'B'] })
  const duplicates = readSheet('ID,id\n1,2')
  assert.throws(() => tableFromSheet(duplicates, guessTypes(duplicates), 'Wrong'), /different heading/)
})
