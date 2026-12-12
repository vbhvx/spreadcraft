import { redirect } from 'next/navigation'

export default async function WorkspaceHome({ params }: { params: Promise<{ ws: string }> }) {
  redirect(`/w/${(await params).ws}/dashboard`)
}
