import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/contexts/AuthContext'

export default function Forbidden() {
  const navigate = useNavigate()
  const { user } = useAuth()

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center py-10 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
            <Lock className="h-7 w-7 text-muted-foreground" />
          </div>
          <h1 className="text-2xl font-bold">403 无权访问该页面</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {user ? `当前账号（${user.username}）` : '当前账号'}没有访问该页面的权限，如需访问请联系管理员分配对应角色。
          </p>
          <Button className="mt-6" onClick={() => navigate('/')}>
            返回工作台
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
