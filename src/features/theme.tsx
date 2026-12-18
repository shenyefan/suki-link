import { Button, Dropdown } from '@heroui/react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'

const modes = [
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'dark', label: '深色', icon: Moon },
  { id: 'system', label: '跟随系统', icon: Monitor },
]
export function ThemeMenu() {
  const [mode, setMode] = useState('system')
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)')
    function sync() {
      const choice = localStorage.getItem('theme') || 'system'
      setMode(choice)
      document.documentElement.dataset.theme =
        choice === 'system' ? (query.matches ? 'dark' : 'light') : choice
    }
    sync()
    query.addEventListener('change', sync)
    window.addEventListener('storage', sync)
    return () => {
      query.removeEventListener('change', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return (
    <Dropdown>
      <Button isIconOnly aria-label="外观主题" variant="ghost">
        <Sun className="day" />
        <Moon className="night" />
      </Button>
      <Dropdown.Popover>
        <Dropdown.Menu
          aria-label="外观主题"
          selectionMode="single"
          selectedKeys={[mode]}
          onAction={(key) => {
            const value = String(key)
            localStorage.setItem('theme', value)
            setMode(value)
            document.documentElement.dataset.theme =
              value === 'system'
                ? matchMedia('(prefers-color-scheme: dark)').matches
                  ? 'dark'
                  : 'light'
                : value
          }}
        >
          {modes.map(({ id, label, icon: Icon }) => (
            <Dropdown.Item key={id} id={id} textValue={label}>
              <Icon />
              {label}
              <Dropdown.ItemIndicator />
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  )
}
