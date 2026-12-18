// 江西省 8 所高校寻宝内容数据源
// 校史与校训事实来自各校官网（见每校 facts.sources），仅用于演示。
// 说明：宝藏点坐标为校区中心 + 演示偏移，管理员可在后台逐点微调。

const DAY = 24 * 60 * 60 * 1000;
const imageOf = (code, markerId) => `/landmarks/jx/${code}/${markerId}.jpg`;

// 5 个地标的演示偏移（相对校区中心，单位：度）
const OFFSETS = [
  { dLat: -0.00115, dLng: -0.00095 },
  { dLat: 0.00062, dLng: 0.00086 },
  { dLat: 0.00108, dLng: -0.00061 },
  { dLat: -0.00042, dLng: 0.00118 },
  { dLat: 0.00128, dLng: 0.00102 }
];

// 地标识别与奖励参数（按顺序轻微递增）
const LANDMARK_META = [
  { recognitionRadius: 220, recognitionThreshold: 0.68, difficulty: 1, rewardPoints: 25 },
  { recognitionRadius: 250, recognitionThreshold: 0.7, difficulty: 2, rewardPoints: 30 },
  { recognitionRadius: 230, recognitionThreshold: 0.68, difficulty: 2, rewardPoints: 28 },
  { recognitionRadius: 200, recognitionThreshold: 0.7, difficulty: 3, rewardPoints: 30 },
  { recognitionRadius: 190, recognitionThreshold: 0.72, difficulty: 3, rewardPoints: 35 }
];

function yearOptions(year) {
  return [year - 4, year - 2, year, year + 5].map((value) => `${value}年`);
}

function buildPersona(school, landmark) {
  const { shortName, facts } = school;
  const name = landmark.name;
  switch (landmark.category) {
    case 'gate':
      return {
        name: '门岗向导',
        title: `${name}讲解员`,
        tone: '热情、干脆，喜欢先把校史讲清楚',
        greeting: `欢迎来到${name}，想先听${shortName}的来路，还是直接领任务？`,
        knowledge: [
          `${shortName}的办学起点是${facts.founded}年`,
          `校训是“${facts.motto}”`,
          `校区位于${school.address}`
        ]
      };
    case 'library':
      return {
        name: '书页管家',
        title: `${name}向导`,
        tone: '安静、细致，回答简短但会给关键线索',
        greeting: `嘘——这里是${name}，找书、找座还是找线索？`,
        knowledge: ['按索书号确定书架位置', '自习区请保持安静', '图书到期前可以办理续借']
      };
    case 'lake':
      return {
        name: '湖畔信使',
        title: `${name}向导`,
        tone: '轻快、爱提醒安全',
        greeting: `风把水面吹皱了，${name}到了。想听点什么？`,
        knowledge: ['校园水体只可远观，不要下水', '不要向水中投喂食物', '垃圾请随身带走']
      };
    case 'woods':
      return {
        name: '林间守望者',
        title: `${name}向导`,
        tone: '温和、慢节奏',
        greeting: `脚步放慢一点，${name}的树会告诉你很多事。`,
        knowledge: ['香樟是常绿乔木，也是南昌市树', '不折枝、不刻字', '不认识的植物拍照记录即可']
      };
    case 'square':
      return {
        name: '广场向导',
        title: `${name}向导`,
        tone: '活泼、热心',
        greeting: `这里就是${name}，活动、拍照、集合都合适。`,
        knowledge: ['遇到活动搭建按指引通行', '傍晚锻炼注意控制音量', '离开时把垃圾带走']
      };
    case 'museum':
      return {
        name: '展馆讲解员',
        title: `${name}讲解员`,
        tone: '沉稳、讲述感强',
        greeting: `欢迎参观${name}，我们按顺序慢慢看。`,
        knowledge: ['参观时按序行走、轻声交流', '不触摸展品', '拍照前先看提示牌']
      };
    case 'gym':
      return {
        name: '运动搭子',
        title: `${name}陪伴者`,
        tone: '热情、爱鼓励',
        greeting: `热身了吗？没热身可不准开跑，我陪你从一圈开始。`,
        knowledge: ['标准田径场最内圈一圈为400米', '运动前先热身', '结束后把器材归还原位']
      };
    default:
      return {
        name: '楼宇向导',
        title: `${name}向导`,
        tone: '干练、清晰，擅长把路线讲成步骤',
        greeting: `要上课还是办事？先告诉我楼层，我给你最省事的路线。`,
        knowledge: ['入口处有楼层索引', '上课前提前十分钟到教室', '楼内有人上课时轻声通过']
      };
  }
}

