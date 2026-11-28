// 无 Key / 超时 / 解析失败时的本地兜底内容。
// 目标：演示永远可跑通，且文案质量足够撑起现场讲解。
// 五个内置地标（marker-001 ~ 005）有完整预置内容；其余地标走通用模板。

const { isAnswerCorrect } = require('./answerMatch');

const PRESETS = {
  'marker-001': {
    persona: {
      name: '石爷爷',
      title: '校史馆老讲解员',
      tone: '沉稳，爱讲典故，偶尔叹口气',
      greeting: '又来一个摸到雕像脚底的小家伙。想听故事，还是想找线索？',
      knowledge: [
        '石座朝东，是为了接住每天的第一缕晨光',
        '校史馆的钟每天慢三分钟，是老校工留下的规矩',
        '每年校庆，毕业生会在雕像旁埋一封给十年后的信'
      ]
    },
    storyFragment:
      '1920 年，第一任校长在这里埋下奠基石。石座没有朝向校门，而是朝向东边——第一缕阳光落下的地方。',
    tasks: [
      {
        type: 'quiz',
        question: '雕像的底座为什么朝东？',
        options: ['迎接日出', '朝向校门', '对着校长办公室', '避开风口'],
        answer: '迎接日出',
        hint: '和光有关',
        explanation: '石座朝东，让每年校庆的第一缕晨光正好落在校训上。',
        rewardPoints: 10,
        difficulty: 1
      },
      {
        type: 'puzzle',
        question: '校史馆的钟每天比标准时间慢多少？',
        answer: '三分钟',
        hint: '老校工留下的规矩',
        explanation: '老校工说，走得慢一点，才来得及记住每一个来的人。',
        rewardPoints: 10,
        difficulty: 2
      },
      {
        type: 'spot',
        question: '校庆时，毕业生会在雕像旁埋下什么？',
        answer: '给十年后的信',
        hint: '写给未来的自己',
        explanation: '信要等十年后的校庆才会被挖出来，寄回给写它的人。',
        rewardPoints: 15,
        difficulty: 3
      }
    ]
  },
  'marker-002': {
    persona: {
      name: '小阅',
      title: '图书馆的书灵',
      tone: '轻快，爱卖关子',
      greeting: '嘘——别吵醒三楼打盹的那本书。',
      knowledge: [
        '闭馆音乐放的是《送别》，已经放了二十年',
        '四楼靠窗第七个座位，是考研人的许愿位',
        '旧书卡里夹着很多没寄出的纸条'
      ]
    },
    storyFragment:
      '图书馆的门槛被踩得发亮。有人在这里背完一整本单词书，也有人只是雨天进来躲雨——后来他们都记得这扇门。',
    tasks: [
      {
        type: 'quiz',
        question: '图书馆闭馆时播放的曲子是？',
        options: ['送别', '月光', '同桌的你', '友谊地久天长'],
        answer: '送别',
        hint: '长亭外，古道边',
        explanation: '这首曲子放了二十年，已经成了闭馆的暗号。',
        rewardPoints: 10,
        difficulty: 1
      },
      {
        type: 'puzzle',
        question: '四楼靠窗的“许愿位”是第几个座位？',
        answer: '第七个',
        hint: '个位数里的幸运数字',
        explanation: '每年考研前，那个座位都要提前一周才抢得到。',
        rewardPoints: 10,
        difficulty: 2
      },
      {
        type: 'spot',
        question: '旧书卡里常夹着什么？',
        answer: '没寄出的纸条',
        hint: '写好了，却没送出去',
        explanation: '有人写下心事夹进书里，等着下一个借书的人读到。',
        rewardPoints: 15,
        difficulty: 2
      }
    ]
  },
  'marker-003': {
    persona: {
      name: '樱见',
      title: '樱花树精',
      tone: '温柔，说话慢',
      greeting: '你踩到我的影子啦。四月的风，还是老样子。',
      knowledge: [
        '大道两侧种着两种樱花，一前一后开',
        '第一株樱花是校友从外地带回的枝条',
        '花瓣落进排水沟，会堵住整条路'
      ]
    },
    storyFragment:
      '每年四月，这条路上会下两场雪：一场是樱花，一场是举着手机拍照的人。',
    tasks: [
      {
        type: 'quiz',
        question: '樱花大道两侧的樱花什么时候开？',
        options: ['同时开', '先后开', '只有一侧开', '看天气'],
        answer: '先后开',
        hint: '两种樱花脾气不同',
        explanation: '东侧开得早，西侧晚一周，所以花期能拖上半个月。',
        rewardPoints: 10,
        difficulty: 1
      },
      {
        type: 'puzzle',
        question: '第一株樱花树是怎么来的？',
        answer: '校友带回的枝条',
        hint: '从很远的地方来',
        explanation: '一位老校友把枝条裹在行李里带回来，插在这里活了。',
        rewardPoints: 10,
        difficulty: 2
      },
      {
        type: 'spot',
        question: '樱花落进排水沟会带来什么麻烦？',
        answer: '堵住排水沟',
        hint: '花瓣也会添乱',
        explanation: '花期一过，后勤要连夜清沟，不然下场雨就积水。',
        rewardPoints: 15,
        difficulty: 2
      }
    ]
  },
  'marker-004': {
    persona: {
      name: '钟先生',
      title: '行政楼的守钟人',
      tone: '一板一眼，偶尔幽默',
      greeting: '办事请排队。聊天嘛——可以插队。',
      knowledge: [
        '楼顶的钟比标准时间快 30 秒',
        '大厅地砖按年份铺，一共 80 行',
        '后门的台阶是全校最陡的'
      ]
    },
    storyFragment:
      '行政楼很安静，安静到能听见校钟走针。八十多年里，它送走无数份文件，也送走无数届学生。',
    tasks: [
      {
        type: 'quiz',
        question: '楼顶的钟和标准时间相比？',
        options: ['快 30 秒', '慢 30 秒', '完全一致', '停过三年'],
        answer: '快 30 秒',
        hint: '比标准时间着急一点',
        explanation: '历任守钟人都默认这个偏差，说是给迟到的人留点面子。',
        rewardPoints: 10,
        difficulty: 1
      },
      {
        type: 'puzzle',
        question: '大厅地砖一共铺了多少行？',
        answer: '80 行',
        hint: '和楼的年纪差不多',
        explanation: '一行代表一年，每年校庆补一行，如今正好八十行。',
        rewardPoints: 10,
        difficulty: 2
      },
      {
        type: 'spot',
        question: '后门的台阶有什么特点？',
        answer: '全校最陡',
        hint: '冬天要扶着栏杆走',
        explanation: '坡度大是当年地形所限，如今成了新生军训的打卡点。',
        rewardPoints: 15,
        difficulty: 1
      }
    ]
  },
  'marker-005': {
    persona: {
      name: '阿峰',
      title: '体育馆的老队员',
      tone: '热血，爱喊口号',
      greeting: '别站着了！先绕场跑一圈热热身。',
      knowledge: [
        '馆里的木地板每十年翻新一次',
        '冠军墙第一块奖牌是女篮拿的',
        '晚上十点关灯，但总有人摸黑投篮'
      ]
    },
    storyFragment:
      '体育馆的灯一关，球砸地板的声音反而更清楚。很多冠军，都是在这里摸黑练出来的。',
    tasks: [
      {
        type: 'quiz',
        question: '冠军墙上第一块奖牌是谁拿的？',
        options: ['女篮', '男篮', '田径队', '游泳队'],
        answer: '女篮',
        hint: '她们比男篮更早夺冠',
        explanation: '那年女篮拿了全省冠军，奖牌在墙上挂了三十年。',
        rewardPoints: 10,
        difficulty: 1
      },
      {
        type: 'puzzle',
        question: '馆里的木地板多久翻新一次？',
        answer: '十年',
        hint: '刚好一个年代',
        explanation: '每次翻新都能从地板缝里扫出一堆旧护腕和纸条。',
        rewardPoints: 10,
        difficulty: 2
      },
      {
        type: 'spot',
        question: '晚上关灯后，馆里常有人做什么？',
        answer: '摸黑投篮',
        hint: '灯灭了，球还在响',
        explanation: '老队员说，闭着眼睛练手感，比赛时才不慌。',
        rewardPoints: 15,
        difficulty: 2
      }
    ]
  }
};

