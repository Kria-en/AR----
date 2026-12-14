// 省级行政区数据与分组工具：纯数据/纯函数，供校区管理与省级排行榜复用。
export const PROVINCES = [
  '北京市',
  '天津市',
  '河北省',
  '山西省',
  '内蒙古自治区',
  '辽宁省',
  '吉林省',
  '黑龙江省',
  '上海市',
  '江苏省',
  '浙江省',
  '安徽省',
  '福建省',
  '江西省',
  '山东省',
  '河南省',
  '湖北省',
  '湖南省',
  '广东省',
  '广西壮族自治区',
  '海南省',
  '重庆市',
  '四川省',
  '贵州省',
  '云南省',
  '西藏自治区',
  '陕西省',
  '甘肃省',
  '青海省',
  '宁夏回族自治区',
  '新疆维吾尔自治区',
  '香港特别行政区',
  '澳门特别行政区',
  '台湾省'
]

// 旧校区没有省份时归到该分组，仍可正常编辑
export const UNSET_PROVINCE = '未设置地区'

export function normalizeProvince(value) {
  return String(value === undefined || value === null ? '' : value)
    .trim()
    .slice(0, 20)
}

export function schoolProvince(school) {
  return normalizeProvince(school && school.province) || UNSET_PROVINCE
}

// 已加载校区中出现过的省份，按标准顺序排列，供筛选下拉使用
export function provinceOptions(schools = []) {
  const used = new Set()
  schools.forEach((school) => {
    const province = normalizeProvince(school && school.province)
    if (province) used.add(province)
  })
  const ordered = PROVINCES.filter((province) => used.has(province))
  const extra = [...used].filter((province) => PROVINCES.indexOf(province) === -1).sort()
  return [...ordered, ...extra]
}

// 按省份分组，标准省份在前、未识别省份其次、「未设置地区」固定最后
export function groupSchoolsByProvince(schools = []) {
  const map = new Map()
  schools.forEach((school) => {
    const province = schoolProvince(school)
    if (!map.has(province)) map.set(province, [])
    map.get(province).push(school)
  })

  const rank = (province) => {
    if (province === UNSET_PROVINCE) return PROVINCES.length + 1
    const index = PROVINCES.indexOf(province)
    return index === -1 ? PROVINCES.length : index
  }

  return [...map.entries()]
    .map(([province, items]) => ({ province, items }))
    .sort((a, b) => rank(a.province) - rank(b.province))
}

// 校区搜索：名称、编码、地址与管理员账号都能命中
export function matchesSchoolQuery(school, keyword) {
  const query = String(keyword || '').trim().toLowerCase()
  if (!query) return true
  const admin = school && school.admin ? `${school.admin.username} ${school.admin.nickname}` : ''
  return [school && school.name, school && school.code, school && school.address, admin]
    .map((value) => String(value || '').toLowerCase())
    .some((value) => value.includes(query))
}

// 需要补省份的校区：省份为空且填了地址
export function schoolsMissingProvince(schools = []) {
  return schools.filter(
    (school) => !normalizeProvince(school && school.province) && String(school && school.address || '').trim()
  )
}
