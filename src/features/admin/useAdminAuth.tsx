// État de connexion de l'admin, partagé par l'espace /admin. Le client Supabase n'est créé qu'ici,
// à l'ouverture de l'espace admin.
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  resolveStage,
  signIn as signInWith,
  signOut as signOutWith,
  verifyCode as verifyWith,
  type AdminStage,
  type AuthFailure,
} from './auth.ts'
import { adminClient } from './client.ts'

type AdminAuth = {
  stage: AdminStage
  /** Renvoie la raison de l'échec, ou null si la connexion a avancé. */
  signIn: (email: string, password: string) => Promise<AuthFailure | null>
  verifyCode: (code: string) => Promise<AuthFailure | null>
  signOut: () => Promise<void>
}

const AdminAuthContext = createContext<AdminAuth | null>(null)

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<AdminStage>({ kind: 'loading' })

  useEffect(() => {
    const client = adminClient()
    let active = true
    void resolveStage(client).then((next) => {
      if (active) setStage(next)
    })
    // Session expirée ou fermée dans un autre onglet : retour à la connexion.
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && active) setStage({ kind: 'signed_out' })
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const outcome = await signInWith(adminClient(), email, password)
    if (!outcome.ok) return outcome.failure
    setStage(outcome.stage)
    return null
  }, [])

  const verifyCode = useCallback(
    async (code: string) => {
      if (stage.kind !== 'verify' && stage.kind !== 'enroll') return 'unknown'
      const outcome = await verifyWith(adminClient(), stage.factorId, code)
      if (!outcome.ok) return outcome.failure
      setStage(outcome.stage)
      return null
    },
    [stage],
  )

  const signOut = useCallback(async () => {
    await signOutWith(adminClient())
    setStage({ kind: 'signed_out' })
  }, [])

  const value = useMemo(
    () => ({ stage, signIn, verifyCode, signOut }),
    [stage, signIn, verifyCode, signOut],
  )
  return <AdminAuthContext value={value}>{children}</AdminAuthContext>
}

export function useAdminAuth(): AdminAuth {
  const auth = use(AdminAuthContext)
  if (!auth) throw new Error('useAdminAuth doit être utilisé dans AdminAuthProvider.')
  return auth
}