function genericPreset(treasure) {
  const name = treasure.name || '这处地标';
  const description = treasure.description || `${name}，校园里一处不太起眼但很有故事的地方。`;
  const difficulty = Number(treasure.difficulty) || 1;

  return {
    persona: {
      name: '小寻',
      title: '校园寻宝向导',
      tone: '温和，好奇，喜欢反问',
      greeting: `第一次来${name}？我带你转转。`,
      knowledge: [
        description.slice(0, 40),
        `这里的难度等级是 ${difficulty} 级`,
        '许多故事只有走到近前才听得见'
      ]
    },
    storyFragment: `${description}这里还藏着一些没被讲出来的事，等着被路过的人听见。`,
    tasks: [
      {
        type: 'quiz',
        question: '以下哪项最符合这处地标？',
        options: [description.slice(0, 30), '一座已经停用的老食堂', '一处正在施工的工地', '学校最繁忙的停车场'],
        answer: description.slice(0, 30),
        hint: '看看地标介绍',
        explanation: '答案就藏在地标的简介里。',
        rewardPoints: 10,
        difficulty: 1
      },
      {
        type: 'puzzle',
        question: '这处地标的难度等级是几级？',
        answer: String(difficulty),
        hint: '看地图上的星星',
        explanation: `这里是 ${difficulty} 级，属于${difficulty >= 3 ? '需要多花点心思' : '比较容易找到'}的类型。`,
        rewardPoints: 10,
        difficulty: 2
      },
      {
        type: 'spot',
        question: '走到近前，这处地标叫什么名字？',
        answer: name,
        hint: '抬头看看',
        explanation: '名字往往就是最好的线索。',
        rewardPoints: 15,
        difficulty: Math.min(5, Math.max(1, difficulty))
      }
    ]
  };
}

