import { redirect } from 'next/navigation'
import { signedInHome } from '@/server/session'

export default async function NotFound() {
  redirect((await signedInHome()) ?? '/login')
}
