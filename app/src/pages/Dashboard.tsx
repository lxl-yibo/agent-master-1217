import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Activity,
  TrendingUp,
  DollarSign,
  Bot,
  AlertCircle,
  CheckCircle2,
  Info,
  FileText,
  Database,
  Wrench,
} from 'lucide-react'
import { dashboardService } from '@/services/dashboard'
import type { DashboardStats, AgentRanking, Alert, ResourceUsage } from '@/services/types/dashboard'
import { agentService } from '@/services/agent'
import { modelService } from '@/services/model'
import { USE_MOCK } from '@/services/config'
import { useAuth } from '@/contexts/AuthContext'

const QUICK_ENTRIES = [
  { permission: 'agent:create', path: '/agents/create', label: '新建 Agent', description: '创建并配置智能 Agent', icon: Bot },
  { permission: 'prompt:create', path: '/prompts/create', label: '新建 Prompt', description: '编写提示词模板', icon: FileText },
  { permission: 'knowledge:create', path: '/knowledge/create', label: '创建知识库', description: '管理 RAG 知识库', icon: Database },
  { permission: 'tool:create', path: '/tools/create', label: '注册工具', description: '注册可调用工具', icon: Wrench },
]

export default function Dashboard() {
  const { user, hasPermission } = useAuth()
  const canListAgents = hasPermission('agent:list')
  const canListModels = hasPermission('model:list')

  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [topAgents, setTopAgents] = useState<AgentRanking[]>([])
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [resources, setResources] = useState<ResourceUsage[]>([])
  const [modelCount, setModelCount] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    const loadData = async () => {
      try {
        const modelCountPromise = canListModels
          ? modelService.getModels({ page: 1, page_size: 1 }).then((res) => res.total).catch(() => null)
          : Promise.resolve(null)

        if (USE_MOCK) {
          const [statsData, agentsData, alertsData, resourcesData, modelsTotal] = await Promise.all([
            dashboardService.getDashboardStats(),
            canListAgents ? dashboardService.getTopAgents() : Promise.resolve([]),
            dashboardService.getRecentAlerts(),
            dashboardService.getResourceUsage(),
            modelCountPromise,
          ])
          if (!active) return
          setStats(statsData)
          setTopAgents(agentsData)
          setAlerts(alertsData)
          setResources(resourcesData)
          setModelCount(modelsTotal)
        } else {
          // 真实模式仅复用既有业务接口，不调用后端不存在的 /dashboard/*
          let totalAgents = 0
          let activeAgents = 0
          let agentRankings: AgentRanking[] = []
          if (canListAgents) {
            try {
              const res = await agentService.getAgents({ page: 1, page_size: 10 })
              totalAgents = res.total
              activeAgents = res.items.filter((a) => a.status === 'active').length
              agentRankings = res.items.slice(0, 5).map((a) => ({
                agentId: String(a.id),
                agentName: a.name,
                calls: a.call_count_7d,
                successRate: a.success_rate,
                avgLatency: 0,
              }))
            } catch (error) {
              console.error('Failed to load agents data:', error)
            }
          }
          const modelsTotal = await modelCountPromise
          if (!active) return
          setStats({
            todayCalls: 0,
            todayCallsTrend: 0,
            tokenUsage: 0,
            tokenUsageTrend: 0,
            cost: 0,
            costTrend: 0,
            activeAgents,
            totalAgents,
            activeAgentsTrend: 0,
          })
          setTopAgents(agentRankings)
          setAlerts([])
          setResources([])
          setModelCount(modelsTotal)
        }
      } catch (error) {
        console.error('Failed to load dashboard data:', error)
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadData()
    return () => {
      active = false
    }
  }, [canListAgents, canListModels])

  const formatNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`
    return num.toString()
  }

  const getTrendIcon = (trend: number) => {
    if (trend > 0) return <TrendingUp className="h-3 w-3 text-green-600" />
    if (trend < 0) return <TrendingUp className="h-3 w-3 text-red-600 rotate-180" />
    return null
  }

  const getAlertIcon = (level: string) => {
    switch (level) {
      case 'error':
      case 'critical':
        return <AlertCircle className="h-4 w-4 text-red-600" />
      case 'warning':
        return <AlertCircle className="h-4 w-4 text-yellow-600" />
      case 'info':
        return <Info className="h-4 w-4 text-blue-600" />
      default:
        return <CheckCircle2 className="h-4 w-4 text-green-600" />
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-muted-foreground">加载中...</div>
      </div>
    )
  }

  const visibleQuickEntries = QUICK_ENTRIES.filter((entry) => hasPermission(entry.permission))

  return (
    <div className="p-6 space-y-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">工作台</h2>
        <p className="text-muted-foreground">
          欢迎回来，{user?.username || '用户'}，查看平台运行状态
        </p>
      </div>

      {visibleQuickEntries.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-lg font-semibold">快捷入口</h3>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {visibleQuickEntries.map((entry) => {
              const Icon = entry.icon
              return (
                <Link key={entry.path} to={entry.path}>
                  <Card className="h-full transition-all hover:border-primary hover:shadow-md">
                    <CardContent className="flex items-center gap-3 p-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-medium">{entry.label}</div>
                        <div className="truncate text-xs text-muted-foreground">{entry.description}</div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              )
            })}
          </div>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">今日调用量</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {USE_MOCK ? stats?.todayCalls.toLocaleString() : '—'}
            </div>
            <p className="text-xs text-muted-foreground flex items-center mt-1">
              {USE_MOCK ? (
                <>
                  {getTrendIcon(stats?.todayCallsTrend ?? 0)}
                  <span className="ml-1">较昨日 {(stats?.todayCallsTrend ?? 0) > 0 ? '+' : ''}{stats?.todayCallsTrend ?? 0}%</span>
                </>
              ) : (
                <span>暂无实时统计数据</span>
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Token消耗</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {USE_MOCK ? formatNumber(stats?.tokenUsage || 0) : '—'}
            </div>
            <p className="text-xs text-muted-foreground flex items-center mt-1">
              {USE_MOCK ? (
                <>
                  {getTrendIcon(stats?.tokenUsageTrend ?? 0)}
                  <span className="ml-1">较昨日 {(stats?.tokenUsageTrend ?? 0) > 0 ? '+' : ''}{stats?.tokenUsageTrend ?? 0}%</span>
                </>
              ) : (
                <span>暂无实时统计数据</span>
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">费用估算</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {USE_MOCK ? `¥${stats?.cost.toLocaleString()}` : '—'}
            </div>
            <p className="text-xs text-muted-foreground flex items-center mt-1">
              {USE_MOCK ? (
                <>
                  {getTrendIcon(stats?.costTrend ?? 0)}
                  <span className="ml-1">较昨日 {(stats?.costTrend ?? 0) > 0 ? '+' : ''}{stats?.costTrend ?? 0}%</span>
                </>
              ) : (
                <span>暂无实时统计数据</span>
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">活跃Agent</CardTitle>
            <Bot className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {canListAgents ? `${stats?.activeAgents || 0}/${stats?.totalAgents || 0}` : '—'}
            </div>
            <p className="text-xs text-muted-foreground flex items-center mt-1">
              {canListAgents
                ? (USE_MOCK ? `较昨日 ${stats?.activeAgentsTrend || 0}` : '来自 Agent 列表接口')
                : '无 agent:list 权限'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">模型总数</CardTitle>
            <Database className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {canListModels && modelCount !== null ? modelCount : '—'}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {canListModels ? '来自模型列表接口' : '无 model:list 权限'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Rankings and Alerts */}
      <div className="grid gap-6 md:grid-cols-2">
        {canListAgents && (
          <Card>
            <CardHeader>
              <CardTitle>Agent排行榜</CardTitle>
              <CardDescription>调用量Top 5的Agent</CardDescription>
            </CardHeader>
            <CardContent>
              {topAgents.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">暂无 Agent 数据</p>
              ) : (
                <div className="space-y-4">
                  {topAgents.map((agent, index) => (
                    <div key={agent.agentId} className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-bold text-primary">
                          {index + 1}
                        </div>
                        <div>
                          <p className="font-medium">{agent.agentName}</p>
                          <p className="text-sm text-muted-foreground">{agent.calls.toLocaleString()}次调用</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium text-green-600">{agent.successRate}%</p>
                        <p className="text-xs text-muted-foreground">{agent.avgLatency}s</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>最近告警</CardTitle>
            <CardDescription>系统告警事件</CardDescription>
          </CardHeader>
          <CardContent>
            {alerts.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">暂无告警数据</p>
            ) : (
              <div className="space-y-3">
                {alerts.map((alert) => (
                  <div key={alert.id} className="flex items-start gap-3 p-3 border rounded-lg">
                    {getAlertIcon(alert.level)}
                    <div className="flex-1">
                      <p className="text-sm font-medium">{alert.message}</p>
                      <p className="text-xs text-muted-foreground mt-1">{alert.time}</p>
                    </div>
                    <Badge variant={alert.status === 'resolved' ? 'secondary' : 'default'}>
                      {alert.status === 'resolved' ? '已处理' : '未处理'}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Resource Usage */}
      <Card>
        <CardHeader>
          <CardTitle>资源用量</CardTitle>
          <CardDescription>系统资源使用情况</CardDescription>
        </CardHeader>
        <CardContent>
          {resources.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">暂无资源用量数据</p>
          ) : (
            <div className="space-y-4">
              {resources.map((resource) => (
                <div key={resource.name} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{resource.name}</span>
                    <span className="text-muted-foreground">
                      {resource.used.toLocaleString()} / {resource.total.toLocaleString()} {resource.unit}
                    </span>
                  </div>
                  <div className="w-full bg-secondary rounded-full h-2">
                    <div
                      className={`h-2 rounded-full transition-all ${
                        resource.percentage > 80 ? 'bg-red-500' :
                        resource.percentage > 60 ? 'bg-yellow-500' : 'bg-primary'
                      }`}
                      style={{ width: `${resource.percentage}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">{resource.percentage}% 已使用</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
