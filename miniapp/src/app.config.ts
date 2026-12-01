export default defineAppConfig({
  pages: [
    'pages/index/index',
    'pages/scan/index',
    'pages/mine/index',
    'pages/login/index'
  ],
  window: {
    backgroundTextStyle: 'dark',
    navigationBarBackgroundColor: '#0d141c',
    navigationBarTitleText: '校园 AR 寻宝',
    navigationBarTextStyle: 'white',
    backgroundColor: '#0d141c'
  },
  tabBar: {
    color: '#74838f',
    selectedColor: '#f0b429',
    backgroundColor: '#151d26',
    borderStyle: 'black',
    list: [
      {
        pagePath: 'pages/index/index',
        text: '寻宝',
        iconPath: 'assets/tabbar/home.svg',
        selectedIconPath: 'assets/tabbar/home-selected.svg'
      },
      {
        pagePath: 'pages/scan/index',
        text: '识别',
        iconPath: 'assets/tabbar/scan.svg',
        selectedIconPath: 'assets/tabbar/scan-selected.svg'
      },
      {
        pagePath: 'pages/mine/index',
        text: '我的',
        iconPath: 'assets/tabbar/mine.svg',
        selectedIconPath: 'assets/tabbar/mine-selected.svg'
      }
    ]
  },
  permission: {
    'scope.camera': {
      desc: 'AR 识别宝箱需要使用你的摄像头'
    },
    'scope.userLocation': {
      desc: '用于判断你是否在宝藏点附近，仅在识别时使用'
    }
  },
  requiredPrivateInfos: ['getLocation']
});
