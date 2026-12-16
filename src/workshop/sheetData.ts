import {
  acceptsField,
  readSystems,
  rowLimit,
  type Field,
  type GameSystem,
  type Row,
} from '../engine/cartridge/systems.ts'
import { newKey } from './plannerModel.ts'

export type Records = Extract<GameSystem, { kind: 'table' | 'path' }>
export type Delimiter = 'auto' | ',' | '\t' | ';'
export type Operation = 'replace' | 'append' | 'match'
export type Sheet = { headers: string[]; rows: string[][]; delimiter: string; hasHeader: boolean }
export const maxSheetSize = 128 * 1024

// Count separators on the first populated record only. Commas inside a
// quoted label or a pasted tab-delimited description should not win.
function separator(text: string) {
  const seen = new Map([
    ['\t', 0],
    [',', 0],
    [';', 0],
  ])
  let inQuotes = false
  for (const c of text.replace(/^[\r\n]+/, '')) {
    if (c === '"') inQuotes = !inQuotes
    else if (!inQuotes && (c === '\n' || c === '\r')) break
    else if (!inQuotes && seen.has(c)) seen.set(c, seen.get(c)! + 1)
  }
  if (seen.get('\t')) return '\t'
  return seen.get(';')! > seen.get(',')! ? ';' : ','
}

// Prefix formula-like strings on export. Escape existing apostrophes too so
// our own CSV format can restore the exact text, including leading whitespace.
const needsEscape = (s: string) => /^'|^[\t\r\n]|^\s*[+=@\-＝＋＠－]/u.test(s)
function unescapeText(s: string) {
  return s.startsWith("'") && needsEscape(s.slice(1)) ? s.slice(1) : s
}
export function exportRows(system: Records) {
  const cell = (value: Row[string]) => {
    const safe = typeof value === 'string' && needsEscape(value) ? "'" + value : String(value)
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const labels = system.fields.map((f) => f.label)
  const headers = new Set(labels.map(normalize)).size === labels.length ? labels : system.fields.map((f) => f.key)
  return (
    '\ufeff' +
    [headers, ...system.value.map((row) => system.fields.map((f) => row[f.key]))]
      .map((row) => row.map(cell).join(','))
      .join('\r\n') +
    '\r\n'
  )
}
export function readSheet(source: string, format: Delimiter = 'auto', header = true, escaped = false): Sheet {
  if (source.length > maxSheetSize) throw Error('Keep the text under 128 KB.')
  const text = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
  if (!text.trim()) throw Error('Add a header and at least one row of values.')
  if (text.includes('\0')) throw Error('Choose a text file saved as UTF-8.')
  const delimiter = format === 'auto' ? separator(text) : format
  const output: string[][] = []
  let line: string[] = [],
    value = '',
    quoted = false,
    closed = false
  const finishCell = () => {
    if (line.length >= 24) throw Error('Use up to 24 source columns.')
    line.push(escaped ? unescapeText(value) : value)
    value = ''
    closed = false
  }
  for (let i = 0; i <= text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === undefined) throw Error('Close the quote in row ' + (output.length + 1) + '.')
      if (c === '"') {
        if (text[i + 1] === '"') {
          value += '"'
          i++
        } else {
          quoted = false
          closed = true
        }
      } else value += c
    } else if (c === '\n' || c === undefined) {
      if (!closed && !value && !line.length) continue
      finishCell()
      if (output.length && line.length !== output[0].length)
        throw Error(
          'Row ' +
            (output.length + 1) +
            ' has ' +
            line.length +
            ' columns. Expected ' +
            output[0].length +
            '. Check the separator and empty cells.',
        )
      output.push(line)
      if (output.length > rowLimit + (header ? 1 : 0)) throw Error('Use up to ' + rowLimit + ' rows of values.')
      line = []
    } else if (c === delimiter) finishCell()
    else if (closed)
      throw Error('Unexpected text after a closing quote in row ' + (output.length + 1) + '. Check the separator.')
    else if (c === '"' && value === '') quoted = true
    else value += c
  }
  if (!output.length || (header && output.length === 1))
    throw Error('Add at least one row of values below the headings.')
  const headers = header ? output.shift()!.map((s) => s.trim()) : output[0].map((_, i) => 'Column ' + (i + 1))
  return { headers, rows: output, delimiter, hasHeader: header }
}

