'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, Check, MessageCircle } from 'lucide-react'
import { buttonClass } from '@/components/ui'
import { fillTemplate, whatsappLink } from '@/lib/format'
import { logMessageSent } from '@/lib/actions/cases'

type Template = { id: string; title: string; body: string; stage: string | null }

/** Pick a message template, adjust it, then copy it or open WhatsApp. Either way the timeline records it. */
export function MessageComposer({
  leadId,
  leadStage,
  templates,
  values,
  whatsapp,
}: {
  leadId: string
  leadStage: string
  templates: Template[]
  values: Record<string, string | null>
  whatsapp: string | null
}) {
  const preferred = templates.find((t) => t.stage === leadStage) ?? templates[0]
  const [templateId, setTemplateId] = useState(preferred?.id ?? '')
  const [text, setText] = useState(preferred ? fillTemplate(preferred.body, values) : '')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const router = useRouter()
  const current = templates.find((t) => t.id === templateId)
  const isGreeting = leadStage === 'new_entry' || current?.stage === 'greetings_itinerary' || current?.stage === 'new_entry'

  function log() {
    start(async () => {
      const res = await logMessageSent(leadId, isGreeting ? 'greeting_sent' : 'message_sent', `${isGreeting ? 'Greeting' : 'Message'} sent: ${current?.title ?? 'custom text'}`, text)
      if (res.error) setError(res.error)
      router.refresh()
    })
  }

  const missing = text.match(/\{\w+\}/g)

  return (
    <div className="space-y-3">
      {templates.length > 0 && (
        <select
          className="input"
          value={templateId}
          onChange={(e) => {
            setTemplateId(e.target.value)
            const t = templates.find((x) => x.id === e.target.value)
            if (t) setText(fillTemplate(t.body, values))
          }}
        >
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      )}
      <textarea className="input min-h-40 font-[inherit] text-sm" value={text} onChange={(e) => setText(e.target.value)} />
      {missing && <p className="text-xs text-amber-700">Fill in before sending: {Array.from(new Set(missing)).join(', ')}</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!text || pending}
          className={buttonClass('primary', 'md')}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text)
            } catch {
              setError('Copy failed. Select the text and copy it by hand.')
              return
            }
            setCopied(true)
            setTimeout(() => setCopied(false), 1800)
            log()
          }}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? 'Copied' : 'Copy text'}
        </button>
        <button
          type="button"
          disabled={!text || pending}
          className={buttonClass('gold', 'md')}
          onClick={() => {
            const win = window.open(whatsappLink(whatsapp, text), '_blank')
            if (win) win.opener = null
            log()
          }}
        >
          <MessageCircle className="size-4" /> Open WhatsApp
        </button>
      </div>
      <p className="text-xs text-gray-600">Sending is done by you in WhatsApp. The timeline records that the message was sent.</p>
    </div>
  )
}