function buildTasks(school, landmark, index) {
  const { facts, shortName } = school;
  const base = {
    rewardPoints: index < 2 ? 8 : 9,
    difficulty: Math.min(3, 1 + Math.floor(index / 2))
  };
  const name = landmark.name;

  if (landmark.category === 'gate') {
    return [
      {
        type: 'quiz',
        question: `${shortName}的办学起点可以追溯到哪一年？`,
        options: yearOptions(facts.founded),
        answer: `${facts.founded}年`,
        hint: `学校官网“学校简介”中记载的办学起始年份。`,
        explanation: `${shortName}的办学起点为${facts.founded}年。`,
        ...base,
        source: 'manual',
        aiGraded: false
      },
      {
        type: 'puzzle',
        question: `${shortName}的校训是“${facts.motto}”，其中${facts.mottoMeaning}的是哪几个字？`,
        answer: facts.mottoKey,
        hint: '校训中对应的那一部分。',
        explanation: `校训“${facts.motto}”中，${facts.mottoMeaning}的是“${facts.mottoKey}”。`,
        ...base,
        source: 'manual',
        aiGraded: true
      },
      {
        type: 'spot',
        question: `第一次来到${name}，想确认自己在校区中的方位，最可靠的做法是？`,
        answer: '看校园地图',
        hint: '校门附近通常有导览牌。',
        explanation: '先看校园地图或导览牌，再结合路牌确认方向，比凭感觉更可靠。',
        ...base,
        source: 'ai',
        aiGraded: true
      }
    ];
  }

  if (landmark.category === 'library') {
    return [
      {
        type: 'quiz',
        question: `在${name}查找一本书的具体位置，最应先查什么？`,
        options: ['索书号', '作者年龄', '出版社电话', '封面颜色'],
        answer: '索书号',
        hint: '书架上的编号由它决定。',
        explanation: '先查索书号，再按编号找到对应书架。',
        ...base,
        source: 'manual',
        aiGraded: false
      },
      {
        type: 'puzzle',
        question: `${name}里最需要大家共同维护的氛围是什么？`,
        answer: '安静',
        hint: '两个字。',
        explanation: '安静阅读既尊重他人，也让自己更专注。',
        ...base,
        source: 'manual',
        aiGraded: true
      },
      {
        type: 'spot',
        question: '借阅的图书快到期却还没读完，最合适的做法是？',
        answer: '办理续借',
        hint: '不要拖到逾期。',
        explanation: '在到期前办理续借，既不影响他人借阅，也避免产生逾期记录。',
        ...base,
        source: 'ai',
        aiGraded: true
      }
    ];
  }

  if (landmark.category === 'lake') {
    return [
      {
        type: 'quiz',
        question: `在${name}边游玩，下列哪种做法最合适？`,
        options: ['沿步道观赏', '下水游泳', '翻越护栏', '向水中投喂'],
        answer: '沿步道观赏',
        hint: '安全永远排在第一位。',
        explanation: '校园水体只可远观，沿步道观赏最安全，也不影响校园秩序。',
        ...base,
        source: 'manual',
        aiGraded: false
      },
      {
        type: 'puzzle',
        question: `在${name}周边活动，最需要优先注意的是什么？`,
        answer: '安全',
        hint: '两个字。',
        explanation: '水边活动首先要保证安全，遵守警示牌与护栏提示。',
        ...base,
        source: 'manual',
        aiGraded: true
      },
      {
        type: 'spot',
        question: '看到水边立着“禁止垂钓”的提示牌，应该怎么做？',
        answer: '遵守规定',
        hint: '提示牌上的要求。',
        explanation: '遵守校园规定，不垂钓、不投喂，把整洁和安全留给所有人。',
        ...base,
        source: 'ai',
        aiGraded: true
      }
    ];
  }

  if (landmark.category === 'woods') {
    return [
      {
        type: 'quiz',
        question: '校园里常见的香樟属于哪一类植物？',
        options: ['常绿乔木', '一年生草本', '水生植物', '藤本植物'],
        answer: '常绿乔木',
        hint: '四季常绿，树形高大。',
        explanation: '香樟是常绿乔木，也是南昌的市树。',
        ...base,
        source: 'manual',
        aiGraded: false
      },
      {
        type: 'puzzle',
        question: `在${name}遇到不认识的植物，最合适的做法是？`,
        answer: '不采摘',
        hint: '三个字。',
        explanation: '不采摘、不破坏，是校园里最基本的文明约定。',
        ...base,
        source: 'manual',
        aiGraded: true
      },
      {
        type: 'spot',
        question: '想记录校园里的植物，最文明的方式是？',
        answer: '拍照记录',
        hint: '用镜头而不是手。',
        explanation: '拍照记录既留下资料，也不伤害植物。',
        ...base,
        source: 'ai',
        aiGraded: true
      }
    ];
  }

  if (landmark.category === 'square') {
    return [
      {
        type: 'quiz',
        question: `校园广场举办活动时，最合适的通行方式是？`,
        options: ['绕行或按指引通行', '直接穿过舞台', '翻越围栏', '大声喧哗'],
        answer: '绕行或按指引通行',
        hint: '尊重活动现场的安排。',
        explanation: '按现场指引绕行，既保证安全，也不打扰活动进行。',
        ...base,
        source: 'manual',
        aiGraded: false
      },
      {
        type: 'puzzle',
        question: '广场上遇到大型活动搭建，应该听从谁的指引？',
        answer: '工作人员',
        hint: '穿制服或佩戴证件的人。',
        explanation: '听从现场工作人员指引，能更快也更安全地通过。',
        ...base,
        source: 'manual',
        aiGraded: true
      },
      {
        type: 'spot',
        question: `傍晚在${name}锻炼，为了不影响他人应该？`,
        answer: '控制音量',
        hint: '四个字。',
        explanation: '广场是共享空间，控制音量能让每个人都被尊重。',
        ...base,
        source: 'ai',
        aiGraded: true
      }
    ];
  }

  if (landmark.category === 'museum') {
    return [
      {
        type: 'quiz',
        question: `参观${name}时，下列哪种行为合适？`,
        options: ['按序参观、轻声交流', '触摸展品', '开闪光灯拍照', '大声讨论'],
        answer: '按序参观、轻声交流',
        hint: '展馆是公共学习空间。',
        explanation: '按序参观、轻声交流，是展馆里最基本的参观礼仪。',
        ...base,
        source: 'manual',
        aiGraded: false
      },
      {
        type: 'puzzle',
        question: '进入展馆参观前，通常需要先做什么？',
        answer: '预约',
        hint: '两个字。',
        explanation: '不少展馆需要提前预约，按规定入馆能减少等待。',
        ...base,
        source: 'manual',
        aiGraded: true
      },
      {
        type: 'spot',
        question: '在展馆看到“请勿触摸”的展品，应该怎么做？',
        answer: '保持距离',
        hint: '四个字。',
        explanation: '保持距离、不触摸，是对展品和后来参观者的尊重。',
        ...base,
        source: 'ai',
        aiGraded: true
      }
    ];
  }

  if (landmark.category === 'gym') {
    return [
      {
        type: 'quiz',
        question: '标准田径场最内圈一圈通常是多少米？',
        options: ['200米', '300米', '400米', '800米'],
        answer: '400米',
        hint: '奥运田径场的标准距离。',
        explanation: '标准田径场最内圈一圈为400米。',
        ...base,
        source: 'manual',
        aiGraded: false
      },
      {
        type: 'puzzle',
        question: '运动前为了减少受伤，应该先做什么？',
        answer: '热身',
        hint: '两个字。',
        explanation: '充分热身能唤醒肌肉和关节，降低受伤风险。',
        ...base,
        source: 'manual',
        aiGraded: true
      },
      {
        type: 'spot',
        question: `在${name}锻炼结束后，器材应该怎么处理？`,
        answer: '归还原位',
        hint: '四个字。',
        explanation: '把器材归还原位，下一位使用者才能顺利开始。',
        ...base,
        source: 'ai',
        aiGraded: true
      }
    ];
  }

  // building（教学楼 / 大楼）
  return [
    {
      type: 'quiz',
      question: `第一次去${name}找教室，最有效的方法是？`,
      options: ['查看楼层索引', '逐层敲门', '随机进入', '在原地等待'],
      answer: '查看楼层索引',
      hint: '入口处通常有指引牌。',
      explanation: '先看楼层索引，再按教室号找楼层，能少走很多弯路。',
      ...base,
      source: 'manual',
      aiGraded: false
    },
    {
      type: 'puzzle',
      question: '上课前为了不迟到，通常应提前多久到教室？',
      answer: '十分钟',
      hint: '三个字。',
      explanation: '提前十分钟到教室，能从容准备好课本与状态。',
      ...base,
      source: 'manual',
      aiGraded: true
    },
    {
      type: 'spot',
      question: '在楼内经过正在上课的教室时，应该怎么做？',
      answer: '轻声通过',
      hint: '四个字。',
      explanation: '轻声通过、不喧哗，是对课堂最基本的尊重。',
      ...base,
      source: 'ai',
      aiGraded: true
    }
  ];
}

function buildLandmark(school, spec, index) {
  const markerId = `${school.code}-00${index + 1}`;
  const image = imageOf(school.code, markerId);
  const offset = OFFSETS[index];
  const meta = LANDMARK_META[index];
  const landmark = {
    markerId,
    name: spec.name,
    category: spec.category,
    description: spec.description,
    storyFragment: spec.story,
    image,
    landmarkImage: image,
    landmarkImages: [image],
    offset,
    location: {
      lat: Number((school.center.lat + offset.dLat).toFixed(6)),
      lng: Number((school.center.lng + offset.dLng).toFixed(6))
    },
    radius: 80,
    recognitionRadius: meta.recognitionRadius,
    recognitionThreshold: meta.recognitionThreshold,
    difficulty: meta.difficulty,
    rewardPoints: meta.rewardPoints,
    requireLocation: false,
    isCompetition: false
  };
  landmark.aiPersona = buildPersona(school, landmark);
  landmark.tasks = buildTasks(school, landmark, index);
  return landmark;
}

