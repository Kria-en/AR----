// 江西农业大学（东区）演示内容：宝藏点、任务、章节、商城与活动
// 幂等执行：重复运行会更新同一批数据，不会产生重复记录
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const School = require('../src/models/School');
const Treasure = require('../src/models/Treasure');
const Task = require('../src/models/Task');
const Chapter = require('../src/models/Chapter');
const ShopItem = require('../src/models/ShopItem');
const Activity = require('../src/models/Activity');
const User = require('../src/models/User');

const DAY = 24 * 60 * 60 * 1000;
const LANDMARK = (name) => `/landmarks/${name}`;

const TREASURES = [
  {
    markerId: 'marker-001',
    name: '农大先贤雕像',
    description: '校史广场中央的青铜雕像，手执书卷，守着江农百廿记忆。',
    image: LANDMARK('statue_1.jpg'),
    landmarkImage: LANDMARK('statue_1.jpg'),
    location: { lat: 28.75218, lng: 115.85208 },
    radius: 80,
    recognitionRadius: 180,
    recognitionThreshold: 0.68,
    difficulty: 1,
    rewardPoints: 25,
    storyFragment:
      '1905年，江西实业学堂在赣鄱大地开学；1908年更名为江西高等农业学堂；1958年创办江西共产主义劳动大学；1980年定名江西农业大学。雕像手中的书卷，象征“厚德博学、抱朴守真”的校训，也提醒每一位江农人：把论文写在祖国大地上。',
    aiPersona: {
      name: '稼穑先生',
      title: '校史讲解员',
      tone: '温厚、娓娓道来，喜欢用校史故事回答问题',
      greeting: '同学你好，我是稼穑先生。想听听这座校园从1905年走来的故事吗？',
      knowledge: [
        '江西农业大学办学源头是1905年的江西实业学堂',
        '1958年创办江西共产主义劳动大学',
        '1980年更名为江西农业大学',
        '校训是厚德博学、抱朴守真'
      ]
    }
  },
  {
    markerId: 'marker-002',
    name: '东区图书馆',
    description: '玻璃幕墙映着天空，是东区最安静的耕读之地。',
    image: LANDMARK('library_1.jpg'),
    landmarkImage: LANDMARK('library_1.jpg'),
    location: { lat: 28.75322, lng: 115.85318 },
    radius: 80,
    recognitionRadius: 250,
    recognitionThreshold: 0.7,
    difficulty: 2,
    rewardPoints: 30,
    storyFragment:
      '“耕读传家”是农大人的底色。图书馆里，农业、林业、生物与人文的书籍并排而立；查索书号、找书架、借还书，是每位新生的第一课。安静坐下的一小时，往往比匆忙翻过的十本书更有收获。',
    aiPersona: {
      name: '书田先生',
      title: '图书馆守夜人',
      tone: '安静、细致，回答简短但会给关键线索',
      greeting: '嘘——欢迎来到东区图书馆。想找书、找座位，还是想听一页校史？',
      knowledge: ['图书馆按索书号排架', '农业与林业类图书是馆藏特色', '保持安静、按时归还']
    }
  },
  {
    markerId: 'marker-003',
    name: '樱花大道',
    description: '春日限定的粉色长廊，串起上课、晨读与拍照的校园日常。',
    image: LANDMARK('cherry_1.jpg'),
    landmarkImage: LANDMARK('cherry_1.jpg'),
    location: { lat: 28.75418, lng: 115.85198 },
    radius: 90,
    recognitionRadius: 220,
    recognitionThreshold: 0.66,
    difficulty: 1,
    rewardPoints: 20,
    storyFragment:
      '每年三月，东区的樱花大道会准时热闹起来。有人晨读，有人拍照，也有人只是路过。花期很短，但关于春天的记忆很长。文明赏花，不折枝、不摇树，把盛放留给下一位路过的人。',
    aiPersona: {
      name: '樱落',
      title: '春日记录者',
      tone: '轻快、爱拍照，喜欢分享校园里的小确幸',
      greeting: '你来得正好，今天的樱花大道光线特别适合拍照。',
      knowledge: ['樱花花期通常在春季', '南昌市树是香樟', '文明赏花，不折枝不摇树']
    }
  },
  {
    markerId: 'marker-004',
    name: '东区综合楼',
    description: '白色立面与草坪相映，是办理校园事务、上公共课常来的地方。',
    image: LANDMARK('admin_1.jpg'),
    landmarkImage: LANDMARK('admin_1.jpg'),
    location: { lat: 28.75275, lng: 115.85415 },
    radius: 80,
    recognitionRadius: 220,
    recognitionThreshold: 0.7,
    difficulty: 2,
    rewardPoints: 25,
    storyFragment:
      '综合楼里既有教室，也有办事窗口。新生第一次来，常常会在楼层索引前停一会儿。记住“先看索引、再找楼层”，就能少走很多弯路；也别忘了提前十分钟到教室，给一天的学习留一点从容。',
    aiPersona: {
      name: '知行',
      title: '校园事务向导',
      tone: '干练、清晰，擅长把流程讲成步骤',
      greeting: '要办事还是找教室？先告诉我你要去几楼，我给你最省事的路线。',
      knowledge: ['综合楼可办理校园事务', '楼层索引在入口处', '上课前提前十分钟到教室']
    }
  },
  {
    markerId: 'marker-005',
    name: '东区体育馆',
    description: '弧顶建筑下的奔跑与呐喊，是东区最有活力的地方。',
    image: LANDMARK('gym_1.jpg'),
    landmarkImage: LANDMARK('gym_1.jpg'),
    location: { lat: 28.75492, lng: 115.85325 },
    radius: 90,
    recognitionRadius: 200,
    recognitionThreshold: 0.72,
    difficulty: 3,
    rewardPoints: 35,
    storyFragment:
      '东区体育馆和田径场承担着体育课、运动会与日常锻炼。跑道改造时特别关注草皮与塑胶面层；对每位江农人来说，强健体魄和钻研学问同样重要。跑起来，风会替你回答很多问题。',
    aiPersona: {
      name: '小跃',
      title: '运动搭子',
      tone: '热情、爱鼓励，回答里常带“再来一圈”',
      greeting: '热身了吗？没热身可不准开跑，我陪你从一圈开始。',
      knowledge: ['标准跑道一圈400米', '运动前先热身', '东区田径场改造涉及草皮与塑胶跑道']
    }
  }
];

