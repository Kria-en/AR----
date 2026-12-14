import { Link } from 'react-router-dom'
import { useSchool } from '../context/SchoolContext'
import Icon from '../components/Icon'

// 游客版「我的」：不读取登录态，只提供登录/注册入口与校区浏览切换
function GuestProfile() {
  const { schools, currentSchool, setSchool } = useSchool()

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">我的</h1>
        <p className="page-sub">登录后同步积分、宝藏与任务进度</p>
      </div>

      <div className="profile-hero-card guest-login-card">
        <div className="profile-hero-top">
          <div className="profile-avatar-wrap">
            <div className="avatar avatar-lg">
              <Icon name="user" size={26} />
            </div>
          </div>
          <div className="grow">
            <div className="profile-hero-name">未登录</div>
            <div className="profile-hero-id">当前以游客身份浏览</div>
          </div>
        </div>
        <div className="guest-actions">
          <Link className="btn btn-primary" to="/login?redirect=%2Fprofile">
            登录
          </Link>
          <Link className="btn btn-secondary" to="/register?redirect=%2Fprofile">
            注册账号
          </Link>
        </div>
      </div>

      {schools.length > 1 && (
        <div className="card">
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label>浏览校区</label>
            <select
              value={currentSchool ? currentSchool._id : ''}
              onChange={(event) => setSchool(event.target.value)}
            >
              {schools.map((school) => (
                <option key={school._id} value={school._id}>
                  {school.name}
                </option>
              ))}
            </select>
            <div className="upload-hint" style={{ marginTop: '6px' }}>
              未登录也可以切换校区浏览宝藏地图、任务、活动与排行榜。
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginBottom: '10px' }}>游客可以做什么</h3>
        <ul className="guest-benefits">
          <li>浏览校园地图与全部宝藏点位</li>
          <li>查看任务题目、主线剧情与校园活动</li>
          <li>查看全校排行榜</li>
          <li>登录后可参与 AR 识别、答题、签到、积分兑换与聊天</li>
        </ul>
      </div>

      <p className="auth-hint">
        学校入驻？<Link to="/apply">申请开通学校</Link>
      </p>
    </div>
  )
}

export default GuestProfile
