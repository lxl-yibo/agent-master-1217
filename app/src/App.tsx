import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import DashboardLayout from './layouts/DashboardLayout'
import AuthGuard from './components/AuthGuard'
import PermissionGuard from './components/PermissionGuard'
import Forbidden from './components/Forbidden'
import ToastViewport from './components/ToastViewport'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import Profile from './pages/Profile'
import Settings from './pages/Settings'
import { AgentList, AgentCreate, AgentDetail, AgentTest, AgentVersions, AgentMonitor } from './pages/agent'
import { ModelList, ModelProviders, ModelCreate, ModelTest } from './pages/model'
import { PromptList, PromptCreate, PromptVersions } from './pages/prompt'
import { KnowledgeList, KnowledgeCreate, KnowledgeDetail, KnowledgeDocuments, KnowledgeSegments, KnowledgeTest } from './pages/knowledge'
import { ToolList, ToolCreate, ToolDetail } from './pages/tool'
import { ConversationList, ConversationDetail } from './pages/conversation'
import { AnalyticsUsage, AnalyticsCosts, AnalyticsEvaluation } from './pages/analytics'
import { AssistantChat } from './pages/assistant'
import { SystemUsers, SystemRoles, SystemPermissions, SystemApiKeys, SystemAudit, SystemAlerts, SystemSettings } from './pages/system'

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastViewport />
        <Routes>
          {/* Login Route - Outside DashboardLayout */}
          <Route path="/login" element={<Login />} />

          {/* Main App Routes - Inside DashboardLayout, protected by AuthGuard */}
          <Route path="/" element={<AuthGuard><DashboardLayout /></AuthGuard>}>
            <Route index element={<Dashboard />} />

            {/* Assistant Routes */}
            <Route path="assistant" element={<PermissionGuard permissions={['assistant:chat']}><AssistantChat /></PermissionGuard>} />

            {/* User Routes */}
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings />} />
            <Route path="403" element={<Forbidden />} />

            {/* Agent Routes */}
            <Route path="agents" element={<PermissionGuard permissions={['agent:list']}><AgentList /></PermissionGuard>} />
            <Route path="agents/create" element={<PermissionGuard permissions={['agent:create']}><AgentCreate /></PermissionGuard>} />
            <Route path="agents/:id" element={<PermissionGuard permissions={['agent:read']}><AgentDetail /></PermissionGuard>} />
            <Route path="agents/:id/edit" element={<PermissionGuard permissions={['agent:read', 'agent:update']}><AgentCreate /></PermissionGuard>} />
            <Route path="agents/:id/test" element={<PermissionGuard permissions={['agent:read']}><AgentTest /></PermissionGuard>} />
            <Route path="agents/:id/versions" element={<PermissionGuard permissions={['agent:read']}><AgentVersions /></PermissionGuard>} />
            <Route path="agents/:id/monitor" element={<PermissionGuard permissions={['agent:read']}><AgentMonitor /></PermissionGuard>} />

            {/* Model Routes */}
            <Route path="models" element={<PermissionGuard permissions={['model:list']}><ModelList /></PermissionGuard>} />
            <Route path="models/create" element={<PermissionGuard permissions={['model:create', 'provider:list']}><ModelCreate /></PermissionGuard>} />
            <Route path="models/:id/edit" element={<PermissionGuard permissions={['model:read', 'model:update', 'provider:list']}><ModelCreate /></PermissionGuard>} />
            <Route path="models/:id/test" element={<PermissionGuard permissions={['model:read']}><ModelTest /></PermissionGuard>} />
            <Route path="models/providers" element={<PermissionGuard permissions={['provider:list']}><ModelProviders /></PermissionGuard>} />

            {/* Prompt Routes */}
            <Route path="prompts" element={<PermissionGuard permissions={['prompt:list']}><PromptList /></PermissionGuard>} />
            <Route path="prompts/create" element={<PermissionGuard permissions={['prompt:create']}><PromptCreate /></PermissionGuard>} />
            <Route path="prompts/:id/edit" element={<PermissionGuard permissions={['prompt:read', 'prompt:update']}><PromptCreate /></PermissionGuard>} />
            <Route path="prompts/:id/versions" element={<PermissionGuard permissions={['prompt:read']}><PromptVersions /></PermissionGuard>} />

            {/* Knowledge Routes */}
            <Route path="knowledge" element={<PermissionGuard permissions={['knowledge:list']}><KnowledgeList /></PermissionGuard>} />
            <Route path="knowledge/create" element={<PermissionGuard permissions={['knowledge:create']}><KnowledgeCreate /></PermissionGuard>} />
            <Route path="knowledge/:id" element={<PermissionGuard permissions={['knowledge:read']}><KnowledgeDetail /></PermissionGuard>} />
            <Route path="knowledge/:id/documents" element={<PermissionGuard permissions={['knowledge:read']}><KnowledgeDocuments /></PermissionGuard>} />
            <Route path="knowledge/:id/segments" element={<PermissionGuard permissions={['knowledge:read']}><KnowledgeSegments /></PermissionGuard>} />
            <Route path="knowledge/:id/test" element={<PermissionGuard permissions={['knowledge:read', 'knowledge:retrieval_test']}><KnowledgeTest /></PermissionGuard>} />

            {/* Tool Routes */}
            <Route path="tools" element={<PermissionGuard permissions={['tool:list']}><ToolList /></PermissionGuard>} />
            <Route path="tools/create" element={<PermissionGuard permissions={['tool:create']}><ToolCreate /></PermissionGuard>} />
            <Route path="tools/:id" element={<PermissionGuard permissions={['tool:read']}><ToolDetail /></PermissionGuard>} />

            {/* Conversation Routes */}
            <Route path="conversations" element={<PermissionGuard permissions={['conversation:list']}><ConversationList /></PermissionGuard>} />
            <Route path="conversations/:id" element={<PermissionGuard permissions={['conversation:list']}><ConversationDetail /></PermissionGuard>} />

            {/* Analytics Routes */}
            <Route path="analytics" element={<PermissionGuard permissions={['analytics:view']}><AnalyticsUsage /></PermissionGuard>} />
            <Route path="analytics/costs" element={<PermissionGuard permissions={['analytics:view']}><AnalyticsCosts /></PermissionGuard>} />
            <Route path="analytics/evaluation" element={<PermissionGuard permissions={['analytics:view']}><AnalyticsEvaluation /></PermissionGuard>} />

            {/* System Routes */}
            <Route path="system/users" element={<PermissionGuard permissions={['user:list']}><SystemUsers /></PermissionGuard>} />
            <Route path="system/roles" element={<PermissionGuard permissions={['role:list']}><SystemRoles /></PermissionGuard>} />
            <Route path="system/permissions" element={<PermissionGuard permissions={['permission:list']}><SystemPermissions /></PermissionGuard>} />
            <Route path="system/api-keys" element={<PermissionGuard permissions={['api_key:list']}><SystemApiKeys /></PermissionGuard>} />
            <Route path="system/audit" element={<PermissionGuard permissions={['audit:list']}><SystemAudit /></PermissionGuard>} />
            <Route path="system/alerts" element={<PermissionGuard permissions={['alert:list']}><SystemAlerts /></PermissionGuard>} />
            <Route path="system/settings" element={<PermissionGuard permissions={['system_setting:read']}><SystemSettings /></PermissionGuard>} />
            <Route path="*" element={<div className="p-6 text-center text-muted-foreground">页面开发中...</div>} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