const RACE_TREASURES = [
  {
    markerId: 'race-001',
    name: '香樟杯·起点',
    description: '竞赛专属起点打卡位，完成识别后开始累计队伍成绩。',
    image: LANDMARK('admin_1.jpg'),
    landmarkImage: LANDMARK('admin_1.jpg'),
    location: { lat: 28.75255, lng: 115.85305 },
    radius: 60,
    recognitionRadius: 160,
    recognitionThreshold: 0.7,
    difficulty: 1,
    rewardPoints: 5,
    requireLocation: true,
    isCompetition: true,
    storyFragment: '香樟杯定向赛的起点。队伍集合、确认路线，从这里出发。',
    aiPersona: {
      name: '起点裁判',
      title: '香樟杯起点',
      tone: '干脆、利落',
      greeting: '队伍到齐了吗？确认打卡后就可以出发。'
    }
  },
  {
    markerId: 'race-002',
    name: '香樟杯·接力点',
    description: '竞赛专属中段打卡位，位于樱花大道一侧。',
    image: LANDMARK('cherry_1.jpg'),
    landmarkImage: LANDMARK('cherry_1.jpg'),
    location: { lat: 28.75335, lng: 115.85235 },
    radius: 60,
    recognitionRadius: 160,
    recognitionThreshold: 0.66,
    difficulty: 2,
    rewardPoints: 5,
    requireLocation: true,
    isCompetition: true,
    storyFragment: '赛程中段。别只顾着看花，确认接力点后再冲刺。',
    aiPersona: {
      name: '接力裁判',
      title: '香樟杯中段',
      tone: '轻快、爱提醒时间',
      greeting: '中段打卡成功，下一段别掉队。'
    }
  },
  {
    markerId: 'race-003',
    name: '香樟杯·终点',
    description: '竞赛专属终点打卡位，位于东区体育馆前。',
    image: LANDMARK('gym_1.jpg'),
    landmarkImage: LANDMARK('gym_1.jpg'),
    location: { lat: 28.75485, lng: 115.85335 },
    radius: 60,
    recognitionRadius: 160,
    recognitionThreshold: 0.72,
    difficulty: 2,
    rewardPoints: 5,
    requireLocation: true,
    isCompetition: true,
    storyFragment: '终点线在前。完成最后一次识别，成绩即刻计入队伍排名。',
    aiPersona: {
      name: '终点裁判',
      title: '香樟杯终点',
      tone: '热情、负责计时',
      greeting: '冲线了！完成打卡就能看到最终排名。'
    }
  }
];

