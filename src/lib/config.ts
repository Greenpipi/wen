const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const supabaseUrl = url;
export const supabaseAnonKey = anonKey;
export const cloudEnabled = Boolean(url && anonKey);

export const appBase = import.meta.env.BASE_URL;
