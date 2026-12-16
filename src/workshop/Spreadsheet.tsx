import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Download, Sheet as SheetIcon, Upload } from 'lucide-react'
import type { Field, GameSystem, Row } from '../engine/cartridge/systems'
import { readSystems } from '../engine/cartridge/systems'
import { download } from '../model'
import { Modal } from '../ui'
import {
  exportRows,
  guessTypes,
  importRows,
  maxSheetSize,
  readSheet,
  suggestMatches,
  tableFromSheet,
  type Delimiter,
  type Operation,
  type Records,
  type Sheet,
} from './sheetData'
import './spreadsheet.css'

type Target = { system: Records; systems: GameSystem[]; change: (rows: Row[]) => void }
type Source = { used: string[]; create: (table: Records) => void }
type Props = { close: () => void } & (Target | Source)
const names = { text: 'Text', number: 'Number', toggle: 'Switch', color: 'Color', choice: 'Choice list' }
const delimiters = { auto: 'Detect', ',': 'Comma', '\t': 'Tab', ';': 'Semicolon' }
const replace = <T,>(items: T[], index: number, value: T) => items.map((v, i) => (i === index ? value : v))

function Preview({ table, previous }: { table: Records; previous?: Records }) {
  const { fields, value } = table
  const differs = (index: number, key: string) => !!previous && previous.value[index]?.[key] !== value[index][key]
  const count = value.filter((_, i) => fields.some((f) => differs(i, f.key))).length
  const removed = previous ? Math.max(0, previous.value.length - value.length) : 0
  return (
    <div className="sh-preview">
      <div className="sh-line">
        <strong>
          Preview · {value.length} {value.length === 1 ? 'row' : 'rows'}
        </strong>
        {previous ? (
          <small>
            {count} changed or new{removed > 0 ? ' · ' + removed + ' removed' : ''} · Highlights show differences
            by position
          </small>
        ) : (
          <small>Adjust names and ranges in the editor plan.</small>
        )}
      </div>
      <div className="sh-scroll" role="region" aria-label="Spreadsheet preview" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>#</th>
              {fields.map((f) => (
                <th scope="col" key={f.key}>
                  {f.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {value.map((row, i) => (
              <tr key={i}>
                <th scope="row">{i + 1}</th>
                {fields.map((f) => {
                  const v = row[f.key]
                  return (
                    <td key={f.key} data-label={f.label} data-changed={differs(i, f.key)}>
                      {f.type === 'color' && <span className="sh-swatch" style={{ backgroundColor: String(v) }} />}
                      {typeof v === 'boolean' ? (v ? 'On' : 'Off') : String(v)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function parse(
  text: string,
  format: Delimiter,
  header: boolean,
  escaped: boolean,
): { sheet?: Sheet; issue?: string } {
  if (!text.trim()) return {}
  try {
    return { sheet: readSheet(text, format, header, escaped) }
  } catch (e) {
    return { issue: (e as Error).message }
  }
}
function configure(
  sheet: Sheet | undefined,
  props: Props,
  indexes: number[],
  mode: Operation,
  key: string,
  types: Field['type'][],
  title: string,
): { table?: Records; issue?: string } {
  if (!sheet) return {}
  try {
    if ('create' in props) return { table: tableFromSheet(sheet, types, title, props.used) }
    const value = importRows(sheet, props.system, indexes, mode, key)
    const table = { ...props.system, value }
    if (!readSystems(props.systems.map((s) => (s.key === table.key ? table : s))))
      throw Error('The game would exceed its editor data limit. Remove some rows or shorten the text.')
    if (JSON.stringify(value) === JSON.stringify(props.system.value))
      return { issue: 'All values already match the table.' }
    return { table }
  } catch (e) {
    return { issue: (e as Error).message }
  }
}

export function SpreadsheetDialog(props: Props) {
  const target = 'system' in props ? props.system : undefined
  const [text, setText] = useState(''),
    [title, name] = useState('My table'),
    [issue, warn] = useState('')
  const [format, select] = useState<Delimiter>('auto'),
    [header, head] = useState(true),
    [escaped, escape] = useState(false)
  const [mode, operation] = useState<Operation>('append')
  const [key, choose] = useState((target?.fields.find((f) => f.type === 'text') || target?.fields[0])?.key || '')
  const [assign, map] = useState<{ columns: string; values: number[] }>(),
    [selected, type] = useState<{ columns: string; values: Field['type'][] }>()
  const [loading, loadingFile] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const result = useMemo(() => parse(text, format, header, escaped), [text, format, header, escaped])
  const { sheet } = result
  const columns = JSON.stringify(sheet?.headers || [])
  const indexes =
    sheet && target ? (assign?.columns === columns ? assign.values : suggestMatches(sheet, target.fields)) : []
  const types = sheet && !target ? (selected?.columns === columns ? selected.values : guessTypes(sheet)) : []
  const { table, issue: invalid } = configure(sheet, props, indexes, mode, key, types, title)
  const error = issue || result.issue || invalid
  const unused = sheet && target ? sheet.headers.filter((_, i) => !indexes.includes(i)).length : 0
  function reset() {
    map(undefined)
    type(undefined)
    warn('')
  }
  async function read(file: File) {
    loadingFile(true)
    try {
      if (file.size > maxSheetSize) throw Error('Choose a CSV or TSV under 128 KB.')
      if (!/\.(?:csv|tsv|txt)$/i.test(file.name))
        throw Error('Save the sheet as CSV or TSV, or paste the cells directly.')
      let body = ''
      try {
        body = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      } catch {
        throw Error('Open a UTF-8 text file or paste the cells directly.')
      }
      const portable = /\.munky\.csv$/i.test(file.name)
      if (!target) name(file.name.replace(/(?:\.munky)?\.[^.]+$/, '').slice(0, 80) || 'My table')
      select(portable ? ',' : /\.tsv$/i.test(file.name) ? '\t' : 'auto')
      head(true)
      escape(portable)
      setText(body)
      reset()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      loadingFile(false)
    }
  }
  const heading = target ? 'Spreadsheet · ' + target.title : 'Plan from a spreadsheet'
  return (
    <Modal title={heading} wide close={props.close}>
      <div className="sh-main">
        <div className="sh-line">
          <div className="sh-source">
            <strong>Paste cells or choose a file</strong>
            <small>CSV or TSV · UTF-8 · Up to 64 rows{!target ? ' and 12 columns' : ''}. Imported locally.</small>
          </div>
          <div className="sh-group">
            <input
              hidden
              ref={input}
              type="file"
              accept=".csv,.tsv,.txt"
              aria-label="Spreadsheet file"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void read(file)
                e.target.value = ''
              }}
            />
            {target && (
              <button
                className="ml-btn"
                onClick={() => download(exportRows(target), target.key + '.munky.csv', 'text/csv;charset=utf-8')}
              >
                <Download />
                Export CSV
              </button>
            )}
            <button className="ml-btn" disabled={loading} onClick={() => input.current?.click()}>
              <Upload />
              {loading ? 'Reading…' : 'Open file'}
            </button>
          </div>
        </div>
        <textarea
          aria-label="Spreadsheet cells"
          disabled={loading}
          spellCheck={false}
          placeholder={
            target
              ? target.fields.map((f) => f.label).join('\t')
              : 'Gem\tValue\tColor\nAmber\t4\t#e78349\nJade\t8\t#529b87'
          }
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            warn('')
          }}
        />
        <div className="sh-group">
          <label>
            Separator
            <select
              aria-label="Separator"
              value={format}
              onChange={(e) => {
                select(e.target.value as Delimiter)
                reset()
              }}
            >
              {Object.entries(delimiters).map(([value, label]) => (
                <option key={value} value={value}>
                  {label + (value === 'auto' && sheet ? ' · ' + delimiters[sheet.delimiter as Delimiter] : '')}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={header}
              onChange={(e) => {
                head(e.target.checked)
                reset()
              }}
            />
            First row has headings
          </label>
          {(escaped || text.includes("'")) && (
            <label>
              <input
                type="checkbox"
                checked={escaped}
                onChange={(e) => {
                  escape(e.target.checked)
                  reset()
                }}
              />
              Restore protected text from MunkyLabs
            </label>
          )}
        </div>
        {target ? (
          <div className="sh-group sh-settings">
            <label>
              Import as
              <select aria-label="Import as" value={mode} onChange={(e) => operation(e.target.value as Operation)}>
                <option value="append">Add to the end</option>
                <option value="match">Update matching rows</option>
                <option value="replace">Replace all rows</option>
              </select>
            </label>
            {mode === 'match' && (
              <label>
                Match by
                <select aria-label="Match by" value={key} onChange={(e) => choose(e.target.value)}>
                  {target.fields.map((f) => (
                    <option value={f.key} key={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {mode === 'replace' ? (
              <small>This replaces all {target.value.length} rows in the draft.</small>
            ) : (
              mode === 'match' && <small>Use unique, exact values. Unmapped fields stay as they are.</small>
            )}
          </div>
        ) : (
          <label className="sh-name">
            Editor name
            <input maxLength={80} value={title} onChange={(e) => name(e.target.value)} />
          </label>
        )}
        {sheet && (
          <div className="sh-maps">
            {target
              ? target.fields.map((f, i) => (
                  <label key={f.key}>
                    <span>{f.label}</span>
                    <select
                      aria-label={'Column for ' + f.label}
                      value={indexes[i]}
                      onChange={(e) => map({ columns, values: replace(indexes, i, Number(e.target.value)) })}
                    >
                      <option value={-1}>
                        {mode === 'match' && key !== f.key ? 'Keep existing' : 'Choose column'}
                      </option>
                      {sheet.headers.map((name, j) => (
                        <option key={j} value={j}>
                          {j + 1} · {name || 'Untitled'}
                        </option>
                      ))}
                    </select>
                  </label>
                ))
              : sheet.headers.slice(0, 12).map((label, i) => (
                  <label key={i}>
                    <span>{label || 'Column ' + (i + 1)}</span>
                    <select
                      aria-label={'Type for ' + label}
                      value={types[i]}
                      onChange={(e) =>
                        type({ columns, values: replace(types, i, e.target.value as Field['type']) })
                      }
                    >
                      {Object.entries(names).map(([key, title]) => (
                        <option key={key} value={key}>
                          {title}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
          </div>
        )}
        {!!unused && (
          <small>
            {unused} unused {unused === 1 ? 'column' : 'columns'} will be skipped.
          </small>
        )}
        {error && <div role="alert">{error}</div>}
        {table && !error && <Preview table={table} previous={target} />}
        {!text && target && (
          <small>
            Export includes the current draft. Excel-style formulas stay as text. MunkyLabs prefixes sensitive text
            with an apostrophe when exporting and restores it when you open the .munky.csv file.
          </small>
        )}
        <div className="sh-line sh-footer">
          <small>
            {target
              ? 'Review and apply in the game editor to save.'
              : 'You can refine the fields and values before saving the plan.'}
          </small>
          <div className="sh-group">
            <button className="ml-btn" onClick={props.close}>
              Cancel
            </button>
            <button
              className="ml-btn primary"
              disabled={!table || !!error || loading}
              onClick={() => {
                if (!table || error || loading) return
                if ('create' in props) props.create(table)
                else props.change(table.value)
                props.close()
              }}
            >
              <Check />
              {target ? 'Use in draft' : 'Create editor plan'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
export function Spreadsheet(props: Target) {
  const [opened, open] = useState(false)
  return (
    <>
      <button className="ml-btn" onClick={() => open(true)}>
        <SheetIcon size={16} /> Spreadsheet
      </button>
      {opened && createPortal(<SpreadsheetDialog {...props} close={() => open(false)} />, document.body)}
    </>
  )
}