const normalize = (label: string) => label.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/
function parseValue(field: Field, text: string, number: number) {
  const trimmed = text.trim()
  let value: Row[string] = text
  let hint = ''
  switch (field.type) {
    case 'text':
      hint = 'use at most 180 characters'
      break
    case 'number':
      value = decimal.test(trimmed) ? Number(trimmed) : NaN
      hint = 'use ' + field.min + ' to ' + field.max + ' in steps of ' + field.step
      break
    case 'color':
      value = trimmed
      hint = 'use a color such as #47ac83'
      break
    case 'toggle':
      if (/^(true|yes|on|1)$/i.test(trimmed)) value = true
      if (/^(false|no|off|0)$/i.test(trimmed)) value = false
      hint = 'use true, false, yes, no, 1 or 0'
      break
    case 'choice': {
      const options = field.options.filter((o) => normalize(o) === normalize(trimmed))
      if (!field.options.includes(text) && options.length === 1) value = options[0]
      hint = 'choose ' + field.options.join(', ')
    }
  }
  if (!acceptsField(field, value)) throw Error('Row ' + number + ' · ' + field.label + ' — ' + hint + '.')
  return value
}
export function suggestMatches(sheet: Sheet, fields: Field[]) {
  return fields.map((f, i) => {
    if (!sheet.hasHeader) return i < sheet.headers.length ? i : -1
    const same = sheet.headers.flatMap((name, n) =>
      [f.key, f.label].some((key) => normalize(key) === normalize(name)) ? [n] : [],
    )
    return same.length === 1 ? same[0] : -1
  })
}
function readValues(sheet: Sheet, fields: Field[], indexes: number[]) {
  const picked = indexes.filter((i) => i !== -1)
  if (
    fields.length !== indexes.length ||
    new Set(picked).size !== picked.length ||
    picked.some((i) => !Number.isInteger(i) || i < 0 || i >= sheet.headers.length)
  )
    throw Error('Assign each source column only once.')
  return sheet.rows.map((line, n) => {
    const row: Row = {}
    fields.forEach((field, i) => {
      if (indexes[i] !== -1) row[field.key] = parseValue(field, line[indexes[i]], n + (sheet.hasHeader ? 2 : 1))
    })
    return row
  })
}
export function importRows(sheet: Sheet, system: Records, indexes: number[], mode: Operation, key?: string) {
  const { fields, value } = system
  if (mode !== 'match' && indexes.some((i) => i === -1))
    throw Error('Choose a column for every field, or use Update matching rows.')
  const incoming = readValues(sheet, fields, indexes)
  let rows = incoming
  if (mode === 'append') rows = [...value, ...incoming]
  if (mode === 'match') {
    const field = fields.find((f) => f.key === key)
    if (!field || indexes[fields.indexOf(field)] === -1)
      throw Error('Choose a source column for the matching field.')
    if (indexes.filter((i) => i !== -1).length < 2) throw Error('Choose at least one more column to update.')
    const used = new Set<number>()
    rows = value.slice()
    incoming.forEach((row, i) => {
      const id = row[field.key]
      const at = value.findIndex((r) => r[field.key] === id)
      const line = 'Row ' + (i + (sheet.hasHeader ? 2 : 1)) + ' · ' + field.label
      if (String(id).trim() === '' || at < 0) throw Error(line + ' must match one existing entry exactly.')
      if (used.has(at) || value.some((r, j) => j !== at && r[field.key] === id))
        throw Error(line + ' is not unique. Choose a different matching field.')
      used.add(at)
      rows[at] = { ...value[at], ...row }
    })
  }
  if (rows.length > rowLimit) throw Error('This would exceed the ' + rowLimit + ' row limit.')
  if (system.kind === 'path' && rows.length < 2) throw Error('A route needs at least two points.')
  if (!readSystems([{ ...system, value: rows }])) throw Error('Shorten the table or check its values.')
  return rows
}

export function guessTypes(sheet: Sheet): Field['type'][] {
  return sheet.headers.map((name, i) => {
    const values = sheet.rows.map((row) => row[i])
    if (values.every((v) => /^#[a-f0-9]{6}$/i.test(v))) return 'color'
    if (values.every((v) => /^(true|false|yes|no)$/i.test(v))) return 'toggle'
    if (
      !/(^|\W)(id|code|zip|sku)(\W|$)/i.test(name) &&
      values.every((v) => /^-?(0|[1-9]\d*)(\.\d{1,6})?$/.test(v) && Math.abs(Number(v)) <= 1e6)
    )
      return 'number'
    return 'text'
  })
}
export function tableFromSheet(sheet: Sheet, types: Field['type'][], title: string, used: string[] = []): Records {
  const label = title.trim()
  if (!label || label.length > 80) throw Error('Choose a name up to 80 characters.')
  if (sheet.headers.length > 12 || types.length !== sheet.headers.length)
    throw Error('Use up to 12 columns for a new editor.')
  if (new Set(sheet.headers.map(normalize)).size !== sheet.headers.length)
    throw Error('Give each column a different heading.')
  const keys: string[] = []
  const fields: Field[] = sheet.headers.map((name, i): Field => {
    if (!name || name.length > 60) throw Error('Name column ' + (i + 1) + ' using 1 to 60 characters.')
    const key = newKey(name, keys, 'column')
    keys.push(key)
    const head = { key, label: name }
    const type = types[i]
    const values = sheet.rows.map((row) => row[i])
    if (type === 'number') {
      const dp = Math.max(...values.map((v) => v.trim().split('.')[1]?.length || 0))
      if (dp > 6 || !values.every((v) => decimal.test(v.trim()) && Math.abs(Number(v)) <= 1e6))
        throw Error(name + ' needs numbers from −1,000,000 to 1,000,000 with up to six decimal places.')
      const numbers = values.map(Number)
      const min = Math.min(0, Math.floor(Math.min(...numbers)))
      const max = Math.min(1e6, Math.max(100, Math.ceil(Math.max(...numbers) * 1.5)))
      return { ...head, type, min, max, step: Number((1 / 10 ** dp).toFixed(6)) }
    }
    if (type === 'choice') {
      const options = [...new Set(values)]
      if (options.length > 24 || options.some((v) => !v.trim() || v.length > 60))
        throw Error(name + ' needs up to 24 different choices of 1 to 60 characters.')
      return { ...head, type, options }
    }
    return { ...head, type }
  })
  const value = readValues(
    sheet,
    fields,
    fields.map((_, i) => i),
  )
  const table: Records = { key: newKey(label, used, 'table'), title: label, kind: 'table', fields, value }
  if (!readSystems([table])) throw Error('Shorten the table to fit the editor data limit.')
  return table
}
