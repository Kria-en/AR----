const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../../data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const TREASURES_FILE = path.join(DATA_DIR, 'treasures.json');
const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const initDataIfNotExists = () => {
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify([
      {
        _id: '1',
        username: 'admin',
        passwordHash: '$2a$10$N9qo8uLOickgx2ZMRZoMye.IjzqAKL9xL5jvMFVdNJHvGCgTq/VEq',
        nickname: '管理员',
        studentId: 'admin001',
        points: 100,
        achievements: [],
        completedTasks: [],
        unlockedTreasures: [],
        createdAt: new Date().toISOString()
      },
      {
        _id: '2',
        username: 'test',
        passwordHash: '$2a$10$N9qo8uLOickgx2ZMRZoMye.IjzqAKL9xL5jvMFVdNJHvGCgTq/VEq',
        nickname: '测试用户',
        studentId: 'test001',
        points: 50,
        achievements: [],
        completedTasks: [],
        unlockedTreasures: [],
        createdAt: new Date().toISOString()
      }
    ], null, 2));
  }

  if (!fs.existsSync(TREASURES_FILE)) {
    fs.writeFileSync(TREASURES_FILE, JSON.stringify([
      {
        _id: 't1',
        name: '图书馆门口',
        description: '知识的殿堂，藏书超过100万册',
        markerId: 'marker-lib-001',
        rewardPoints: 20,
        difficulty: 1,
        category: 'general',
        storyFragment: '图书馆建于1958年，是学校的标志性建筑之一。',
        image: 'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=university%20library%20building%20campus&image_size=landscape_4_3',
        isActive: true,
        createdAt: new Date().toISOString()
      },
      {
        _id: 't2',
        name: '校史馆前雕像',
        description: '学校历史的见证者',
        markerId: 'marker-museum-001',
        rewardPoints: 25,
        difficulty: 2,
        category: 'history',
        storyFragment: '这座雕像纪念了学校的创始人，见证了学校60年的发展历程。',
        image: 'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=university%20statue%20in%20front%20of%20history%20museum&image_size=landscape_4_3',
        isActive: true,
        createdAt: new Date().toISOString()
      },
      {
        _id: 't3',
        name: '樱花大道',
        description: '春天最美的风景线',
        markerId: 'marker-cherry-001',
        rewardPoints: 30,
        difficulty: 3,
        category: 'nature',
        storyFragment: '每年春天，樱花盛开，吸引着无数师生前来观赏。',
        image: 'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=cherry%20blossom%20avenue%20in%20university%20campus&image_size=landscape_4_3',
        isActive: true,
        createdAt: new Date().toISOString()
      }
    ], null, 2));
  }

  if (!fs.existsSync(TASKS_FILE)) {
    fs.writeFileSync(TASKS_FILE, JSON.stringify([
      {
        _id: 'task1',
        treasure: 't1',
        type: 'quiz',
        question: '图书馆建于哪一年？',
        options: ['1958', '1968', '1978', '1988'],
        answer: '1958',
        hint: '建校初期',
        rewardPoints: 10,
        difficulty: 1,
        isActive: true
      },
      {
        _id: 'task2',
        treasure: 't2',
        type: 'quiz',
        question: '校史馆的主要功能是什么？',
        options: ['教学', '展览历史', '办公', '科研'],
        answer: '展览历史',
        hint: '展示学校发展历程',
        rewardPoints: 15,
        difficulty: 2,
        isActive: true
      },
      {
        _id: 'task3',
        treasure: 't3',
        type: 'quiz',
        question: '樱花大道共有多少棵樱花树？',
        options: ['30', '40', '50', '60'],
        answer: '50',
        hint: '大约50棵',
        rewardPoints: 20,
        difficulty: 3,
        isActive: true
      }
    ], null, 2));
  }
};

initDataIfNotExists();

let users = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
let treasures = JSON.parse(fs.readFileSync(TREAS