'use client'

// 工单和客户列表共用的搜索栏：输入时筛选，清空后可以直接输入下一次查询。
import { useRef } from 'react'
import { SearchField } from 'glisse'
import 'glisse/styles.css'
import { CircleX } from 'lucide-react'

interface ListSearchProps {
  label: string
  value: string
  onValueChange: (value: string) => void
  onSearch: () => void
  showSubmit?: boolean
}

export default function ListSearch({ label, value, onValueChange, onSearch, showSubmit }: ListSearchProps) {
  const input = useRef<HTMLInputElement>(null)

  // 默认清除按钮只有英文读屏名称，使用尾部插槽提供中文按钮并保留输入焦点。
  function clearSearch() {
    onValueChange('')
    input.current?.focus({ preventScroll: true })
  }

  return (
    <form
      role="search"
      className="orders-toolbar"
      onSubmit={event => {
        event.preventDefault()
        onSearch()
      }}
    >
      <SearchField
        ref={input}
        className="list-search-field"
        size="lg"
        aria-label={label}
        placeholder={label}
        enterKeyHint="search"
        value={value}
        onValueChange={onValueChange}
        clearable={false}
        trailing={!!value && (
          <button
            type="button"
            className="list-search-clear pressable"
            aria-label="清空搜索"
            onPointerDown={event => event.preventDefault()}
            onClick={clearSearch}
          >
            <CircleX size={16} strokeWidth={1.7} aria-hidden="true" />
          </button>
        )}
      />
      {showSubmit && <button type="submit" className="pressable orders-search-action">搜索</button>}
    </form>
  )
}
