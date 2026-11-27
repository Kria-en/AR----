let users = [
  {
    _id: '1',
    username: 'admin',
    passwordHash: 'admin123',
    nickname: '管理员',
    studentId: 'admin001',
    points: 100,
    achievements: ['first_login', 'treasure_hunter'],
    completedTasks: [],
    unlockedTreasures: [],
    createdAt: new Date()
  },
  {
    _id: '2',
    username: 'test',
    passwordHash: 'test123',
    nickname: '测试用户',
    studentId: 'test001',
    points: 50,
    achievements: [],
    completedTasks: [],
    unlockedTreasures: [],
    createdAt: new Date()
  }
];

let treasures = [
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
    createdAt: new Date()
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
    createdAt: new Date()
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
    createdAt: new Date()
  }
];

let tasks = [
  {
    _id: 'task1',
    treasure: 't1',
    type: 'choice',
    question: '图书馆建于哪一年？',
    options: ['1958', '1968', '1978', '1988'],
    answer: '1958',
    hint: '建校初期',
    rewardPoints: 10,
    difficulty: 1
  },
  {
    _id: 'task2',
    treasure: 't2',
    type: 'choice',
    question: '校史馆的主要功能是什么？',
    options: ['教学', '展览历史', '办公', '科研'],
    answer: '展览历史',
    hint: '展示学校发展历程',
    rewardPoints: 15,
    difficulty: 2
  },
  {
    _id: 'task3',
    treasure: 't3',
    type: 'fill',
    question: '樱花大道共有多少棵樱花树？',
    answer: '50',
    hint: '大约50棵',
    rewardPoints: 20,
    difficulty: 3
  }
];

let idCounter = { users: 3, treasures: 4, tasks: 4 };

module.exports = {
  users,
  treasures,
  tasks,
  idCounter,
  
  generateId(type) {
    const id = idCounter[type]++;
    return `${type.charAt(0)}${id}`;
  },
  
  findUserByUsername(username) {
    return users.find(u => u.username === username);
  },
  
  findUserById(id) {
    return users.find(u => u._id === id);
  },
  
  createUser(userData) {
    const newUser = {
      _id: this.generateId('users'),
      ...userData,
      points: 0,
      achievements: [],
      completedTasks: [],
      unlockedTreasures: [],
      createdAt: new Date()
    };
    users.push(newUser);
    return newUser;
  },
  
  updateUser(id, updates) {
    const index = users.findIndex(u => u._id === id);
    if (index !== -1) {
      users[index] = { ...users[index], ...updates };
      return users[index];
    }
    return null;
  },
  
  findTreasureById(id) {
    return treasures.find(t => t._id === id);
  },
  
  findTreasureByMarkerId(markerId) {
    return treasures.find(t => t.markerId === markerId);
  },
  
  getAllTreasures() {
    return treasures;
  },
  
  createTreasure(treasureData) {
    const newTreasure = {
      _id: this.generateId('treasures'),
      ...treasureData,
      createdAt: new Date()
    };
    treasures.push(newTreasure);
    return newTreasure;
  },
  
  updateTreasure(id, updates) {
    const index = treasures.findIndex(t => t._id === id);
    if (index !== -1) {
      treasures[index] = { ...treasures[index], ...updates };
      return treasures[index];
    }
    return null;
  },
  
  deleteTreasure(id) {
    const index = treasures.findIndex(t => t._id === id);
    if (index !== -1) {
      return treasures.splice(index, 1)[0];
    }
    return null;
  },
  
  findTasksByTreasure(treasureId) {
    return tasks.filter(t => t.treasure === treasureId);
  },
  
  findTaskById(id) {
    return tasks.find(t => t._id === id);
  },
  
  getAllTasks() {
    return tasks;
  },
  
  createTask(taskData) {
    const newTask = {
      _id: this.generateId('tasks'),
      ...taskData
    };
    tasks.push(newTask);
    return newTask;
  },
  
  updateTask(id, updates) {
    const index = tasks.findIndex(t => t._id === id);
    if (index !== -1) {
      tasks[index] = { ...tasks[index], ...updates };
      return tasks[index];
    }
    return null;
  },
  
  deleteTask(id) {
    const index = tasks.findIndex(t => t._id === id);
    if (index !== -1) {
      return tasks.splice(index, 1)[0];
    }
    return null;
  }
};
