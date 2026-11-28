const mongoose = require('mongoose');
require('dotenv').config();

const User = require('../src/models/User');
const Treasure = require('../src/models/Treasure');
const Task = require('../src/models/Task');

// 示例地标图（位于 frontend/public/landmarks/），用于开箱演示识别链路；
// 正式部署请由管理员在后台为每个宝藏上传真实现场地标照片。
const sampleTreasures = [
  {
    name: '校史馆前雕像',
    description: '校园创始人的雕像，记录着学校的起源',
    markerId: 'marker-001',
    image: '/landmarks/statue_1.jpg',
    landmarkImage: '/landmarks/statue_1.jpg',
    recognitionThreshold: 0.72,
    location: { lat: 39.9042, lng: 116.4074 },
    radius: 80,
    rewardPoints: 20,
    difficulty: 2,
    storyFragment: '1920年，学校创始人在这片土地上种下了第一棵树...'
  },
  {
    name: '图书馆门口',
    description: '知识的殿堂，无数学子在此奋斗',
    markerId: 'marker-002',
    image: '/landmarks/library_1.jpg',
    landmarkImage: '/landmarks/library_1.jpg',
    recognitionThreshold: 0.72,
    location: { lat: 39.9046, lng: 116.4078 },
    radius: 80,
    rewardPoints: 15,
    difficulty: 1,
    storyFragment: '这里藏书超过100万册，是学子们最爱的自习圣地...'
  },
  {
    name: '樱花大道',
    description: '春天最美的风景线',
    markerId: 'marker-003',
    image: '/landmarks/cherry_1.jpg',
    landmarkImage: '/landmarks/cherry_1.jpg',
    recognitionThreshold: 0.72,
    location: { lat: 39.905, lng: 116.4082 },
    radius: 80,
    rewardPoints: 25,
    difficulty: 3,
    storyFragment: '每年四月，数百株樱花盛开，整个校园沉浸在粉色海洋中...'
  },
  {
    name: '行政楼',
    description: '学校行政中心，庄严典雅',
    markerId: 'marker-004',
    image: '/landmarks/admin_1.jpg',
    landmarkImage: '/landmarks/admin_1.jpg',
    recognitionThreshold: 0.72,
    location: { lat: 39.9054, lng: 116.4086 },
    radius: 80,
    rewardPoints: 10,
    difficulty: 1,
    storyFragment: '这栋建筑已有80年历史，见证了学校的发展历程...'
  },
  {
    name: '体育馆',
    description: '运动健儿的摇篮',
    markerId: 'marker-005',
    image: '/landmarks/gym_1.jpg',
    landmarkImage: '/landmarks/gym_1.jpg',
    recognitionThreshold: 0.72,
    location: { lat: 39.9058, lng: 116.409 },
    radius: 80,
    rewardPoints: 15,
    difficulty: 2,
    storyFragment: '在这里诞生了无数冠军，体育精神代代相传...'
  }
];

const sampleTasks = [
  {
    treasure: null,
    type: 'quiz',
    question: '学校成立于哪一年？',
    options: ['1919年', '1920年', '1921年', '1922年'],
    answer: '1920年',
    hint: '二十世纪二十年代',
    rewardPoints: 10,
    difficulty: 1
  },
  {
    treasure: null,
    type: 'quiz',
    question: '图书馆共有多少层？',
    options: ['5层', '7层', '8层', '10层'],
    answer: '8层',
    hint: '与数字"发"谐音',
    rewardPoints: 10,
    difficulty: 2
  },
  {
    treasure: null,
    type: 'puzzle',
    question: '校园里最古老的树有多少年历史了？',
    options: ['50年', '80年', '100年', '120年'],
    answer: '100年',
    hint: '与一个世纪相同',
    rewardPoints: 15,
    difficulty: 3
  }
];

async function initDatabase() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    await Treasure.deleteMany({});
    await Task.deleteMany({});
    console.log('Cleared existing data');

    const treasures = await Treasure.insertMany(sampleTreasures);
    console.log(`Inserted ${treasures.length} treasures`);

    sampleTasks[0].treasure = treasures[0]._id;
    sampleTasks[1].treasure = treasures[1]._id;
    sampleTasks[2].treasure = treasures[2]._id;

    const tasks = await Task.insertMany(sampleTasks);
    console.log(`Inserted ${tasks.length} tasks`);

    const adminExists = await User.findOne({ username: 'admin' });
    if (!adminExists) {
      const admin = new User({
        username: 'admin',
        passwordHash: 'admin123',
        nickname: '管理员',
        studentId: '000000',
        points: 100,
        role: 'superadmin',
        isAdmin: true
      });
      await admin.save();
      console.log('Created admin user (admin/admin123)');
    }

    console.log('\n✅ Database initialized successfully!');
    console.log('\nSample treasures:');
    treasures.forEach(t => console.log(`  - ${t.name} (${t.markerId})`));

    process.exit(0);
  } catch (error) {
    console.error('Error initializing database:', error);
    process.exit(1);
  }
}

initDatabase();