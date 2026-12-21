import { notFound } from 'next/navigation'
import { DocBlocks } from '@/components/marketing/doc-render'
import { docBySlug } from '@/lib/docs'

export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params
  return { title: docBySlug(slug[0] ?? '')?.title ?? 'Documentation' }
}

export default async function DocPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params
  const d = slug.length === 1 ? docBySlug(slug[0]!) : undefined
  if (!d) notFound()
  return (
    <article>
      <h1 className="text-4xl font-semibold tracking-tight">{d.title}</h1>
      <p className="mt-3 text-lg text-ink-2">{d.summary}</p>
      <div className="mt-8"><DocBlocks blocks={d.blocks} /></div>
    </article>
  )
}