const TASKS = {
  'marker-001': [
    {
      type: 'quiz',
      question: '江西农业大学的办学源头可以追溯到哪一年？',
      options: ['1902年', '1905年', '1908年', '1958年'],
      answer: '1905年',
      hint: '清末创办的江西实业学堂。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'manual',
      aiGraded: false,
      explanation: '1905年创办江西实业学堂，是学校办学的源头。'
    },
    {
      type: 'puzzle',
      question: '学校在哪一年正式更名为江西农业大学？',
      answer: '1980',
      hint: '改革开放初期，1980年。',
      rewardPoints: 8,
      difficulty: 2,
      source: 'manual',
      aiGraded: true,
      explanation: '1980年11月，学校更名为江西农业大学。'
    },
    {
      type: 'spot',
      question: '校训“厚德博学、抱朴守真”中，强调保持本真、不随波逐流的是哪四个字？',
      answer: '抱朴守真',
      hint: '校训的后半句。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'ai',
      aiGraded: true,
      explanation: '“抱朴守真”提醒师生守住质朴与本真。'
    }
  ],
  'marker-002': [
    {
      type: 'quiz',
      question: '在图书馆查找一本书的具体位置，最应先查什么？',
      options: ['索书号', '作者年龄', '出版社电话', '封面颜色'],
      answer: '索书号',
      hint: '书架上的编号由它决定。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'manual',
      aiGraded: false,
      explanation: '先查索书号，再按编号找到对应书架。'
    },
    {
      type: 'puzzle',
      question: '“耕读传家”中的“读”，最贴近下面哪个意思？',
      answer: '读书学习',
      hint: '与“耕”相对的那件事。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'manual',
      aiGraded: true,
      explanation: '耕读传家强调耕作与读书并重。'
    },
    {
      type: 'spot',
      question: '图书馆里最需要大家共同维护的氛围是什么？',
      answer: '安静',
      hint: '两个字。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'ai',
      aiGraded: true,
      explanation: '安静阅读既尊重他人，也让自己更专注。'
    }
  ],
  'marker-003': [
    {
      type: 'quiz',
      question: '南昌市的市树是？',
      options: ['香樟', '梧桐', '银杏', '桂花'],
      answer: '香樟',
      hint: '校园里四季常绿的乡土树种。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'manual',
      aiGraded: false,
      explanation: '香樟是南昌市树，也是校园常见的常绿树种。'
    },
    {
      type: 'puzzle',
      question: '樱花大道最美的季节通常是？',
      answer: '春季',
      hint: '三月前后。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'manual',
      aiGraded: true,
      explanation: '春季樱花盛开，是东区最热闹的赏花时节。'
    },
    {
      type: 'spot',
      question: '文明赏花，遇到开得正好的樱花应该怎么做？',
      answer: '不折枝',
      hint: '把美丽留在树上。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'ai',
      aiGraded: true,
      explanation: '不折枝、不摇树，才能让更多人看到春天。'
    }
  ],
  'marker-004': [
    {
      type: 'quiz',
      question: '1958年，学校前身之一的名称是？',
      options: ['江西共产主义劳动大学', '江西实业学堂', '江西农学院', '江西农业大学'],
      answer: '江西共产主义劳动大学',
      hint: '简称“共大”。',
      rewardPoints: 10,
      difficulty: 2,
      source: 'manual',
      aiGraded: false,
      explanation: '1958年创办江西共产主义劳动大学，1968年更名为江西共产主义劳动大学。'
    },
    {
      type: 'puzzle',
      question: '学校1980年更名后沿用至今的校名是？',
      answer: '江西农业大学',
      hint: '今天校门上的名字。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'manual',
      aiGraded: true,
      explanation: '1980年11月更名为江西农业大学。'
    },
    {
      type: 'spot',
      question: '进入综合楼办事，找不到窗口时最有效的做法是？',
      answer: '看楼层索引',
      hint: '入口处有指引牌。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'ai',
      aiGraded: true,
      explanation: '先看楼层索引，再按楼层找窗口，能少走弯路。'
    }
  ],
  'marker-005': [
    {
      type: 'quiz',
      question: '标准田径场最内圈一圈通常是多少米？',
      options: ['200米', '300米', '400米', '800米'],
      answer: '400米',
      hint: '奥运田径场的标准距离。',
      rewardPoints: 10,
      difficulty: 1,
      source: 'manual',
      aiGraded: false,
      explanation: '标准田径场最内圈一圈为400米。'
    },
    {
      type: 'puzzle',
      question: '运动前为了减少受伤，应该先做什么？',
      answer: '热身',
      hint: '两个字。',
      rewardPoints: 8,
      difficulty: 1,
      source: 'manual',
      aiGraded: true,
      explanation: '充分热身能唤醒肌肉和关节，降低受伤风险。'
    },
    {
      type: 'spot',
      question: '东区田径场改造工程中，除了草皮，还重点检测了什么面层？',
      answer: '塑胶跑道',
      hint: '跑道使用的材料。',
      rewardPoints: 10,
      difficulty: 2,
      source: 'ai',
      aiGraded: true,
      explanation: '改造工程涉及草皮与塑胶面层的检测。'
    }
  ]
};

