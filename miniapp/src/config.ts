// 后端地址：真机调试时改成手机可访问的地址（同一局域网的电脑 IP，或已在小程序后台配置的 HTTPS 合法域名）
export const API_BASE = 'http://127.0.0.1:3000/api';

export const IS_WEAPP = process.env.TARO_ENV === 'weapp';
