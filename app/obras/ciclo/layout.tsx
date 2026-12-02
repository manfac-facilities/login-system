import type { ReactNode } from 'react'
import SubnavCiclo from './_subnav'

export default function CicloLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6">
      <SubnavCiclo />
      {children}
    </div>
  )
}
