import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://zebzgmfflxurgtvtgqwc.supabase.co'
const supabaseKey = 'sb_publishable_ss9UqCP5ObwpukjxJy73Jg_r4AHp_Cy'

export const supabase = createClient(supabaseUrl, supabaseKey)