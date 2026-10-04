import { describeSegment } from '@floorplay/domain'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionButton } from '@/components/ActionButton'
import { RuleForm } from '@/components/RuleForm'
import { deleteRuleAction, saveRuleAction } from '@/lib/actions'
import { ApiRequestError, api, publisherId } from '@/lib/api'
import { ruleToFormValues } from '@/lib/rule-form'

export const metadata: Metadata = { title: 'Edit rule' }

async function loadRule(id: string) {
  try {
    return await api.getRule(id)
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) notFound()
    throw error
  }
}

export default async function EditRulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const rule = await loadRule(id)

  return (
    <>
      <p className="breadcrumb">
        <Link href="/rules">Rules</Link> / Edit
      </p>
      <h1>Edit rule</h1>
      <p className="hint">
        {describeSegment(rule.segment)}. Version {rule.version}, last changed by {rule.updatedBy}.
      </p>
      <RuleForm
        action={saveRuleAction}
        publisherId={publisherId()}
        initial={ruleToFormValues(rule)}
        rule={{ id: rule.id, version: rule.version }}
      />

      <details className="danger-zone">
        <summary>Delete this rule</summary>
        <p>
          The rule is removed now. Its floor stays on the ad server until a plan removes it, and that removal needs
          approval.
        </p>
        <ActionButton
          action={deleteRuleAction}
          hidden={{ id: rule.id }}
          label="Delete rule"
          pendingLabel="Deleting..."
          variant="danger"
        />
      </details>
    </>
  )
}
