import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { RuleForm } from '@/components/RuleForm'
import { saveRuleAction } from '@/lib/actions'
import { publisherId } from '@/lib/api'

export const metadata: Metadata = { title: 'New rule' }

export default async function NewRulePage() {
  // Render per request so the publisher comes from runtime config, not the build.
  await connection()
  return (
    <>
      <p className="breadcrumb">
        <Link href="/rules">Rules</Link> / New
      </p>
      <h1>New floor rule</h1>
      <RuleForm
        action={saveRuleAction}
        publisherId={publisherId()}
        initial={{ device: 'ctv', geo: '', genre: '', demandPartner: '', floorCpm: '', status: 'active', note: '' }}
      />
    </>
  )
}