const SHOP_ITEMS = [
  { name: '江农香樟叶书签', cost: 60, category: 'merch', stock: 200, limitPerUser: 2, featured: true, sortOrder: 1, image: '/shop/bookmark.jpg', description: '把南昌市树香樟的叶子，夹进你的书页里。' },
  { name: '校徽金属徽章', cost: 80, category: 'merch', stock: 150, limitPerUser: 2, featured: false, sortOrder: 2, image: '/shop/badge.jpg', description: '低调又有辨识度的江农校徽徽章。' },
  { name: '江农定制帆布袋', cost: 120, category: 'merch', stock: 100, limitPerUser: 1, featured: true, sortOrder: 3, image: '/shop/tote.jpg', description: '装得下课本，也装得下东区的春天。' },
  { name: '农大萌熊公仔', cost: 260, category: 'merch', stock: 40, limitPerUser: 1, featured: true, sortOrder: 4, image: '/shop/plush.jpg', description: '穿校服的农大熊，宿舍桌上的人气担当。' },
  { name: '东区食堂 5 元抵用券', cost: 50, category: 'coupon', stock: 500, limitPerUser: 5, featured: true, sortOrder: 5, image: '/shop/coupon.jpg', description: '东区食堂通用，兑换后 7 天内使用。' },
  { name: '校园奶茶第二杯半价券', cost: 40, category: 'coupon', stock: 300, limitPerUser: 3, featured: false, sortOrder: 6, image: '/shop/milktea.jpg', description: '约上同学，第二杯半价。' },
  { name: '打印复印 20 张券', cost: 30, category: 'service', stock: 300, limitPerUser: 3, featured: false, sortOrder: 7, image: '/shop/print.jpg', description: '论文、讲义、报名表，都能用。' },
  { name: '东区食堂招牌拌粉', cost: 30, category: 'food', stock: 200, limitPerUser: 2, featured: false, sortOrder: 8, image: '/shop/noodles.jpg', description: '一碗热拌粉，开启早八的元气。' },
  { name: '江农酸奶 2 瓶', cost: 25, category: 'food', stock: 150, limitPerUser: 2, featured: false, sortOrder: 9, image: '/shop/yogurt.jpg', description: '食堂冷藏柜自取，口味随机。' },
  { name: '图书馆研习间 2 小时', cost: 90, category: 'service', stock: 60, limitPerUser: 2, featured: false, sortOrder: 10, image: '/shop/studyroom.jpg', description: '小组讨论不打扰他人，需提前预约。' },
  { name: '东区限定头像框', cost: 150, category: 'virtual', stock: 999, limitPerUser: 1, featured: true, sortOrder: 11, image: '/shop/avatarframe.jpg', description: '樱花与香樟元素，限东区校区使用。' },
  { name: '电子纪念证书', cost: 200, category: 'virtual', stock: 999, limitPerUser: 1, featured: false, sortOrder: 12, image: '/shop/certificate.jpg', description: '记录你在东区完成的寻宝旅程。' }
];