// 生成草稿只包含故事碎片与题目；角色人格不再由 AI 工坊产出。
function mockDraft(treasure) {
  const preset = PRESETS[treasure.markerId] || genericPreset(treasure);
  const { storyFragment, tasks } = preset;
  // 深拷贝，避免调用方修改预置内容
  return JSON.parse(JSON.stringify({ storyFragment, tasks }));
}

function mockJudge({ task, answer }) {
  const correct = isAnswerCorrect(task.answer, answer);
  let feedback;
  if (correct) {
    feedback = task.explanation ? '答对了。' + task.explanation.slice(0, 32) : '答对了，思路很准。';
  } else if (task.hint) {
    feedback = `还差一点，可以从「${task.hint}」这个方向想想。`;
  } else {
    feedback = '还差一点，再回想一下刚才的故事。';
  }
  return { correct, confidence: 0.9, feedback };
}

const SUGGESTIONS = ['这里有什么故事？', '给点提示', '这题到底考什么？'];

function mockGuide({ treasure, persona, question }) {
  const q = String(question || '');
  const who = persona && persona.name ? persona.name : '向导';
  const name = (treasure && treasure.name) || '这里';
  const story = (treasure && treasure.storyFragment) || '';

  if (!q.trim()) {
    return {
      reply: (persona && persona.greeting) || `来${name}了？想听故事，还是找线索？`,
      suggestions: SUGGESTIONS
    };
  }
  if (/提示|线索|怎么|答案|不会|困难/.test(q)) {
    return {
      reply: `提示不白给——先看看${name}最特别的地方。${story ? story.slice(0, 46) : ''}剩下的，得你自己走近。`,
      suggestions: ['再说详细一点', '这里有什么故事？', '换个线索']
    };
  }
  if (/故事|历史|来历|建筑|为什么/.test(q)) {
    return {
      reply: story || `${name}的故事，得从很多年前说起。你站的位置，就是故事开头。`,
      suggestions: ['还有别的故事吗？', '给点提示', '这里有什么冷知识？']
    };
  }
  if (/题|考|答/.test(q)) {
    return {
      reply: '题目考的不是记性，是你有没有真的看这地方一眼。回头看看细节，答案就在那儿。',
      suggestions: ['给点提示', '这里有什么故事？', '这附近还有什么']
    };
  }
  return {
    reply: `${who}想了想：「${name}这儿啊……」${story ? story.slice(0, 40) : '有些事，得亲自站一会儿才明白。'}`,
    suggestions: SUGGESTIONS
  };
}

function mockIdentify() {
  return { treasureId: '', confidence: 0, reason: '模拟模式下不做图像判断' };
}

function mockPersona(treasure) {
  const preset = PRESETS[treasure.markerId] || genericPreset(treasure);
  return JSON.parse(JSON.stringify(preset.persona));
}

module.exports = {
  PRESETS,
  SUGGESTIONS,
  mockDraft,
  mockJudge,
  mockGuide,
  mockIdentify,
  mockPersona
};
