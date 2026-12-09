
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

const REMEMBER_SESSION_KEY = 'velora-remember-session'

// Use localStorage when Remember me is checked.
// Use sessionStorage when it is unchecked.
const authStorage = {
    async getItem(key) {
        const rememberMe = localStorage.getItem(REMEMBER_SESSION_KEY) !== 'false'
        const storage = rememberMe ? localStorage : sessionStorage

        return storage.getItem(key)
    },

    async setItem(key, value) {
        const rememberMe = localStorage.getItem(REMEMBER_SESSION_KEY) !== 'false'
        const storage = rememberMe ? localStorage : sessionStorage

        storage.setItem(key, value)
    },

    async removeItem(key) {
        localStorage.removeItem(key)
        sessionStorage.removeItem(key)
    },
}

export const supabase = createClient(
    supabaseUrl,
    supabasePublishableKey,
    {
        auth: {
            storage: authStorage,
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
        },
    }
)

// Prepare the selected storage method before signing in.
export async function prepareAuthStorage(rememberMe) {
    await supabase.auth.signOut({ scope: 'local' })

    localStorage.setItem(
        REMEMBER_SESSION_KEY,
        rememberMe ? 'true' : 'false'
    )
}
