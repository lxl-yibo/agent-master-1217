import type { ReactNode } from 'react'
import { Card, CardContent } from '@/components/ui/card'

interface FeaturePlaceholderProps {
  title: string
  description?: string
  message: string
  action?: ReactNode
}

export default function FeaturePlaceholder({ title, description, message, action }: FeaturePlaceholderProps) {
  return (
    <div className="flex flex-col h-full">
      <div className="px-6 py-4 border-b bg-white shrink-0">
        <h1 className="text-xl font-bold">{title}</h1>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="flex-1 p-6">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm text-muted-foreground">{message}</p>
            {action && <div className="mt-4">{action}</div>}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
