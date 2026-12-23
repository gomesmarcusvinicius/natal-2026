import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import { atender } from './leitura.ts'

Deno.serve(req => atender(req, {
  get supabase() {
    return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
  },
  get client() {
    return new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), logLevel: 'off' })
  },
}))
