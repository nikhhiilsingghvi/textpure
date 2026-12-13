import { PageHeader } from "./reveal";

const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

export function Legal({ title, intro, sections }: { title: string; intro: string; sections: [string, string][] }) {
  return (
    <>
      <PageHeader title={title} intro={intro} />
      <div className="bg-paper py-16 text-ink">
        <div className="shell max-w-3xl">
          {sections.map(([heading, body]) => (
            <section key={heading} className="border-b border-ink/15 py-8">
              <h2 className="text-2xl font-semibold">{heading}</h2>
              <p className="mt-3 leading-7 text-mute">{body}</p>
            </section>
          ))}
          <p className="mt-8 text-sm text-mute">
            {contact ? <>Questions: <a className="underline" href={`mailto:${contact}`}>{contact}</a>.</> : "The operator of this installation has not published a contact address."}
          </p>
        </div>
      </div>
    </>
  );
}
