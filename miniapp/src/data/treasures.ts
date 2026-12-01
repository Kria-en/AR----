import type { Treasure } from '../types';

export default function mockTreasures(): Treasure[] {
  return [
    {
      _id: 't-001',
      name: '图书馆',
      description: '书香与旧时光交汇的地方，据说第一枚印章藏在借阅台的角落。',
      image: 'https://picsum.photos/id/787/300/300',
      rewardPoints: 30,
      difficulty: 1
    },
    {
      _id: 't-002',
      name: '一号门',
      description: '每位新生合影的第一站，门柱上的铜牌记录着建校年份。',
      image: 'https://picsum.photos/id/1082/300/300',
      rewardPoints: 20,
      difficulty: 1
    },
    {
      _id: 't-003',
      name: '校史馆',
      description: '穿过长廊，老照片里的校园正在等你辨认。',
      image: 'https://picsum.photos/id/3/300/300',
      rewardPoints: 40,
      difficulty: 2
    },
    {
      _id: 't-004',
      name: '先贤雕像',
      description: '清晨的雕像脚下常有晨读的学生，石座上刻着校训。',
      image: 'https://picsum.photos/id/787/300/300',
      rewardPoints: 35,
      difficulty: 2
    },
    {
      _id: 't-005',
      name: '综合楼',
      description: '从阶梯教室到天台，这里是校园里视野最好的位置。',
      image: 'https://picsum.photos/id/1082/300/300',
      rewardPoints: 25,
      difficulty: 1
    },
    {
      _id: 't-006',
      name: '实验楼',
      description: '玻璃幕墙倒映着晚霞，楼下公告栏贴着最新课题。',
      image: 'https://picsum.photos/id/3/300/300',
      rewardPoints: 30,
      difficulty: 2
    },
    {
      _id: 't-007',
      name: '体育馆',
      description: '球场的风声与呐喊声，是青春最直接的注脚。',
      image: 'https://picsum.photos/id/787/300/300',
      rewardPoints: 25,
      difficulty: 1
    },
    {
      _id: 't-008',
      name: '东湖栈道',
      description: '水杉倒影里的木栈道，傍晚常有社团在此排练。',
      image: 'https://picsum.photos/id/1082/300/300',
      rewardPoints: 40,
      difficulty: 3
    },
    {
      _id: 't-009',
      name: '食堂二楼',
      description: '招牌菜只在中午供应，队伍最长的那家不会错。',
      image: 'https://picsum.photos/id/3/300/300',
      rewardPoints: 20,
      difficulty: 1
    },
    {
      _id: 't-010',
      name: '老教学楼',
      description: '红砖墙面爬满藤蔓，教室里的木桌刻着几十届的名字。',
      image: 'https://picsum.photos/id/787/300/300',
      rewardPoints: 45,
      difficulty: 3
    }
  ];
}
