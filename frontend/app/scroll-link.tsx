'use client'

interface ScrollLinkProps {
  targetId: string
  className?: string
  children: React.ReactNode
}

export function ScrollLink({ targetId, className, children }: ScrollLinkProps) {
  const handleClick = () => {
    const el = document.getElementById(targetId)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' })
    }
  }

  return (
    <button onClick={handleClick} className={className}>
      {children}
    </button>
  )
}
