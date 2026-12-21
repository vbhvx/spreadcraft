import { ContactForm } from './contact-form'

export const metadata = { title: 'Contact' }

export default function Contact() {
  return (
    <section className="mx-auto grid max-w-[1180px] gap-12 px-4 pb-16 pt-10 sm:px-5 md:pt-14 lg:grid-cols-2">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">Write to us.</h1>
        <p className="mt-4 max-w-md text-lg leading-relaxed text-ink-2">Questions about the quote model, the API or a plan. The form opens your own email app with the message filled in. Nothing is saved on this site.</p>
        <p className="mt-6 text-sm text-muted">Already have an account? Open a thread from Help inside the app instead.</p>
      </div>
      <ContactForm />
    </section>
  )
}
