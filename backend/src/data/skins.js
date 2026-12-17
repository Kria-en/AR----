// 界面皮肤目录：静态配置，配色由前端 CSS（styles/skins.css）按 id 落地，
// 这里只提供价格、文案与预览色，用户持有状态保存在 User.ownedSkins / activeSkin 上。
// 新增皮肤时前端需要同步一份同名 data-skin 选择器，否则只会兑换到「无色」皮肤。
const SKINS = [
  {
    id: 'default',
    name: '探索手册',
    series: 'classic',
    seriesName: '默认',
    tag: '默认皮肤',
    cost: 0,
    free: true,
    limited: false,
    description: '牛皮纸底、黄铜描边与朱红印章，校园探索手册的原始纸感。',
    preview: {
      base: '#ece4d2',
      panel: '#f7f2e4',
      primary: '#8f6a24',
      accent: '#4c7a50',
      text: '#241f16'
    }
  },
  {
    id: 'christmas-snow',
    name: '圣诞雪夜',
    series: 'festival',
    seriesName: '圣诞限定',
    tag: '圣诞限定',
    cost: 360,
    free: false,
    limited: true,
    description: '深蓝夜幕配圣诞红，像雪落在校园路灯下的那一晚。',
    preview: {
      base: '#0e1a2b',
      panel: '#17293f',
      primary: '#d5463a',
      accent: '#8fb8e6',
      text: '#e9f1ff'
    }
  },
  {
    id: 'christmas-gingerbread',
    name: '姜饼暖屋',
    series: 'festival',
    seriesName: '圣诞限定',
    tag: '圣诞限定',
    cost: 280,
    free: false,
    limited: true,
    description: '焦糖奶油与肉桂红，暖到手心发热的圣诞小屋配色。',
    preview: {
      base: '#f4e4cd',
      panel: '#fbeeda',
      primary: '#b3652a',
      accent: '#a83a2f',
      text: '#3a2417'
    }
  },
  {
    id: 'christmas-pine',
    name: '雪松绿意',
    series: 'festival',
    seriesName: '圣诞限定',
    tag: '圣诞礼物',
    cost: 0,
    free: true,
    limited: true,
    description: '深松绿配香槟金，圣诞树下的那一层安静。圣诞季免费领取。',
    preview: {
      base: '#0c1e17',
      panel: '#132b20',
      primary: '#d9b878',
      accent: '#7fc99a',
      text: '#eaf6ee'
    }
  },
  {
    id: 'aurora-night',
    name: '极光平安夜',
    series: 'festival',
    seriesName: '圣诞限定',
    tag: '圣诞限定',
    cost: 480,
    free: false,
    limited: true,
    description: '极光青与夜色紫，平安夜里抬头就能看见的那道光。',
    preview: {
      base: '#150d28',
      panel: '#1f1438',
      primary: '#7ee0c8',
      accent: '#b98cff',
      text: '#f0eaff'
    }
  }
];

const SKIN_MAP = new Map(SKINS.map((skin) => [skin.id, skin]));

const DEFAULT_SKIN_ID = 'default';

function findSkin(id) {
  return SKIN_MAP.get(String(id || '')) || null;
}

// 免费皮肤与默认皮肤视为已拥有，其余看用户持有的皮肤列表
function isOwned(user, skin) {
  if (!skin) return false;
  if (skin.free) return true;
  if (!user) return false;
  return Array.isArray(user.ownedSkins) && user.ownedSkins.includes(skin.id);
}

module.exports = { SKINS, DEFAULT_SKIN_ID, findSkin, isOwned };
