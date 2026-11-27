import { useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
const testMarkers = [
 { id: 'marker-lib-001', name: '图书馆门口' },
 { id: 'marker-museum-001', name: '校史馆前雕像' },
 { id: 'marker-cherry-001', name: '樱花大道' },
 { id: 'marker-eclass-001', name: 'E教' },
 { id: 'marker-playground-001', name: '操场' }
];
function QRTest() {
 const [selectedMarker, setSelectedMarker] = useState(testMarkers[0]);
 return (<div className="page">
 <h2>二维码测试</h2>
 <p style={{ color: 'var(--text-secondary)', marginBottom: '16px' }}>
 使用手机扫描下方二维码测试AR识别功能
 </p>

 <div style={{ marginBottom: '16px' }}>
 <select value={selectedMarker.id} onChange={(e) => {
 const marker = testMarkers.find(m => m.id === e.target.value);
 if (marker)
 setSelectedMarker(marker);
 }} style={{
 width: '100%',
 padding: '12px',
 borderRadius: '8px',
 border: '1px solid var(--border)',
 background: 'var(--bg)'
 }}>
 {testMarkers.map(marker => (<option key={marker.id} value={marker.id}>
 {marker.name} ({marker.id})
 </option>))}
 </select>
 </div>

 <div style={{
 display: 'flex',
 flexDirection: 'column',
 alignItems: 'center',
 padding: '30px',
 background: '#fff',
 borderRadius: '16px',
 marginBottom: '16px'
 }}>
 <QRCodeCanvas value={selectedMarker.id} size={256} level="H" includeMargin={false}/>
 </div>

 <div className="card">
 <h3>扫描测试步骤：</h3>
 <ol style={{ paddingLeft: '20px', color: 'var(--text-secondary)' }}>
 <li>启动服务后，在手机浏览器打开 http://你的IP:5174</li>
 <li>登录账号（测试账号：test / test123）</li>
 <li>点击"开始寻宝"进入AR扫描页面</li>
 <li>启动摄像头，对准上方二维码</li>
 <li>观察是否识别成功并显示宝藏信息</li>
 </ol>
 </div>

 <div className="card" style={{ marginTop: '16px' }}>
 <h4>当前二维码内容：</h4>
 <code style={{
 display: 'block',
 padding: '12px',
 background: 'var(--bg-secondary)',
 borderRadius: '8px',
 wordBreak: 'break-all'
 }}>
 {selectedMarker.id}
 </code>
 </div>
 </div>);
}
export default QRTest;
