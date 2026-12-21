export interface RoleBrief {
  id: number
  code: string
  name: string
}

export interface AuthUser {
  id: number
  username: string
  email: string
  is_active: boolean
  is_superuser: boolean
}

export interface AuthMe extends AuthUser {
  roles: RoleBrief[]
  permissions: string[]
}