function buildChapters(school, landmarks) {
  const { shortName, facts, campus } = school;
  const [first, second, third, fourth, fifth] = landmarks;
  return [
    {
      title: '第一章 · 校史启航',
      summary: `从${facts.founded}年的办学历程出发，走过${first.name}与${second.name}，读懂${shortName}的来路与校训“${facts.motto}”。这一章把校史与校园空间放在一起，让时间变得可以行走。`,
      order: 1,
      markerIds: [first.markerId, second.markerId],
      coverImage: first.image,
      storyIntro: `${facts.founded}年，${shortName}的办学故事在赣鄱大地写下第一页。${facts.summary}从那时到现在，校名、校址与学科几经变化，但“${facts.motto}”始终被一代代师生反复提起。你将从${first.name}出发，沿着主路走到${second.name}，在门与书之间拼出这所学校的来路。每一处地标都会给你一段故事、一道题，也会给你一个继续往前走的理由。别急着赶路，寻宝的意义从来不只是一个终点，而是你愿意为一段历史停下多久。`,
      storyOutro: `门与书页之间，${shortName}的来路已经拼出第一块。从${facts.founded}年到现在，学校走过的每一步都留在了校史里，也留在了每天经过的门与楼里。带着这份时间感，下一章我们去看校园的日常：${third.name}与${fourth.name}。那里没有宏大的叙事，只有水面、树影和一群正在上课、散步或发呆的年轻人。记得带上好奇心，也别忘了看看身边。`
    },
    {
      title: '第二章 · 校园日常',
      summary: `在${third.name}与${fourth.name}之间，找到属于你的校园节奏与日常。这一章不追宏大叙事，只关注水面、树影和真实的学生生活。`,
      order: 2,
      markerIds: [third.markerId, fourth.markerId],
      coverImage: third.image,
      storyIntro: `校园真正动人的部分，往往藏在日常里。${third.name}与${fourth.name}之间，是上课、散步、背书与发呆的路线，也是${shortName}学生最熟悉的一段生活。${third.description}${fourth.description}这一章不考你记住了多少知识点，而是想让你慢下来，看看水面、树影和身边的人。完成两处地标的探索后，你会得到新的故事碎片，也会对“${facts.motto}”多一层自己的理解。`,
      storyOutro: `日常的两处地标已经走过，${shortName}的生活气息也清晰起来。学习不只在教室里，也在${third.name}的风里、${fourth.name}的光里。那些看似普通的时刻，往往才是毕业后最常想起的部分。最后一章，去${fifth.name}完成这段旅程的收束，把好奇和坚持一起带进下一段路。如果时间允许，回程时再走一遍来路，你会发现熟悉的地方也有新的细节。`
    },
    {
      title: '第三章 · 青春印记',
      summary: `在${fifth.name}收束旅程：把身体、专业与行动放在同一条线上。完成这一章，你会拿到主线最后的碎片与完整的回声。`,
      order: 3,
      markerIds: [fifth.markerId],
      coverImage: fifth.image,
      storyIntro: `最后一章，我们把脚步交给${fifth.name}。${fifth.description}这里承载着运动、实践与收束，也承载着${shortName}对年轻人的期待：身体要跟得上理想，行动要对得起所学。你会在这里完成本章的最后一道题，也会把前三章收集到的碎片连成一条完整的线。走到这里，校训“${facts.motto}”不再只是几个字，而是你刚刚亲身走过的一段路。愿你在离开${campus}时，仍然记得今天的好奇与坚持。`,
      storyOutro: `恭喜你完成${shortName}主线。从${first.name}到${fifth.name}，你用脚步读完了这所学校的一段故事，也把校训“${facts.motto}”走成了自己的记忆。寻宝会结束，但校园还在继续生长：新的学生、新的课程、新的故事会不断出现。愿你下次再路过这些地标时，还能想起今天停下脚步的理由。也欢迎去其他校区看看，每所学校都有自己的答案。`
    }
  ];
}

function buildActivities(school, landmarks) {
  const { short, campus, campusLabel, themeColor, cup, dormTheme, code } = school;
  return [
    {
      name: `${short}寻宝周`,
      description: `活动期间解锁${campusLabel}任意宝藏，积分 1.5 倍，每人最多奖励 5 次。`,
      type: 'solo',
      startAt: new Date(Date.now() - 2 * DAY),
      endAt: new Date(Date.now() + 30 * DAY),
      rewardMultiplier: 1.5,
      bonusPoints: 10,
      scope: 'all',
      maxRewardsPerUser: 5,
      audience: 'all',
      bannerText: `${short}寻宝周 · 解锁地标积分 1.5 倍`,
      themeColor,
      coverImage: landmarks[0].image,
      checkinEnabled: false,
      checkinPoints: 0,
      teamSize: 0,
      raceDuration: 0
    },
    {
      name: `新生第一课 · ${campusLabel}初探`,
      description: `面向新同学：完成首次寻宝与签到，快速熟悉${campusLabel}地标。`,
      type: 'solo',
      startAt: new Date(Date.now() - 30 * DAY),
      endAt: new Date(Date.now() + 60 * DAY),
      rewardMultiplier: 2,
      bonusPoints: 5,
      scope: 'all',
      maxRewardsPerUser: 3,
      audience: 'new',
      bannerText: '新生第一课 · 首次寻宝双倍积分',
      themeColor,
      coverImage: landmarks[1].image,
      checkinEnabled: true,
      checkinPoints: 10,
      teamSize: 0,
      raceDuration: 0
    },
    {
      name: `${cup}杯 · 校园定向赛`,
      description: `${cup}杯专属赛场：起点、接力点、终点三个独立打卡位，60 分钟内完成。`,
      type: 'race',
      startAt: new Date(Date.now() - 60 * 60 * 1000),
      endAt: new Date(Date.now() + 7 * DAY),
      rewardMultiplier: 1.2,
      bonusPoints: 20,
      scope: 'treasures',
      maxRewardsPerUser: 1,
      audience: 'all',
      bannerText: `${cup}杯定向赛 · 四人成队，限时开跑`,
      themeColor,
      coverImage: landmarks[2].image,
      checkinEnabled: false,
      checkinPoints: 0,
      teamSize: 4,
      raceDuration: 60,
      raceMarkerIds: [`${code}-race-001`, `${code}-race-002`, `${code}-race-003`]
    },
    {
      name: `寝室${dormTheme}挑战`,
      description: '以寝室为单位组队寻宝，队伍完成的地标越多，奖励越高。',
      type: 'team',
      startAt: new Date(Date.now() - 3 * DAY),
      endAt: new Date(Date.now() + 20 * DAY),
      rewardMultiplier: 1.3,
      bonusPoints: 8,
      scope: 'all',
      maxRewardsPerUser: 5,
      audience: 'all',
      bannerText: `寝室${dormTheme}挑战 · 四人组队，一起把校园走成故事`,
      themeColor,
      coverImage: landmarks[3].image,
      checkinEnabled: false,
      checkinPoints: 0,
      teamSize: 4,
      raceDuration: 0
    }
  ];
}

function buildShopItems(school) {
  const { short, campusLabel } = school;
  return [
    { name: `${short}校徽金属徽章`, cost: 80, category: 'merch', stock: 150, limitPerUser: 2, featured: true, sortOrder: 1, image: '/shop/badge.jpg', description: `低调又有辨识度的${short}校徽徽章。` },
    { name: `${short}定制帆布袋`, cost: 120, category: 'merch', stock: 100, limitPerUser: 1, featured: true, sortOrder: 2, image: '/shop/tote.jpg', description: `装得下课本，也装得下${campusLabel}的四季。` },
    { name: `${short}校园明信片`, cost: 60, category: 'merch', stock: 200, limitPerUser: 2, featured: false, sortOrder: 3, image: '/shop/postcard.jpg', description: '把校园地标寄给未来的自己。' },
    { name: `${short}萌物公仔`, cost: 260, category: 'merch', stock: 40, limitPerUser: 1, featured: true, sortOrder: 4, image: '/shop/plush.jpg', description: '宿舍桌上的人气担当。' },
    { name: `${campusLabel}食堂 5 元抵用券`, cost: 50, category: 'coupon', stock: 500, limitPerUser: 5, featured: true, sortOrder: 5, image: '/shop/coupon.jpg', description: '食堂通用，兑换后 7 天内使用。' },
    { name: '校园奶茶第二杯半价券', cost: 40, category: 'coupon', stock: 300, limitPerUser: 3, featured: false, sortOrder: 6, image: '/shop/milktea.jpg', description: '约上同学，第二杯半价。' },
    { name: '打印复印 20 张券', cost: 30, category: 'service', stock: 300, limitPerUser: 3, featured: false, sortOrder: 7, image: '/shop/print.jpg', description: '论文、讲义、报名表，都能用。' },
    { name: '食堂招牌拌粉', cost: 30, category: 'food', stock: 200, limitPerUser: 2, featured: false, sortOrder: 8, image: '/shop/noodles.jpg', description: '一碗热拌粉，开启早八的元气。' },
    { name: '校园酸奶 2 瓶', cost: 25, category: 'food', stock: 150, limitPerUser: 2, featured: false, sortOrder: 9, image: '/shop/yogurt.jpg', description: '食堂冷藏柜自取，口味随机。' },
    { name: '图书馆研习间 2 小时', cost: 90, category: 'service', stock: 60, limitPerUser: 2, featured: false, sortOrder: 10, image: '/shop/studyroom.jpg', description: '小组讨论不打扰他人，需提前预约。' },
    { name: `${campusLabel}限定头像框`, cost: 150, category: 'virtual', stock: 999, limitPerUser: 1, featured: true, sortOrder: 11, image: '/shop/avatarframe.jpg', description: `${campusLabel}专属头像框，限本校使用。` },
    { name: '电子纪念证书', cost: 200, category: 'virtual', stock: 999, limitPerUser: 1, featured: false, sortOrder: 12, image: '/shop/certificate.jpg', description: '记录你在这段寻宝旅程中的足迹。' }
  ];
}