const ACTIVITIES = [
  {
    name: '东区寻宝周',
    description: '活动期间解锁东区任意宝藏，积分 1.5 倍，每人最多奖励 5 次。',
    type: 'solo',
    startAt: new Date(Date.now() - 2 * DAY),
    endAt: new Date(Date.now() + 30 * DAY),
    rewardMultiplier: 1.5,
    bonusPoints: 10,
    scope: 'all',
    maxRewardsPerUser: 5,
    audience: 'all',
    bannerText: '东区寻宝周 · 解锁地标积分 1.5 倍',
    themeColor: '#c9a86a'
  },
  {
    name: '新生第一课 · 校园初探',
    description: '面向新同学：完成首次寻宝与签到，快速熟悉东区地标。',
    type: 'solo',
    startAt: new Date(Date.now() - 30 * DAY),
    endAt: new Date(Date.now() + 60 * DAY),
    rewardMultiplier: 2,
    bonusPoints: 5,
    scope: 'all',
    maxRewardsPerUser: 3,
    audience: 'new',
    bannerText: '新生第一课 · 首次寻宝双倍积分',
    themeColor: '#7bc98f',
    checkinEnabled: true,
    checkinPoints: 10
  },
  {
    name: '香樟杯 · 东区定向赛',
    description: '香樟杯专属赛场：起点、接力点、终点三个独立打卡位，60 分钟内完成。',
    type: 'race',
    startAt: new Date(Date.now() - 60 * 60 * 1000),
    endAt: new Date(Date.now() + 7 * DAY),
    rewardMultiplier: 1.2,
    bonusPoints: 20,
    scope: 'treasures',
    maxRewardsPerUser: 1,
    audience: 'all',
    bannerText: '香樟杯定向赛 · 四人成队，限时开跑',
    themeColor: '#6fa8dc',
    teamSize: 4,
    raceDuration: 60
  },
  {
    name: '寝室耕读挑战',
    description: '以寝室为单位组队寻宝，队伍完成地标越多，奖励越高。',
    type: 'team',
    startAt: new Date(Date.now() - 3 * DAY),
    endAt: new Date(Date.now() + 20 * DAY),
    rewardMultiplier: 1.3,
    bonusPoints: 8,
    scope: 'all',
    maxRewardsPerUser: 5,
    audience: 'all',
    bannerText: '寝室耕读挑战 · 四人组队，一起把校园走成故事',
    themeColor: '#d98fb3',
    teamSize: 4
  }
];

