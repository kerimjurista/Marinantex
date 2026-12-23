import { ReactRenderer } from '@tiptap/react'
import tippy from 'tippy.js'
import MentionList, { type MentionHandle } from './MentionList'

// DÜZELTME BURADA: 'components/laws' değil, '@/components/laws' olmalı
import { LAW_DATA, type LawItem } from '@/lib/laws'

type SuggestionProps<T> = {
  items: T[]
  command: (item: T) => void
  editor: import('@tiptap/react').Editor
  clientRect?: (() => DOMRect | null) | null
}
type SuggestionKeyDownProps = { event: KeyboardEvent }

const suggestion = {
  items: ({ query }: { query: string }) => {
    return LAW_DATA.filter(item => 
      item.label.toLowerCase().includes(query.toLowerCase()) || 
      item.text.toLowerCase().includes(query.toLowerCase())
    ).slice(0, 5) // İlk 5 sonucu getir
  },

  render: () => {
    let component: ReactRenderer<MentionHandle>
    let popup: import('tippy.js').Instance[] = []

    return {
      onStart: (props: SuggestionProps<LawItem>) => {
        component = new ReactRenderer(MentionList, {
          props,
          editor: props.editor,
        })

        if (!props.clientRect) {
          return
        }

        popup = tippy('body', {
          getReferenceClientRect: () => props.clientRect?.() ?? new DOMRect(),
          appendTo: () => document.body,
          content: component.element,
          showOnCreate: true,
          interactive: true,
          trigger: 'manual',
          placement: 'bottom-start',
        })
      },

      onUpdate(props: SuggestionProps<LawItem>) {
        component.updateProps(props)

        if (!props.clientRect) {
          return
        }

        popup[0]?.setProps({
          getReferenceClientRect: () => props.clientRect?.() ?? new DOMRect(),
        })
      },

      onKeyDown(props: SuggestionKeyDownProps) {
        if (props.event.key === 'Escape') {
          popup[0]?.hide()
          return true
        }

        return component.ref?.onKeyDown(props) ?? false
      },

      onExit() {
        popup[0]?.destroy()
        component.destroy()
      },
    }
  },
}
export default suggestion