function buildRaceTreasures(school, landmarks) {
  const { code, short, center } = school;
  const specs = [
    { markerId: `${code}-race-001`, name: `${short}定向赛·起点`, description: '竞赛专属起点打卡位，完成识别后开始累计队伍成绩。', image: landmarks[0].image, dLat: -0.0009, dLng: 0.0004, threshold: 0.7, difficulty: 1 },
    { markerId: `${code}-race-002`, name: `${short}定向赛·接力点`, description: '竞赛专属中段打卡位，完成识别后进入下一段赛程。', image: landmarks[2].image, dLat: 0.0004, dLng: 0.0009, threshold: 0.68, difficulty: 2 },
    { markerId: `${code}-race-003`, name: `${short}定向赛·终点`, description: '竞赛专属终点打卡位，完成识别后计入队伍最终成绩。', image: landmarks[4].image, dLat: 0.0011, dLng: -0.0007, threshold: 0.72, difficulty: 2 }
  ];
  return specs.map((spec) => ({
    markerId: spec.markerId,
    name: spec.name,
    description: spec.description,
    image: spec.image,
    landmarkImage: spec.image,
    landmarkImages: [spec.image],
    location: {
      lat: Number((center.lat + spec.dLat).toFixed(6)),
      lng: Number((center.lng + spec.dLng).toFixed(6))
    },
    radius: 60,
    recognitionRadius: 160,
    recognitionThreshold: spec.threshold,
    difficulty: spec.difficulty,
    rewardPoints: 5,
    requireLocation: true,
    isCompetition: true,
    storyFragment: spec.description,
    aiPersona: {
      name: '赛道裁判',
      title: spec.name,
      tone: '干脆、利落，负责计时与确认打卡',
      greeting: '确认队伍到齐后完成识别，成绩会立即计入排名。',
      knowledge: ['竞赛点仅用于定向赛赛场', '完成三个打卡点后计算成绩', '比赛全程注意安全']
    }
  }));
}

function buildSchool(spec) {
  const school = {
    name: spec.name,
    shortName: spec.shortName,
    short: spec.short,
    code: spec.code,
    campus: spec.campus,
    campusLabel: spec.campusLabel,
    cup: spec.cup,
    dormTheme: spec.dormTheme,
    address: spec.address,
    center: spec.center,
    zoom: 16,
    inviteCode: spec.inviteCode,
    themeColor: spec.themeColor,
    facts: spec.facts
  };
  school.landmarks = spec.landmarks.map((item, index) => buildLandmark(school, item, index));
  school.raceTreasures = buildRaceTreasures(school, school.landmarks);
  school.chapters = buildChapters(school, school.landmarks);
  school.activities = buildActivities(school, school.landmarks);
  school.shopItems = buildShopItems(school);
  return school;
}

