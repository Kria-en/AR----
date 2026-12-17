import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import Icon from '../components/Icon'
import AdminAIPanel from '../components/AdminAIPanel'
import SchoolPanel from '../components/admin/SchoolPanel'
import CatalogPanel from '../components/admin/CatalogPanel'
import StatsPanel from '../components/admin/StatsPanel'
import ImportPanel from '../components/admin/ImportPanel'
import ActivityPanel from '../components/admin/ActivityPanel'
import ApplicationsPanel from '../components/admin/ApplicationsPanel'
import ChapterPanel from '../components/admin/ChapterPanel'
import ShopPanel from '../components/admin/ShopPanel'
import MerchantPanel from '../components/admin/MerchantPanel'
import NotificationPanel from '../components/admin/NotificationPanel'
import UserPanel from '../components/admin/UserPanel'
import TreasurePanel from './admin/TreasurePanel'
import TaskPanel from './admin/TaskPanel'
import RecognitionTestPanel from './admin/RecognitionTestPanel'
import { useSchool } from '../context/SchoolContext'
import { isSuperAdmin } from '../services/roles'

const TABS = [
  { key: 'treasures', label: '宝藏' },
  { key: 'tasks', label: '任务' },
  { key: 'chapters', label: '剧情章节' },
  { key: 'shop', label: '积分商城' },
  { key: 'merchants', label: '校园商户' },
  { key: 'test', label: '识别测试' },
  { key: 'ai', label: 'AI 出题' },
  { key: 'stats', label: '数据看板' },
  { key: 'users', label: '账号管理' },
  { key: 'notifications', label: '通知公告' },
  { key: 'schools', label: '校区管理' },
  { key: 'catalog', label: '高校名录', superOnly: true },
  { key: 'applications', label: '入驻申请', superOnly: true },
  { key: 'import', label: '内容导入' },
  { key: 'activity', label: '活动配置' }
]

// 后台框架：校区切换 + tab 编排 + 共享数据加载
function Admin({ user }) {
  const { currentSchool, schools, setSchool } = useSchool()
  const superAdmin = isSuperAdmin(user)
  const schoolKey = currentSchool ? currentSchool._id : ''
  const [treasures, setTreasures] = useState([])
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('treasures')

  useEffect(() => {
    setLoading(true)
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey])

  const loadData = async () => {
    try {
      const [treasureData, taskData] = await Promise.all([api.treasures.list(), api.tasks.list()])
      setTreasures(treasureData)
      setTasks(taskData)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">后台管理</h1>
        <p className="page-sub">管理校区、宝藏、任务与运营数据</p>
      </div>

      {/* 快捷入口：核销常在学生出示二维码时使用，单独页面省去进后台翻页 */}
      <div className="admin-quick-links">
        <Link to="/verify" className="admin-quick-link">
          <Icon name="scan" size={18} />
          <span className="grow">
            <strong>扫码核销</strong>
            <span className="muted">扫码或输码直接核销，一步到位</span>
          </span>
          <Icon name="chevron" size={16} />
        </Link>
      </div>

      {schools.length > 0 && (
        <div className="admin-school-switch">
          <span className="muted">{superAdmin ? '当前管理校区' : '管理校区'}</span>
          {superAdmin ? (
            <select value={schoolKey} onChange={(e) => setSchool(e.target.value)}>
              {schools.map((school) => (
                <option key={school._id} value={school._id}>
                  {school.name}
                </option>
              ))}
            </select>
          ) : (
            <strong>{currentSchool ? currentSchool.name : '未分配校区'}</strong>
          )}
        </div>
      )}

      <div className="tabs">
        {TABS.filter((tab) => !tab.superOnly || superAdmin).map((tab) => (
          <button
            key={tab.key}
            className={`tab ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* key 绑定校区：切换校区时强制卸载重挂各面板，让它们各自按新校区重新拉取数据 */}
      <Fragment key={schoolKey}>
      {activeTab === 'treasures' && (
        <TreasurePanel
          treasures={treasures}
          loading={loading}
          currentSchool={currentSchool}
          onChanged={loadData}
        />
      )}

      {activeTab === 'tasks' && (
        <TaskPanel tasks={tasks} treasures={treasures} loading={loading} onChanged={loadData} />
      )}

      {activeTab === 'chapters' && <ChapterPanel treasures={treasures} />}

      {activeTab === 'shop' && <ShopPanel />}
      {activeTab === 'merchants' && <MerchantPanel />}

      {activeTab === 'stats' && <StatsPanel isSuperAdmin={superAdmin} />}

      {activeTab === 'users' && (
        <UserPanel
          isSuperAdmin={superAdmin}
          currentSchool={currentSchool}
          currentUser={user}
        />
      )}

      {activeTab === 'notifications' && <NotificationPanel />}

      {activeTab === 'schools' && <SchoolPanel isSuperAdmin={superAdmin} />}

      {superAdmin && activeTab === 'catalog' && <CatalogPanel />}

      {superAdmin && activeTab === 'applications' && <ApplicationsPanel />}

      {activeTab === 'import' && <ImportPanel isSuperAdmin={superAdmin} />}

      {activeTab === 'activity' && <ActivityPanel />}

      {activeTab === 'ai' && <AdminAIPanel onApplied={loadData} />}

      {activeTab === 'test' && <RecognitionTestPanel />}
      </Fragment>
    </div>
  )
}

export default Admin
