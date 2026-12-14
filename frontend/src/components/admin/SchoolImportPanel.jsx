import { useMemo, useRef, useState } from 'react'
import { api } from '../../services/api'
import { parseCsv, toCsv } from '../../utils/csv'
import { useToast } from '../Toast'
import Icon from '../Icon'

const TEMPLATE_COLUMNS = [
  'name',
  'code',
  'address',
  'province',
  'lat',
  'lng',
  'zoom',
  'adminUsername',
  'adminNickname',
  'adminPassword'
]

const TEMPLATE_ROWS = [
  {
    name: '示例大学',
    code: 'sample_uni',
    address: '江西省南昌市某某路 1 号',
    province: '江西省',
    lat: '',
    lng: '',
    zoom: '16',
    adminUsername: 'sample_admin',
    adminNickname: '示例管理员',
    adminPassword: ''
  }
]

const PREVIEW_COLUMNS = [
  ['name', '学校名称'],
  ['code', '编码'],
  ['address', '地址'],
  ['province', '省份'],
  ['lat', '纬度'],
  ['lng', '经度'],
  ['adminUsername', '管理员账号']
]

function downloadFile(filename, content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function SchoolImportPanel({ onImported }) {
  const { show } = useToast()
  const fileRef = useRef(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  const parsed = useMemo(() => parseCsv(text), [text])
  const badRows = useMemo(
    () =>
      parsed.rows.filter(
        (row) => !row.name || !row.code || (!row.address && (!row.lat || !row.lng))
      ),
    [parsed.rows]
  )

  const handleFile = async (event) => {
    const file = event.target.files && event.target.files[0]
    if (!file) return
    const content = await file.text()
    setText(content)
    setResult(null)
  }

  const handleTemplate = () => {
    downloadFile('学校批量导入模板.csv', toCsv(TEMPLATE_ROWS, TEMPLATE_COLUMNS))
  }

  const handleImport = async () => {
    if (parsed.rows.length === 0) {
      show('请先选择 CSV 文件或粘贴内容', 'error')
      return
    }
    setBusy(true)
    try {
      const data = await api.schools.import(parsed.rows)
      setResult(data)
      show(`导入完成：成功 ${data.created} 所，失败 ${data.failed} 所`, data.failed ? 'info' : 'success')
      if (data.created > 0 && onImported) onImported(data)
    } catch (err) {
      show(err.message || '批量导入失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const createdRows = result ? result.results.filter((row) => row.status === 'created') : []

  const handleCopy = async () => {
    const content = createdRows
      .map((row) => `${row.name}\t${row.adminUsername}\t${row.adminPassword}`)
      .join('\n')
    try {
      await navigator.clipboard.writeText(content)
      show('账号信息已复制', 'success')
    } catch (err) {
      show('复制失败，请手动选择文本', 'error')
    }
  }

  const handleExport = () => {
    if (!result) return
    downloadFile(
      '学校导入结果.csv',
      toCsv(result.results, [
        'line',
        'name',
        'code',
        'status',
        'adminUsername',
        'adminPassword',
        'error'
      ])
    )
  }

  return (
    <div className="import-panel">
      <div className="admin-head" style={{ marginBottom: '12px' }}>
        <div>
          <h3 style={{ fontSize: '15px', margin: 0 }}>批量导入学校</h3>
          <p className="upload-hint" style={{ marginTop: '4px' }}>
            上传 CSV 或粘贴内容，系统会按地址自动定位、建校区并生成管理员账号。单次最多 200 所。
          </p>
          <p className="upload-hint" style={{ marginTop: '2px' }}>
            省份列为选填：填写后使用手填值，留空则按地址自动识别；旧版无该列的模板仍可直接导入。
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={handleTemplate}>
          <Icon name="upload" size={15} /> 下载模板
        </button>
      </div>

      <div className="field-row">
        <div className="input-group">
          <label>选择 CSV 文件</label>
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleFile} />
        </div>
        <div className="input-group">
          <label>或直接粘贴 CSV</label>
          <textarea
            rows={5}
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setResult(null)
            }}
            placeholder={`name,code,address,province,lat,lng,zoom,adminUsername,adminNickname,adminPassword\n示例大学,sample_uni,江西省南昌市...,江西省,,,16,,,`}
          />
        </div>
      </div>

      {parsed.rows.length > 0 && (
        <div className="import-preview">
          <div className="import-preview-head">
            <span>
              已解析 <strong>{parsed.rows.length}</strong> 行
              {badRows.length > 0 ? `，其中 ${badRows.length} 行缺少必要字段` : '，格式检查通过'}
            </span>
            <button
              className="btn btn-primary btn-sm"
              onClick={handleImport}
              disabled={busy}
            >
              {busy ? '导入中…' : '开始导入'}
            </button>
          </div>
          <div className="import-table-wrap">
            <table className="import-table">
              <thead>
                <tr>
                  <th>行</th>
                  {PREVIEW_COLUMNS.map(([key, label]) => (
                    <th key={key}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 10).map((row) => {
                  const bad = badRows.includes(row)
                  return (
                    <tr key={row.line} className={bad ? 'import-row-bad' : ''}>
                      <td>{row.line}</td>
                      {PREVIEW_COLUMNS.map(([key]) => (
                        <td key={key}>{row[key] || '—'}</td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {parsed.rows.length > 10 && (
            <p className="upload-hint">仅预览前 10 行，其余行同样会提交。</p>
          )}
        </div>
      )}

      {result && (
        <div className="import-result">
          <div className="import-preview-head">
            <span>
              成功 <strong>{result.created}</strong> 所，失败 <strong>{result.failed}</strong> 所
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={handleCopy}
                disabled={createdRows.length === 0}
              >
                复制账号
              </button>
              <button className="btn btn-secondary btn-sm" onClick={handleExport}>
                导出结果
              </button>
            </div>
          </div>
          <p className="upload-hint">
            初始密码只在本次结果中展示，请及时复制或导出；系统不会保存明文密码。
          </p>
          <div className="import-table-wrap">
            <table className="import-table">
              <thead>
                <tr>
                  <th>行</th>
                  <th>学校</th>
                  <th>编码</th>
                  <th>状态</th>
                  <th>管理员账号</th>
                  <th>初始密码</th>
                  <th>说明</th>
                </tr>
              </thead>
              <tbody>
                {result.results.map((row) => (
                  <tr key={`${row.line}-${row.code}`} className={row.status === 'failed' ? 'import-row-bad' : ''}>
                    <td>{row.line}</td>
                    <td>{row.name || '—'}</td>
                    <td>{row.code || '—'}</td>
                    <td>{row.status === 'created' ? '成功' : '失败'}</td>
                    <td>{row.adminUsername || '—'}</td>
                    <td>{row.adminPassword || '—'}</td>
                    <td>{row.error || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

export default SchoolImportPanel
