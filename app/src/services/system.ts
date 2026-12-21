import { mockSystemService } from './mock/system'

// 占位模块（API 密钥 / 审计日志 / 告警 / 系统配置）后端接口尚未实现：
// Mock 模式由页面使用此服务展示演示数据，真实模式页面直接展示空态占位，不调用此服务；
// RBAC 用户/角色/权限页直接分别调用 apiSystemService / mockSystemService。
export const systemService = mockSystemService

// 导出真实后端类型，供页面在非 mock 模式下使用
export type {
  BackendUser,
  BackendUserWithRoles,
  BackendRole,
  BackendPermission,
  PageResult,
} from './api/system'
