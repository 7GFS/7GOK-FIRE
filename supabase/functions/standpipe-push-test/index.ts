// TEST ONLY: authenticated webhook -> admin-only Web Push.
 // Deploy with: supabase functions deploy standpipe-push-test --no-verify-jwt
 // REQUIRED SECRETS: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_WEBHOOK_SECRET.
 // Built-in Supabase envs: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const env = (key: string) => {
  const value = Deno.env.get(key)
  if (!value) throw new Error('Missing server secret: ' + key)
  return value
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', {status:405})
  // No public browser invocation: secret header is set ONLY on the DB Webhook.
  const expected = Deno.env.get('PUSH_WEBHOOK_SECRET')
  if (!expected || req.headers.get('x-cg-push-secret') !== expected) {
    return new Response('Forbidden', {status:403})
  }
  try {
    const event = await req.json()
    if (event?.type !== 'INSERT' || event?.table !== 'standpipe_issue_reports' ||
        event?.schema !== 'public' || !Number.isSafeInteger(Number(event?.record?.id))) {
      return Response.json({ignored:true})
    }

    const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession:false, autoRefreshToken:false }
    })
    // Never trust supplied issue details. Reload the real row using server credentials.
    const {data:issue,error:issueError} = await db.from('standpipe_issue_reports')
      .select('id, apartment_id, issue_type').eq('id',Number(event.record.id)).maybeSingle()
    if (issueError) throw issueError
    if (!issue) return Response.json({ignored:true, reason:'issue missing'})
    // During the test, never send push for ordinary production apartments.
    if (![900001,900002].includes(Number(issue.apartment_id))) {
      return Response.json({ignored:true, reason:'test demo apartments only'})
    }

    const {data:apt} = await db.from('apartments')
      .select('name').eq('id',issue.apartment_id).maybeSingle()
    const {data:subscriptions,error:subscriptionsError} = await db.from('standpipe_push_subscriptions')
      .select('endpoint,p256dh,auth_key').eq('scope','/7GOK-FIRE/test/')
    if (subscriptionsError) throw subscriptionsError
    if (!subscriptions?.length) return Response.json({sent:0, reason:'no admin subscriptions'})

    webpush.setVapidDetails(env('VAPID_SUBJECT'),env('VAPID_PUBLIC_KEY'),env('VAPID_PRIVATE_KEY'))
    const typeNames: Record<string,string> = {
      location:'표식 위치 오류',photo:'사진 오류',pressure:'송수압력범위 오류',
      zone:'송수구역 오류',other:'기타 정보 오류'
    }
    const title='새 오류신고 접수'
    const body=`신고 #${issue.id} · ${String(apt?.name||'등록 대상').slice(0,30)} · ${typeNames[issue.issue_type]||'오류신고'}`
    const payload=JSON.stringify({title,body,tag:'cg-test-issue-'+issue.id})
    const results=await Promise.allSettled(subscriptions.map(async sub=>{
      try {
        await webpush.sendNotification({
          endpoint:sub.endpoint,
          keys:{p256dh:sub.p256dh,auth:sub.auth_key}
        },payload,{TTL:3600,urgency:'high'})
        return 'sent'
      } catch (error) {
        const status=(error as {statusCode?:number})?.statusCode
        if (status===404 || status===410) {
          await db.from('standpipe_push_subscriptions').delete().eq('endpoint',sub.endpoint)
          return 'expired'
        }
        throw error
      }
    }))
    const sent=results.filter(r=>r.status==='fulfilled'&&r.value==='sent').length
    const failed=results.filter(r=>r.status==='rejected').length
    if(failed)console.error('Push delivery errors:',failed)
    return Response.json({sent,failed,subscribers:subscriptions.length})
  } catch (error) {
    console.error('Push function error',error)
    return Response.json({error:'push backend failed'},{status:500})
  }
})