const SCHOOL_SPECS = [
  {
    code: 'ncu',
    name: '南昌大学(前湖校区)',
    shortName: '南昌大学',
    short: '昌大',
    campus: '前湖校区',
    campusLabel: '前湖校区',
    cup: '前湖',
    dormTheme: '香樟',
    address: '江西省南昌市红谷滩区学府大道999号',
    center: { lat: 28.656317, lng: 115.801325 },
    inviteCode: 'NCU2026',
    themeColor: '#005BAC',
    facts: {
      founded: 1921,
      motto: '格物致新、厚德泽人',
      mottoKey: '厚德泽人',
      mottoMeaning: '强调以厚德化育他人',
      summary: '学校办学始于1921年，由江西医学院、江西大学、江西工业大学等前身发展而来，是江西规模最大的综合性大学之一。',
      sources: [
        { label: '南昌大学·学校简介', url: 'https://www.ncu.edu.cn/xxgk/xxjj.htm' },
        { label: '南昌大学章程', url: 'https://www.ncu.edu.cn/xxgk/xxzc.htm' }
      ]
    },
    landmarks: [
      {
        name: '一号门',
        category: 'gate',
        description: '前湖校区一号门以白色立柱与校名题字迎接来客，是新生报到、家长合影和校园参观的经典起点。',
        story: '1921年，学校的办学源头在赣鄱大地写下一页。此后百余年，校名与校址几经变迁，校训“格物致新、厚德泽人”却始终清晰。站在一号门前，你会先看到一块校名石，再看到两侧延伸的林荫道。记住门前的方位，接下来的线索，会带你去校园最安静也最热闹的地方。门内主干道笔直向北，教学区、生活区与湖区依次展开。'
      },
      {
        name: '前湖图书馆',
        category: 'library',
        description: '前湖图书馆以大面积玻璃幕墙围合中庭，馆藏覆盖人文、理工与医学，是校园里最安静的地方。',
        story: '从一号门沿主干道向前，玻璃幕墙在树影里反光，那就是前湖图书馆。查索书号、看楼层索引、找一张靠窗的桌子，是每位新生的第一课。安静坐下的一小时，往往比匆忙翻过的十本书更有收获。馆内按索书号排架，文学、工学与医学各有分区，遇到找不到的书可以向服务台求助。闭馆音乐响起时，别急着走——下一处线索，就藏在湖面的倒影里。'
      },
      {
        name: '龙腾湖',
        category: 'lake',
        description: '龙腾湖水面开阔，环湖步道把教学区与生活区串在一起，傍晚常见跑步与散步的身影。湖名取意腾跃向上，是前湖校区最有辨识度的水域。',
        story: '绕过图书馆，风忽然变得湿润，龙腾湖就在眼前。环湖步道上有跑步的人、背书的人，也有只是坐着发呆的人。湖水把天空和楼群一起收进去，傍晚时分最好看。沿湖慢走，注意脚下的湿滑路段，也把垃圾带走。校园水体只可远观，不要下水，也不要投喂。下一站的线索，藏在四季常绿的树影里；湖边的长椅，是很多人记住大学的第一帧画面。'
      },
      {
        name: '香樟林',
        category: 'woods',
        description: '香樟林四季常绿，树冠在步道上方合拢，是晨读、散步与夏日乘凉的好去处。香樟也是南昌的市树，校园里随处可见。',
        story: '从湖边拐进林地，光线一下子柔了下来。香樟是常绿乔木，叶子揉碎后有清凉的气味，也是南昌的市树。林子里最适合做的事很简单：慢走、深呼吸、把手机调成静音。别去折枝，也别刻字，让树替一届又一届的学生记住夏天。雨后路面湿滑，穿行时留意脚下；若遇到不认识的植物，拍照记录即可，不要采摘。穿过香樟林，前方就是开阔的正气广场。'
      },
      {
        name: '正气广场',
        category: 'square',
        description: '正气广场开阔平整，是社团招新、晚会与毕业合影的常用场地，也是校园人流的交汇点。',
        story: '走出香樟林，视线忽然打开，这就是正气广场。白天有人在这里摆展台、发传单，晚上有人滑板、跳舞、练歌。广场的价值不只是大，而是让不同的人都能找到自己的角落。遇到活动搭建，按指引绕行；傍晚锻炼，记得控制音量。广场地面平整，适合集合与拍照，也请把垃圾带走。站在广场中央环顾四周，你已经走完了南昌大学前湖校区的第一段寻宝路。'
      }
    ]
  },
  {
    code: 'jxnu',
    name: '江西师范大学(瑶湖校区)',
    shortName: '江西师范大学',
    short: '江西师大',
    campus: '瑶湖校区',
    campusLabel: '瑶湖校区',
    cup: '瑶湖',
    dormTheme: '静湖',
    address: '江西省南昌市南昌县紫阳大道99号',
    center: { lat: 28.679508, lng: 116.031651 },
    inviteCode: 'JXNU2026',
    themeColor: '#C8102E',
    facts: {
      founded: 1940,
      motto: '静思笃行、持中秉正',
      mottoKey: '持中秉正',
      mottoMeaning: '强调持守中道、秉持正气',
      summary: '学校肇基于1940年国立中正大学，1983年更名为江西师范大学，是江西教师教育的重要源头。',
      sources: [
        { label: '江西师范大学·学校简介', url: 'https://www.jxnu.edu.cn/43/list.psp' },
        { label: '江西师范大学章程', url: 'https://www.jxnu.edu.cn/xxzc/list.htm' }
      ]
    },
    landmarks: [
      {
        name: '正大坊',
        category: 'gate',
        description: '正大坊是瑶湖校区的标志性校门，取“正大”之意，纪念学校肇基于1940年国立中正大学。',
        story: '1940年，国立中正大学在泰和杏岭开学，这是江西师范大学的办学源头；1983年，学校更名为江西师范大学。正大坊的名字，取“正大光明”之意，也把这段来路刻进了校门。穿过牌坊，主干道直通教学区，两侧是整齐的行道树。校训“静思笃行、持中秉正”，从进门的第一步就可以开始实践。瑶湖校区的正大坊，也是新生合影与毕业照的必到之处。'
      },
      {
        name: '静湖',
        category: 'lake',
        description: '静湖水面平静，倒映着教学楼与天空，是瑶湖校区最适合放慢脚步的地方。湖边步道与草坪相连，清晨常有学生晨读。',
        story: '从正大坊沿路前行，水面先于建筑出现，那就是静湖。名字里有一个“静”字，湖边的人也确实把声音放得很轻。清晨有人在这里背单词，午后有人沿湖散步，傍晚则适合什么都不做。不要下水，不要投喂，把安静留给下一位路过的人。湖边的木栈道在雨后较滑，行走时留意脚下；如果看到湖面有漂浮物，可以联系校园后勤处理。沿湖走到尽头，图文信息中心的轮廓会慢慢清晰。'
      },
      {
        name: '图文信息中心',
        category: 'library',
        description: '图文信息中心集图书馆与信息服务功能于一体，是瑶湖校区的知识中枢。馆内分区明确，查阅、自习与研讨各有空间。',
        story: '静湖尽头，玻璃与石材组成的体量就是图文信息中心。这里不只是借书的地方，也是查资料、做小组作业、安静自习的空间。先用检索机确认索书号，再看楼层索引，最后按编号找书架，能省下很多来回。讨论请去研讨间，手机调成静音。遇到找不到的资料，服务台老师会给出最直接的帮助。离开时，下一处线索指向校园里的一栋教学楼。'
      },
      {
        name: '先骕楼',
        category: 'building',
        description: '先骕楼是瑶湖校区的教学楼之一，走廊里常年回荡着上课铃与讨论声。楼内教室按楼层分布，第一次来容易走错。',
        story: '从图文信息中心出来，跟着人流走，很快就能看到先骕楼。教学楼看起来朴素，却装着最日常的大学生活：早八的困倦、课间的争论、考试周的灯。第一次找教室，先看入口的楼层索引，再确认教室号；提前十分钟到，给自己留一点从容。楼里有人上课时，轻声通过，别在走廊里大声打电话。如果走错了楼，别慌，回到索引牌重新确认即可。'
      },
      {
        name: '瑶湖体育场',
        category: 'gym',
        description: '瑶湖体育场拥有标准田径场与看台，是体育课、运动会和夜跑的主要场地。红色的跑道围着绿色草坪，远远就能认出来。',
        story: '穿过教学区，视野突然打开，红色的跑道和绿色草坪一起出现，那就是瑶湖体育场。标准田径场最内圈一圈是400米，体育课、校运会和夜跑都在这里发生。上场前先热身，跑步时把快车道留给速度更快的人，结束后把器材归还原位。看台上风大，记得带件外套。运动后别立刻坐下，慢走几分钟再休息。跑完这一圈，你的瑶湖校区主线就接近尾声了。'
      }
    ]
  },
  {
    code: 'jxufe',
    name: '江西财经大学(蛟桥园校区)',
    shortName: '江西财经大学',
    short: '江财',
    campus: '蛟桥园校区',
    campusLabel: '蛟桥园校区',
    cup: '蛟桥',
    dormTheme: '蛟湖',
    address: '江西省南昌市新建区双港东大街169号',
    center: { lat: 28.74435, lng: 115.855113 },
    inviteCode: 'JXUFE2026',
    themeColor: '#B8860B',
    facts: {
      founded: 1923,
      motto: '信敏廉毅',
      mottoKey: '信敏廉毅',
      mottoMeaning: '强调诚信、敏行、廉洁与坚毅',
      summary: '学校肇始于1923年江西省立商业学校，1996年更名为江西财经大学，以经济、管理学科见长。',
      sources: [
        { label: '江西财经大学·学校简介', url: 'https://www.jxufe.edu.cn/news-list-xxjj.html' },
        { label: '江西财经大学章程序言', url: 'https://xiaoban.jxufe.edu.cn/news-show-918.html' }
      ]
    },
    landmarks: [
      {
        name: '蛟桥园校门',
        category: 'gate',
        description: '蛟桥园校门是江西财经大学的老校区门户，校名与门前的车流一起，见证着校园的日常。',
        story: '江西财经大学的办学源头可以追溯到1923年的江西省立商业学校，1996年更名为江西财经大学。蛟桥园校门不追求宏大，却把“江财”两个字稳稳地立在那里。校训“信敏廉毅”只有四个字，却把诚信、敏行、廉洁与坚毅都说尽了。进门后沿主路走，图文信息大楼与蛟湖会依次出现。门前的双港东大街车流量大，过马路请走斑马线。'
      },
      {
        name: '图文信息大楼',
        category: 'library',
        description: '图文信息大楼是蛟桥园的知识中心，馆藏以经济、管理与法商类文献见长，楼内还有自习区与电子阅览空间。',
        story: '从校门进来，最先注意到的高楼通常就是图文信息大楼。江西财经大学以财经管理见长，这里的馆藏也带着鲜明的专业气质：经济学、管理学、法学与统计资料并排而立。查找资料时，先用检索系统确认索书号，再按楼层索引找书架。自习区需要安静，讨论请去指定空间。遇到数据库使用问题，可以向馆员咨询。离开大楼，下一处线索在校园的水边。'
      },
      {
        name: '蛟湖',
        category: 'lake',
        description: '蛟湖是蛟桥园校区最温柔的一角，湖面不大，却把树影、楼影和天色都收了进去。湖边步道适合散步与短暂停留。',
        story: '沿主路继续走，树影忽然变密，蛟湖就到了。湖不大，胜在安静：清晨有人沿湖背书，午后有人坐在长椅上聊天，傍晚则适合什么都不想。校园水体只可远观，不要下水，也不要投喂；垃圾请带走，把干净留给下一位同学。雨后湖边路面湿滑，行走时留意脚下；如果遇到湖边活动，按现场指引通行。湖边的风会把你送到下一个目的地——一座适合运动的建筑。'
      },
      {
        name: '北区体育馆',
        category: 'gym',
        description: '北区体育馆承担体育课与日常锻炼，馆内场地在课余时间向学生开放。馆前的空地常有人热身与集合。',
        story: '从蛟湖往北，体育馆的体量很好认。体育课、羽毛球、篮球和体测都可能在这里发生。运动前先热身，使用场地前确认开放时间，结束后把器材放回原处。馆内人多时，注意避让，别把饮料带进场地。出汗之后的那口水，往往比任何饮料都好喝。如果遇到场馆检修，请听从工作人员安排；运动鞋底保持干净，既保护地板也保护自己。下一站，是校园里最有仪式感的大礼堂。'
      },
      {
        name: '大礼堂',
        category: 'building',
        description: '大礼堂是蛟桥园举办开学典礼、讲座与文艺演出的地方，也是校园记忆的容器。红砖与拱门让它在校园里格外好认。',
        story: '大礼堂通常建在校园最中心的位置，蛟桥园也不例外。开学典礼、毕业典礼、讲座和演出都在这里举行，红砖与拱门把仪式感拉满。进入礼堂前，先看清入口与座位区；演出开始后把手机调成静音，不要随意走动。散场时按指引离场，别在门口停留。如果遇到大型活动，提前到场会从容很多；门口的台阶较多，夜间离场注意脚下。走出礼堂，你的蛟桥园主线就完成了。'
      }
    ]
  },
  {
    code: 'ecjtu',
    name: '华东交通大学(双港东校区)',
    shortName: '华东交通大学',
    short: '华交',
    campus: '双港东校区',
    campusLabel: '双港东校区',
    cup: '孔目湖',
    dormTheme: '天佑',
    address: '江西省南昌市新建区双港东大街808号',
    center: { lat: 28.740046, lng: 115.870943 },
    inviteCode: 'ECJTU2026',
    themeColor: '#1F6FEB',
    facts: {
      founded: 1971,
      motto: '日新其德、止于至善',
      mottoKey: '止于至善',
      mottoMeaning: '强调不断精进、追求最完善的境界',
      summary: '学校1971年组建并迁往江西，以交通为特色，是华东地区重要的工科院校之一。',
      sources: [
        { label: '华东交通大学·学校简介', url: 'https://www.ecjtu.edu.cn/gyjd/xxjj1.htm' },
        { label: '华东交通大学章程', url: 'https://www.ecjtu.edu.cn/huadongjiaotongdaxuezhangcheng.pdf' }
      ]
    },
    landmarks: [
      {
        name: '天佑门',
        category: 'gate',
        description: '天佑门以詹天佑之名命名，呼应学校以交通为特色的办学方向，是双港东校区的标志性校门。',
        story: '1971年，学校组建并迁往江西，从此与赣鄱大地结缘。天佑门的名字，取自“中国铁路之父”詹天佑，也把学校以交通为特色的气质写在了门口。校训“日新其德、止于至善”，提醒每一位华交人每天都要比昨天更好一点。进门后沿主路前行，一座雕像会先于教学楼出现。门前的道路车流较多，过街请走斑马线；新生报到季，天佑门是最常用的集合点。'
      },
      {
        name: '詹天佑雕像',
        category: 'square',
        description: '詹天佑雕像立在校园广场中央，纪念这位中国铁路事业的先驱，也是华交精神的象征。雕像周围是开阔的铺装广场，常有人在此集合。',
        story: '从教学楼与宿舍之间的主路穿过，雕像会突然出现在视野里。詹天佑主持修建京张铁路，用“人”字形线路解决陡坡难题，这是中国铁路史上的经典一笔。雕像下的广场是集合、拍照和短暂停留的地方。遇到活动时按指引绕行，别攀爬基座。广场地面平整，适合集合，也请把垃圾带走。站在雕像前向前看，孔目湖的水面就在不远处。'
      },
      {
        name: '孔目湖',
        category: 'lake',
        description: '孔目湖是双港东校区的重要水域，环湖步道连接教学区与生活区，傍晚景色最好。湖边有步道与绿地，是散步和放松的去处。',
        story: '绕过雕像，水面很快出现，那就是孔目湖。环湖步道是校园里最受欢迎的散步路线之一：早上有人跑步，傍晚有人慢慢走，考试周则有人边走边背书。湖边只可观赏，不要下水，不要投喂，也别把垃圾留在长椅上。雨后木栈道较滑，穿行时留意脚下；如果看到有人靠近危险水域，及时提醒。走到湖的对岸，图书馆北馆的轮廓会出现在树梢之上。'
      },
      {
        name: '图书馆北馆',
        category: 'library',
        description: '图书馆北馆是双港东校区的自习与借阅中心，馆内安静，座位在考试周格外抢手。馆藏以交通、工程与管理类文献见长。',
        story: '从孔目湖出来，沿指示牌走，图书馆北馆就在眼前。这里的馆藏带着明显的工科气质：交通运输、土木工程、电气与信息技术类书籍占了很大比重。进馆先刷卡，找书先查索书号，自习先看座位系统。考试周座位紧张，离开时请带走个人物品，把位置留给真正需要的人。馆内请保持安静，讨论请到指定区域。下一站，是校园里最有活力的田径场。'
      },
      {
        name: '田径场',
        category: 'gym',
        description: '田径场是双港东校区体育课、校运会与夜跑的主场，红色跑道围着绿色草坪。傍晚灯光亮起时，是校园里最热闹的地方之一。',
        story: '从图书馆北馆往东走，视野会突然打开，红色跑道与绿色草坪一起出现。标准田径场最内圈一圈是400米，体育课、校运会和夜跑都在这里进行。上场前先热身，跑步时把内道留给速度更快的人，结束后把器材归还原位。看台上适合休息，也适合看一场日落。运动后慢走几分钟再停下，别立刻坐地。跑完这一圈，你的华交主线就完成了。'
      }
    ]
  },
  {
    code: 'nchu',
    name: '南昌航空大学(前湖校区)',
    shortName: '南昌航空大学',
    short: '昌航',
    campus: '前湖校区',
    campusLabel: '前湖校区',
    cup: '卧龙湖',
    dormTheme: '航空',
    address: '江西省南昌市红谷滩区丰和南大道696号',
    center: { lat: 28.649887, lng: 115.827729 },
    inviteCode: 'NCHU2026',
    themeColor: '#0B6E4F',
    facts: {
      founded: 1952,
      motto: '日新自强、知行合一',
      mottoKey: '知行合一',
      mottoMeaning: '强调认识与实践相统一',
      summary: '学校肇始于1952年汉口航空工业学校，2007年更名为南昌航空大学，以航空为特色。',
      sources: [
        { label: '南昌航空大学·学校简介', url: 'https://www.nchu.edu.cn/xxgk/xxjj' },
        { label: '南昌航空大学章程', url: 'https://www.nchu.edu.cn/Upload/main/pdf/2022/12/23/%E5%8D%97%E6%98%8C%E8%88%AA%E7%A9%BA%E5%A4%A7%E5%AD%A6%E7%AB%A0%E7%A8%8B.pdf' }
      ]
    },
    landmarks: [
      {
        name: '前湖校区北门',
        category: 'gate',
        description: '前湖校区北门是昌航的主入口之一，门前的航空元素与校名一起，点明了学校的特色。',
        story: '1952年，学校的前身在汉口航空工业学校起步，2007年更名为南昌航空大学。北门是前湖校区最常用的入口之一，门前的道路把教学区、生活区与湖区连在一起。校训“日新自强、知行合一”，既有每天进步的要求，也有把知识用起来的期待。进门后沿主路走，图书馆会很快出现在视线里。门前的丰和南大道车流量较大，过街请走斑马线。'
      },
      {
        name: '图书馆',
        category: 'library',
        description: '前湖校区图书馆是昌航的文献信息中心，馆藏以航空、材料、电子与工程类文献见长。馆内设自习区、电子阅览与研讨空间。',
        story: '从北门进来，沿主路走不远就能看到图书馆。南昌航空大学的馆藏带着鲜明的航空底色：飞行器设计、材料科学、电子信息与机械工程类书籍是这里的常客。找书先查索书号，自习先看座位系统，讨论请去研讨间。安静坐下的一小时，往往能把一个难题想通。遇到数据库使用问题，可以向馆员咨询。离开图书馆，下一处线索指向一座能看见飞机的展馆。'
      },
      {
        name: '航空科技馆',
        category: 'museum',
        description: '航空科技馆陈列着飞机与航空科普展项，是昌航最具辨识度的校园场馆之一。展馆把航空知识变成可以近距离观看的展品。',
        story: '图书馆旁，航空科技馆的展陈总会让第一次来的人停下脚步。这里把飞行原理、机型演进与航空史做成可以近距离观看的展品。参观时按顺序走，轻声交流，不触摸展品，拍照前先看提示牌。航空是一个需要严谨的领域，展馆里的每一条说明，都值得多读一行。如果遇到讲解活动，跟着听一段会有更多收获。走出展馆，前方的广场会把校园的另一种气质展示给你。'
      },
      {
        name: '航空文化广场',
        category: 'square',
        description: '航空文化广场以航空为主题的雕塑与铺装展开，是校园活动与合影的常用场地。广场视野开阔，连接教学区与展馆。',
        story: '从科技馆出来，脚下的铺装和眼前的雕塑会告诉你，这里就是航空文化广场。广场不只是通道，也是校园活动的舞台：社团招新、航空文化节、毕业合影都可能在这里发生。遇到搭建按指引绕行，傍晚活动注意音量，离开时把垃圾带走。广场地面平整，适合集合与拍照。站在广场中央抬头看，天空是这所学校最常被提及的背景。下一站，是校园里的水面。'
      },
      {
        name: '卧龙湖',
        category: 'lake',
        description: '卧龙湖是前湖校区的重要水域，湖面开阔，环湖步道适合散步与晨跑。湖边绿地与教学楼相映，是校园里较安静的一角。',
        story: '穿过广场，风里开始有水汽，卧龙湖就在前方。湖面比想象中开阔，环湖步道把教学楼、宿舍与绿地串在一起。清晨有人晨跑，傍晚有人散步，考试周则有人对着湖面背书。校园水体只可远观，不要下水，不要投喂，垃圾请带走。雨后湖边路面湿滑，行走时留意脚下；看到水边警示牌，请按提示保持距离。沿湖走到尽头，你会完成昌航前湖校区的这一段寻宝路。'
      }
    ]
  },
  {
    code: 'jxust',
    name: '江西理工大学(红旗校区)',
    shortName: '江西理工大学',
    short: '江理',
    campus: '红旗校区',
    campusLabel: '红旗校区',
    cup: '八角塘',
    dormTheme: '八角塘',
    address: '江西省赣州市章贡区红旗大道86号',
    center: { lat: 25.854005, lng: 114.92998 },
    inviteCode: 'JXUST2026',
    themeColor: '#8C1C13',
    facts: {
      founded: 1932,
      motto: '志存高远、责任为先',
      mottoKey: '责任为先',
      mottoMeaning: '强调把责任放在首位',
      summary: '学校肇始于1932年中华钨矿公司工人夜校，2004年升格为江西理工大学，以矿业冶金见长。',
      sources: [
        { label: '江西理工大学·学校简介', url: 'https://jg.jxust.edu.cn/sy1/xxgk/xxjj.htm' }
      ]
    },
    landmarks: [
      {
        name: '红旗校区大门',
        category: 'gate',
        description: '红旗校区大门是江西理工大学在赣州的老校区门户，校名与红旗元素一起构成醒目的入口。',
        story: '1932年，学校的办学源头可以追溯到中华钨矿公司工人夜校；2004年，学校升格为江西理工大学。红旗校区的大门把校名与红旗元素放在一起，也把学校与赣南工业发展的联系写在了门口。校训“志存高远、责任为先”，提醒每一位江理人既要有目标，也要担责任。进门后沿主路走，八角塘会很快出现。门前的红旗大道车流较多，过街请走斑马线。'
      },
      {
        name: '八角塘',
        category: 'lake',
        description: '八角塘是红旗校区最有记忆点的水域，塘边绿树成荫，是散步与短暂停留的去处。水面不大，却把校园的日常收得很完整。',
        story: '从大门进来，沿主路走不远就能看到八角塘。塘不大，却是红旗校区最有记忆点的地方：清晨有人沿塘背书，午后有人坐在树荫下聊天，傍晚则适合慢慢走一圈。校园水体只可远观，不要下水，也不要投喂；垃圾请带走，把干净留给下一位同学。雨后塘边路面湿滑，行走时留意脚下；如果遇到塘边活动，按现场指引通行。沿塘走到另一侧，图书馆就在前方。'
      },
      {
        name: '图书馆',
        category: 'library',
        description: '红旗校区图书馆是学校的文献信息中心，馆藏覆盖矿业、冶金、材料与工程技术等领域。馆内设自习区与电子阅览空间。',
        story: '八角塘的另一侧，图书馆的轮廓很清楚。江西理工大学以矿业、冶金与材料等工科见长，馆藏也带着这种硬朗的气质。查书先确认索书号，找座位先看系统，讨论请去指定区域。考试周座位紧张，离开时记得带走个人物品。安静坐下的一小时，往往比匆忙翻过的十本书更有收获。遇到找不到的资料，可以向馆员求助。下一站，是校园里最有仪式感的大礼堂。'
      },
      {
        name: '大礼堂',
        category: 'building',
        description: '大礼堂是红旗校区举办典礼、讲座与演出的场所，也是老校区最有仪式感的建筑之一。礼堂前的台阶与门廊，很适合合影。',
        story: '从图书馆出来，沿主路继续走，大礼堂通常会在校园的中心位置出现。开学典礼、毕业典礼、讲座与文艺演出都在这里举行，老建筑的台阶和门廊自带仪式感。进入礼堂前先看清入口与座位区，演出开始后把手机调成静音，不要随意走动。散场时按指引离场，别在门口停留。如果遇到大型活动，提前到场会从容很多。走出礼堂，下一处线索指向教学主楼。'
      },
      {
        name: '教学主楼',
        category: 'building',
        description: '教学主楼是红旗校区的核心教学楼，公共课与专业课在这里密集排开。楼内教室按楼层分布，第一次来容易走错。',
        story: '大礼堂旁，教学主楼是红旗校区最忙的建筑之一。公共课、专业课、考试与答疑都在这里发生，走廊里总有抱着书匆匆走过的人。第一次找教室，先看入口的楼层索引，再确认教室号；提前十分钟到，给自己留一点从容。楼里有人上课时轻声通过，别在走廊里大声打电话。如果走错了楼，回到索引牌重新确认即可。走完主楼，你的红旗校区主线就完成了。'
      }
    ]
  },
  {
    code: 'ecut',
    name: '东华理工大学(广兰校区)',
    shortName: '东华理工大学',
    short: '东华理工',
    campus: '广兰校区',
    campusLabel: '广兰校区',
    cup: '广兰',
    dormTheme: '地学',
    address: '江西省南昌市经开区广兰大道418号',
    center: { lat: 28.717878, lng: 115.826215 },
    inviteCode: 'ECUT2026',
    themeColor: '#2E5EAA',
    facts: {
      founded: 1956,
      motto: '敦本务实、崇义奉公',
      mottoKey: '崇义奉公',
      mottoMeaning: '强调崇尚道义、奉公守法',
      summary: '学校创办于1956年，前身是华东地质学院，发展为以地学与核科学为特色的东华理工大学。',
      sources: [
        { label: '东华理工大学·学校简介', url: 'https://www.ecut.edu.cn/_t1758/7560/list.htm' },
        { label: '东华理工大学·校训', url: 'http://www.ecit.edu.cn/xxxx/list.psp' }
      ]
    },
    landmarks: [
      {
        name: '广兰校园校门',
        category: 'gate',
        description: '广兰校区校门是东华理工大学在南昌的主要入口之一，校名与门前的广兰大道一起构成校园的第一印象。',
        story: '1956年，学校创办，前身是华东地质学院，后来发展为东华理工大学。广兰校门把校名稳稳地立在广兰大道旁，也把学校与地质、核科学等特色学科的联系留在了办学历史里。校训“敦本务实、崇义奉公”，说的是踏实做事、崇尚道义。进门后沿主路走，一座博物馆会很快出现。门前的广兰大道车流较多，过街请走斑马线。'
      },
      {
        name: '地质博物馆',
        category: 'museum',
        description: '地质博物馆陈列矿物、岩石与古生物标本，是东华理工大学最具学科特色的场馆。展柜里的标本把地球历史压缩在几步之间。',
        story: '从校门进来，地质博物馆的展陈会把学校的地学底色直接摆在你面前。矿物、岩石、古生物标本在展柜里排开，几步之间就是几亿年。参观时按顺序走，轻声交流，不触摸展品，拍照前先看提示牌。地学是一门需要观察的学问，展柜里的每一条说明都值得多读一行。如果遇到讲解活动，跟着听一段会有更多收获。走出博物馆，校史馆就在不远处。'
      },
      {
        name: '校史馆',
        category: 'museum',
        description: '校史馆以时间为线索，讲述学校从1956年创办至今的办学历程与学科发展。老照片与实物把学校的变化连成一条线。',
        story: '地质博物馆旁，校史馆用照片、文件和实物把学校的历史串起来。1956年创办、华东地质学院时期、更名东华理工大学，每一个阶段都能在这里找到对应的注脚。参观时按时间线走，别错过墙上的老照片；遇到不懂的地方，可以看看展签上的说明。馆内请保持安静，不要触摸展柜。看完校史，再去校园里走走，会对眼前的建筑多一层理解。下一站，是图书馆。'
      },
      {
        name: '广兰校园图书馆',
        category: 'library',
        description: '广兰校区图书馆是学校的文献信息中心，馆藏以地学、核科学、测绘与工程技术类文献见长。',
        story: '从校史馆出来，沿主路走，广兰校区图书馆就在前方。东华理工大学的馆藏带着鲜明的地学与核科学特色：地质、测绘、核工程与材料类书籍占了很大比重。查书先确认索书号，找座位先看系统，讨论请去指定区域。安静坐下的一小时，往往能把一个专业问题想通。遇到数据库使用问题，可以向馆员咨询。离开图书馆，下一处线索指向一栋以地学命名的教学楼。'
      },
      {
        name: '地学楼',
        category: 'building',
        description: '地学楼是广兰校区的专业教学楼之一，地质、测绘与环境类课程多在这里进行。楼内的走廊常常摆着岩石与地图类教学展板。',
        story: '图书馆旁，地学楼是广兰校区最有专业气息的教学楼之一。地质、测绘与环境类课程在这里密集排开，走廊里常能看到教学展板和学生作业。第一次找教室，先看入口的楼层索引，再确认教室号；提前十分钟到，给自己留一点从容。楼里有人上课时轻声通过，别在走廊里大声打电话。如果走错了楼，回到索引牌重新确认即可。走完地学楼，你的广兰校区主线就完成了。'
      }
    ]
  },
  {
    code: 'jgsu',
    name: '井冈山大学(青原校区)',
    shortName: '井冈山大学',
    short: '井大',
    campus: '青原校区',
    campusLabel: '青原校区',
    cup: '映山红',
    dormTheme: '映山红',
    address: '江西省吉安市青原区学苑路28号',
    center: { lat: 27.111632, lng: 115.032352 },
    inviteCode: 'JGSU2026',
    themeColor: '#C0392B',
    facts: {
      founded: 1958,
      motto: '广学坚守、勤思敏行',
      mottoKey: '勤思敏行',
      mottoMeaning: '强调勤于思考、敏于行动',
      summary: '学校创办于1958年，2007年恢复更名为井冈山大学，扎根井冈山革命老区办学。',
      sources: [
        { label: '井冈山大学·学校简介', url: 'https://www.jgsu.edu.cn/xxgk/xygk/xxjj.htm' },
        { label: '井冈山大学·校徽校训', url: 'https://www.jgsu.edu.cn/xxgk/jdbs/xhxx.htm' }
      ]
    },
    landmarks: [
      {
        name: '井冈山大学新大门',
        category: 'gate',
        description: '井冈山大学新大门以开阔的广场与校名石迎接来客，是青原校区最醒目的入口。红色的元素与校园的井冈山气质相互呼应。',
        story: '1958年，学校创办；2007年，恢复更名为井冈山大学。新大门用开阔的广场和校名石把校园的第一印象交给来客，红色的元素也呼应着这片土地的井冈山精神。校训“广学坚守、勤思敏行”，既有广泛学习的期待，也有坚守与行动的提醒。进门后沿主路走，一座博物馆会很快出现。门前的学苑路车流较多，过街请走斑马线；新生报到季，新大门是最常用的集合点。'
      },
      {
        name: '井冈山精神博物馆',
        category: 'museum',
        description: '井冈山精神博物馆以史料与展陈讲述井冈山斗争历史，是校园里最具精神底色的场馆。展馆把历史现场与精神传承放在同一条参观线上。',
        story: '从新大门进来，井冈山精神博物馆会把这片土地的历史直接摆在你面前。展厅用照片、文献与实物讲述井冈山斗争时期的往事，也把坚定信念、艰苦奋斗的精神留给后来人。参观时按顺序走，轻声交流，不触摸展品，拍照前先看提示牌。如果遇到讲解活动，跟着听一段会有更多收获。看完展览，再去校园里走走，会对这座学校的气质多一层理解。下一站，是图书馆。'
      },
      {
        name: '图书馆',
        category: 'library',
        description: '井冈山大学图书馆是青原校区的文献信息中心，馆藏覆盖人文、教育、理学与工学等领域。馆内设自习区、电子阅览与研讨空间。',
        story: '从博物馆出来，沿主路走，图书馆就在前方。馆藏覆盖人文、教育、理学与工学，是青原校区最安静的地方。查书先确认索书号，找座位先看系统，讨论请去指定区域。考试周座位紧张，离开时记得带走个人物品。安静坐下的一小时，往往比匆忙翻过的十本书更有收获。遇到找不到的资料，可以向馆员求助。离开图书馆，下一处线索指向一片开阔的广场。'
      },
      {
        name: '映山红文化广场',
        category: 'square',
        description: '映山红文化广场以映山红为主题，是校园文艺活动、社团展示与合影的常用场地。广场视野开阔，连接教学区与生活区。',
        story: '图书馆旁，映山红文化广场的名字带着鲜明的吉安气质。映山红是井冈山一带常见的花，也被赋予了热烈与坚韧的意味。广场上常有社团展示、文艺演出和毕业合影；遇到搭建按指引绕行，傍晚活动注意音量，离开时把垃圾带走。广场地面平整，适合集合与拍照。站在广场中央环顾四周，校园的日常在这里交汇。下一站，是校训石广场。'
      },
      {
        name: '校训石广场',
        category: 'square',
        description: '校训石广场以刻有校训的石刻为中心，是校园里最有仪式感的一处停留点。石刻上的“广学坚守、勤思敏行”是学校精神的凝练。',
        story: '从映山红文化广场继续走，校训石会在绿荫之间出现。石上刻着“广学坚守、勤思敏行”，八个字把学校对学生的期待说得很清楚：既要广泛学习，也要守住初心；既要勤于思考，也要敏于行动。很多人在入学和毕业时都会来这里拍一张照片。请勿攀爬石刻或在上面刻字，把完整留给后来人。站在石刻前读完这八个字，你的青原校区主线也就完成了。'
      }
    ]
  }
];

const SCHOOLS = SCHOOL_SPECS.map((spec) => buildSchool(spec));

module.exports = { SCHOOLS };