async function main() {
  const mongoUri = String(process.env.MONGODB_URI || '').trim();
  if (!mongoUri) throw new Error('MONGODB_URI 未配置');
  await mongoose.connect(mongoUri);

  let school = await School.findOne({
    $or: [{ code: 'jxau-east' }, { name: /江西农业大学.*东/ }]
  });
  if (!school) {
    school = await School.create({
      name: '江西农业大学(东区)',
      code: 'jxau-east',
      address: '江西省南昌市新建区庐山中大道888号',
      center: { lat: 28.752761, lng: 115.852545 },
      zoom: 17,
      inviteCode: 'JXAU2026'
    });
    console.log('创建校区:', school.name);
  } else {
    school.name = '江西农业大学(东区)';
    school.address = '江西省南昌市新建区庐山中大道888号';
    school.center = { lat: 28.752761, lng: 115.852545 };
    school.zoom = 17;
    await school.save();
    console.log('更新校区:', school.name, school._id.toString());
  }

  // 新库首次初始化：确保演示账号存在并归属东区
  const demoUser = await User.findOne({ username: 'demo' });
  if (!demoUser) {
    await User.create({
      username: 'demo',
      passwordHash: 'demo123',
      nickname: '寻宝体验官',
      studentId: '2026001',
      role: 'user',
      schoolId: school._id
    });
  } else if (!demoUser.schoolId) {
    demoUser.schoolId = school._id;
    await demoUser.save();
  }

  const adminUser = await User.findOne({ username: 'admin' });
  if (!adminUser) {
    await User.create({
      username: 'admin',
      passwordHash: 'admin123',
      nickname: '管理员',
      studentId: '000000',
      points: 100,
      role: 'superadmin',
      isAdmin: true
    });
  } else if (!adminUser.isAdmin) {
    adminUser.isAdmin = true;
    adminUser.role = 'superadmin';
    await adminUser.save();
  }

  const treasureMap = {};
  for (const spec of TREASURES) {
    const doc = await Treasure.findOneAndUpdate(
      { schoolId: school._id, markerId: spec.markerId },
      { $set: { ...spec, schoolId: school._id, isActive: true } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    treasureMap[spec.markerId] = doc;
  }
  await Treasure.updateMany(
    {
      schoolId: school._id,
      markerId: {
        $nin: [...TREASURES.map((item) => item.markerId), ...RACE_TREASURES.map((item) => item.markerId)]
      }
    },
    { $set: { isActive: false } }
  );
  console.log('宝藏点:', TREASURES.length);

  // 竞赛专属打卡点：不出现在常规地图，只服务于香樟杯赛场
  for (const spec of RACE_TREASURES) {
    treasureMap[spec.markerId] = await Treasure.findOneAndUpdate(
      { schoolId: school._id, markerId: spec.markerId },
      { $set: { ...spec, schoolId: school._id, isActive: true } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }
  console.log('竞赛专属打卡点:', RACE_TREASURES.length);

  // 重建任务，并清理用户已完成记录中的旧任务 ID
  const oldTasks = await Task.find({ schoolId: school._id }).select('_id').lean();
  const oldTaskIds = oldTasks.map((row) => row._id);
  await Task.deleteMany({ schoolId: school._id });
  if (oldTaskIds.length) {
    await User.updateMany(
      { schoolId: school._id },
      { $pull: { completedTasks: { $in: oldTaskIds } } }
    );
  }
  const taskDocs = [];
  Object.entries(TASKS).forEach(([markerId, list]) => {
    list.forEach((task) =>
      taskDocs.push({
        ...task,
        schoolId: school._id,
        treasure: treasureMap[markerId]._id,
        isActive: true
      })
    );
  });
  await Task.insertMany(taskDocs);
  console.log('任务:', taskDocs.length);

  // 重建章节
  await Chapter.deleteMany({ schoolId: school._id });
  const chapterSpecs = [
    {
      title: '第一章 · 百廿农大，初心启航',
      summary: '从1905年的江西实业学堂出发，读懂江农的来路。',
      order: 1,
      treasureIds: [treasureMap['marker-001']._id, treasureMap['marker-004']._id],
      coverImage: LANDMARK('statue_1.jpg'),
      storyIntro:
        '1905年，江西实业学堂开学。此后百廿年间，学校几经更名与合并，始终把农业教育写进赣鄱大地。你将在校史广场与综合楼之间，拼出江农的来路。',
      storyOutro:
        '从江西实业学堂到江西农业大学，校名在变，兴农报国的初心没有变。下一章，去图书馆与樱花大道，看看今天的江农人如何耕读。'
    },
    {
      title: '第二章 · 耕读传家，书香满园',
      summary: '在图书馆与樱花大道之间，找到属于你的校园节奏。',
      order: 2,
      treasureIds: [treasureMap['marker-002']._id, treasureMap['marker-003']._id],
      coverImage: LANDMARK('library_1.jpg'),
      storyIntro:
        '“耕读传家”不是一句口号，而是图书馆里的安静、樱花树下的晨读，也是每一次把问题弄懂之后的踏实。',
      storyOutro:
        '书页与花瓣都翻过一页，春天会再来。带着这份从容，去体育馆完成最后一段奔跑吧。'
    },
    {
      title: '第三章 · 强农兴农，跃动青春',
      summary: '在东区体育馆收束旅程：强健体魄，才能走更远的路。',
      order: 3,
      treasureIds: [treasureMap['marker-005']._id],
      coverImage: LANDMARK('gym_1.jpg'),
      storyIntro:
        '学问要钻研，身体也要跟上。东区体育馆与田径场见证着每一次起跑、每一次冲线，也见证着江农人的韧劲。',
      storyOutro:
        '恭喜你完成东区主线。愿你把寻宝时的好奇、奔跑时的坚持，带进接下来的每一天。'
    }
  ];
  let requiredChapterId = null;
  for (const spec of chapterSpecs) {
    const chapter = await Chapter.create({
      ...spec,
      schoolId: school._id,
      requiredChapterId,
      isActive: true
    });
    requiredChapterId = chapter._id;
  }
  console.log('章节:', chapterSpecs.length);

  // 商城：旧商品保留但下架，再按名称 upsert 新商品
  await ShopItem.updateMany({ schoolId: school._id }, { $set: { isActive: false } });
  for (const item of SHOP_ITEMS) {
    await ShopItem.findOneAndUpdate(
      { schoolId: school._id, name: item.name },
      { $set: { ...item, schoolId: school._id, isActive: true } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }
  console.log('商品:', SHOP_ITEMS.length);

  // 活动：旧活动下架，再按名称 upsert
  await Activity.updateMany({ schoolId: school._id }, { $set: { isActive: false } });
  const raceActivity = ACTIVITIES.find((item) => item.type === 'race');
  for (const item of ACTIVITIES) {
    const payload = { ...item, schoolId: school._id, isActive: true };
    if (item.type === 'race') {
      payload.treasureIds = ['race-001', 'race-002', 'race-003'].map(
        (markerId) => treasureMap[markerId]._id
      );
    }
    await Activity.findOneAndUpdate(
      { schoolId: school._id, name: item.name },
      { $set: payload },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }
  console.log('活动:', ACTIVITIES.length, raceActivity ? '(含定向赛)' : '');

  console.log('\n完成。东区演示内容已生效：');
  console.log('  宝藏 5 个 / 任务 15 道 / 章节 3 章 / 商品 12 件 / 活动 4 个');
  console.log('  识别参考图: /public/landmarks 下的 5 张示例图');
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('种子失败:', error);
  try {
    await mongoose.disconnect();
  } catch (e) {
    // ignore
  }
  process.exit(1);
});
